import test from "node:test";
import assert from "node:assert/strict";
import { createPool, poolFromEnv, maskUrl, RpcError } from "../src/index.js";

// A fetch that answers from a script: url -> (body) => { status, json } or a thrown error.
function fakeFetch(handlers, log = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    log.push({ url, body });
    const h = handlers[url];
    const r = typeof h === "function" ? await h(body) : h;
    if (r instanceof Error) throw r;
    return { ok: r.status === 200, status: r.status, headers: { get: (k) => r.headers?.[k] ?? null }, json: async () => r.json };
  };
}
const ok = (result) => (body) => ({ status: 200, json: Array.isArray(body) ? body.map((b) => ({ jsonrpc: "2.0", id: b.id, result })) : { jsonrpc: "2.0", id: body.id, result } });

test("a call returns the node's result", async () => {
  const pool = createPool({ endpoints: ["https://a.test"], fallback: false, fetch: fakeFetch({ "https://a.test": ok(123) }) });
  assert.equal(await pool.call("getSlot"), 123);
});

test("a refused endpoint is rested and the call goes to the next one", async () => {
  const log = [];
  const pool = createPool({ endpoints: ["https://a.test", "https://b.test"], fallback: false, fetch: fakeFetch({ "https://a.test": { status: 429, json: {} }, "https://b.test": ok("from b") }, log) });
  assert.equal(await pool.call("getSlot"), "from b");
  assert.equal(await pool.call("getSlot"), "from b");
  assert.equal(log.filter((l) => l.url === "https://a.test").length, 1, "the refused endpoint is not asked again while it rests");
  const a = pool.stats().find((s) => s.name === "a.test");
  assert.equal(a.rateLimited, 1);
  assert.ok(a.restingMs > 0);
});

test("a rate limit sent as a JSON-RPC error counts as a refusal", async () => {
  const pool = createPool({ endpoints: ["https://a.test", "https://b.test"], fallback: false,
    fetch: fakeFetch({ "https://a.test": (b) => ({ status: 200, json: { id: b.id, error: { code: 429, message: "Too many requests for a specific RPC call" } } }), "https://b.test": ok(7) }) });
  assert.equal(await pool.call("getTokenLargestAccounts", ["x"]), 7);
});

test("a node's own error is passed on with its code, not retried elsewhere", async () => {
  const log = [];
  const pool = createPool({ endpoints: ["https://a.test", "https://b.test"], fallback: false,
    fetch: fakeFetch({ "https://a.test": (b) => ({ status: 200, json: { id: b.id, error: { code: -32602, message: "Invalid param" } } }), "https://b.test": ok(1) }, log) });
  await assert.rejects(pool.call("getBalance", ["nope"]), (e) => e instanceof RpcError && e.code === -32602);
  assert.equal(log.length, 1);
});

test("the fallback is used when every endpoint is resting", async () => {
  const pool = createPool({ endpoints: ["https://a.test"], fallback: "https://spare.test", retries: 2,
    fetch: fakeFetch({ "https://a.test": new Error("connect ECONNREFUSED"), "https://spare.test": ok("spare") }) });
  assert.equal(await pool.call("getSlot"), "spare");
});

test("when everything fails the error says what was tried and names no URL", async () => {
  const pool = createPool({ endpoints: ["https://a.test/?api-key=SECRET"], fallback: false, retries: 1, fetch: fakeFetch({ "https://a.test/?api-key=SECRET": { status: 500, json: {} } }) });
  await assert.rejects(pool.call("getSlot"), (e) => e instanceof RpcError && e.attempts.length >= 1 && !/SECRET/.test(e.message + JSON.stringify(e.attempts)));
  assert.ok(!/SECRET/.test(JSON.stringify(pool.stats())));
});

test("a batch keeps the order and puts an error where a call failed", async () => {
  const pool = createPool({ endpoints: ["https://a.test"], fallback: false,
    fetch: fakeFetch({ "https://a.test": (body) => ({ status: 200, json: [...body].reverse().map((b) => b.method === "bad" ? { id: b.id, error: { code: -1, message: "no" } } : { id: b.id, result: b.method }) }) }) });
  const [a, b, c] = await pool.batch([["getSlot"], ["bad"], ["getEpochInfo"]]);
  assert.equal(a, "getSlot"); assert.ok(b instanceof RpcError); assert.equal(c, "getEpochInfo");
});

test("requests to one endpoint are spaced by its rate limit", async () => {
  const times = [];
  const pool = createPool({ endpoints: [{ url: "https://a.test", rps: 20 }], fallback: false, fetch: async (url, init) => { times.push(Date.now()); const b = JSON.parse(init.body); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ id: b.id, result: 1 }) }; } });
  await Promise.all(Array.from({ length: 5 }, () => pool.call("getSlot")));
  assert.ok(times.at(-1) - times[0] >= 4 * 50 - 30, `5 calls at 20 a second take about 200 ms, took ${times.at(-1) - times[0]}`);
});

test("poolFromEnv reads url@rps and maskUrl hides keys", () => {
  const pool = poolFromEnv("https://a.test/?api-key=abc@25, https://b.test", { fallback: false });
  assert.deepEqual(pool.stats().map((s) => [s.name, s.rps]), [["a.test", 25], ["b.test", 10]]);
  assert.equal(maskUrl("https://rpc.test/v2/SECRET?api-key=abc"), "rpc.test");
});

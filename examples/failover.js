// Failover without a network: a fake fetch plays two providers. "primary" answers 429 Too Many Requests, "backup"
// answers. The pool rests the primary and sends the calls to the backup.
//   node examples/failover.js
import { createPool } from "../src/index.js";

let slot = 300_000_000;
async function fakeFetch(url, init) {
  const req = JSON.parse(init.body);
  if (url.startsWith("https://primary.example")) {
    return { ok: false, status: 429, headers: { get: (h) => (h.toLowerCase() === "retry-after" ? "2" : null) }, json: async () => ({}) };
  }
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ jsonrpc: "2.0", id: req.id, result: slot++ }) };
}

const rpc = createPool({
  endpoints: [
    { url: "https://primary.example/?api-key=SECRET", rps: 10 },
    { url: "https://backup.example", rps: 5 },
  ],
  fallback: false,
  fetch: fakeFetch,
});

for (let i = 0; i < 4; i++) console.log("getSlot ->", await rpc.call("getSlot"));
// The primary was asked once, refused, and is resting for its Retry-After (2 s). Its key appears nowhere.
console.table(rpc.stats());

// solana-rpc-pool: spread Solana JSON-RPC calls across several endpoints, stay under each one's rate limit, and
// fail over when one refuses or stalls. No dependencies. Node 20+.
//
// A small, open piece of the plumbing behind Blix (https://blixvip.com), the Solana memecoin terminal.

export const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// An endpoint's address without anything secret in it: host only, so API keys never reach a log or an error.
export function maskUrl(url) {
  try { return new URL(url).host; } catch { return "endpoint"; }
}

export class RpcError extends Error {
  constructor(message, { code = null, endpoint = null, status = null, attempts = [] } = {}) {
    super(message);
    this.name = "RpcError";
    this.code = code; this.endpoint = endpoint; this.status = status; this.attempts = attempts;
  }
}

// One endpoint: its address, how many requests a second it may be sent, and what has happened to it so far.
function makeEndpoint(spec, index) {
  const e = typeof spec === "string" ? { url: spec } : { ...spec };
  if (!/^https?:\/\//.test(String(e.url))) throw new TypeError(`endpoint ${index}: url must start with http:// or https://`);
  const rps = Number(e.rps) > 0 ? Number(e.rps) : 10;
  return {
    url: e.url, name: e.name || maskUrl(e.url), rps, weight: Number(e.weight) > 0 ? Number(e.weight) : 1,
    nextFree: 0,          // when its rate limit next has room
    restUntil: 0,         // resting after a refusal or failure
    fails: 0,             // failures in a row
    stats: { calls: 0, ok: 0, errors: 0, limited: 0, ms: 0, lastError: null },
  };
}

/**
 * Create a pool.
 * @param {object} options
 * @param {(string|{url:string,rps?:number,name?:string,weight?:number})[]} options.endpoints  RPC endpoints, best first.
 * @param {string|false} [options.fallback]   An endpoint used only when every other one is resting (default: the public RPC; false for none).
 * @param {number} [options.timeoutMs=10000]  Per request.
 * @param {number} [options.retries=3]        Further tries after the first, on another endpoint when there is one.
 * @param {number} [options.maxWaitMs=15000]  Longest a call waits for an endpoint to have room before it fails.
 * @param {typeof fetch} [options.fetch]      A fetch to use instead of the global one (tests, proxies).
 */
export function createPool({ endpoints = [], fallback = PUBLIC_RPC, timeoutMs = 10_000, retries = 3, maxWaitMs = 15_000, fetch: fetchFn = globalThis.fetch } = {}) {
  const list = endpoints.map(makeEndpoint);
  const spare = fallback ? makeEndpoint({ url: fallback, rps: 2, name: "fallback" }, "fallback") : null;
  if (!list.length && !spare) throw new TypeError("createPool needs at least one endpoint or a fallback");
  let id = 0;

  // The endpoint that can take a request soonest. The fallback is only chosen when nothing else can within a second.
  function pick(skip) {
    const now = Date.now();
    const ready = (e) => Math.max(e.nextFree, e.restUntil);
    const pool = list.filter((e) => !skip.has(e));
    pool.sort((a, b) => ready(a) / a.weight - ready(b) / b.weight || a.stats.calls - b.stats.calls);
    const best = pool[0];
    if (spare && !skip.has(spare) && (!best || ready(best) - now > 1000)) return ready(spare) <= (best ? ready(best) : Infinity) ? spare : best;
    return best || null;
  }

  async function send(e, body) {
    const wait = Math.max(e.nextFree, e.restUntil) - Date.now();
    if (wait > maxWaitMs) throw new RpcError(`${e.name} has no room for ${Math.round(wait / 1000)} s`, { endpoint: e.name });
    e.nextFree = Math.max(Date.now(), e.nextFree, e.restUntil) + 1000 / e.rps;   // claimed before waiting: concurrent calls queue behind it
    if (wait > 0) await sleep(wait);
    const t0 = Date.now();
    e.stats.calls++;
    let res;
    try {
      res = await fetchFn(e.url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      throw new RpcError(err?.name === "TimeoutError" ? `${e.name} did not answer in ${timeoutMs} ms` : `${e.name} could not be reached`, { endpoint: e.name });
    }
    e.stats.ms += Date.now() - t0;
    if (res.status === 429 || res.status === 403) {
      const after = Number(res.headers?.get?.("retry-after"));
      throw new RpcError(`${e.name} refused the request (${res.status})`, { endpoint: e.name, status: res.status, code: after > 0 ? after * 1000 : null });
    }
    if (!res.ok) throw new RpcError(`${e.name} answered ${res.status}`, { endpoint: e.name, status: res.status });
    let json;
    try { json = await res.json(); } catch { throw new RpcError(`${e.name} sent something that is not JSON`, { endpoint: e.name }); }
    return json;
  }

  // A failed endpoint rests: 1 s, 2 s, 4 s ... up to a minute, or what its Retry-After said.
  function rest(e, err) {
    e.fails++; e.stats.errors++; e.stats.lastError = err.message;
    if (err.status === 429 || err.status === 403) e.stats.limited++;
    const ms = err.status && typeof err.code === "number" && err.code > 0 ? err.code : Math.min(60_000, 1000 * 2 ** (e.fails - 1));
    e.restUntil = Date.now() + ms;
  }

  async function request(body, isBatch) {
    const tried = new Set(), attempts = [];
    for (let attempt = 0; attempt <= retries; attempt++) {
      let e = pick(tried);
      if (!e) { tried.clear(); e = pick(tried); }   // every endpoint has been tried once: go round again
      if (!e) break;
      try {
        const json = await send(e, body);
        // A rate limit can also arrive as a JSON-RPC error (the public RPC does this): treat it like a 429.
        const err = isBatch ? null : json?.error;
        if (err && (err.code === 429 || /rate limit|too many requests/i.test(String(err.message)))) throw new RpcError(`${e.name} refused the request (rate limit)`, { endpoint: e.name, status: 429 });
        e.fails = 0; e.stats.ok++;
        return { json, endpoint: e.name };
      } catch (err) {
        rest(e, err); tried.add(e); attempts.push(err.message);
      }
    }
    throw new RpcError(`every endpoint failed: ${attempts.join("; ")}`, { attempts });
  }

  return {
    /** One JSON-RPC call. Resolves with the `result`; rejects with an RpcError (the node's error code in `.code`). */
    async call(method, params = []) {
      const { json, endpoint } = await request(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), false);
      if (json?.error) throw new RpcError(json.error.message || "RPC error", { code: json.error.code ?? null, endpoint });
      return json?.result;
    },
    /** Several calls in one HTTP request: [[method, params], ...]. Resolves with results in the same order; a failed one is an RpcError in its place. */
    async batch(calls) {
      if (!calls.length) return [];
      const first = id + 1;
      const body = JSON.stringify(calls.map(([method, params = []]) => ({ jsonrpc: "2.0", id: ++id, method, params })));
      const { json, endpoint } = await request(body, true);
      if (!Array.isArray(json)) throw new RpcError(json?.error?.message || "the endpoint does not take batches", { code: json?.error?.code ?? null, endpoint });
      // A node may answer a batch with nulls, holes, or junk entries; reading .id on those
      // would leak a TypeError from inside the decoder, which the pool promises not to do.
      const byId = new Map();
      for (const r of json) {
        if (r && typeof r === "object" && r.id !== undefined) byId.set(r.id, r);
      }
      return calls.map((_, i) => {
        const r = byId.get(first + i);
        if (!r || typeof r !== "object") return new RpcError("no answer for this call", { endpoint });
        return r.error ? new RpcError(r.error.message || "RPC error", { code: r.error.code ?? null, endpoint }) : r.result;
      });
    },
    /** What each endpoint has done: calls, failures, average latency, whether it is resting. No URLs or keys. */
    stats() {
      const row = (e) => ({ name: e.name, rps: e.rps, calls: e.stats.calls, ok: e.stats.ok, errors: e.stats.errors, rateLimited: e.stats.limited,
        avgMs: e.stats.calls ? Math.round(e.stats.ms / e.stats.calls) : null, restingMs: Math.max(0, e.restUntil - Date.now()), lastError: e.stats.lastError });
      return [...list, ...(spare ? [spare] : [])].map(row);
    },
  };
}

/** A pool from a comma-separated list of URLs (optionally `url@rps`), e.g. the SOLANA_RPC_URLS environment variable. */
export function poolFromEnv(value = process.env.SOLANA_RPC_URLS || process.env.SOLANA_RPC_URL || "", options = {}) {
  const endpoints = String(value).split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = /^(.*)@(\d+(?:\.\d+)?)$/.exec(s);
    return m ? { url: m[1], rps: Number(m[2]) } : { url: s };
  });
  return createPool({ endpoints, ...options });
}

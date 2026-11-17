# solana-rpc-pool API

```js
import { createPool, poolFromEnv, RpcError, maskUrl, PUBLIC_RPC } from "solana-rpc-pool";
```

ESM only, Node 20+. TypeScript declarations ship in [`index.d.ts`](../index.d.ts).

- [`createPool(options?)`](#createpooloptions)
- [`pool.call(method, params?)`](#poolcallmethod-params)
- [`pool.batch(calls)`](#poolbatchcalls)
- [`pool.stats()`](#poolstats)
- [`poolFromEnv(value?, options?)`](#poolfromenvvalue-options)
- [`RpcError`](#rpcerror)
- [`maskUrl(url)`](#maskurlurl)
- [`PUBLIC_RPC`](#public_rpc)
- [How a call is routed](#how-a-call-is-routed)

## `createPool(options?)`

| Option | Type | Default | |
|---|---|---|---|
| `endpoints` | `Array<string \| { url, rps?, name?, weight? }>` | `[]` | Your endpoints, best first. `url` must start with `http://` or `https://`. |
| `fallback` | `string \| false` | `PUBLIC_RPC` | An extra endpoint (2 requests a second, named `"fallback"`) used only when none of yours can take a call within about a second. `false` for none. |
| `timeoutMs` | `number` | `10000` | Per HTTP request. |
| `retries` | `number` | `3` | Further attempts after the first, so up to `retries + 1` requests per call. |
| `maxWaitMs` | `number` | `15000` | If the chosen endpoint has no room for longer than this, that attempt fails. |
| `fetch` | `typeof fetch` | global `fetch` | For tests and proxies. |

Endpoint fields:

| Field | Default | |
|---|---|---|
| `url` | required | |
| `rps` | `10` | Requests per second. Calls are spaced `1000 / rps` ms apart on this endpoint. |
| `name` | the URL's host | Used in errors and `stats()`. |
| `weight` | `1` | Preference. In 1.0.0 an endpoint with a higher weight than the others is chosen for nearly every call while it has room within `maxWaitMs`, rather than in proportion; see the README's Limitations. |

Returns `{ call, batch, stats }`.

Throws a `TypeError` when an endpoint URL is not http(s), or when there are no endpoints and `fallback` is `false`.

## `pool.call(method, params?)`

Sends one JSON-RPC request (`params` defaults to `[]`) and resolves with its `result`.

Rejects with an [`RpcError`](#rpcerror):

- when the node answers with a JSON-RPC error that is not a rate limit: `message` is the node's message, `code` its code, `endpoint` the endpoint's name. Not retried.
- when every attempt failed: `message` is `every endpoint failed: <attempt 1>; <attempt 2>; …`, `attempts` lists each, `code` is `null`.

## `pool.batch(calls)`

`calls` is `[[method, params?], ...]`. All calls go in one HTTP request to one endpoint. Resolves with an array in the same order: each entry is the call's `result`, or an `RpcError` (with the node's `code`) when that call failed, or `RpcError("no answer for this call")` if the answer is missing. An empty array resolves to `[]` without a request.

Rejects with an `RpcError` when every attempt failed, or when the endpoint answers with something other than an array (`the endpoint does not take batches`, or the node's error message).

A rate-limit error inside a batch answer is returned in place; it does not make the pool try another endpoint.

## `pool.stats()`

One row per endpoint, in the order given, the fallback last:

| Field | |
|---|---|
| `name` | Endpoint name. |
| `rps` | Its rate. |
| `calls` | Requests sent. |
| `ok` | Requests that succeeded. |
| `errors` | Failed requests: network errors, timeouts, non-2xx answers, non-JSON answers, rate limits. |
| `rateLimited` | Of those, refusals: HTTP 429 or 403, or a rate-limit JSON-RPC error. |
| `avgMs` | Average latency in ms over requests that got an HTTP answer; `null` before the first request. |
| `restingMs` | How much longer it rests after a failure, `0` when available. |
| `lastError` | Message of the last failure, or `null`. |

## `poolFromEnv(value?, options?)`

Builds a pool from a comma-separated list of URLs. Each URL may end in `@<requests per second>` (a decimal is allowed): `https://rpc-a.example/?key=1@25,https://rpc-b.example@10`.

`value` defaults to `process.env.SOLANA_RPC_URLS`, then `process.env.SOLANA_RPC_URL`, then `""`. With an empty value the pool has only the fallback. `options` are passed to `createPool` (all options except `endpoints`).

`poolFromEnv()` without arguments reads `process.env`, so in a browser pass the value yourself.

## `RpcError`

`class RpcError extends Error` with `name: "RpcError"` and:

| Field | |
|---|---|
| `code` | The node's JSON-RPC error code, or `null`. |
| `endpoint` | The endpoint's name, or `null`. |
| `status` | HTTP status, or `null`. |
| `attempts` | When every endpoint failed: one message per attempt. Otherwise `[]`. |

Messages for failed attempts name endpoints only by `name`:

| When | Message |
|---|---|
| Timeout | `<name> did not answer in <timeoutMs> ms` |
| Network failure | `<name> could not be reached` |
| HTTP 429 or 403 | `<name> refused the request (<status>)` |
| Rate-limit JSON-RPC error (code 429, or a message containing "rate limit" or "too many requests") | `<name> refused the request (rate limit)` |
| Other non-2xx | `<name> answered <status>` |
| Body is not JSON | `<name> sent something that is not JSON` |
| No room within `maxWaitMs` | `<name> has no room for <n> s` |

## `maskUrl(url)`

The URL's host (`https://mainnet.helius-rpc.com/?api-key=X` → `mainnet.helius-rpc.com`), or `"endpoint"` if it cannot be parsed.

## `PUBLIC_RPC`

`"https://api.mainnet-beta.solana.com"`, the default fallback.

## How a call is routed

1. Each endpoint has a "ready" time: when its rate limit next has room, or when its rest ends, whichever is later.
2. The pool picks the endpoint ready soonest (ties go to the one with fewer calls). If that is more than a second away, or you have no endpoints, the fallback is used instead when it is ready sooner.
3. The chosen endpoint's next slot is claimed before waiting, so concurrent calls queue behind each other.
4. On a failure (network error, timeout, non-2xx, non-JSON, or a rate-limit JSON-RPC error) the endpoint rests for 1 s, 2 s, 4 s … up to 60 s for consecutive failures, or for the `Retry-After` seconds of a 429/403. The call moves to an endpoint it has not tried yet; once all have been tried, they are all eligible again.
5. A success resets the endpoint's failure count.

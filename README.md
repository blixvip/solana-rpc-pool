# solana-rpc-pool

Zero-dependency Solana JSON-RPC load balancer for Node.js. Spreads calls across multiple endpoints or API keys, enforces per-endpoint RPS caps, and fails over automatically on HTTP 429s, timeouts, and JSON-RPC rate-limit errors.

[![license: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)
![node: 20+](https://img.shields.io/badge/node-20%2B-blue)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)

## The problem

Every Solana RPC plan has a requests-per-second cap, and the free public endpoint refuses most traffic. A bot or dashboard sending everything to one URL gets `429 Too Many Requests` exactly when the market is busy. Buying a bigger plan is one fix. Spreading calls properly across the endpoints you already have is the other.

## Install

```bash
npm install github:blixvip/solana-rpc-pool
```

Node 20 or newer. No dependencies.

## Use it

```js
import { createPool } from "solana-rpc-pool";

const rpc = createPool({
  endpoints: [
    { url: "https://mainnet.helius-rpc.com/?api-key=KEY_ONE", rps: 10 },
    { url: "https://mainnet.helius-rpc.com/?api-key=KEY_TWO", rps: 10 },
    { url: "https://your-quicknode-endpoint.example", rps: 15 },
  ],
});

const slot = await rpc.call("getSlot");
const balance = await rpc.call("getBalance", ["11111111111111111111111111111111"]);

// Several calls in one HTTP request. Results come back in order.
const [epoch, height] = await rpc.batch([["getEpochInfo"], ["getBlockHeight"]]);

console.table(rpc.stats());
```

Or from an environment variable, each URL optionally followed by `@requests-per-second`:

```bash
export SOLANA_RPC_URLS="https://rpc-a.example/?key=1@25,https://rpc-b.example@10"
```

```js
import { poolFromEnv } from "solana-rpc-pool";
const rpc = poolFromEnv();
```

### Command line

```bash
npx github:blixvip/solana-rpc-pool getSlot
npx github:blixvip/solana-rpc-pool getBalance '["11111111111111111111111111111111"]'
```

## What it does

| | |
|---|---|
| **Rate limits** | Each endpoint has its own `rps`. Calls are spaced so no endpoint is sent more than it allows, even when you fire a hundred at once. |
| **Failover** | A 429, a 403, a 5xx, a timeout or a dropped connection rests that endpoint (1 s, 2 s, 4 s, up to a minute, or its `Retry-After`) and the call is tried on the next one. |
| **JSON-RPC rate limits** | Some endpoints answer HTTP 200 with a "Too many requests" error in the body. That is treated as a refusal too. |
| **Real errors stay errors** | A node's own answer such as "Invalid param" is returned to you with its code. It is not retried somewhere else. |
| **Fallback** | The public RPC is used only when every endpoint of yours is resting. Pass `fallback: false` to turn that off. |
| **No leaked keys** | Errors and `stats()` name endpoints by host. A URL with an API key in it never reaches a log. |

## API

`createPool(options)` returns `{ call, batch, stats }`.

| Option | Default | |
|---|---|---|
| `endpoints` | `[]` | URLs, or `{ url, rps, name, weight }`. `rps` defaults to 10. |
| `fallback` | the public RPC | Used when everything else is resting. `false` for none. |
| `timeoutMs` | `10000` | Per request. |
| `retries` | `3` | Further tries after the first. |
| `maxWaitMs` | `15000` | Longest a call waits for room before failing. |
| `fetch` | global `fetch` | For tests and proxies. |

- `call(method, params)` resolves with the `result`. It rejects with an `RpcError` (`.code` is the node's error code, `.attempts` lists what was tried).
- `batch([[method, params], ...])` resolves with results in the same order. A call that failed is an `RpcError` in its place.
- `stats()` returns one row per endpoint: calls, errors, rate-limit hits, average latency, and how long it is resting.

## Scope & limitations

Intentionally small: it does not track monthly provider credit budgets, weight methods by credit cost, or handle WebSockets. For reconnecting WebSocket subscriptions, see [solana-ws-keepalive](https://github.com/blixvip/solana-ws-keepalive).

Because it speaks plain JSON-RPC over `fetch`, it sits cleanly beside `@solana/web3.js` or `@solana/kit` for raw read calls (`getMultipleAccounts`, `getSignaturesForAddress`, `getTransaction`). Do not expose RPC keys in browser bundles.

## Contributing

Pull requests are welcome. The whole library is a few hundred lines and `npm test` runs offline in under a second. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Related packages

- [solana-ws-keepalive](https://github.com/blixvip/solana-ws-keepalive) — reconnecting Solana WebSocket subscriptions
- [solana-rpc-bench](https://github.com/blixvip/solana-rpc-bench) — benchmark RPC latency, slot lag, and WebSocket startup
- [solana-tx-parse](https://github.com/blixvip/solana-tx-parse) — parse transactions, fees, errors, and balance changes
- [solana-token-meta](https://github.com/blixvip/solana-token-meta) — SPL + Token-2022 metadata and risk flags
- [solana-readonly-mcp](https://github.com/blixvip/solana-readonly-mcp) — read-only Solana MCP server for AI agents

Extracted from [Blix](https://blixvip.com/trade/).

## License

MIT

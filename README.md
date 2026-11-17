# solana-rpc-pool

**A Solana RPC load balancer for Node.js.** Give it several RPC endpoints or API keys and it spreads your calls across them, stays under each one's rate limit, and fails over when one answers 429 or stops answering. Zero dependencies.

![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)
![node: 20+](https://img.shields.io/badge/node-20%2B-blue)
[![license: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/grokbot)

<a href="https://blixvip.com"><img src="assets/blix-hero.jpg" width="100%" alt="BLIX: AI-powered Solana memecoin terminal. Trade memes first."></a>

**[Start trading at blixvip.com →](https://blixvip.com)** &nbsp;·&nbsp; [Public API](https://blixvip.com/api) &nbsp;·&nbsp; [MCP server](https://blixvip.com/mcp) &nbsp;·&nbsp; [Discord](https://discord.gg/grokbot)

Built by the team behind **[Blix](https://blixvip.com)**, the 0% fee Solana memecoin terminal. Blix reads thousands of coins a minute off the chain; this is a small, open version of the part that keeps those reads from hitting a rate limit.

## The problem

Every Solana RPC plan has a requests-per-second cap, and the free public endpoint refuses most traffic. A bot or a dashboard that sends everything to one URL gets `429 Too Many Requests` exactly when the market is busy. Buying a bigger plan is one fix. Using the keys you already have properly is the other.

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

Or from an environment variable, each URL optionally followed by `@requests-per-second` (`SOLANA_RPC_URL` is read when `SOLANA_RPC_URLS` is not set):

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

## Examples

Runnable scripts in [`examples/`](examples). The live ones use `SOLANA_RPC_URLS` (or `SOLANA_RPC_URL`) when set, otherwise the public RPC.

| Script | Needs | What it shows |
|---|---|---|
| [`failover.js`](examples/failover.js) | nothing | A fake provider answering 429: it is rested for its `Retry-After` and the calls go to the backup |
| [`basic.js`](examples/basic.js) | public RPC | `getSlot`, `getBalance` and `getVersion` through `poolFromEnv()`, then `stats()` |
| [`batch.js`](examples/batch.js) | public RPC | Several calls in one HTTP request with `batch()` |

```bash
node examples/failover.js
node examples/basic.js
```

## What it does

| | |
|---|---|
| **Rate limits** | Each endpoint has its own `rps`. Calls are spaced so no endpoint is sent more than it allows, even when you fire a hundred at once. |
| **Failover** | A 429, a 403, any other non-2xx answer, a body that is not JSON, a timeout or a dropped connection rests that endpoint (1 s, 2 s, 4 s, up to a minute, or its `Retry-After`) and the call is tried on the next one. |
| **JSON-RPC rate limits** | Some endpoints answer HTTP 200 with a "Too many requests" error in the body. For a single call that is treated as a refusal too. |
| **Real errors stay errors** | A node's own answer such as "Invalid param" is returned to you with its code. It is not retried somewhere else. |
| **Fallback** | The public RPC is used only when none of your endpoints can take a call within about a second, because they are resting or their rate limit is already booked. Pass `fallback: false` to turn that off. |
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
- `poolFromEnv(value?, options?)` builds a pool from `url@rps,url@rps`; `maskUrl(url)` returns just the host; `RpcError` and `PUBLIC_RPC` are exported too.

Every option, field, error message and the routing rules are in [docs/API.md](docs/API.md). TypeScript declarations ship in [`index.d.ts`](index.d.ts).

## Limitations

- `weight` does not split traffic in proportion in 1.0.0: an endpoint with a higher weight than the others gets nearly every call while it has room. Measured with two endpoints at `rps: 10` and 20 calls at once: weight 1 and 1 split 10/10 in about 0.9 s; weight 1 and 2 split 1/19 and took about 1.8 s. Leave `weight` unset until this is fixed.
- A rate-limit error inside a `batch()` answer is returned in place; the batch is not retried on another endpoint.
- Rate limits are counted per pool, in one process. Two processes sharing a key each think they have the whole `rps`.
- Endpoints are named by host. If your provider puts the key in the host name itself, set `name` for that endpoint.
- No per-method limits and no credit budgets: a heavy `getProgramAccounts` counts as one request like `getSlot`.
- `poolFromEnv()` without a value reads `process.env`; in a browser pass the value yourself.

## What this is not

This is the simple version. It does not track monthly credit budgets, weigh methods by cost, keep per-method lanes, or stream over WebSockets. [Blix](https://blixvip.com) does all of that behind its live terminal; if you want the result rather than the plumbing, use Blix. For streaming, see [solana-ws-keepalive](https://github.com/blixvip/solana-ws-keepalive).

## FAQ

**How do I avoid 429 errors from a Solana RPC?** Stay under the plan's requests-per-second, and have somewhere else to send a call when one endpoint refuses. That is all this library does.

**Can I use several Helius (or QuickNode, Alchemy, Triton) API keys at once?** Yes. Add each as its own endpoint with its own `rps`. Check your provider's terms for what they allow per account.

**Does it work with `@solana/web3.js`?** It speaks plain JSON-RPC, so it sits beside it. Use this for raw reads (`getMultipleAccounts`, `getSignaturesForAddress`, `getTransaction`), which is where rate limits bite.

**Does it work in the browser?** `createPool` only needs `fetch` and `AbortSignal.timeout`, so yes (`poolFromEnv()` with no argument needs `process.env`), but do not ship API keys to a browser.

## Contributing

Pull requests are welcome, and this is a good first open source project: the whole library is a few hundred lines, there is nothing to install, and `npm test` runs in a second.

[![good first issues](https://img.shields.io/github/issues/blixvip/solana-rpc-pool/good%20first%20issue?label=good%20first%20issues&color=7057ff)](https://github.com/blixvip/solana-rpc-pool/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22)
[![help wanted](https://img.shields.io/github/issues/blixvip/solana-rpc-pool/help%20wanted?label=help%20wanted&color=008672)](https://github.com/blixvip/solana-rpc-pool/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22)
[![Discord](https://img.shields.io/badge/Discord-ask%20before%20you%20build-5865F2?logo=discord&logoColor=white)](https://discord.gg/grokbot)

1. Pick a [good first issue](https://github.com/blixvip/solana-rpc-pool/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) and comment that you are taking it.
2. `git clone`, change the code, add a test, `npm test`.
3. Open a pull request. Contributors are credited in the release notes.

See [CONTRIBUTING.md](CONTRIBUTING.md). Questions go in the [Discord](https://discord.gg/grokbot).

<a href="https://github.com/blixvip/solana-rpc-pool/graphs/contributors"><img src="https://contrib.rocks/image?repo=blixvip/solana-rpc-pool" alt="Contributors to solana-rpc-pool"></a>

## Related projects

| | |
|---|---|
| [pump-curve](https://github.com/blixvip/pump-curve) | Read a pump.fun bonding curve: price, market cap, progress, migration |
| [pump-stream](https://github.com/blixvip/pump-stream) | Every pump.fun launch and trade, live over one WebSocket |
| [sol-holders](https://github.com/blixvip/sol-holders) | Top holders of any Solana token, with pools and curves left out |
| [solana-swap-parser](https://github.com/blixvip/solana-swap-parser) | What a Solana transaction traded: wallet, sold, bought, price, DEX |
| [solana-ws-keepalive](https://github.com/blixvip/solana-ws-keepalive) | Solana WebSocket subscriptions that reconnect on their own |
<!-- related:new -->

## More from Blix

**[Blix](https://blixvip.com)** is a Solana memecoin terminal with 0% fees on every trade: every pump.fun launch live, AI coin ratings, narratives, wallet and X tracking, and one-click trading.

- Website: **https://blixvip.com**
- This project's page: https://blixvip.github.io/solana-rpc-pool/
- Public API: https://blixvip.com/api &nbsp;·&nbsp; MCP server for AI agents: https://blixvip.com/mcp
- More open source from the same team: https://github.com/blixvip
- Questions, ideas, or help with this library: **[discord.gg/grokbot](https://discord.gg/grokbot)**

## License

MIT

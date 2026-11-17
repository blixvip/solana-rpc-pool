# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `index.d.ts` TypeScript declarations for the public API, `RpcError` and the `stats()` rows (`"types"` in package.json).
- `docs/API.md`: every export, option, `stats()` field, error message and the routing rules.
- `examples/`: `failover.js` (no network), `basic.js` and `batch.js` (public RPC).
- `CHANGELOG.md`, `SECURITY.md` and a CI workflow running `npm test` on Node 20, 22 and 24.

### Changed

- README: Examples and Limitations sections. The Fallback row now says the fallback is also used when your endpoints are busy (not only resting), the Failover row lists every non-2xx answer and non-JSON bodies, the JSON-RPC rate-limit row is limited to single calls, and the `weight` caveat is documented. All of these describe the 1.0.0 code as it is.

## [1.0.0] - 2026-11-17

### Added

- `createPool(options)`: spreads JSON-RPC calls over several endpoints, each with its own `rps`, spacing calls so none is sent more than it allows.
- Failover with per-endpoint rest (1 s doubling to 60 s, or `Retry-After`) on HTTP 429/403, other non-2xx answers, timeouts, network errors, non-JSON bodies and rate-limit JSON-RPC errors; node errors such as "Invalid param" are returned, not retried.
- `fallback` endpoint (the public RPC by default) for when your endpoints cannot take a call soon.
- `call(method, params)`, `batch([[method, params], ...])` with per-call errors in place, and `stats()` per endpoint.
- `RpcError` with `code`, `endpoint`, `status` and `attempts`; endpoints are named by host so API keys never appear in errors or stats.
- `poolFromEnv()` reading `SOLANA_RPC_URLS` (`url@rps,...`) or `SOLANA_RPC_URL`; `maskUrl()`; `PUBLIC_RPC`.
- Options `timeoutMs`, `retries`, `maxWaitMs`, `fetch`.
- CLI `solana-rpc-pool <method> [json params]`.
- Zero runtime dependencies; Node 20+.

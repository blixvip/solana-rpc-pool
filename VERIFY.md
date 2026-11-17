# Verification — solana-rpc-pool (oss-standards, 2026-11-17)

Run on Windows 11, Node v24.15.0. Live checks used only the public RPC `https://api.mainnet-beta.solana.com`, sequential calls at 2 requests a second or less.

## Tests

```
$ npm test
ℹ tests 9
ℹ pass 9
ℹ fail 0
```

All offline (fake fetch).

## Type declarations

```
$ npx -y -p typescript@5.6.3 tsc --noEmit --strict index.d.ts
(exit 0)
```

A consumer file importing `solana-rpc-pool` with the README's `createPool` / `call` / `batch` / `stats` / `poolFromEnv` usage type-checks under `--strict` with `moduleResolution` `nodenext`, `bundler` and `node10`.

## Examples

```
$ node examples/failover.js         # offline
getSlot -> 300000000
getSlot -> 300000001
getSlot -> 300000002
getSlot -> 300000003
primary.example: calls 1, errors 1, rateLimited 1, restingMs 1390, lastError 'primary.example refused the request (429)'
backup.example:  calls 4, ok 4

$ node examples/basic.js            # live, no env: fallback only
slot 470682395 · wrapped-SOL mint balance 1926.433017312 SOL · node 4.4.0
fallback: rps 2, calls 3, ok 3, avgMs 181

$ node examples/batch.js            # live
0 {"absoluteSlot":470683039,"blockHeight":448697829,"epoch":1089,…}
1 448697829
2 {"context":{"apiVersion":"4.4.0","slot":470683039},"value":1}
```

## README snippet (live)

The "Use it" block with the three placeholder endpoints replaced by one `{ url: PUBLIC_RPC, rps: 2 }` and `fallback: false`: `getSlot` → 470683818, `getBalance` of the system program → `{ value: 1 }`, `batch([["getEpochInfo"], ["getBlockHeight"]])` → epoch 1089, height 448698609; `stats()` showed the host only. `poolFromEnv()` with `SOLANA_RPC_URLS="https://api.mainnet-beta.solana.com@2"` parsed to `[['api.mainnet-beta.solana.com', 2], ['fallback', 2]]` and answered `getSlot`.

## CLI (live)

```
$ node bin/cli.js getSlot
470683835
$ node bin/cli.js getBalance '["11111111111111111111111111111111"]'
{ "context": { "apiVersion": "4.4.0", "slot": 470683843 }, "value": 1 }
```

## Behaviour measured offline (fake fetch) to check README claims

- Fallback: one endpoint at `rps: 2`, 8 concurrent calls, fallback set → 4 went to the endpoint, 4 to the fallback, no errors. So the fallback is also used when your endpoints are merely busy. README corrected (it said "only when every endpoint of yours is resting").
- `weight`: two endpoints at `rps: 10`, 20 concurrent calls. Weights 1/1 → 10/10 calls, ~0.9 s. Weights 1/2 → 1/19 calls, ~1.8 s. The comparator divides an absolute timestamp by the weight. Documented in README Limitations and docs/API.md; code unchanged.

## Live facts noted

- The public RPC accepts batches, but answered HTTP 429 (with a 429 error per entry) to a batch containing `getBalance("not-an-address")`, every time it was tried (twice through the pool, once with curl). Without the invalid address the same batch succeeds. `examples/batch.js` therefore uses only valid calls.

## Not verified

- Several real keyed endpoints, real 429s and `Retry-After` from a provider (covered offline only).
- Browser use.
- CI workflow (runs on GitHub after push).

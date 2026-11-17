// Several calls in one HTTP request, results in the same order. A call that fails comes back as an RpcError in its
// place and the others still answer. (The public RPC answers 429 to a whole batch that contains an invalid address.)
//   node examples/batch.js
// Uses SOLANA_RPC_URLS / SOLANA_RPC_URL when set, otherwise the public Solana RPC.
import { poolFromEnv, RpcError } from "../src/index.js";

const rpc = poolFromEnv();

try {
  const results = await rpc.batch([
    ["getEpochInfo"],
    ["getBlockHeight"],
    ["getBalance", ["11111111111111111111111111111111"]],
  ]);
  for (const [i, r] of results.entries()) {
    console.log(i, r instanceof RpcError ? `error ${r.code}: ${r.message}` : JSON.stringify(r));
  }
} catch (e) {
  console.error(`${e.name}: ${e.message}`);
  process.exitCode = 1;
}

// A few calls through a pool, then what each endpoint did.
//   node examples/basic.js
//   SOLANA_RPC_URLS="https://rpc-a.example/?api-key=KEY@25,https://rpc-b.example@10" node examples/basic.js
// Without SOLANA_RPC_URLS (or SOLANA_RPC_URL) it uses the public Solana RPC, which is enough for these calls.
import { poolFromEnv } from "../src/index.js";

const rpc = poolFromEnv(undefined, { timeoutMs: 8000 });

try {
  const slot = await rpc.call("getSlot");
  const { value: lamports } = await rpc.call("getBalance", ["So11111111111111111111111111111111111111112"]);
  const version = await rpc.call("getVersion");
  console.log(`slot ${slot} · wrapped-SOL mint balance ${lamports / 1e9} SOL · node ${version["solana-core"]}`);
} catch (e) {
  console.error(`${e.name}: ${e.message}${e.code != null ? ` (code ${e.code})` : ""}`);
  process.exitCode = 1;
}
// Endpoints are named by host: no URL or API key in here.
console.table(rpc.stats());

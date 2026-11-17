#!/usr/bin/env node
// solana-rpc-pool <method> [json params]     e.g.  solana-rpc-pool getSlot
//                                                  solana-rpc-pool getBalance '["11111111111111111111111111111111"]'
import { poolFromEnv, RpcError } from "../src/index.js";

const [method, raw] = process.argv.slice(2);
if (!method || method === "-h" || method === "--help") {
  console.log(`solana-rpc-pool: one Solana JSON-RPC call through a pool of endpoints

  solana-rpc-pool <method> [params as JSON]

  SOLANA_RPC_URLS   comma-separated endpoints, each optionally followed by @requests-per-second
                    e.g. https://rpc-a.example/?key=1@25,https://rpc-b.example@10
                    Without it, the public RPC is used (slow and heavily rate limited).

  Examples
    solana-rpc-pool getSlot
    solana-rpc-pool getBalance '["11111111111111111111111111111111"]'

  Made by Blix, the Solana memecoin terminal: https://blixvip.com   Discord: https://discord.gg/grokbot`);
  process.exit(method ? 0 : 1);
}
let params = [];
if (raw) { try { params = JSON.parse(raw); } catch { console.error("params must be JSON, e.g. '[\"<address>\"]'"); process.exit(1); } }
const pool = poolFromEnv();
try {
  const result = await pool.call(method, params);
  console.log(JSON.stringify(result, null, 2));
  if (process.env.SOLANA_RPC_POOL_STATS) console.error(JSON.stringify(pool.stats()));
} catch (e) {
  console.error(e instanceof RpcError ? `${e.message}${e.code != null ? ` (code ${e.code})` : ""}` : String(e?.message || e));
  process.exit(1);
}

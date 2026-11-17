# Security policy

## Supported versions

The latest release on `main` receives security fixes.

## Reporting a vulnerability

Please do **not** open a public issue. Message a maintainer privately in the [Discord](https://discord.gg/grokbot) (ask a moderator to open a private thread) with what you found, how to reproduce it and the impact you expect. You will get a reply within 7 days, and credit in the release notes once a fix ships, unless you prefer to stay anonymous.

## Scope and safety model

solana-rpc-pool is a read-only developer tool. It never asks for a private key or seed phrase and never signs or sends a transaction. If anything that claims to be this project asks for a key, it is not this project.

Things worth reporting:

- A way to make the library send requests to a host the user did not configure.
- Leaking an RPC URL or API key (for example into logs, errors or output) when the user did not ask for it.
- An endpoint URL or API key appearing in an error, `stats()` row or log line (the pool is designed to show hosts only).
- Unbounded memory or CPU use caused by crafted on-chain data or RPC responses.
- Supply-chain issues in the published package.

## Handling your RPC key

RPC URLs often contain an API key. Keep them in environment variables, not in code. solana-rpc-pool's own error messages do not include the RPC URL, but an error message passed through from the RPC node is shown as the node wrote it, so treat your terminal output as sensitive when you share it.

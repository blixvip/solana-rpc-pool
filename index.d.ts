// Type declarations for solana-rpc-pool. Hand-written; they describe src/index.js.

/** The public Solana mainnet RPC, the default `fallback`. */
export declare const PUBLIC_RPC: "https://api.mainnet-beta.solana.com";

/** An endpoint's host, with path, query and credentials removed; `"endpoint"` if the URL cannot be parsed. */
export declare function maskUrl(url: string): string;

export interface RpcErrorDetails {
  code?: number | null;
  endpoint?: string | null;
  status?: number | null;
  attempts?: string[];
}

export declare class RpcError extends Error {
  constructor(message: string, details?: RpcErrorDetails);
  name: "RpcError";
  /** The node's JSON-RPC error code, when the node answered with an error; otherwise `null`. */
  code: number | null;
  /** Name of the endpoint that answered (its host unless you set `name`); `null` when every endpoint failed. */
  endpoint: string | null;
  /** HTTP status, when the error came from one; otherwise `null`. */
  status: number | null;
  /** When every endpoint failed: one message per attempt. Otherwise empty. */
  attempts: string[];
}

export interface EndpointSpec {
  /** `http://` or `https://` URL. */
  url: string;
  /** Requests per second this endpoint may be sent. Default 10. */
  rps?: number;
  /** Name used in errors and `stats()`. Default: the URL's host. */
  name?: string;
  /** Preference weight, default 1. See the Limitations section of the README before using it. */
  weight?: number;
}

export interface PoolOptions {
  /** RPC endpoints, best first. A string is shorthand for `{ url }`. */
  endpoints?: Array<string | EndpointSpec>;
  /** An endpoint used only when none of yours can take a call within about a second (sent at most 2 requests a second). Default `PUBLIC_RPC`; `false` for none. */
  fallback?: string | false;
  /** Per HTTP request. Default 10000. */
  timeoutMs?: number;
  /** Further tries after the first. Default 3. */
  retries?: number;
  /** Longest a call may wait for an endpoint to have room before that attempt fails. Default 15000. */
  maxWaitMs?: number;
  /** A fetch to use instead of the global one (tests, proxies). */
  fetch?: typeof globalThis.fetch;
}

export interface EndpointStats {
  /** The endpoint's name (`"fallback"` for the fallback). Never a full URL unless you named it so. */
  name: string;
  rps: number;
  /** Requests sent. */
  calls: number;
  /** Requests that succeeded. */
  ok: number;
  /** Failures: network errors, timeouts, non-2xx answers, bad JSON, rate limits. */
  errors: number;
  /** Refusals with HTTP 429 or 403, or a rate-limit JSON-RPC error. */
  rateLimited: number;
  /** Average latency of requests that got an HTTP answer, in ms; `null` before the first call. */
  avgMs: number | null;
  /** How much longer this endpoint rests, in ms (0 when available). */
  restingMs: number;
  /** Message of the last failure, or `null`. */
  lastError: string | null;
}

/** One batch entry: `[method]` or `[method, params]`. */
export type BatchCall = [method: string, params?: unknown[] | Record<string, unknown>];

export interface Pool {
  /** One JSON-RPC call. Resolves with the `result`; rejects with an `RpcError`. */
  call<T = any>(method: string, params?: unknown[] | Record<string, unknown>): Promise<T>;
  /**
   * Several calls in one HTTP request. Resolves with results in the same order; a call that failed is an `RpcError`
   * in its place. Rejects with an `RpcError` when the whole request fails or the endpoint does not take batches.
   */
  batch<T = any>(calls: BatchCall[]): Promise<Array<T | RpcError>>;
  /** One row per endpoint, the fallback last. No URLs or keys. */
  stats(): EndpointStats[];
}

/** Create a pool. Throws a `TypeError` for an endpoint URL that is not http(s), or when there is no endpoint and no fallback. */
export declare function createPool(options?: PoolOptions): Pool;

/**
 * A pool from a comma-separated list of URLs, each optionally followed by `@requests-per-second`.
 * Default value: `process.env.SOLANA_RPC_URLS`, else `process.env.SOLANA_RPC_URL`, else empty (only the fallback).
 */
export declare function poolFromEnv(value?: string, options?: Omit<PoolOptions, "endpoints">): Pool;

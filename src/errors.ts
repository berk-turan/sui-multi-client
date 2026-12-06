import { SuiClientError, TransactionError } from "@mysten/sui/client";

import type { Transport } from "./types.js";

/**
 * gRPC status codes that describe the endpoint rather than the request: the same request may
 * succeed on another transport. `OUT_OF_RANGE` is what a pruned fullnode returns for history it no
 * longer keeps, which an archival GraphQL service can still serve.
 */
const FALLBACK_GRPC_CODES = new Set([
  "UNAVAILABLE",
  "DEADLINE_EXCEEDED",
  "RESOURCE_EXHAUSTED",
  "INTERNAL",
  "UNKNOWN",
  "UNIMPLEMENTED",
  "OUT_OF_RANGE",
  "CANCELLED",
  "UNAUTHENTICATED",
  "PERMISSION_DENIED",
]);

/** What `shouldFallback` is told about a failed call. */
export interface FallbackContext {
  /** The routed Core API method, such as `getTransaction`. */
  method: string;
  /** The transport whose call failed. */
  transport: Transport;
  /** Whether to also fall back when the failed transport answered "not found". */
  fallbackOnNotFound: boolean;
}

/**
 * The default `shouldFallback`. Falls back when the transport failed (network errors, rate
 * limits, server errors, pruned history), and on "not found" answers when `fallbackOnNotFound` is
 * set, because one transport may not have indexed or may have pruned what the other still has.
 * Never falls back on errors about the request itself, such as an invalid argument or a failed
 * simulation, since the other transport would give the same answer.
 */
export function isFallbackError(error: unknown, context: FallbackContext): boolean {
  if (isNotFound(error)) return context.fallbackOnNotFound;
  return isTransportFailure(error, 0);
}

/** How many `cause` links to follow; SDK wrappers nest one or two deep. */
const MAX_CAUSE_DEPTH = 4;

function isTransportFailure(error: unknown, depth: number): boolean {
  if (!(error instanceof Error)) return false;
  if (error instanceof AttemptTimeoutError) return true;

  // SuiGraphQLRequestError sets `reason` when repeating the request may succeed.
  if (error instanceof SuiClientError && "reason" in error) {
    const reason = (error as { reason?: unknown }).reason;
    return reason === "Unavailable" || reason === "RateLimited" || reason === "ServerError";
  }

  // gRPC failures are protobuf-ts RpcErrors, recognised by shape so this package needs no
  // direct dependency on @protobuf-ts/runtime-rpc.
  const code: unknown = (error as { code?: unknown }).code;
  if (error.name === "RpcError" && typeof code === "string") return FALLBACK_GRPC_CODES.has(code);

  // A fetch that failed before any response, as thrown by undici and browsers.
  if (error.name === "TypeError" && /fetch/i.test(error.message)) return true;

  // The SDK wraps some transport failures in its own errors: the gRPC transaction resolver throws
  // a SimulationError whose `cause` is the RpcError. Judge those by what they wrap. A real
  // simulation failure carries no cause, and a wrapped request error is still not eligible.
  return error instanceof SuiClientError && depth < MAX_CAUSE_DEPTH && isTransportFailure(error.cause, depth + 1);
}

/** Whether `error` is the SDK's "transaction not found" answer. */
export function isNotFound(error: unknown): boolean {
  return error instanceof TransactionError && error.reason === "notFound";
}

/** One failed attempt inside an {@link AllTransportsFailedError}. */
export interface TransportFailure {
  transport: Transport;
  error: unknown;
}

/**
 * Thrown when every transport a call was allowed to use failed with a fallback-eligible error.
 * `failures` lists each attempt in order; `cause` is the last one's error.
 */
export class AllTransportsFailedError extends SuiClientError {
  readonly method: string;
  readonly failures: readonly TransportFailure[];

  constructor(method: string, failures: readonly TransportFailure[]) {
    const summary = failures
      .map(({ transport, error }) => `${transport}: ${error instanceof Error ? error.message : String(error)}`)
      .join("; ");
    super(`${method} failed on every transport (${summary})`, { cause: failures.at(-1)?.error });
    this.name = "AllTransportsFailedError";
    this.method = method;
    this.failures = failures;
  }
}

/**
 * The error an attempt fails with when it takes longer than `attemptTimeout`. The default policy
 * falls back on it; it appears in `onFallback` events and in `AllTransportsFailedError.failures`.
 */
export class AttemptTimeoutError extends SuiClientError {
  readonly method: string;
  readonly transport: Transport;
  /** The timeout that elapsed, in milliseconds. */
  readonly timeout: number;

  constructor(method: string, transport: Transport, timeout: number) {
    super(`${method} on ${transport} timed out after ${timeout} ms`);
    this.name = "AttemptTimeoutError";
    this.method = method;
    this.transport = transport;
    this.timeout = timeout;
  }
}

/** Thrown when one request carries cursors from different transports. */
export class MixedCursorError extends SuiClientError {
  constructor(method: string) {
    super(`${method} was given cursors from different transports; a page sequence must stay on one transport`);
    this.name = "MixedCursorError";
  }
}

import type { SuiClientTypes } from "@mysten/sui/client";
import type { SuiGraphQLClient } from "@mysten/sui/graphql";
import type { SuiGrpcClient } from "@mysten/sui/grpc";

import type { FallbackContext } from "./errors.js";

/** A transport the client can send a call over. */
export type Transport = "grpc" | "graphql";

/** The values of {@link TransportPreference}. */
export const TRANSPORT_PREFERENCES = ["grpc-first", "graphql-first", "grpc-only", "graphql-only"] as const;

/**
 * How a call picks its transport. `*-first` tries that transport and falls back to the other on a
 * fallback-eligible error; `*-only` never falls back.
 */
export type TransportPreference = (typeof TRANSPORT_PREFERENCES)[number];

/** The Core API methods the client routes, plus `streams` for the ledger streams. */
export const ROUTED_METHODS = [
  "getObjects",
  "listOwnedObjects",
  "listCoins",
  "getBalance",
  "listBalances",
  "getCoinMetadata",
  "getTransaction",
  "executeTransaction",
  "simulateTransaction",
  "getReferenceGasPrice",
  "getCurrentSystemState",
  "getProtocolConfig",
  "getChainIdentifier",
  "listDynamicFields",
  "listTransactions",
  "listEvents",
  "listCheckpoints",
  "getMoveFunction",
  "verifySignature",
  "defaultNameServiceName",
  "resolveNameServiceAddress",
  "resolveTransactionPlugin",
  "streams",
] as const;

/** A method `methods` can set a preference for. */
export type RoutedMethod = (typeof ROUTED_METHODS)[number];

/** Reported to `onFallback` each time a call moves to the other transport. */
export interface FallbackEvent {
  method: RoutedMethod;
  from: Transport;
  to: Transport;
  error: unknown;
}

/** Reported to `onHealthChange` when a transport becomes unhealthy and when it recovers. */
export interface HealthChangeEvent {
  transport: Transport;
  healthy: boolean;
  /** The failure that made the transport unhealthy; absent when it recovers. */
  error?: unknown;
}

/** A transport's health, as `SuiMultiClient.health()` reports it. */
export interface TransportHealth {
  /** False once `failureThreshold` calls in a row failed, until a call succeeds again. */
  healthy: boolean;
  /** Transport failures since the last success. */
  consecutiveFailures: number;
  /**
   * When an unhealthy transport is tried first again, in milliseconds since the Unix epoch;
   * `null` while it is healthy.
   */
  retryAt: number | null;
}

/** When a transport counts as unhealthy, and for how long it is tried last. */
export interface CircuitBreakerOptions {
  /** Transport failures in a row that make a transport unhealthy. Defaults to 3. */
  failureThreshold?: number;
  /** How long an unhealthy transport is tried last, in milliseconds. Defaults to 30 000. */
  cooldown?: number;
}

export interface SuiMultiClientOptions {
  /** The network both transports serve. Known networks get default endpoints. */
  network: SuiClientTypes.Network;
  /**
   * The gRPC side: a ready `SuiGrpcClient`, or its `baseUrl`. Defaults to the public fullnode of
   * `network` for mainnet, testnet, devnet and localnet.
   */
  grpc?: SuiGrpcClient | { baseUrl: string };
  /**
   * The GraphQL side: a ready `SuiGraphQLClient`, or its `url`. Defaults to the public GraphQL
   * service of `network` for mainnet, testnet, devnet and localnet.
   */
  graphql?: SuiGraphQLClient | { url: string };
  /** The preference for every method without its own entry in `methods`. Defaults to `grpc-first`. */
  preference?: TransportPreference;
  /** Per-method preferences, overriding `preference`. */
  methods?: Partial<Record<RoutedMethod, TransportPreference>>;
  /**
   * Whether a "not found" answer from one transport is retried on the other. A pruned fullnode
   * answers "not found" for old transactions, and a lagging indexer for new ones. Defaults to
   * `true`; it costs one extra request whenever the answer really is "not found".
   */
  fallbackOnNotFound?: boolean;
  /**
   * How long one attempt on one transport may take, in milliseconds, before it is abandoned and
   * the call moves on as if the transport had failed. Defaults to 30 000; `false` turns it off.
   * Transaction resolution (`Transaction.build`) is never timed out, because an abandoned
   * resolver could still change the transaction.
   */
  attemptTimeout?: number | false;
  /**
   * Tries a transport last for a while after it failed several calls in a row, so calls stop
   * paying for its failures. Defaults to 3 failures and a 30-second cooldown; `false` turns it off.
   * `*-only` preferences and pinned cursors are not affected.
   */
  circuitBreaker?: CircuitBreakerOptions | false;
  /** Called when a transport becomes unhealthy and when it recovers. Errors it throws are ignored. */
  onHealthChange?: (event: HealthChangeEvent) => unknown;
  /** Decides whether an error moves the call to the other transport. Defaults to `isFallbackError`. */
  shouldFallback?: (error: unknown, context: FallbackContext) => boolean;
  /**
   * Called each time a call falls back, for logging and metrics. It may be async; what it throws
   * or rejects with is ignored and never changes the result of the call.
   */
  onFallback?: (event: FallbackEvent) => unknown;
  /** Move Registry options, as on `SuiGrpcClient`. */
  mvr?: SuiClientTypes.MvrOptions;
  /** Move calls transactions built with this client may not make, as on `SuiGrpcClient`. */
  restrictedMoveCalls?: readonly string[];
}

import { BaseClient, type SuiClientTypes } from "@mysten/sui/client";
import { SuiGraphQLClient, isSuiGraphQLClient } from "@mysten/sui/graphql";
import { SuiGrpcClient, isSuiGrpcClient } from "@mysten/sui/grpc";
import type { TransactionPlugin } from "@mysten/sui/transactions";

import { MultiCoreClient } from "./core.js";
import { GRAPHQL_ENDPOINTS, GRPC_ENDPOINTS, isKnownNetwork } from "./endpoints.js";
import { isFallbackError } from "./errors.js";
import { HealthTracker } from "./health.js";
import {
  ROUTED_METHODS,
  TRANSPORT_PREFERENCES,
  type RoutedMethod,
  type SuiMultiClientOptions,
  type Transport,
  type TransportHealth,
} from "./types.js";

const DEFAULT_ATTEMPT_TIMEOUT = 30_000;
const DEFAULT_FAILURE_THRESHOLD = 3;
const DEFAULT_COOLDOWN = 30_000;
/** The longest delay `setTimeout` supports; a longer one fires at once. */
const MAX_TIMEOUT = 2 ** 31 - 1;

/** Rejects preferences and method names TypeScript would catch, for JavaScript callers. */
function validatePreferences({ preference, methods }: SuiMultiClientOptions): void {
  const check = (value: unknown, where: string) => {
    if (value !== undefined && !(TRANSPORT_PREFERENCES as readonly unknown[]).includes(value)) {
      throw new TypeError(
        `SuiMultiClient: ${where} is ${JSON.stringify(value)}; expected one of ${TRANSPORT_PREFERENCES.join(", ")}`,
      );
    }
  };
  check(preference, "preference");
  for (const [method, value] of Object.entries(methods ?? {})) {
    if (!(ROUTED_METHODS as readonly string[]).includes(method)) {
      throw new TypeError(`SuiMultiClient: methods.${method} is not a routed method; expected one of ${ROUTED_METHODS.join(", ")}`);
    }
    check(value, `methods.${method}`);
  }
}

/** Rejects timeouts and circuit breaker settings that would misbehave rather than fail. */
function validateLimits({ attemptTimeout, circuitBreaker }: SuiMultiClientOptions): void {
  const isDelay = (value: unknown) => typeof value === "number" && value > 0 && value <= MAX_TIMEOUT;
  if (attemptTimeout !== undefined && attemptTimeout !== false && !isDelay(attemptTimeout)) {
    throw new TypeError(
      `SuiMultiClient: attemptTimeout is ${String(attemptTimeout)}; expected false or milliseconds from 1 to ${MAX_TIMEOUT}`,
    );
  }
  if (circuitBreaker === undefined || circuitBreaker === false) return;

  const { failureThreshold, cooldown } = circuitBreaker;
  if (failureThreshold !== undefined && !(Number.isInteger(failureThreshold) && failureThreshold >= 1)) {
    throw new TypeError(
      `SuiMultiClient: circuitBreaker.failureThreshold is ${String(failureThreshold)}; expected a whole number of at least 1`,
    );
  }
  if (cooldown !== undefined && !isDelay(cooldown)) {
    throw new TypeError(
      `SuiMultiClient: circuitBreaker.cooldown is ${String(cooldown)}; expected milliseconds from 1 to ${MAX_TIMEOUT}`,
    );
  }
}

function healthTracker({ circuitBreaker, onHealthChange }: SuiMultiClientOptions): HealthTracker {
  const { failureThreshold = DEFAULT_FAILURE_THRESHOLD, cooldown = DEFAULT_COOLDOWN } = circuitBreaker || {};
  return new HealthTracker({
    // Turned off, the tracker still counts failures for health() but never makes a transport unhealthy.
    failureThreshold: circuitBreaker === false ? Infinity : failureThreshold,
    cooldown,
    onChange: onHealthChange,
  });
}

function grpcClient(options: SuiMultiClientOptions): SuiGrpcClient {
  const { network, grpc, mvr, restrictedMoveCalls } = options;
  if (isSuiGrpcClient(grpc)) return grpc;

  const baseUrl = grpc?.baseUrl ?? (isKnownNetwork(network) ? GRPC_ENDPOINTS[network] : undefined);
  if (baseUrl === undefined) {
    throw new TypeError(`SuiMultiClient: network "${network}" has no default gRPC endpoint; pass grpc.baseUrl`);
  }
  return new SuiGrpcClient({ network, baseUrl, mvr, restrictedMoveCalls });
}

function graphqlClient(options: SuiMultiClientOptions): SuiGraphQLClient {
  const { network, graphql, mvr, restrictedMoveCalls } = options;
  if (isSuiGraphQLClient(graphql)) return graphql;

  const url = graphql?.url ?? (isKnownNetwork(network) ? GRAPHQL_ENDPOINTS[network] : undefined);
  if (url === undefined) {
    throw new TypeError(`SuiMultiClient: network "${network}" has no default GraphQL endpoint; pass graphql.url`);
  }
  return new SuiGraphQLClient({ network, url, mvr, restrictedMoveCalls });
}

/**
 * A Sui client that sends each call over gRPC or GraphQL and falls back to the other transport
 * when the first one fails. It is a regular `@mysten/sui` client: pass it wherever a client with
 * the Core API is expected, such as `Transaction.build`, dapp-kit or SDK extensions.
 */
export class SuiMultiClient extends BaseClient {
  core: MultiCoreClient;
  readonly #grpc: SuiGrpcClient;
  readonly #graphql: SuiGraphQLClient;
  readonly #health: HealthTracker;

  constructor(options: SuiMultiClientOptions) {
    super({ network: options.network });
    validatePreferences(options);
    validateLimits(options);

    this.#grpc = grpcClient(options);
    this.#graphql = graphqlClient(options);
    for (const [transport, client] of [
      ["grpc", this.#grpc],
      ["graphql", this.#graphql],
    ] as const) {
      if (client.network !== options.network) {
        throw new TypeError(
          `SuiMultiClient: the ${transport} client is for "${client.network}", not "${options.network}"`,
        );
      }
    }

    this.#health = healthTracker(options);
    this.core = new MultiCoreClient({
      base: this,
      network: options.network,
      transports: { grpc: this.#grpc.core, graphql: this.#graphql.core },
      preference: options.preference ?? "grpc-first",
      methods: options.methods ?? {},
      fallbackOnNotFound: options.fallbackOnNotFound ?? true,
      attemptTimeout: options.attemptTimeout ?? DEFAULT_ATTEMPT_TIMEOUT,
      health: this.#health,
      shouldFallback: options.shouldFallback ?? isFallbackError,
      onFallback: options.onFallback,
      mvr: options.mvr,
      restrictedMoveCalls: options.restrictedMoveCalls,
    });
  }

  /** The gRPC client underneath, for gRPC-only services and options. */
  get grpc(): SuiGrpcClient {
    return this.#grpc;
  }

  /** The GraphQL client underneath, for custom GraphQL queries. */
  get graphql(): SuiGraphQLClient {
    return this.#graphql;
  }

  get mvr(): SuiClientTypes.MvrMethods {
    return this.core.mvr;
  }

  /** The transports `method` tries right now, in order. */
  transportOrder(method: RoutedMethod): Transport[] {
    return this.core.transportOrder(method);
  }

  /** Each transport's health as the circuit breaker sees it, for health checks and metrics. */
  health(): Record<Transport, TransportHealth> {
    return this.#health.snapshot();
  }

  /**
   * Checks that both transports serve the same chain, by comparing their chain identifiers.
   * Throws when they differ or when either cannot be reached.
   */
  async checkTransports(options?: { signal?: AbortSignal }): Promise<{ chainIdentifier: string }> {
    const [grpc, graphql] = await Promise.all([
      this.#grpc.core.getChainIdentifier(options),
      this.#graphql.core.getChainIdentifier(options),
    ]);
    if (grpc.chainIdentifier !== graphql.chainIdentifier) {
      throw new Error(
        `SuiMultiClient: gRPC serves chain ${grpc.chainIdentifier} but GraphQL serves ${graphql.chainIdentifier}`,
      );
    }
    return { chainIdentifier: grpc.chainIdentifier };
  }

  getObjects<Include extends SuiClientTypes.ObjectInclude = {}>(
    input: SuiClientTypes.GetObjectsOptions<Include>,
  ): Promise<SuiClientTypes.GetObjectsResponse<Include>> {
    return this.core.getObjects(input);
  }

  getObject<Include extends SuiClientTypes.ObjectInclude = {}>(
    input: SuiClientTypes.GetObjectOptions<Include>,
  ): Promise<SuiClientTypes.GetObjectResponse<Include>> {
    return this.core.getObject(input);
  }

  listCoins(input: SuiClientTypes.ListCoinsOptions): Promise<SuiClientTypes.ListCoinsResponse> {
    return this.core.listCoins(input);
  }

  listOwnedObjects<Include extends SuiClientTypes.ObjectInclude = {}>(
    input: SuiClientTypes.ListOwnedObjectsOptions<Include>,
  ): Promise<SuiClientTypes.ListOwnedObjectsResponse<Include>> {
    return this.core.listOwnedObjects(input);
  }

  getBalance(input: SuiClientTypes.GetBalanceOptions): Promise<SuiClientTypes.GetBalanceResponse> {
    return this.core.getBalance(input);
  }

  listBalances(input: SuiClientTypes.ListBalancesOptions): Promise<SuiClientTypes.ListBalancesResponse> {
    return this.core.listBalances(input);
  }

  getCoinMetadata(input: SuiClientTypes.GetCoinMetadataOptions): Promise<SuiClientTypes.GetCoinMetadataResponse> {
    return this.core.getCoinMetadata(input);
  }

  getTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    input: SuiClientTypes.GetTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.core.getTransaction(input);
  }

  executeTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    input: SuiClientTypes.ExecuteTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.core.executeTransaction(input);
  }

  signAndExecuteTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    input: SuiClientTypes.SignAndExecuteTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.core.signAndExecuteTransaction(input);
  }

  waitForTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    input: SuiClientTypes.WaitForTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.core.waitForTransaction(input);
  }

  simulateTransaction<Include extends SuiClientTypes.SimulateTransactionInclude = {}>(
    input: SuiClientTypes.SimulateTransactionOptions<Include>,
  ): Promise<SuiClientTypes.SimulateTransactionResult<Include>> {
    return this.core.simulateTransaction(input);
  }

  getReferenceGasPrice(
    input?: SuiClientTypes.GetReferenceGasPriceOptions,
  ): Promise<SuiClientTypes.GetReferenceGasPriceResponse> {
    return this.core.getReferenceGasPrice(input);
  }

  getCurrentSystemState(
    input?: SuiClientTypes.GetCurrentSystemStateOptions,
  ): Promise<SuiClientTypes.GetCurrentSystemStateResponse> {
    return this.core.getCurrentSystemState(input);
  }

  getProtocolConfig(input?: SuiClientTypes.GetProtocolConfigOptions): Promise<SuiClientTypes.GetProtocolConfigResponse> {
    return this.core.getProtocolConfig(input);
  }

  getChainIdentifier(
    input?: SuiClientTypes.GetChainIdentifierOptions,
  ): Promise<SuiClientTypes.GetChainIdentifierResponse> {
    return this.core.getChainIdentifier(input);
  }

  listDynamicFields<Include extends SuiClientTypes.DynamicFieldInclude = {}>(
    input: SuiClientTypes.ListDynamicFieldsOptions<Include>,
  ): Promise<SuiClientTypes.ListDynamicFieldsResponse<Include>> {
    return this.core.listDynamicFields(input);
  }

  getDynamicField(input: SuiClientTypes.GetDynamicFieldOptions): Promise<SuiClientTypes.GetDynamicFieldResponse> {
    return this.core.getDynamicField(input);
  }

  getDynamicObjectField<Include extends SuiClientTypes.ObjectInclude = {}>(
    input: SuiClientTypes.GetDynamicObjectFieldOptions<Include>,
  ): Promise<SuiClientTypes.GetDynamicObjectFieldResponse<Include>> {
    return this.core.getDynamicObjectField(input);
  }

  getAddressAliases(input: SuiClientTypes.GetAddressAliasesOptions): Promise<SuiClientTypes.GetAddressAliasesResponse> {
    return this.core.getAddressAliases(input);
  }

  listTransactions<Include extends SuiClientTypes.TransactionInclude = {}>(
    input: SuiClientTypes.ListTransactionsOptions<Include>,
  ): Promise<SuiClientTypes.ListTransactionsResponse<Include>> {
    return this.core.listTransactions(input);
  }

  listEvents(input: SuiClientTypes.ListEventsOptions): Promise<SuiClientTypes.ListEventsResponse> {
    return this.core.listEvents(input);
  }

  listCheckpoints(input: SuiClientTypes.ListCheckpointsOptions): Promise<SuiClientTypes.ListCheckpointsResponse> {
    return this.core.listCheckpoints(input);
  }

  getMoveFunction(input: SuiClientTypes.GetMoveFunctionOptions): Promise<SuiClientTypes.GetMoveFunctionResponse> {
    return this.core.getMoveFunction(input);
  }

  resolveTransactionPlugin(): TransactionPlugin {
    return this.core.resolveTransactionPlugin();
  }

  verifySignature(input: SuiClientTypes.VerifySignatureOptions): Promise<SuiClientTypes.VerifySignatureResponse> {
    return this.core.verifySignature(input);
  }

  defaultNameServiceName(
    input: SuiClientTypes.DefaultNameServiceNameOptions,
  ): Promise<SuiClientTypes.DefaultNameServiceNameResponse> {
    return this.core.defaultNameServiceName(input);
  }

  resolveNameServiceAddress(
    input: SuiClientTypes.ResolveNameServiceAddressOptions,
  ): Promise<SuiClientTypes.ResolveNameServiceAddressResponse> {
    return this.core.resolveNameServiceAddress(input);
  }

  /** Streams checkpoints on the first transport of the `streams` preference. */
  streamCheckpoints<
    Include extends SuiClientTypes.StreamCheckpointInclude = {},
    Frames extends SuiClientTypes.StreamFrameOptions = {},
  >(
    options?: SuiClientTypes.StreamCheckpointsOptions<Include, Frames>,
  ): AsyncGenerator<SuiClientTypes.StreamCheckpointFrame<Include, Frames>> {
    return this.core.streamCheckpoints(options);
  }

  /** Streams transactions on the first transport of the `streams` preference. */
  streamTransactions<
    Include extends SuiClientTypes.TransactionInclude = {},
    Frames extends SuiClientTypes.StreamFrameOptions = {},
  >(
    options?: SuiClientTypes.StreamTransactionsOptions<Include, Frames>,
  ): AsyncGenerator<SuiClientTypes.StreamTransactionFrame<Include, Frames>> {
    return this.core.streamTransactions(options);
  }

  /** Streams events on the first transport of the `streams` preference. */
  streamEvents<Frames extends SuiClientTypes.StreamFrameOptions = {}>(
    options?: SuiClientTypes.StreamEventsOptions<Frames>,
  ): AsyncGenerator<SuiClientTypes.StreamEventFrame<Frames>> {
    return this.core.streamEvents(options);
  }
}

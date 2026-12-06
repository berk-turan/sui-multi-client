import { CoreClient, type BaseClient, type SuiClientTypes } from "@mysten/sui/client";
import type { TransactionPlugin } from "@mysten/sui/transactions";

import { unwrapCursorOptions, wrapCursorFields } from "./cursors.js";
import { AllTransportsFailedError, isNotFound, type FallbackContext, type TransportFailure } from "./errors.js";
import type { FallbackEvent, RoutedMethod, Transport, TransportPreference } from "./types.js";

/** Cursor fields of the object-list methods: the same field in the request and the response. */
const PAGE_CURSOR = ["cursor"] as const;
/** Cursor fields of the ledger query methods, in the request and in the response. */
const LEDGER_REQUEST = ["after", "before"] as const;
const LEDGER_RESPONSE = ["startCursor", "endCursor"] as const;

/** Built by `SuiMultiClient`; not part of the public API. */
interface MultiCoreClientOptions {
  base: BaseClient;
  network: SuiClientTypes.Network;
  transports: Record<Transport, CoreClient>;
  preference: TransportPreference;
  methods: Partial<Record<RoutedMethod, TransportPreference>>;
  fallbackOnNotFound: boolean;
  shouldFallback: (error: unknown, context: FallbackContext) => boolean;
  onFallback: ((event: FallbackEvent) => unknown) | undefined;
  mvr?: SuiClientTypes.MvrOptions;
  restrictedMoveCalls?: readonly string[];
}

/**
 * The Core API of `SuiMultiClient` (`client.core`): every method goes to the transport its
 * preference names, and moves to the other transport when the first fails with a
 * fallback-eligible error. Create a `SuiMultiClient` rather than this class.
 */
export class MultiCoreClient extends CoreClient {
  readonly #transports: Record<Transport, CoreClient>;
  readonly #preference: TransportPreference;
  readonly #methods: Partial<Record<RoutedMethod, TransportPreference>>;
  readonly #fallbackOnNotFound: boolean;
  readonly #shouldFallback: MultiCoreClientOptions["shouldFallback"];
  readonly #onFallback: MultiCoreClientOptions["onFallback"];

  constructor(options: MultiCoreClientOptions) {
    super({
      base: options.base,
      network: options.network,
      mvr: options.mvr,
      restrictedMoveCalls: options.restrictedMoveCalls,
    });
    this.#transports = options.transports;
    this.#preference = options.preference;
    this.#methods = options.methods;
    this.#fallbackOnNotFound = options.fallbackOnNotFound;
    this.#shouldFallback = options.shouldFallback;
    this.#onFallback = options.onFallback;
  }

  /** The transports `method` may use, in the order it tries them. */
  transportOrder(method: RoutedMethod): Transport[] {
    switch (this.#methods[method] ?? this.#preference) {
      case "grpc-first":
        return ["grpc", "graphql"];
      case "graphql-first":
        return ["graphql", "grpc"];
      case "grpc-only":
        return ["grpc"];
      case "graphql-only":
        return ["graphql"];
    }
  }

  /**
   * Runs `call` on each allowed transport in turn until one succeeds. An error that is not
   * fallback-eligible, or any error once `signal` is aborted, is rethrown as it is. When every
   * transport fails with an eligible error, throws `AllTransportsFailedError`.
   *
   * `route.order` replaces the method's transport order, and `route.canFallback` can forbid
   * falling back after a failure.
   */
  async #route<T>(
    method: RoutedMethod,
    signal: AbortSignal | undefined,
    call: (client: CoreClient, transport: Transport) => Promise<T>,
    route: { order?: Transport[]; canFallback?: () => boolean } = {},
  ): Promise<T> {
    const order = route.order ?? this.transportOrder(method);
    const canFallback = route.canFallback ?? (() => true);
    const failures: TransportFailure[] = [];

    for (const [index, transport] of order.entries()) {
      try {
        return await call(this.#transports[transport], transport);
      } catch (error) {
        const next = order[index + 1];
        const eligible =
          !signal?.aborted &&
          canFallback() &&
          this.#shouldFallback(error, { method, transport, fallbackOnNotFound: this.#fallbackOnNotFound });

        if (!eligible) throw error;
        failures.push({ transport, error });
        if (next === undefined) break;
        this.#notify({ method, from: transport, to: next, error });
      }
    }

    // A single allowed transport that failed keeps its own error, so `*-only` behaves like that
    // transport's client. When every transport answered "not found", that is the answer: callers
    // keep getting the SDK's own `TransactionError`.
    if (failures.length === 1 || failures.every(({ error }) => isNotFound(error))) throw failures.at(-1)!.error;
    throw new AllTransportsFailedError(method, failures);
  }

  /** Routes a paginated call, keeping a page sequence on the transport that started it. */
  async #routePaged<O extends { signal?: AbortSignal }, R extends object>(
    method: RoutedMethod,
    options: O,
    requestFields: readonly string[],
    responseFields: readonly string[],
    call: (client: CoreClient, options: O) => Promise<R>,
  ): Promise<R> {
    const { options: unwrapped, pinned } = unwrapCursorOptions(method, options, requestFields);
    const order = pinned === null ? this.transportOrder(method) : [pinned];

    return this.#route(
      method,
      options.signal,
      async (client, transport) => wrapCursorFields(transport, await call(client, unwrapped), responseFields),
      { order },
    );
  }

  #notify(event: FallbackEvent): void {
    // A failing listener must not change the result of the call, nor leave an unhandled rejection.
    try {
      const result: unknown = this.#onFallback?.(event);
      if (result instanceof Promise) result.catch(() => {});
    } catch {
      // Ignored, as above.
    }
  }

  // Objects and coins

  getObjects<Include extends SuiClientTypes.ObjectInclude = {}>(
    options: SuiClientTypes.GetObjectsOptions<Include>,
  ): Promise<SuiClientTypes.GetObjectsResponse<Include>> {
    return this.#route("getObjects", options.signal, (client) => client.getObjects(options));
  }

  listOwnedObjects<Include extends SuiClientTypes.ObjectInclude = {}>(
    options: SuiClientTypes.ListOwnedObjectsOptions<Include>,
  ): Promise<SuiClientTypes.ListOwnedObjectsResponse<Include>> {
    return this.#routePaged("listOwnedObjects", options, PAGE_CURSOR, PAGE_CURSOR, (client, o) =>
      client.listOwnedObjects(o),
    );
  }

  listCoins(options: SuiClientTypes.ListCoinsOptions): Promise<SuiClientTypes.ListCoinsResponse> {
    return this.#routePaged("listCoins", options, PAGE_CURSOR, PAGE_CURSOR, (client, o) => client.listCoins(o));
  }

  getBalance(options: SuiClientTypes.GetBalanceOptions): Promise<SuiClientTypes.GetBalanceResponse> {
    return this.#route("getBalance", options.signal, (client) => client.getBalance(options));
  }

  listBalances(options: SuiClientTypes.ListBalancesOptions): Promise<SuiClientTypes.ListBalancesResponse> {
    return this.#routePaged("listBalances", options, PAGE_CURSOR, PAGE_CURSOR, (client, o) =>
      client.listBalances(o),
    );
  }

  getCoinMetadata(options: SuiClientTypes.GetCoinMetadataOptions): Promise<SuiClientTypes.GetCoinMetadataResponse> {
    return this.#route("getCoinMetadata", options.signal, (client) => client.getCoinMetadata(options));
  }

  listDynamicFields<Include extends SuiClientTypes.DynamicFieldInclude = {}>(
    options: SuiClientTypes.ListDynamicFieldsOptions<Include>,
  ): Promise<SuiClientTypes.ListDynamicFieldsResponse<Include>> {
    return this.#routePaged("listDynamicFields", options, PAGE_CURSOR, PAGE_CURSOR, (client, o) =>
      client.listDynamicFields(o),
    );
  }

  // Transactions

  getTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    options: SuiClientTypes.GetTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.#route("getTransaction", options.signal, (client) => client.getTransaction(options));
  }

  /**
   * Executes on the preferred transport and falls back like any other call. Resending the same
   * signed transaction is safe: it has the same digest, so the network executes it at most once.
   */
  executeTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    options: SuiClientTypes.ExecuteTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.#route("executeTransaction", options.signal, (client) => client.executeTransaction(options));
  }

  simulateTransaction<Include extends SuiClientTypes.SimulateTransactionInclude = {}>(
    options: SuiClientTypes.SimulateTransactionOptions<Include>,
  ): Promise<SuiClientTypes.SimulateTransactionResult<Include>> {
    return this.#route("simulateTransaction", options.signal, (client) => client.simulateTransaction(options));
  }

  listTransactions<Include extends SuiClientTypes.TransactionInclude = {}>(
    options: SuiClientTypes.ListTransactionsOptions<Include>,
  ): Promise<SuiClientTypes.ListTransactionsResponse<Include>> {
    return this.#routePaged("listTransactions", options, LEDGER_REQUEST, LEDGER_RESPONSE, (client, o) =>
      client.listTransactions(o),
    );
  }

  listEvents(options: SuiClientTypes.ListEventsOptions): Promise<SuiClientTypes.ListEventsResponse> {
    return this.#routePaged("listEvents", options, LEDGER_REQUEST, LEDGER_RESPONSE, (client, o) =>
      client.listEvents(o),
    );
  }

  listCheckpoints(options: SuiClientTypes.ListCheckpointsOptions): Promise<SuiClientTypes.ListCheckpointsResponse> {
    return this.#routePaged("listCheckpoints", options, LEDGER_REQUEST, LEDGER_RESPONSE, (client, o) =>
      client.listCheckpoints(o),
    );
  }

  /**
   * Resolves transactions (gas, object versions, input types) on the preferred transport, falling
   * back to the other one's resolver. Once a resolver has handed over to the next plugin, errors
   * are rethrown as they are: they come from later plugins, and resolving again would repeat them.
   */
  resolveTransactionPlugin(): TransactionPlugin {
    return async (transactionData, options, next) => {
      let handedOver = false;
      const handOver = () => {
        handedOver = true;
        return next();
      };

      await this.#route(
        "resolveTransactionPlugin",
        undefined,
        (client) => client.resolveTransactionPlugin()(transactionData, options, handOver),
        { canFallback: () => !handedOver },
      );
    };
  }

  // Network state

  getReferenceGasPrice(
    options?: SuiClientTypes.GetReferenceGasPriceOptions,
  ): Promise<SuiClientTypes.GetReferenceGasPriceResponse> {
    return this.#route("getReferenceGasPrice", options?.signal, (client) => client.getReferenceGasPrice(options));
  }

  getCurrentSystemState(
    options?: SuiClientTypes.GetCurrentSystemStateOptions,
  ): Promise<SuiClientTypes.GetCurrentSystemStateResponse> {
    return this.#route("getCurrentSystemState", options?.signal, (client) => client.getCurrentSystemState(options));
  }

  getProtocolConfig(options?: SuiClientTypes.GetProtocolConfigOptions): Promise<SuiClientTypes.GetProtocolConfigResponse> {
    return this.#route("getProtocolConfig", options?.signal, (client) => client.getProtocolConfig(options));
  }

  getChainIdentifier(
    options?: SuiClientTypes.GetChainIdentifierOptions,
  ): Promise<SuiClientTypes.GetChainIdentifierResponse> {
    return this.#route("getChainIdentifier", options?.signal, (client) => client.getChainIdentifier(options));
  }

  // Move, signatures and names

  getMoveFunction(options: SuiClientTypes.GetMoveFunctionOptions): Promise<SuiClientTypes.GetMoveFunctionResponse> {
    return this.#route("getMoveFunction", options.signal, (client) => client.getMoveFunction(options));
  }

  verifySignature(options: SuiClientTypes.VerifySignatureOptions): Promise<SuiClientTypes.VerifySignatureResponse> {
    return this.#route("verifySignature", options.signal, (client) => client.verifySignature(options));
  }

  defaultNameServiceName(
    options: SuiClientTypes.DefaultNameServiceNameOptions,
  ): Promise<SuiClientTypes.DefaultNameServiceNameResponse> {
    return this.#route("defaultNameServiceName", options.signal, (client) => client.defaultNameServiceName(options));
  }

  resolveNameServiceAddress(
    options: SuiClientTypes.ResolveNameServiceAddressOptions,
  ): Promise<SuiClientTypes.ResolveNameServiceAddressResponse> {
    return this.#route("resolveNameServiceAddress", options.signal, (client) =>
      client.resolveNameServiceAddress(options),
    );
  }

  // Streams

  /**
   * Ledger streams run on the first transport of the `streams` preference. They reconnect and
   * resume on their own, and their resume tokens belong to one transport, so they do not fall back.
   * @internal
   */
  // The request and adapter types are not exported by @mysten/sui, and the method is protected.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected override createLedgerStreamAdapter(request: any): any {
    const transport = this.transportOrder("streams")[0]!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (this.#transports[transport] as any).createLedgerStreamAdapter(request);
  }
}

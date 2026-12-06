import { CoreClient, type BaseClient, type SuiClientTypes } from "@mysten/sui/client";
import type { TransactionPlugin } from "@mysten/sui/transactions";

import { unwrapCursorOptions, wrapCursorFields } from "./cursors.js";
import {
  AllTransportsFailedError,
  AttemptTimeoutError,
  isNotFound,
  type FallbackContext,
  type TransportFailure,
} from "./errors.js";
import type { HealthTracker } from "./health.js";
import { notify } from "./listener.js";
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
  attemptTimeout: number | false;
  health: HealthTracker;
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
  readonly #attemptTimeout: number | false;
  readonly #health: HealthTracker;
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
    this.#attemptTimeout = options.attemptTimeout;
    this.#health = options.health;
    this.#shouldFallback = options.shouldFallback;
    this.#onFallback = options.onFallback;
  }

  /**
   * The transports `method` may use, in the order it tries them right now: a `*-first` method
   * tries an unhealthy transport last while its cooldown lasts.
   */
  transportOrder(method: RoutedMethod): Transport[] {
    switch (this.#methods[method] ?? this.#preference) {
      case "grpc-first":
        return this.#byHealth("grpc", "graphql");
      case "graphql-first":
        return this.#byHealth("graphql", "grpc");
      case "grpc-only":
        return ["grpc"];
      case "graphql-only":
        return ["graphql"];
    }
  }

  #byHealth(preferred: Transport, other: Transport): Transport[] {
    const demote = !this.#health.isAvailable(preferred) && this.#health.isAvailable(other);
    return demote ? [other, preferred] : [preferred, other];
  }

  /**
   * Runs `call` on each allowed transport in turn until one succeeds. An error that is not
   * fallback-eligible, or any error once `signal` is aborted, is rethrown as it is. When every
   * transport fails with an eligible error, throws `AllTransportsFailedError`.
   *
   * `call` gets the signal to pass on to the transport: the caller's, combined with the attempt
   * timeout. `route.order` replaces the method's transport order, `route.canFallback` can forbid
   * falling back after a failure, and `route.timeout: false` turns the attempt timeout off.
   */
  async #route<T>(
    method: RoutedMethod,
    signal: AbortSignal | undefined,
    call: (client: CoreClient, signal: AbortSignal | undefined, transport: Transport) => Promise<T>,
    route: { order?: Transport[]; canFallback?: () => boolean; timeout?: false } = {},
  ): Promise<T> {
    const order = route.order ?? this.transportOrder(method);
    const canFallback = route.canFallback ?? (() => true);
    const timeout = route.timeout ?? this.#attemptTimeout;
    const failures: TransportFailure[] = [];

    for (const [index, transport] of order.entries()) {
      try {
        const result = await this.#attempt(method, transport, signal, timeout, call);
        this.#health.recordSuccess(transport);
        return result;
      } catch (error) {
        const next = order[index + 1];
        const eligible =
          !signal?.aborted &&
          canFallback() &&
          this.#shouldFallback(error, { method, transport, fallbackOnNotFound: this.#fallbackOnNotFound });

        if (!eligible) throw error;
        // "Not found" says nothing about the transport's health.
        if (!isNotFound(error)) this.#health.recordFailure(transport, error);
        failures.push({ transport, error });
        if (next === undefined) break;
        notify(this.#onFallback, { method, from: transport, to: next, error });
      }
    }

    // A single allowed transport that failed keeps its own error, so `*-only` behaves like that
    // transport's client. When every transport answered "not found", that is the answer: callers
    // keep getting the SDK's own `TransactionError`.
    if (failures.length === 1 || failures.every(({ error }) => isNotFound(error))) throw failures.at(-1)!.error;
    throw new AllTransportsFailedError(method, failures);
  }

  /**
   * One attempt on one transport. With a timeout, the attempt fails with `AttemptTimeoutError`
   * when it runs too long, and the transport's request is aborted; the caller's signal still
   * aborts it too.
   */
  async #attempt<T>(
    method: RoutedMethod,
    transport: Transport,
    signal: AbortSignal | undefined,
    timeout: number | false,
    call: (client: CoreClient, signal: AbortSignal | undefined, transport: Transport) => Promise<T>,
  ): Promise<T> {
    const client = this.#transports[transport];
    if (timeout === false) return call(client, signal, transport);

    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort, { once: true });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new AttemptTimeoutError(method, transport, timeout);
        reject(error);
        controller.abort(error);
      }, timeout);
    });

    try {
      return await Promise.race([call(client, controller.signal, transport), timedOut]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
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
      async (client, signal, transport) =>
        wrapCursorFields(transport, await call(client, { ...unwrapped, signal }), responseFields),
      // A page sequence must stay on its transport, whatever its health.
      { order },
    );
  }

  // Objects and coins

  getObjects<Include extends SuiClientTypes.ObjectInclude = {}>(
    options: SuiClientTypes.GetObjectsOptions<Include>,
  ): Promise<SuiClientTypes.GetObjectsResponse<Include>> {
    return this.#route("getObjects", options.signal, (client, signal) => client.getObjects({ ...options, signal }));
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
    return this.#route("getBalance", options.signal, (client, signal) => client.getBalance({ ...options, signal }));
  }

  listBalances(options: SuiClientTypes.ListBalancesOptions): Promise<SuiClientTypes.ListBalancesResponse> {
    return this.#routePaged("listBalances", options, PAGE_CURSOR, PAGE_CURSOR, (client, o) =>
      client.listBalances(o),
    );
  }

  getCoinMetadata(options: SuiClientTypes.GetCoinMetadataOptions): Promise<SuiClientTypes.GetCoinMetadataResponse> {
    return this.#route("getCoinMetadata", options.signal, (client, signal) =>
      client.getCoinMetadata({ ...options, signal }),
    );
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
    return this.#route("getTransaction", options.signal, (client, signal) =>
      client.getTransaction({ ...options, signal }),
    );
  }

  /**
   * Executes on the preferred transport and falls back like any other call. Resending the same
   * signed transaction is safe: it has the same digest, so the network executes it at most once.
   */
  executeTransaction<Include extends SuiClientTypes.TransactionInclude = {}>(
    options: SuiClientTypes.ExecuteTransactionOptions<Include>,
  ): Promise<SuiClientTypes.TransactionResult<Include>> {
    return this.#route("executeTransaction", options.signal, (client, signal) =>
      client.executeTransaction({ ...options, signal }),
    );
  }

  simulateTransaction<Include extends SuiClientTypes.SimulateTransactionInclude = {}>(
    options: SuiClientTypes.SimulateTransactionOptions<Include>,
  ): Promise<SuiClientTypes.SimulateTransactionResult<Include>> {
    return this.#route("simulateTransaction", options.signal, (client, signal) =>
      client.simulateTransaction({ ...options, signal }),
    );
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
        { canFallback: () => !handedOver, timeout: false },
      );
    };
  }

  // Network state

  getReferenceGasPrice(
    options?: SuiClientTypes.GetReferenceGasPriceOptions,
  ): Promise<SuiClientTypes.GetReferenceGasPriceResponse> {
    return this.#route("getReferenceGasPrice", options?.signal, (client, signal) =>
      client.getReferenceGasPrice({ ...options, signal }),
    );
  }

  getCurrentSystemState(
    options?: SuiClientTypes.GetCurrentSystemStateOptions,
  ): Promise<SuiClientTypes.GetCurrentSystemStateResponse> {
    return this.#route("getCurrentSystemState", options?.signal, (client, signal) =>
      client.getCurrentSystemState({ ...options, signal }),
    );
  }

  getProtocolConfig(options?: SuiClientTypes.GetProtocolConfigOptions): Promise<SuiClientTypes.GetProtocolConfigResponse> {
    return this.#route("getProtocolConfig", options?.signal, (client, signal) =>
      client.getProtocolConfig({ ...options, signal }),
    );
  }

  getChainIdentifier(
    options?: SuiClientTypes.GetChainIdentifierOptions,
  ): Promise<SuiClientTypes.GetChainIdentifierResponse> {
    return this.#route("getChainIdentifier", options?.signal, (client, signal) =>
      client.getChainIdentifier({ ...options, signal }),
    );
  }

  // Move, signatures and names

  getMoveFunction(options: SuiClientTypes.GetMoveFunctionOptions): Promise<SuiClientTypes.GetMoveFunctionResponse> {
    return this.#route("getMoveFunction", options.signal, (client, signal) =>
      client.getMoveFunction({ ...options, signal }),
    );
  }

  verifySignature(options: SuiClientTypes.VerifySignatureOptions): Promise<SuiClientTypes.VerifySignatureResponse> {
    return this.#route("verifySignature", options.signal, (client, signal) =>
      client.verifySignature({ ...options, signal }),
    );
  }

  defaultNameServiceName(
    options: SuiClientTypes.DefaultNameServiceNameOptions,
  ): Promise<SuiClientTypes.DefaultNameServiceNameResponse> {
    return this.#route("defaultNameServiceName", options.signal, (client, signal) =>
      client.defaultNameServiceName({ ...options, signal }),
    );
  }

  resolveNameServiceAddress(
    options: SuiClientTypes.ResolveNameServiceAddressOptions,
  ): Promise<SuiClientTypes.ResolveNameServiceAddressResponse> {
    return this.#route("resolveNameServiceAddress", options.signal, (client, signal) =>
      client.resolveNameServiceAddress({ ...options, signal }),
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

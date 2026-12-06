import { SimulationError, SuiClientError, TransactionError, type SuiClientTypes } from "@mysten/sui/client";
import { SuiGraphQLClient, SuiGraphQLRequestError } from "@mysten/sui/graphql";
import { RpcError, SuiGrpcClient } from "@mysten/sui/grpc";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AllTransportsFailedError,
  AttemptTimeoutError,
  MixedCursorError,
  SuiMultiClient,
  type SuiMultiClientOptions,
} from "./index.js";

const DIGEST = "7sYiWNdQyHaYrXbbNZ8ZaDWfZsr5zLgyqYTrDTfp37sT";
const unavailable = () => new RpcError("connection refused", "UNAVAILABLE");
const notFound = () => new TransactionError("notFound", DIGEST);
const tx = (from: string) => ({ $kind: "Transaction", Transaction: { digest: DIGEST, from } }) as never;

function setup(options: Partial<SuiMultiClientOptions> = {}) {
  const onFallback = vi.fn();
  const client = new SuiMultiClient({ network: "testnet", onFallback, ...options });
  return { client, grpc: client.grpc.core, graphql: client.graphql.core, onFallback };
}

describe("API surface", () => {
  const methods = (prototype: object) => Object.getOwnPropertyNames(prototype).filter((name) => name !== "constructor");

  it("has every method of SuiGrpcClient", () => {
    // verifyZkLoginSignature is deprecated in the SDK; client.core still has it.
    const missing = methods(SuiGrpcClient.prototype).filter(
      (name) => name !== "verifyZkLoginSignature" && !(name in SuiMultiClient.prototype),
    );
    expect(missing).toEqual([]);
  });

  it("routes every Core API method both transports implement", () => {
    const { client } = setup();
    const core = Object.getPrototypeOf(client.core) as object;
    for (const transport of [client.grpc.core, client.graphql.core]) {
      const unrouted = methods(Object.getPrototypeOf(transport) as object).filter(
        (name) => !Object.hasOwn(core, name),
      );
      expect(unrouted).toEqual([]);
    }
  });
});

describe("construction", () => {
  it("uses the default endpoints of known networks", () => {
    const { client } = setup();
    expect(client.network).toBe("testnet");
    expect(client.core.network).toBe("testnet");
    expect(client.core.base).toBe(client);
  });

  it("requires endpoints for unknown networks", () => {
    expect(() => new SuiMultiClient({ network: "custom" })).toThrow(/grpc\.baseUrl/);
    expect(() => new SuiMultiClient({ network: "custom", grpc: { baseUrl: "http://localhost:9000" } })).toThrow(
      /graphql\.url/,
    );
  });

  it("accepts ready clients and rejects ones for another network", () => {
    const grpc = new SuiGrpcClient({ network: "testnet", baseUrl: "http://localhost:9000" });
    const graphql = new SuiGraphQLClient({ network: "testnet", url: "http://localhost:9125/graphql" });
    expect(new SuiMultiClient({ network: "testnet", grpc, graphql }).grpc).toBe(grpc);

    const mainnet = new SuiGraphQLClient({ network: "mainnet", url: "http://localhost:9125/graphql" });
    expect(() => new SuiMultiClient({ network: "testnet", graphql: mainnet })).toThrow(/is for "mainnet"/);
  });

  it("rejects invalid preferences and unknown method names", () => {
    // Runtime checks for JavaScript callers; TypeScript already rejects these.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const loose = (options: any) => () => new SuiMultiClient({ network: "testnet", ...options });
    expect(loose({ preference: "grpc_first" })).toThrow(/preference is "grpc_first"; expected one of/);
    expect(loose({ methods: { getTransactions: "grpc-only" } })).toThrow(/methods\.getTransactions is not a routed method/);
    expect(loose({ methods: { listEvents: "graphql" } })).toThrow(/methods\.listEvents is "graphql"/);
  });

  it("rejects timeouts and circuit breaker settings that would misbehave", () => {
    const options = (extra: Partial<SuiMultiClientOptions>) => () =>
      new SuiMultiClient({ network: "testnet", ...extra });
    expect(options({ attemptTimeout: 0 })).toThrow(/attemptTimeout is 0/);
    expect(options({ attemptTimeout: Infinity })).toThrow(/attemptTimeout is Infinity/);
    expect(options({ circuitBreaker: { failureThreshold: 0 } })).toThrow(/failureThreshold is 0/);
    expect(options({ circuitBreaker: { failureThreshold: 1.5 } })).toThrow(/failureThreshold is 1.5/);
    expect(options({ circuitBreaker: { cooldown: -1 } })).toThrow(/cooldown is -1/);
    expect(options({ attemptTimeout: false, circuitBreaker: false })).not.toThrow();
  });

  it("works with SDK extensions", async () => {
    const { client, grpc } = setup();
    vi.spyOn(grpc, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });
    const extended = client.$extend({
      name: "gas",
      register: (base) => ({ price: async () => (await base.core.getReferenceGasPrice()).referenceGasPrice }),
    });
    await expect(extended.gas.price()).resolves.toBe("1000");
  });

  it("orders transports by method preference", () => {
    const { client } = setup({ preference: "graphql-first", methods: { listEvents: "grpc-only" } });
    expect(client.transportOrder("getTransaction")).toEqual(["graphql", "grpc"]);
    expect(client.transportOrder("listEvents")).toEqual(["grpc"]);
  });
});

describe("fallback", () => {
  it("uses the preferred transport when it succeeds", async () => {
    const { client, grpc, graphql, onFallback } = setup();
    vi.spyOn(grpc, "getTransaction").mockResolvedValue(tx("grpc"));
    const other = vi.spyOn(graphql, "getTransaction");

    await expect(client.getTransaction({ digest: DIGEST })).resolves.toMatchObject({ Transaction: { from: "grpc" } });
    expect(other).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("falls back on a transport error and reports it", async () => {
    const { client, grpc, graphql, onFallback } = setup();
    const error = unavailable();
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(error);
    vi.spyOn(graphql, "getTransaction").mockResolvedValue(tx("graphql"));

    await expect(client.getTransaction({ digest: DIGEST })).resolves.toMatchObject({
      Transaction: { from: "graphql" },
    });
    expect(onFallback).toHaveBeenCalledWith({ method: "getTransaction", from: "grpc", to: "graphql", error });
  });

  it("falls back on retryable GraphQL errors", async () => {
    const { client, grpc, graphql } = setup({ preference: "graphql-first" });
    vi.spyOn(graphql, "getReferenceGasPrice").mockRejectedValue(
      new SuiGraphQLRequestError("429", { reason: "RateLimited" }),
    );
    vi.spyOn(grpc, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "1000" });
  });

  it("falls back on fetch failures", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(new TypeError("fetch failed"));
    vi.spyOn(graphql, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "1000" });
  });

  it("rethrows errors about the request without falling back", async () => {
    const { client, grpc, graphql, onFallback } = setup();
    const error = new RpcError("bad digest", "INVALID_ARGUMENT");
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(error);
    const other = vi.spyOn(graphql, "getTransaction");

    await expect(client.getTransaction({ digest: DIGEST })).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("rethrows non-retryable GraphQL errors", async () => {
    const { client, grpc, graphql } = setup({ preference: "graphql-first" });
    const error = new SuiGraphQLRequestError("validation failed");
    vi.spyOn(graphql, "getReferenceGasPrice").mockRejectedValue(error);
    const other = vi.spyOn(grpc, "getReferenceGasPrice");

    await expect(client.getReferenceGasPrice()).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });

  it("falls back on transport failures the SDK wraps in its own errors", async () => {
    const { client, grpc, graphql } = setup();
    const wrapped = new SimulationError("fetch failed", { cause: unavailable() });
    vi.spyOn(grpc, "simulateTransaction").mockRejectedValue(wrapped);
    vi.spyOn(graphql, "simulateTransaction").mockResolvedValue({ ok: true } as never);

    await expect(client.simulateTransaction({ transaction: new Uint8Array() })).resolves.toEqual({ ok: true });
  });

  it.each([
    ["a wrapped request error", new SimulationError("bad", { cause: new RpcError("bad", "INVALID_ARGUMENT") })],
    ["a simulation failure", new SimulationError("Transaction resolution failed: MoveAbort")],
  ])("does not fall back on %s", async (_name, error) => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "simulateTransaction").mockRejectedValue(error);
    const other = vi.spyOn(graphql, "simulateTransaction");

    await expect(client.simulateTransaction({ transaction: new Uint8Array() })).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });

  it("throws AllTransportsFailedError when every transport fails", async () => {
    const { client, grpc, graphql } = setup();
    const first = unavailable();
    const second = new SuiGraphQLRequestError("503", { reason: "Unavailable" });
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(first);
    vi.spyOn(graphql, "getReferenceGasPrice").mockRejectedValue(second);

    const error = await client.getReferenceGasPrice().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AllTransportsFailedError);
    expect(error).toBeInstanceOf(SuiClientError);
    expect(error).toMatchObject({
      method: "getReferenceGasPrice",
      failures: [
        { transport: "grpc", error: first },
        { transport: "graphql", error: second },
      ],
      cause: second,
    });
  });

  it("keeps the transport's own error in *-only mode", async () => {
    const { client, grpc, graphql } = setup({ preference: "grpc-only" });
    const error = unavailable();
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(error);
    const other = vi.spyOn(graphql, "getReferenceGasPrice");

    await expect(client.getReferenceGasPrice()).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });

  it("does not fall back once the signal is aborted", async () => {
    const { client, grpc, graphql } = setup();
    const controller = new AbortController();
    controller.abort();
    const error = new RpcError("cancelled", "CANCELLED");
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(error);
    const other = vi.spyOn(graphql, "getTransaction");

    await expect(client.getTransaction({ digest: DIGEST, signal: controller.signal })).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });

  it("uses a custom shouldFallback", async () => {
    const shouldFallback = vi.fn(() => true);
    const { client, grpc, graphql } = setup({ shouldFallback });
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(new Error("anything"));
    vi.spyOn(graphql, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "1000" });
    expect(shouldFallback).toHaveBeenCalledWith(expect.any(Error), {
      method: "getReferenceGasPrice",
      transport: "grpc",
      fallbackOnNotFound: true,
    });
  });

  it("ignores a rejecting async onFallback without an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const { client, grpc, graphql } = setup({
        onFallback: async () => {
          throw new Error("listener");
        },
      });
      vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(unavailable());
      vi.spyOn(graphql, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

      await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "1000" });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("ignores a throwing onFallback", async () => {
    const { client, grpc, graphql } = setup({
      onFallback: () => {
        throw new Error("listener");
      },
    });
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(unavailable());
    vi.spyOn(graphql, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "1000" });
  });
});

/** A transport call that never answers until its signal is aborted, like a hung endpoint. */
const hang = (options?: { signal?: AbortSignal }) =>
  new Promise<never>((_, reject) => {
    options?.signal?.addEventListener("abort", () => reject(options.signal!.reason as Error));
  });

describe("attempt timeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("abandons a hung transport and falls back", async () => {
    vi.useFakeTimers();
    const { client, grpc, graphql, onFallback } = setup({ attemptTimeout: 5_000 });
    const hung = vi.spyOn(grpc, "getReferenceGasPrice").mockImplementation(hang);
    vi.spyOn(graphql, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    const result = client.getReferenceGasPrice();
    await vi.advanceTimersByTimeAsync(5_000);

    await expect(result).resolves.toEqual({ referenceGasPrice: "1000" });
    const error = onFallback.mock.calls[0]![0].error as AttemptTimeoutError;
    expect(error).toBeInstanceOf(AttemptTimeoutError);
    expect(error).toMatchObject({ method: "getReferenceGasPrice", transport: "grpc", timeout: 5_000 });
    // The abandoned request was aborted, not left running.
    expect(hung.mock.calls[0]![0]!.signal!.aborted).toBe(true);
  });

  it("throws AllTransportsFailedError when every transport times out", async () => {
    vi.useFakeTimers();
    const { client, grpc, graphql } = setup({ attemptTimeout: 1_000 });
    vi.spyOn(grpc, "getReferenceGasPrice").mockImplementation(hang);
    vi.spyOn(graphql, "getReferenceGasPrice").mockImplementation(hang);

    const result = client.getReferenceGasPrice().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_000);

    const error = await result;
    expect(error).toBeInstanceOf(AllTransportsFailedError);
    expect((error as AllTransportsFailedError).failures.map((f) => f.error)).toEqual([
      expect.any(AttemptTimeoutError),
      expect.any(AttemptTimeoutError),
    ]);
  });

  it("clears its timer when the call answers in time", async () => {
    vi.useFakeTimers();
    const { client, grpc } = setup();
    vi.spyOn(grpc, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });

    await client.getReferenceGasPrice();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still aborts the request when the caller's signal aborts", async () => {
    const { client, grpc, graphql } = setup();
    const hung = vi.spyOn(grpc, "getReferenceGasPrice").mockImplementation(hang);
    const other = vi.spyOn(graphql, "getReferenceGasPrice");
    const controller = new AbortController();

    const result = client.getReferenceGasPrice({ signal: controller.signal });
    controller.abort(new Error("caller gave up"));

    await expect(result).rejects.toThrow("caller gave up");
    expect(hung.mock.calls[0]![0]!.signal!.aborted).toBe(true);
    expect(other).not.toHaveBeenCalled();
  });

  it("can be turned off, passing the caller's signal through", async () => {
    const { client, grpc } = setup({ attemptTimeout: false });
    const call = vi.spyOn(grpc, "getReferenceGasPrice").mockResolvedValue({ referenceGasPrice: "1000" });
    const signal = new AbortController().signal;

    await client.getReferenceGasPrice({ signal });
    expect(call).toHaveBeenCalledWith({ signal });
  });

  it("never times out transaction resolution", async () => {
    vi.useFakeTimers();
    const { client, grpc, graphql } = setup({ attemptTimeout: 1_000 });
    let finish!: () => void;
    vi.spyOn(grpc, "resolveTransactionPlugin").mockReturnValue(
      (_data, _options, next) => new Promise<void>((resolve) => (finish = () => void next().then(resolve))),
    );
    const other = vi.spyOn(graphql, "resolveTransactionPlugin");
    const next = vi.fn(async () => {});

    const result = client.resolveTransactionPlugin()({} as never, {} as never, next);
    await vi.advanceTimersByTimeAsync(5_000);
    finish();
    await result;

    expect(other).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });
});

describe("circuit breaker", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Makes `times` calls; with unhealthySetup, gRPC fails each and GraphQL answers. */
  async function callTimes(client: SuiMultiClient, times: number) {
    for (let i = 0; i < times; i++) await client.getReferenceGasPrice();
  }

  function unhealthySetup(options: Partial<SuiMultiClientOptions> = {}) {
    const onHealthChange = vi.fn();
    const result = setup({ circuitBreaker: { failureThreshold: 3, cooldown: 10_000 }, onHealthChange, ...options });
    const grpcCall = vi.spyOn(result.grpc, "getReferenceGasPrice").mockRejectedValue(unavailable());
    const graphqlCall = vi
      .spyOn(result.graphql, "getReferenceGasPrice")
      .mockResolvedValue({ referenceGasPrice: "1000" });
    return { ...result, onHealthChange, grpcCall, graphqlCall };
  }

  it("tries an unhealthy transport last", async () => {
    vi.useFakeTimers();
    const { client, onHealthChange, grpcCall, onFallback } = unhealthySetup();
    await callTimes(client, 3);

    expect(onHealthChange).toHaveBeenCalledExactlyOnceWith({
      transport: "grpc",
      healthy: false,
      error: expect.any(RpcError),
    });
    expect(client.transportOrder("getReferenceGasPrice")).toEqual(["graphql", "grpc"]);
    expect(client.health().grpc).toEqual({ healthy: false, consecutiveFailures: 3, retryAt: Date.now() + 10_000 });

    grpcCall.mockClear();
    onFallback.mockClear();
    await client.getReferenceGasPrice();
    expect(grpcCall).not.toHaveBeenCalled();
    expect(onFallback).not.toHaveBeenCalled();
  });

  it("tries it first again after the cooldown and marks it healthy when it answers", async () => {
    vi.useFakeTimers();
    const { client, onHealthChange, grpcCall } = unhealthySetup();
    await callTimes(client, 3);

    vi.advanceTimersByTime(10_000);
    expect(client.transportOrder("getReferenceGasPrice")).toEqual(["grpc", "graphql"]);

    grpcCall.mockResolvedValue({ referenceGasPrice: "999" });
    await expect(client.getReferenceGasPrice()).resolves.toEqual({ referenceGasPrice: "999" });
    expect(onHealthChange).toHaveBeenLastCalledWith({ transport: "grpc", healthy: true });
    expect(client.health().grpc).toEqual({ healthy: true, consecutiveFailures: 0, retryAt: null });
  });

  it("restarts the cooldown when the retry fails", async () => {
    vi.useFakeTimers();
    const { client, onHealthChange } = unhealthySetup();
    await callTimes(client, 3);

    vi.advanceTimersByTime(10_000);
    await client.getReferenceGasPrice();

    expect(client.transportOrder("getReferenceGasPrice")).toEqual(["graphql", "grpc"]);
    expect(client.health().grpc.retryAt).toBe(Date.now() + 10_000);
    expect(onHealthChange).toHaveBeenCalledOnce();
  });

  it("does not count not-found answers or request errors", async () => {
    const { client, grpc, graphql } = setup({ circuitBreaker: { failureThreshold: 1 } });
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(notFound());
    vi.spyOn(graphql, "getTransaction").mockResolvedValue(tx("graphql"));
    vi.spyOn(grpc, "getReferenceGasPrice").mockRejectedValue(new RpcError("bad", "INVALID_ARGUMENT"));

    await client.getTransaction({ digest: DIGEST });
    await client.getReferenceGasPrice().catch(() => {});

    expect(client.health().grpc).toEqual({ healthy: true, consecutiveFailures: 0, retryAt: null });
  });

  it("leaves *-only preferences and pinned cursors alone", async () => {
    vi.useFakeTimers();
    const { client, grpc } = unhealthySetup({ methods: { getBalance: "grpc-only" } });
    await callTimes(client, 3);
    expect(client.transportOrder("getBalance")).toEqual(["grpc"]);

    const pinned = vi.spyOn(grpc, "listOwnedObjects").mockResolvedValue({
      objects: [],
      hasNextPage: false,
      cursor: null,
    } as never);
    await client.listOwnedObjects({ owner: "0x2", cursor: "grpc:abc" });
    expect(pinned).toHaveBeenCalled();
  });

  it("can be turned off and still reports failures", async () => {
    const { client, onHealthChange } = unhealthySetup({ circuitBreaker: false });
    await callTimes(client, 5);

    expect(client.transportOrder("getReferenceGasPrice")).toEqual(["grpc", "graphql"]);
    expect(client.health().grpc).toEqual({ healthy: true, consecutiveFailures: 5, retryAt: null });
    expect(onHealthChange).not.toHaveBeenCalled();
  });
});

describe("not found", () => {
  it("asks the other transport, which may still have pruned history", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(notFound());
    vi.spyOn(graphql, "getTransaction").mockResolvedValue(tx("graphql"));

    await expect(client.getTransaction({ digest: DIGEST })).resolves.toMatchObject({
      Transaction: { from: "graphql" },
    });
  });

  it("keeps the SDK's TransactionError when no transport has it", async () => {
    const { client, grpc, graphql } = setup();
    const last = notFound();
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(notFound());
    vi.spyOn(graphql, "getTransaction").mockRejectedValue(last);

    await expect(client.getTransaction({ digest: DIGEST })).rejects.toBe(last);
  });

  it("can be turned off", async () => {
    const { client, grpc, graphql } = setup({ fallbackOnNotFound: false });
    const error = notFound();
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(error);
    const other = vi.spyOn(graphql, "getTransaction");

    await expect(client.getTransaction({ digest: DIGEST })).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });

  it("lets waitForTransaction poll through both transports", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "getTransaction").mockRejectedValue(notFound());
    vi.spyOn(graphql, "getTransaction").mockRejectedValueOnce(notFound()).mockResolvedValue(tx("graphql"));

    await expect(client.waitForTransaction({ digest: DIGEST, pollSchedule: [0, 10] })).resolves.toMatchObject({
      Transaction: { from: "graphql" },
    });
  });
});

describe("cursors", () => {
  const page = (cursor: string | null) =>
    ({ objects: [], hasNextPage: cursor !== null, cursor }) as SuiClientTypes.ListOwnedObjectsResponse;
  const owner = "0x2";

  it("prefixes cursors with the transport that answered", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "listOwnedObjects").mockRejectedValue(unavailable());
    vi.spyOn(graphql, "listOwnedObjects").mockResolvedValue(page("abc"));

    await expect(client.listOwnedObjects({ owner })).resolves.toMatchObject({ cursor: "graphql:abc" });
  });

  it("keeps a null cursor null", async () => {
    const { client, grpc } = setup();
    vi.spyOn(grpc, "listOwnedObjects").mockResolvedValue(page(null));

    await expect(client.listOwnedObjects({ owner })).resolves.toMatchObject({ cursor: null });
  });

  it("sends the next page to the cursor's transport only, unprefixed", async () => {
    const { client, grpc, graphql } = setup();
    const preferred = vi.spyOn(grpc, "listOwnedObjects");
    const pinned = vi.spyOn(graphql, "listOwnedObjects").mockRejectedValue(unavailable());

    await expect(client.listOwnedObjects({ owner, cursor: "graphql:abc" })).rejects.toBeInstanceOf(RpcError);
    expect(preferred).not.toHaveBeenCalled();
    expect(pinned).toHaveBeenCalledWith(expect.objectContaining({ owner, cursor: "abc" }));
  });

  it("prefixes ledger cursors and pins after/before", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "listEvents").mockResolvedValue({
      events: [],
      hasNextPage: true,
      hasPreviousPage: false,
      startCursor: "s",
      endCursor: "e",
    } as never);
    const other = vi.spyOn(graphql, "listEvents");

    const result = await client.listEvents({ filter: {} as never, after: "grpc:x" });
    expect(result).toMatchObject({ startCursor: "grpc:s", endCursor: "grpc:e" });
    expect(grpc.listEvents).toHaveBeenCalledWith(expect.objectContaining({ filter: {}, after: "x" }));
    expect(other).not.toHaveBeenCalled();
  });

  it("rejects cursors from two transports in one request", async () => {
    const { client } = setup();
    await expect(
      client.listTransactions({ filter: {} as never, after: "grpc:a", before: "graphql:b" }),
    ).rejects.toBeInstanceOf(MixedCursorError);
  });

  it("passes unprefixed cursors through to the preferred order", async () => {
    const { client, grpc } = setup();
    vi.spyOn(grpc, "listOwnedObjects").mockResolvedValue(page(null));

    await client.listOwnedObjects({ owner, cursor: "raw" });
    expect(grpc.listOwnedObjects).toHaveBeenCalledWith(expect.objectContaining({ owner, cursor: "raw" }));
  });
});

describe("transaction resolution", () => {
  type Plugin = ReturnType<SuiMultiClient["resolveTransactionPlugin"]>;
  const run = (plugin: Plugin, next: () => Promise<void>) => plugin({} as never, {} as never, next);

  it("falls back when the resolver fails before handing over", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "resolveTransactionPlugin").mockReturnValue(async () => {
      throw unavailable();
    });
    vi.spyOn(graphql, "resolveTransactionPlugin").mockReturnValue(async (_data, _options, next) => next());
    const next = vi.fn(async () => {});

    await run(client.resolveTransactionPlugin(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("does not resolve again when a later plugin fails", async () => {
    const { client, grpc, graphql } = setup();
    vi.spyOn(grpc, "resolveTransactionPlugin").mockReturnValue(async (_data, _options, next) => next());
    const other = vi.spyOn(graphql, "resolveTransactionPlugin");
    const error = unavailable();

    await expect(
      run(client.resolveTransactionPlugin(), async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(other).not.toHaveBeenCalled();
  });
});

describe("streams", () => {
  it("run on the first transport of the streams preference", () => {
    const { client } = setup({ methods: { streams: "graphql-first" } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adapter = vi.spyOn(client.graphql.core as any, "createLedgerStreamAdapter").mockReturnValue({});
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (client.core as any).createLedgerStreamAdapter({ family: "events", options: {} });
    expect(adapter).toHaveBeenCalledWith({ family: "events", options: {} });
  });
});

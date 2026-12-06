import { TransactionError } from "@mysten/sui/client";
import { Transaction } from "@mysten/sui/transactions";
import { describe, expect, it, vi } from "vitest";

import { AllTransportsFailedError, SuiMultiClient, type FallbackEvent } from "../src/index.js";

/** Unreachable endpoints, to force a fallback. */
const DEAD_GRPC = { baseUrl: "https://127.0.0.1:2" };
const DEAD_GRAPHQL = { url: "https://127.0.0.1:1/graphql" };
/** An early testnet transaction that the public fullnode has pruned but GraphQL still serves. */
const PRUNED_DIGEST = "BwwTktCxZryxsRdQ8JqFNYKYZDLDCQ3L59LCtQzgJgEo";
const MISSING_DIGEST = "11111111111111111111111111111111";

describe("testnet", () => {
  it("serves the same chain on both transports", async () => {
    const client = new SuiMultiClient({ network: "testnet" });
    const { chainIdentifier } = await client.checkTransports();
    await expect(client.getChainIdentifier()).resolves.toEqual({ chainIdentifier });
  });

  it.each(["grpc-only", "graphql-only"] as const)("answers on %s", async (preference) => {
    const client = new SuiMultiClient({ network: "testnet", preference });
    const { referenceGasPrice } = await client.getReferenceGasPrice();
    expect(BigInt(referenceGasPrice)).toBeGreaterThan(0n);
  });

  it("falls back from a dead gRPC endpoint to GraphQL", async () => {
    const events: FallbackEvent[] = [];
    const client = new SuiMultiClient({ network: "testnet", grpc: DEAD_GRPC, onFallback: (e) => events.push(e) });

    await expect(client.getReferenceGasPrice()).resolves.toHaveProperty("referenceGasPrice");
    expect(events).toMatchObject([{ method: "getReferenceGasPrice", from: "grpc", to: "graphql" }]);
  });

  it("falls back from a dead GraphQL endpoint to gRPC", async () => {
    const onFallback = vi.fn();
    const client = new SuiMultiClient({
      network: "testnet",
      graphql: DEAD_GRAPHQL,
      preference: "graphql-first",
      onFallback,
    });

    await expect(client.getReferenceGasPrice()).resolves.toHaveProperty("referenceGasPrice");
    expect(onFallback).toHaveBeenCalledOnce();
  });

  it("reports every failure when both endpoints are dead", async () => {
    const client = new SuiMultiClient({ network: "testnet", grpc: DEAD_GRPC, graphql: DEAD_GRAPHQL });
    await expect(client.getReferenceGasPrice()).rejects.toBeInstanceOf(AllTransportsFailedError);
  });

  it("finds pruned history through GraphQL", async () => {
    const onFallback = vi.fn();
    const client = new SuiMultiClient({ network: "testnet", onFallback });

    const result = await client.getTransaction({ digest: PRUNED_DIGEST });
    expect(result.Transaction ?? result.FailedTransaction).toMatchObject({ digest: PRUNED_DIGEST });
    expect(onFallback).toHaveBeenCalledWith(expect.objectContaining({ from: "grpc", to: "graphql" }));
  });

  it("answers TransactionError for a transaction no transport has", async () => {
    const client = new SuiMultiClient({ network: "testnet" });
    const error = await client.getTransaction({ digest: MISSING_DIGEST }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TransactionError);
    expect(error).toMatchObject({ reason: "notFound" });
  });

  it("times out waitForTransaction for a missing transaction instead of inventing one", async () => {
    const client = new SuiMultiClient({ network: "testnet" });
    await expect(client.waitForTransaction({ digest: MISSING_DIGEST, timeout: 2_000 })).rejects.toThrow();
  });

  it.each(["grpc-first", "graphql-first"] as const)("pages %s through one transport", async (preference) => {
    const client = new SuiMultiClient({ network: "testnet", preference });
    const prefix = new RegExp(`^${preference === "grpc-first" ? "grpc" : "graphql"}:`);

    const first = await client.listCheckpoints({ limit: 2, order: "ascending" });
    expect(first.endCursor).toMatch(prefix);
    const second = await client.listCheckpoints({ limit: 2, order: "ascending", after: first.endCursor! });
    expect(second.endCursor).toMatch(prefix);
    expect(Number(second.checkpoints[0]!.sequenceNumber)).toBe(Number(first.checkpoints.at(-1)!.sequenceNumber) + 1);
  });

  it("keeps a GraphQL page sequence on GraphQL when gRPC is preferred", async () => {
    const graphqlFirst = new SuiMultiClient({ network: "testnet", preference: "graphql-first" });
    const page = await graphqlFirst.listCheckpoints({ limit: 2 });

    const grpcFirst = new SuiMultiClient({ network: "testnet" });
    const next = await grpcFirst.listCheckpoints({ limit: 2, after: page.endCursor! });
    expect(next.endCursor).toMatch(/^graphql:/);
  });

  it.each([
    ["gRPC", {}, 0],
    ["GraphQL after a gRPC failure", { grpc: DEAD_GRPC }, 1],
  ] as const)("builds a transaction over %s", async (_name, endpoints, expectedFallbacks) => {
    const onFallback = vi.fn();
    const client = new SuiMultiClient({ network: "testnet", ...endpoints, onFallback });
    const tx = new Transaction();
    // An unresolved object ID, so the build has to resolve it over the network. (`tx.object.clock()`
    // carries a ready reference and resolves without any request.)
    tx.moveCall({ target: "0x2::clock::timestamp_ms", arguments: [tx.object("0x6")] });

    const bytes = await tx.build({ client, onlyTransactionKind: true });
    expect(bytes.length).toBeGreaterThan(0);
    expect(onFallback).toHaveBeenCalledTimes(expectedFallbacks);
    if (expectedFallbacks) {
      expect(onFallback).toHaveBeenCalledWith(
        expect.objectContaining({ method: "resolveTransactionPlugin", from: "grpc", to: "graphql" }),
      );
    }
  });

  it.each(["grpc-only", "graphql-only"] as const)("streams checkpoints over %s", async (streams) => {
    const client = new SuiMultiClient({ network: "testnet", methods: { streams } });
    const signal = AbortSignal.timeout(30_000);
    const sequence: bigint[] = [];
    for await (const frame of client.streamCheckpoints({ signal })) {
      sequence.push(BigInt(frame.checkpoint.sequenceNumber));
      if (sequence.length === 3) break;
    }
    expect(sequence[1]! - sequence[0]!).toBe(1n);
    expect(sequence[2]! - sequence[1]!).toBe(1n);
  });
});

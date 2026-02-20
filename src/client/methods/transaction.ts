/**
 * @fileoverview Transaction-related methods for SuiMultiClient.
 * executeTransactionBlock is GRPC_ONLY by default. Others use preference with fallback.
 * Returns minimal { digest } when both transports fail.
 * @module client/methods/transaction
 */

import type {
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
  ExecuteTransactionBlockParams,
} from "@mysten/sui/client";
import type { GraphQLTransport, GrpcTransport } from "../../transport";
import { TransportPriority } from "../../types";
import type {
  GetTransactionBlockParams as TransportGetTxParams,
  MultiGetTransactionBlocksParams as TransportMultiGetTxParams,
  QueryTransactionBlocksParams as TransportQueryTxParams,
  ExecuteTransactionBlockTransportParams,
} from "../../transport/Transport";

/**
 * Executes getTransactionBlock with fallback between transports.
 */
export async function executeGetTransactionBlock(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetTransactionBlockParams
): Promise<SuiTransactionBlockResponse> {
  const transportParams: TransportGetTxParams = {
    digest: input.digest,
    options: input.options ?? undefined,
  };

  const tryGrpc = () => (grpc ? grpc.getTransactionBlock(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getTransactionBlock(transportParams).catch(() => null) : Promise.resolve(null));

  let result: SuiTransactionBlockResponse | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  if (!result) return { digest: input.digest };
  return result;
}

/**
 * Executes multiGetTransactionBlocks with fallback between transports.
 */
export async function executeMultiGetTransactionBlocks(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: MultiGetTransactionBlocksParams
): Promise<SuiTransactionBlockResponse[]> {
  const transportParams: TransportMultiGetTxParams = {
    digests: input.digests,
    options: input.options ?? undefined,
  };

  const tryGrpc = () => (grpc ? grpc.getTransactionBlocks(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getTransactionBlocks(transportParams).catch(() => null) : Promise.resolve(null));

  let result: SuiTransactionBlockResponse[] | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || input.digests.map((digest) => ({ digest }));
}

/**
 * Executes queryTransactionBlocks with fallback between transports.
 */
export async function executeQueryTransactionBlocks(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: QueryTransactionBlocksParams
): Promise<PaginatedTransactionResponse> {
  const transportParams: TransportQueryTxParams = {
    filter: input.filter ?? undefined,
    options: input.options ?? undefined,
    cursor: input.cursor ?? undefined,
    limit: input.limit ?? undefined,
    order: input.order ?? undefined,
  };

  const tryGrpc = () => (grpc ? grpc.queryTransactionBlocks(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.queryTransactionBlocks(transportParams).catch(() => null) : Promise.resolve(null));

  let result: PaginatedTransactionResponse | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: [], hasNextPage: false, nextCursor: null };
}

/**
 * Executes executeTransactionBlock with fallback between transports.
 */
export async function executeExecuteTransactionBlock(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: ExecuteTransactionBlockParams
): Promise<SuiTransactionBlockResponse> {
  const transportParams: ExecuteTransactionBlockTransportParams = {
    transactionBlock: input.transactionBlock,
    signature: input.signature,
    options: input.options ?? undefined,
    requestType: input.requestType ?? undefined,
  };

  if (preference === TransportPriority.GRPC_ONLY || preference === TransportPriority.GRPC_FIRST) {
    if (grpc) {
      try {
        return await grpc.executeTransactionBlock(transportParams);
      } catch (error) {
        if (preference === TransportPriority.GRPC_ONLY) throw error;
      }
    }
  }

  if (preference === TransportPriority.GRAPHQL_ONLY || preference === TransportPriority.GRAPHQL_FIRST || !grpc) {
    if (graphql) {
      try {
        return await graphql.executeTransactionBlock(transportParams);
      } catch (error) {
        if (preference === TransportPriority.GRAPHQL_ONLY) throw error;
      }
    }
  }

  throw new Error(`executeTransactionBlock failed on both transports`);
}

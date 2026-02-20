/**
 * @fileoverview Event-related methods for SuiMultiClient.
 * queryEvents uses SuiEventFilter (Transaction, Sender, MoveEventType, Package, etc.).
 * Returns empty paginated result when both transports fail.
 * @module client/methods/event
 */

import type { QueryEventsParams, PaginatedEvents } from "@mysten/sui/client";
import type { GraphQLTransport, GrpcTransport } from "../../transport";
import { TransportPriority } from "../../types";
import type { QueryEventsParams as TransportQueryEventsParams } from "../../transport/Transport";

/**
 * Executes queryEvents with fallback between transports.
 */
export async function executeQueryEvents(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: QueryEventsParams
): Promise<PaginatedEvents> {
  const transportParams: TransportQueryEventsParams = {
    query: input.query,
    cursor: input.cursor ?? undefined,
    limit: input.limit ?? undefined,
    order: input.order ?? undefined,
  };

  const tryGrpc = () => (grpc ? grpc.queryEvents(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.queryEvents(transportParams).catch(() => null) : Promise.resolve(null));

  let result: PaginatedEvents | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: [], hasNextPage: false, nextCursor: null };
}

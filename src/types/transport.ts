/**
 * @fileoverview Transport-related type definitions.
 * Defines how SuiMultiClient routes requests: GRPC_FIRST tries gRPC then GraphQL,
 * GRAPHQL_FIRST does the opposite. ONLY modes disable fallback.
 * @module types/transport
 */

/** Available transport types: graphql or gRPC. */
export type TransportType = "graphql" | "grpc";

/** Transport priority for method routing. */
export enum TransportPriority {
  GRPC_ONLY = "grpc-only",
  GRAPHQL_ONLY = "graphql-only",
  GRPC_FIRST = "grpc-first",
  GRAPHQL_FIRST = "graphql-first",
}

/** Maps method names to their preferred transport priority. */
export type MethodPreferences = Record<string, TransportPriority>;

/** Default transport preferences. Simple reads use gRPC; complex queries use GraphQL; executeTransactionBlock is gRPC only. */
export const DEFAULT_METHOD_PREFERENCES: MethodPreferences = {
  // Simple reads - gRPC preferred
  getObject: TransportPriority.GRPC_FIRST,
  multiGetObjects: TransportPriority.GRPC_FIRST,
  getBalance: TransportPriority.GRPC_FIRST,
  getAllBalances: TransportPriority.GRPC_FIRST,
  // GraphQL preferred for transactions (provides gasPrice, gasBudget, balanceChanges, objectChanges)
  getTransactionBlock: TransportPriority.GRAPHQL_FIRST,
  multiGetTransactionBlocks: TransportPriority.GRAPHQL_FIRST,
  getCheckpoint: TransportPriority.GRPC_FIRST,
  getLatestCheckpointSequenceNumber: TransportPriority.GRPC_FIRST,
  getDynamicFieldObject: TransportPriority.GRPC_FIRST,
  getReferenceGasPrice: TransportPriority.GRPC_FIRST,
  getChainIdentifier: TransportPriority.GRPC_FIRST,
  getCoinMetadata: TransportPriority.GRPC_FIRST,
  getTotalSupply: TransportPriority.GRPC_FIRST,
  getLatestSuiSystemState: TransportPriority.GRPC_FIRST,

  // Complex queries - GraphQL preferred
  getOwnedObjects: TransportPriority.GRAPHQL_FIRST,
  getCoins: TransportPriority.GRAPHQL_FIRST,
  getAllCoins: TransportPriority.GRAPHQL_FIRST,
  queryEvents: TransportPriority.GRAPHQL_FIRST,
  queryTransactionBlocks: TransportPriority.GRAPHQL_FIRST,
  getCheckpoints: TransportPriority.GRAPHQL_FIRST,
  getDynamicFields: TransportPriority.GRAPHQL_FIRST,

  // Write operations - gRPC only
  executeTransactionBlock: TransportPriority.GRPC_ONLY,
  dryRunTransactionBlock: TransportPriority.GRPC_FIRST,
  devInspectTransactionBlock: TransportPriority.GRPC_FIRST,

  // Streaming - gRPC only
  subscribeEvent: TransportPriority.GRPC_ONLY,
  subscribeTransaction: TransportPriority.GRPC_ONLY,
};

/**
 * @fileoverview Main entry point for sui-multi-client.
 * SuiMultiClient extends SuiClient. Overrides 16 methods; others use parent GraphQL transport.
 * Re-exports types and constants for consumer convenience.
 *
 * @packageDocumentation
 * @module sui-multi-client
 *
 * @example
 * ```typescript
 * import { SuiMultiClient, TransportPriority } from "sui-multi-client";
 *
 * const client = new SuiMultiClient({
 *   network: "mainnet",
 *   methodPreferences: {
 *     getBalance: TransportPriority.GRPC_FIRST,
 *   },
 * });
 *
 * const balance = await client.getBalance({ owner: "0x..." });
 * ```
 */

// Client
export { SuiMultiClient } from "./client";

// Our custom types
export type { ClientConfig, Network, TransportType, MethodPreferences, BalanceResponse } from "./types";
export { TransportPriority, DEFAULT_METHOD_PREFERENCES } from "./types";

// SDK types (re-export for convenience)
export type {
  SuiObjectDataOptions,
  SuiObjectData,
  SuiObjectResponse,
  ObjectOwner,
  GetObjectParams,
  MultiGetObjectsParams,
  GetBalanceParams,
  CoinBalance,
  GetOwnedObjectsParams,
  PaginatedObjectsResponse,
  GetDynamicFieldsParams,
  GetDynamicFieldObjectParams,
  DynamicFieldPage,
  DynamicFieldInfo,
  DynamicFieldName,
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  SuiTransactionBlockResponse,
  SuiTransactionBlockResponseOptions,
  PaginatedTransactionResponse,
  TransactionFilter,
  ExecuteTransactionBlockParams,
} from "@mysten/sui/client";

// Constants
export { GRAPHQL_ENDPOINTS, GRPC_ENDPOINTS } from "./constants";

// Transport (for advanced usage)
export { Transport, GraphQLTransport, GrpcTransport } from "./transport";

// Utilities (for advanced usage)
export { decodeBcsValue, serializeBcsValue, base64ToBytes, bytesToBase64 } from "./utils";

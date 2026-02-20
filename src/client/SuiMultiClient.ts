/**
 * @fileoverview Multi-transport Sui client supporting GraphQL and gRPC.
 * Extends SuiClient. Parent uses SuiClientGraphQLTransport for non-overridden methods.
 * Single custom endpoint disables fallback to avoid cross-network calls.
 * @module client/SuiMultiClient
 */

import { SuiClient } from "@mysten/sui/client";
import type {
  CoinBalance,
  SuiObjectResponse,
  GetObjectParams,
  MultiGetObjectsParams,
  GetOwnedObjectsParams,
  PaginatedObjectsResponse,
  GetDynamicFieldsParams,
  GetDynamicFieldObjectParams,
  DynamicFieldPage,
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
  ExecuteTransactionBlockParams,
  GetBalanceParams,
  GetAllBalancesParams,
  GetReferenceGasPriceParams,
  GetCoinsParams,
  GetCoinMetadataParams,
  GetCheckpointParams,
  PaginatedCoins,
  CoinMetadata,
  Checkpoint,
  QueryEventsParams,
  PaginatedEvents,
} from "@mysten/sui/client";
import { SuiClientGraphQLTransport } from "@mysten/graphql-transport";
import { ClientConfig, Network, TransportPriority, DEFAULT_METHOD_PREFERENCES } from "../types";
import { GraphQLTransport, GrpcTransport } from "../transport";
import { GRAPHQL_ENDPOINTS, GRPC_ENDPOINTS } from "../constants";
import * as BalanceMethods from "./methods/balance";
import * as ObjectMethods from "./methods/object";
import * as TransactionMethods from "./methods/transaction";
import * as CheckpointMethods from "./methods/checkpoint";
import * as EventMethods from "./methods/event";

/**
 * Multi-transport Sui client supporting both GraphQL and gRPC protocols.
 * Extends the official SuiClient for backward compatibility.
 *
 * @extends SuiClient
 * @example
 * ```typescript
 * const client = new SuiMultiClient({ network: "testnet" });
 * const balance = await client.getBalance({ owner: "0x..." });
 * const object = await client.getObject({ id: "0x..." });
 * ```
 */
export class SuiMultiClient extends SuiClient {
  private readonly config: ClientConfig;
  private readonly graphql: GraphQLTransport | null;
  private readonly grpc: GrpcTransport | null;
  private readonly forcedPriority: TransportPriority | null;

  /**
   * Creates a new SuiMultiClient instance.
   * @param config - Configuration options
   */
  constructor(config: ClientConfig = {}) {
    const network: Network = config.network || "mainnet";
    const hasCustomGraphql = !!config.graphqlEndpoint;
    const hasCustomGrpc = !!config.grpcEndpoint;
    const graphqlUrl = config.graphqlEndpoint || GRAPHQL_ENDPOINTS[network];
    const grpcUrl = config.grpcEndpoint || GRPC_ENDPOINTS[network];

    super({ transport: new SuiClientGraphQLTransport({ url: graphqlUrl }) });
    this.config = config;

    // If only one custom endpoint, disable fallback to prevent cross-network issues
    if (hasCustomGraphql && !hasCustomGrpc) {
      this.graphql = new GraphQLTransport(graphqlUrl);
      this.grpc = null;
      this.forcedPriority = TransportPriority.GRAPHQL_ONLY;
    } else if (hasCustomGrpc && !hasCustomGraphql) {
      this.graphql = null;
      this.grpc = new GrpcTransport(grpcUrl, network);
      this.forcedPriority = TransportPriority.GRPC_ONLY;
    } else {
      this.graphql = new GraphQLTransport(graphqlUrl);
      this.grpc = new GrpcTransport(grpcUrl, network);
      this.forcedPriority = null;
    }
  }

  /** @internal */
  private getPreference(method: string): TransportPriority {
    return this.forcedPriority ?? this.config.methodPreferences?.[method] ?? DEFAULT_METHOD_PREFERENCES[method] ?? TransportPriority.GRPC_FIRST;
  }

  // ============================================================================
  // Balance Methods
  // ============================================================================

  /**
   * Fetches the balance for a specific coin type.
   */
  override async getBalance(input: GetBalanceParams): Promise<CoinBalance> {
    return BalanceMethods.executeGetBalance(this.graphql, this.grpc, this.getPreference("getBalance"), input);
  }

  /**
   * Fetches all coin balances for an address.
   */
  override async getAllBalances(input: GetAllBalancesParams): Promise<CoinBalance[]> {
    return BalanceMethods.executeGetAllBalances(this.graphql, this.grpc, this.getPreference("getAllBalances"), input);
  }

  /**
   * Gets the reference gas price for the network.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  override async getReferenceGasPrice(input?: GetReferenceGasPriceParams): Promise<bigint> {
    return BalanceMethods.executeGetReferenceGasPrice(this.graphql, this.grpc, this.getPreference("getReferenceGasPrice"));
  }

  /**
   * Gets all Coin objects owned by an address.
   */
  override async getCoins(input: GetCoinsParams): Promise<PaginatedCoins> {
    return BalanceMethods.executeGetCoins(this.graphql, this.grpc, this.getPreference("getCoins"), input);
  }

  /**
   * Fetches CoinMetadata for a given coin type.
   */
  override async getCoinMetadata(input: GetCoinMetadataParams): Promise<CoinMetadata | null> {
    return BalanceMethods.executeGetCoinMetadata(this.graphql, this.grpc, this.getPreference("getCoinMetadata"), input);
  }

  // ============================================================================
  // Object Methods
  // ============================================================================

  /**
   * Fetches an object by ID.
   */
  override async getObject(input: GetObjectParams): Promise<SuiObjectResponse> {
    return ObjectMethods.executeGetObject(this.graphql, this.grpc, this.getPreference("getObject"), input);
  }

  /**
   * Fetches multiple objects by IDs.
   */
  override async multiGetObjects(input: MultiGetObjectsParams): Promise<SuiObjectResponse[]> {
    return ObjectMethods.executeMultiGetObjects(this.graphql, this.grpc, this.getPreference("multiGetObjects"), input);
  }

  /**
   * Fetches objects owned by an address.
   */
  override async getOwnedObjects(input: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    return ObjectMethods.executeGetOwnedObjects(this.graphql, this.grpc, this.getPreference("getOwnedObjects"), input);
  }

  /**
   * Lists dynamic fields of an object.
   */
  override async getDynamicFields(input: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    return ObjectMethods.executeGetDynamicFields(this.graphql, this.grpc, this.getPreference("getDynamicFields"), input);
  }

  /**
   * Fetches a specific dynamic field object by parent ID and field name.
   */
  override async getDynamicFieldObject(input: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    return ObjectMethods.executeGetDynamicFieldObject(this.graphql, this.grpc, this.getPreference("getDynamicFieldObject"), input);
  }

  // ============================================================================
  // Transaction Methods
  // ============================================================================

  /**
   * Fetches a transaction block by digest.
   */
  override async getTransactionBlock(input: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse> {
    return TransactionMethods.executeGetTransactionBlock(this.graphql, this.grpc, this.getPreference("getTransactionBlock"), input);
  }

  /**
   * Fetches multiple transaction blocks by digests.
   */
  override async multiGetTransactionBlocks(input: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]> {
    return TransactionMethods.executeMultiGetTransactionBlocks(this.graphql, this.grpc, this.getPreference("multiGetTransactionBlocks"), input);
  }

  /**
   * Queries transaction blocks with filters.
   */
  override async queryTransactionBlocks(input: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    return TransactionMethods.executeQueryTransactionBlocks(this.graphql, this.grpc, this.getPreference("queryTransactionBlocks"), input);
  }

  /**
   * Executes a signed transaction block.
   * Supports both gRPC and GraphQL transports based on preference.
   */
  override async executeTransactionBlock(input: ExecuteTransactionBlockParams): Promise<SuiTransactionBlockResponse> {
    return TransactionMethods.executeExecuteTransactionBlock(this.graphql, this.grpc, this.getPreference("executeTransactionBlock"), input);
  }

  // ============================================================================
  // Checkpoint Methods
  // ============================================================================

  /**
   * Returns information about a given checkpoint.
   */
  override async getCheckpoint(input: GetCheckpointParams): Promise<Checkpoint> {
    return CheckpointMethods.executeGetCheckpoint(this.graphql, this.grpc, this.getPreference("getCheckpoint"), input);
  }

  // ============================================================================
  // Event Methods
  // ============================================================================

  /**
   * Queries events with filters.
   */
  override async queryEvents(input: QueryEventsParams): Promise<PaginatedEvents> {
    return EventMethods.executeQueryEvents(this.graphql, this.grpc, this.getPreference("queryEvents"), input);
  }

  // ============================================================================
  // Utility Methods
  // ============================================================================

  /**
   * Checks the availability of transport endpoints.
   */
  async checkTransports(): Promise<{ graphql: boolean; grpc: boolean }> {
    const [graphql, grpc] = await Promise.all([this.graphql?.isAvailable() ?? false, this.grpc?.isAvailable() ?? false]);
    return { graphql, grpc };
  }

  /**
   * Gets the configured endpoints.
   */
  getEndpoints(): { graphql: string | null; grpc: string | null } {
    return { graphql: this.graphql?.getEndpoint() ?? null, grpc: this.grpc?.getEndpoint() ?? null };
  }
}

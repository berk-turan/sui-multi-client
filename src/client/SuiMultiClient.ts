/**
 * @fileoverview Multi-transport Sui client supporting GraphQL and gRPC.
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
} from "@mysten/sui/client";
import { SuiClientGraphQLTransport } from "@mysten/graphql-transport";
import { ClientConfig, Network, TransportPriority, DEFAULT_METHOD_PREFERENCES } from "../types";
import { GraphQLTransport, GrpcTransport } from "../transport";
import {
  GetOwnedObjectsParams as TransportOwnedObjectsParams,
  GetDynamicFieldsParams as TransportDynamicFieldsParams,
  GetDynamicFieldObjectParams as TransportDynamicFieldObjectParams,
  GetTransactionBlockParams as TransportGetTxParams,
  MultiGetTransactionBlocksParams as TransportMultiGetTxParams,
  QueryTransactionBlocksParams as TransportQueryTxParams,
  ExecuteTransactionBlockTransportParams,
} from "../transport/Transport";
import { GRAPHQL_ENDPOINTS, GRPC_ENDPOINTS } from "../constants";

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

  /** @internal */
  private async executeWithFallback<T>(pref: TransportPriority, grpcFn: () => Promise<T | null>, graphqlFn: () => Promise<T | null>): Promise<T | null> {
    const tryGrpc = () => (this.grpc ? grpcFn().catch(() => null) : Promise.resolve(null));
    const tryGraphQL = () => (this.graphql ? graphqlFn().catch(() => null) : Promise.resolve(null));

    if (pref === TransportPriority.GRPC_ONLY) return tryGrpc();
    if (pref === TransportPriority.GRAPHQL_ONLY) return tryGraphQL();
    if (pref === TransportPriority.GRPC_FIRST) return (await tryGrpc()) ?? tryGraphQL();
    return (await tryGraphQL()) ?? tryGrpc();
  }

  /**
   * Fetches the balance for a specific coin type.
   */
  override async getBalance(input: GetBalanceParams): Promise<CoinBalance> {
    const coinType: string | undefined = input.coinType ?? undefined;
    const result = await this.executeWithFallback(
      this.getPreference("getBalance"),
      () => this.grpc!.getBalance(input.owner, coinType),
      () => this.graphql!.getBalance(input.owner, coinType)
    );

    if (!result) throw new Error("Failed to get balance");
    return { coinType: result.coinType, coinObjectCount: result.coinObjectCount ?? 0, totalBalance: result.totalBalance, lockedBalance: {} };
  }

  /**
   * Fetches an object by ID.
   */
  override async getObject(input: GetObjectParams): Promise<SuiObjectResponse> {
    const result = await this.executeWithFallback(
      this.getPreference("getObject"),
      () => this.grpc!.getObject(input.id, input.options ?? undefined),
      () => this.graphql!.getObject(input.id, input.options ?? undefined)
    );
    return result || { data: null, error: { code: "notExists", object_id: input.id } };
  }

  /**
   * Fetches multiple objects by IDs.
   */
  override async multiGetObjects(input: MultiGetObjectsParams): Promise<SuiObjectResponse[]> {
    const result = await this.executeWithFallback(
      this.getPreference("multiGetObjects"),
      () => this.grpc!.getObjects(input.ids, input.options ?? undefined),
      () => this.graphql!.getObjects(input.ids, input.options ?? undefined)
    );
    return result || input.ids.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
  }

  /**
   * Fetches objects owned by an address.
   */
  override async getOwnedObjects(input: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    const transportParams: TransportOwnedObjectsParams = {
      owner: input.owner,
      options: input.options ?? undefined,
      cursor: input.cursor ?? undefined,
      limit: input.limit ?? undefined,
    };

    if (input.filter) {
      const filter = input.filter;
      if ("StructType" in filter) {
        transportParams.filter = { structType: filter.StructType };
      } else if ("Package" in filter) {
        transportParams.filter = { objectType: filter.Package };
      }
    }

    const result = await this.executeWithFallback(
      this.getPreference("getOwnedObjects"),
      () => this.grpc!.getOwnedObjects(transportParams),
      () => this.graphql!.getOwnedObjects(transportParams)
    );

    return result || { data: [], hasNextPage: false, nextCursor: null };
  }

  /**
   * Lists dynamic fields of an object.
   */
  override async getDynamicFields(input: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    const transportParams: TransportDynamicFieldsParams = {
      parentId: input.parentId,
      cursor: input.cursor ?? undefined,
      limit: input.limit ?? undefined,
    };

    const result = await this.executeWithFallback(
      this.getPreference("getDynamicFields"),
      () => this.grpc!.getDynamicFields(transportParams),
      () => this.graphql!.getDynamicFields(transportParams)
    );

    return result || { data: [], hasNextPage: false, nextCursor: null };
  }

  /**
   * Fetches a specific dynamic field object by parent ID and field name.
   */
  override async getDynamicFieldObject(input: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    const transportParams: TransportDynamicFieldObjectParams = {
      parentId: input.parentId,
      name: input.name,
    };

    const result = await this.executeWithFallback(
      this.getPreference("getDynamicFieldObject"),
      () => this.grpc!.getDynamicFieldObject(transportParams),
      () => this.graphql!.getDynamicFieldObject(transportParams)
    );

    return result || { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: input.parentId } };
  }

  /**
   * Fetches a transaction block by digest.
   */
  override async getTransactionBlock(input: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse> {
    const transportParams: TransportGetTxParams = {
      digest: input.digest,
      options: input.options ?? undefined,
    };

    const result = await this.executeWithFallback(
      this.getPreference("getTransactionBlock"),
      () => this.grpc!.getTransactionBlock(transportParams),
      () => this.graphql!.getTransactionBlock(transportParams)
    );

    return result || { digest: input.digest };
  }

  /**
   * Fetches multiple transaction blocks by digests.
   */
  override async multiGetTransactionBlocks(input: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]> {
    const transportParams: TransportMultiGetTxParams = {
      digests: input.digests,
      options: input.options ?? undefined,
    };

    const result = await this.executeWithFallback(
      this.getPreference("multiGetTransactionBlocks"),
      () => this.grpc!.getTransactionBlocks(transportParams),
      () => this.graphql!.getTransactionBlocks(transportParams)
    );

    return result || input.digests.map((digest) => ({ digest }));
  }

  /**
   * Queries transaction blocks with filters.
   */
  override async queryTransactionBlocks(input: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    const transportParams: TransportQueryTxParams = {
      filter: input.filter ?? undefined,
      options: input.options ?? undefined,
      cursor: input.cursor ?? undefined,
      limit: input.limit ?? undefined,
      order: input.order ?? undefined,
    };

    const result = await this.executeWithFallback(
      this.getPreference("queryTransactionBlocks"),
      () => this.grpc!.queryTransactionBlocks(transportParams),
      () => this.graphql!.queryTransactionBlocks(transportParams)
    );

    return result || { data: [], hasNextPage: false, nextCursor: null };
  }

  /**
   * Executes a signed transaction block.
   * Supports both gRPC and GraphQL transports based on preference.
   */
  override async executeTransactionBlock(input: ExecuteTransactionBlockParams): Promise<SuiTransactionBlockResponse> {
    const pref = this.getPreference("executeTransactionBlock");

    // Convert ExecuteTransactionBlockParams to transport params
    const transportParams: ExecuteTransactionBlockTransportParams = {
      transactionBlock: input.transactionBlock,
      signature: input.signature,
      options: input.options ?? undefined,
      requestType: input.requestType ?? undefined,
    };

    // Try gRPC first if available and preferred
    if (pref === TransportPriority.GRPC_ONLY || pref === TransportPriority.GRPC_FIRST) {
      if (this.grpc) {
        try {
          return await this.grpc.executeTransactionBlock(transportParams);
        } catch (error) {
          if (pref === TransportPriority.GRPC_ONLY) {
            throw error;
          }
          // Fallback to GraphQL if gRPC fails and not GRPC_ONLY
        }
      }
    }

    // Use GraphQL transport if preferred or gRPC not available
    if (pref === TransportPriority.GRAPHQL_ONLY || pref === TransportPriority.GRAPHQL_FIRST || !this.grpc) {
      if (this.graphql) {
        try {
          const graphqlParams: ExecuteTransactionBlockTransportParams = {
            transactionBlock: input.transactionBlock,
            signature: input.signature,
            options: input.options ?? undefined,
            requestType: input.requestType ?? undefined,
          };
          return await this.graphql.executeTransactionBlock(graphqlParams);
        } catch (error) {
          if (pref === TransportPriority.GRAPHQL_ONLY) {
            throw error;
          }
          // Fallback to parent if GraphQL fails and not GRAPHQL_ONLY
        }
      }
      // Fallback to parent SuiClient if GraphQL transport not available
      return super.executeTransactionBlock(input);
    }

    // Final fallback to parent (GraphQL)
    return super.executeTransactionBlock(input);
  }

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

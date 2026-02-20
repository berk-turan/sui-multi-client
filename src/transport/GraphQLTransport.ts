/**
 * @fileoverview GraphQL transport implementation for Sui network.
 * Delegates to handlers (Balance, Object, Transaction, Event, DynamicField).
 * EventHandler fetches transaction first when querying by digest (GraphQL Beta limitation).
 * @module transport/GraphQLTransport
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import type {
  SuiObjectDataOptions,
  SuiObjectResponse,
  PaginatedObjectsResponse,
  DynamicFieldPage,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
  PaginatedCoins,
  CoinMetadata,
  Checkpoint,
  PaginatedEvents,
} from "@mysten/sui/client";
import {
  Transport,
  GetOwnedObjectsParams,
  GetDynamicFieldsParams,
  GetDynamicFieldObjectParams,
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  ExecuteTransactionBlockTransportParams,
  GetCoinsParams,
  GetCheckpointParams,
  QueryEventsParams,
} from "./Transport";
import { BalanceResponse } from "../types";
import { HEALTH_CHECK_QUERY } from "./graphql/queries";
import {
  GraphQLBalanceHandler,
  GraphQLObjectHandler,
  GraphQLDynamicFieldHandler,
  GraphQLTransactionHandler,
  GraphQLEventHandler,
} from "./handlers/graphql";

/**
 * GraphQL transport implementation using Sui's official GraphQL API.
 * @extends Transport
 */
export class GraphQLTransport extends Transport {
  private readonly client: SuiGraphQLClient;
  private readonly balanceHandler: GraphQLBalanceHandler;
  private readonly objectHandler: GraphQLObjectHandler;
  private readonly dynamicFieldHandler: GraphQLDynamicFieldHandler;
  private readonly transactionHandler: GraphQLTransactionHandler;
  private readonly eventHandler: GraphQLEventHandler;

  constructor(endpoint: string) {
    super(endpoint);
    this.client = new SuiGraphQLClient({ url: endpoint });
    this.balanceHandler = new GraphQLBalanceHandler(this.client);
    this.objectHandler = new GraphQLObjectHandler(this.client);
    this.dynamicFieldHandler = new GraphQLDynamicFieldHandler(this.client, this.objectHandler);
    this.transactionHandler = new GraphQLTransactionHandler(this.client, this);
    this.eventHandler = new GraphQLEventHandler(this.client, async (params) => {
      const tx = await this.getTransactionBlock(params);
      return tx ? { events: tx.events || null } : null;
    });
  }

  async isAvailable(): Promise<boolean> {
    try {
      return !(await this.client.query({ query: HEALTH_CHECK_QUERY })).errors;
    } catch {
      return false;
    }
  }

  async getBalance(owner: string, coinType = "0x2::sui::SUI"): Promise<BalanceResponse | null> {
    return this.balanceHandler.getBalance(owner, coinType);
  }

  async getAllBalances(owner: string): Promise<BalanceResponse[]> {
    return this.balanceHandler.getAllBalances(owner);
  }

  async getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse> {
    return this.objectHandler.getObject(objectId, options);
  }

  async getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]> {
    return this.objectHandler.getObjects(objectIds, options);
  }

  async getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    return this.objectHandler.getOwnedObjects(params);
  }

  async getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    return this.dynamicFieldHandler.getDynamicFields(params);
  }

  async getDynamicFieldObject(params: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    return this.dynamicFieldHandler.getDynamicFieldObject(params);
  }

  async getTransactionBlock(params: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse | null> {
    return this.transactionHandler.getTransactionBlock(params);
  }

  async getTransactionBlocks(params: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]> {
    return this.transactionHandler.getTransactionBlocks(params);
  }

  async queryTransactionBlocks(params: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    return this.transactionHandler.queryTransactionBlocks(params);
  }

  async executeTransactionBlock(params: ExecuteTransactionBlockTransportParams): Promise<SuiTransactionBlockResponse> {
    return this.transactionHandler.executeTransactionBlock(params);
  }

  async getReferenceGasPrice(): Promise<bigint> {
    return this.balanceHandler.getReferenceGasPrice();
  }

  async getCoins(params: GetCoinsParams): Promise<PaginatedCoins> {
    return this.balanceHandler.getCoins(params.owner, params.coinType, params.cursor, params.limit);
  }

  async getCoinMetadata(coinType: string): Promise<CoinMetadata | null> {
    return this.balanceHandler.getCoinMetadata(coinType);
  }

  async getCheckpoint(params: GetCheckpointParams): Promise<Checkpoint> {
    return this.transactionHandler.getCheckpoint(params);
  }

  async queryEvents(params: QueryEventsParams): Promise<PaginatedEvents> {
    return this.eventHandler.queryEvents(params);
  }
}

/**
 * @fileoverview gRPC transport implementation for Sui network.
 * @module transport/GrpcTransport
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type {
  SuiObjectDataOptions,
  SuiObjectResponse,
  PaginatedObjectsResponse,
  DynamicFieldPage,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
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
} from "./Transport";
import { BalanceResponse, Network } from "../types";
import { GrpcBalanceHandler, GrpcObjectHandler, GrpcDynamicFieldHandler, GrpcTransactionHandler } from "./handlers/grpc";

/**
 * gRPC transport implementation using Sui's official gRPC API.
 * @extends Transport
 */
export class GrpcTransport extends Transport {
  private readonly client: SuiGrpcClient;
  private readonly balanceHandler: GrpcBalanceHandler;
  private readonly objectHandler: GrpcObjectHandler;
  private readonly dynamicFieldHandler: GrpcDynamicFieldHandler;
  private readonly transactionHandler: GrpcTransactionHandler;

  constructor(endpoint: string, network: Network = "mainnet") {
    super(endpoint);
    this.client = new SuiGrpcClient({ network, baseUrl: endpoint });
    this.balanceHandler = new GrpcBalanceHandler(this.client);
    this.objectHandler = new GrpcObjectHandler(this.client);
    this.dynamicFieldHandler = new GrpcDynamicFieldHandler(this.client, this.objectHandler);
    this.transactionHandler = new GrpcTransactionHandler(this.client, this);
  }

  async isAvailable(): Promise<boolean> {
    try {
      await this.client.core.getReferenceGasPrice();
      return true;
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
}

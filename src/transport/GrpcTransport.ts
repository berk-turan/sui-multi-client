/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @fileoverview gRPC transport implementation for Sui network.
 * getCoins and getCheckpoint are implemented here (not in handlers) due to gRPC-specific response mapping.
 * Handlers handle most methods; complex mappings like Checkpoint use any for gRPC protobuf flexibility.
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
import { BalanceResponse, Network } from "../types";
import { GrpcBalanceHandler, GrpcObjectHandler, GrpcDynamicFieldHandler, GrpcTransactionHandler, GrpcEventHandler } from "./handlers/grpc";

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
  private readonly eventHandler: GrpcEventHandler;

  constructor(endpoint: string, network: Network = "mainnet") {
    super(endpoint);
    this.client = new SuiGrpcClient({ network, baseUrl: endpoint });
    this.balanceHandler = new GrpcBalanceHandler(this.client);
    this.objectHandler = new GrpcObjectHandler(this.client);
    this.dynamicFieldHandler = new GrpcDynamicFieldHandler(this.client, this.objectHandler);
    this.transactionHandler = new GrpcTransactionHandler(this.client, this);
    this.eventHandler = new GrpcEventHandler(this.client, async (params) => {
      const tx = await this.getTransactionBlock(params);
      return tx ? { events: tx.events || null, timestampMs: tx.timestampMs || undefined } : null;
    });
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

  async getReferenceGasPrice(): Promise<bigint> {
    const result = await this.client.core.getReferenceGasPrice();
    // gRPC core client returns GetReferenceGasPriceResponse with referenceGasPrice field
    return BigInt(result.referenceGasPrice ?? "0");
  }

  async getCoins(params: GetCoinsParams): Promise<PaginatedCoins> {
    const result = await this.client.core.getCoins({
      address: params.owner,
      coinType: params.coinType ?? "0x2::sui::SUI",
      ...(params.cursor && { cursor: params.cursor }),
      ...(params.limit && { limit: params.limit }),
    });
    // Convert gRPC GetCoinsResponse (CoinResponse[]) to PaginatedCoins format (CoinStruct[])
    // CoinResponse extends ObjectResponse, so we need to extract coinType from the object data
    const coinType = params.coinType ?? "0x2::sui::SUI";
    return {
      data: (result.objects ?? []).map((coin) => ({
        coinObjectId: coin.id ?? "",
        coinType: coinType, // Use the requested coinType
        balance: coin.balance ?? "0",
        digest: coin.digest ?? "",
        previousTransaction: coin.previousTransaction ?? "",
        version: coin.version ?? "",
      })),
      nextCursor: result.cursor ?? null,
      hasNextPage: result.hasNextPage ?? false,
    };
  }

  async getCoinMetadata(coinType: string): Promise<CoinMetadata | null> {
    const result = await this.client.stateService.getCoinInfo({ coinType });
    const { response } = result;
    if (!response || !response.metadata) return null;

    // Convert gRPC CoinMetadata to CoinMetadata format
    const metadata = response.metadata;
    return {
      decimals: metadata.decimals ?? 0,
      name: metadata.name ?? "",
      symbol: metadata.symbol ?? "",
      description: metadata.description ?? "",
      iconUrl: metadata.iconUrl ?? null,
      id: metadata.id ?? null,
    };
  }

  async getCheckpoint(params: GetCheckpointParams): Promise<Checkpoint> {
    // Parse checkpoint ID - can be sequence number or digest
    const checkpointId = params.id.includes("0x")
      ? { oneofKind: "digest" as const, digest: params.id }
      : { oneofKind: "sequenceNumber" as const, sequenceNumber: BigInt(params.id) };

    const result = await this.client.ledgerService.getCheckpoint({
      checkpointId,
    });
    const { response } = result;
    if (!response || !response.checkpoint) {
      throw new Error(`Checkpoint ${params.id} not found: ${!response ? "No response" : "No checkpoint in response"}`);
    }

    const grpcCheckpoint = response.checkpoint;

    // gRPC Checkpoint can have summary directly or in a different structure
    // Try to get summary from different possible locations
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let summary = (grpcCheckpoint as any).summary;
    if (!summary && (grpcCheckpoint as any).data) {
      summary = (grpcCheckpoint as any).data.summary;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (!summary && (grpcCheckpoint as any).sequenceNumber !== undefined) {
      // If summary is not available, try to construct minimal checkpoint from available fields
      // This is a fallback for cases where summary is not in the response
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cp = grpcCheckpoint as any;
      summary = {
        sequenceNumber: cp.sequenceNumber,
        epoch: cp.epoch,
        digest: cp.digest,
        totalNetworkTransactions: cp.networkTotalTransactions,
        previousDigest: cp.previousDigest,
        timestamp: cp.timestamp,
        epochRollingGasCostSummary: cp.epochRollingGasCostSummary,
        commitments: cp.commitments,
      };
    }

    if (!summary) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      throw new Error(`Checkpoint ${params.id}: No summary in checkpoint response. Available fields: ${Object.keys(grpcCheckpoint as any).join(", ")}`);
    }

    // Extract transaction digests from ExecutedTransaction array or CheckpointContents
    const transactionDigests: string[] = [];
    if (grpcCheckpoint.transactions && grpcCheckpoint.transactions.length > 0) {
      // ExecutedTransaction[] has digest field directly
      for (const tx of grpcCheckpoint.transactions) {
        if (tx.digest) {
          transactionDigests.push(tx.digest);
        }
      }
    } else if (grpcCheckpoint.contents?.transactions) {
      // Transactions are in CheckpointContents (CheckpointedTransactionInfo[])
      for (const tx of grpcCheckpoint.contents.transactions) {
        if (tx.transaction) {
          transactionDigests.push(tx.transaction);
        }
      }
    }

    // Map gRPC checkpoint fields to SuiClient Checkpoint format
    const checkpointResult: Checkpoint = {
      epoch: summary.epoch?.toString() ?? "0",
      sequenceNumber: summary.sequenceNumber?.toString() ?? "0",
      digest: grpcCheckpoint.digest ?? summary.digest ?? "",
      networkTotalTransactions: summary.totalNetworkTransactions?.toString() ?? "0",
      previousDigest: summary.previousDigest ?? undefined,
      epochRollingGasCostSummary: summary.epochRollingGasCostSummary
        ? {
            computationCost: summary.epochRollingGasCostSummary.computationCost?.toString() ?? "0",
            storageCost: summary.epochRollingGasCostSummary.storageCost?.toString() ?? "0",
            storageRebate: summary.epochRollingGasCostSummary.storageRebate?.toString() ?? "0",
            nonRefundableStorageFee: summary.epochRollingGasCostSummary.nonRefundableStorageFee?.toString() ?? "0",
          }
        : {
            computationCost: "0",
            storageCost: "0",
            storageRebate: "0",
            nonRefundableStorageFee: "0",
          },
      timestampMs: summary.timestamp?.seconds ? (Number(summary.timestamp.seconds) * 1000 + (summary.timestamp.nanos ?? 0) / 1000000).toString() : "0",
      transactions: transactionDigests,
      checkpointCommitments:
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        summary.commitments?.map((c: any) => {
          // Convert string digest to number[] for ECMHLiveObjectSetDigest
          const digestBytes = c.digest ? Array.from(new TextEncoder().encode(c.digest)) : [];
          return {
            ECMHLiveObjectSetDigest: { digest: digestBytes },
          };
        }) ?? [],
      validatorSignature: grpcCheckpoint.signature ? JSON.stringify(grpcCheckpoint.signature) : "",
    };

    return checkpointResult;
  }

  async queryEvents(params: QueryEventsParams): Promise<PaginatedEvents> {
    return this.eventHandler.queryEvents(params);
  }
}

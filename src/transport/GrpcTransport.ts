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
  DynamicFieldInfo,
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
import { decodeBcsValue, bytesToBase64, formatGrpcObject, buildGrpcReadMask, formatGrpcTransaction } from "../utils";

/**
 * gRPC transport implementation using Sui's official gRPC API.
 * @extends Transport
 */
export class GrpcTransport extends Transport {
  private readonly client: SuiGrpcClient;

  constructor(endpoint: string, network: Network = "mainnet") {
    super(endpoint);
    this.client = new SuiGrpcClient({ network, baseUrl: endpoint });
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
    try {
      const { balance } = await this.client.core.getBalance({ address: owner, coinType });
      return balance ? { coinType: balance.coinType, totalBalance: balance.balance } : null;
    } catch {
      return null;
    }
  }

  async getAllBalances(owner: string): Promise<BalanceResponse[]> {
    try {
      const result = await this.client.stateService.listBalances({
        owner,
      });
      return (
        result.response.balances?.map((balance) => ({
          coinType: balance.coinType || "",
          totalBalance: balance.balance?.toString() || "0",
        })) || []
      );
    } catch {
      return [];
    }
  }

  async getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse> {
    return (await this.getObjects([objectId], options))[0] ?? { data: null, error: { code: "notExists", object_id: objectId } };
  }

  async getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]> {
    if (!objectIds.length) return [];

    try {
      const { response } = await this.client.ledgerService.batchGetObjects({
        requests: objectIds.map((id) => ({ objectId: id })),
        readMask: { paths: buildGrpcReadMask(options) },
      });

      return response.objects.map((obj, i) => {
        const r = obj.result;
        if (r.oneofKind !== "object" || !r.object) {
          return { data: null, error: { code: "notExists" as const, object_id: objectIds[i] } };
        }
        return { data: formatGrpcObject(r.object, options) };
      });
    } catch {
      return objectIds.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
    }
  }

  async getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    try {
      const { response } = await this.client.stateService.listOwnedObjects({
        owner: params.owner,
        objectType: params.filter?.structType || params.filter?.objectType,
        pageSize: params.limit || 50,
        pageToken: params.cursor ? Buffer.from(params.cursor, "base64") : undefined,
        readMask: { paths: buildGrpcReadMask(params.options) },
      });

      const data: SuiObjectResponse[] = (response.objects || []).map((obj) => ({
        data: formatGrpcObject(obj, params.options),
      }));

      return {
        data,
        hasNextPage: !!response.nextPageToken?.length,
        nextCursor: response.nextPageToken?.length ? Buffer.from(response.nextPageToken).toString("base64") : null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  async getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    try {
      const { response } = await this.client.stateService.listDynamicFields({
        parent: params.parentId,
        pageSize: params.limit || 50,
        pageToken: params.cursor ? Buffer.from(params.cursor, "base64") : undefined,
        readMask: { paths: ["parent", "field_id", "kind", "name", "value_type", "child_id"] },
      });

      const data: DynamicFieldInfo[] = (response.dynamicFields || []).map((field) => {
        const nameType = field.name?.name || "";
        const nameValue = field.name?.value ? decodeBcsValue(nameType, field.name.value) : null;
        const isObjectField = field.kind === 2; // OBJECT = 2

        return {
          name: { type: nameType, value: nameValue },
          bcsName: field.name?.value ? bytesToBase64(field.name.value) : "",
          type: isObjectField ? "DynamicObject" : "DynamicField",
          objectType: field.valueType || "",
          objectId: field.fieldId || "",
          version: field.fieldObject?.version ? String(field.fieldObject.version) : "0",
          digest: field.fieldObject?.digest || "",
        } as DynamicFieldInfo;
      });

      return {
        data,
        hasNextPage: !!response.nextPageToken?.length,
        nextCursor: response.nextPageToken?.length ? Buffer.from(response.nextPageToken).toString("base64") : null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  async getDynamicFieldObject(params: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    try {
      const { response } = await this.client.stateService.listDynamicFields({
        parent: params.parentId,
        pageSize: 100,
        readMask: { paths: ["parent", "field_id", "kind", "name", "value_type", "child_id"] },
      });

      const targetType = params.name.type;
      const targetValue = params.name.value;

      for (const field of response.dynamicFields || []) {
        const nameType = field.name?.name || "";
        if (nameType !== targetType) continue;

        const nameValue = field.name?.value ? decodeBcsValue(nameType, field.name.value) : null;
        if (JSON.stringify(nameValue) === JSON.stringify(targetValue)) {
          const objectId = field.childId || field.fieldId;
          if (objectId) {
            return this.getObject(objectId, { showContent: true, showType: true, showOwner: true });
          }
        }
      }

      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    } catch {
      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    }
  }

  async getTransactionBlock(params: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse | null> {
    try {
      const { response } = await this.client.ledgerService.getTransaction({
        digest: params.digest,
        readMask: { paths: this.buildTransactionReadMask(params.options) },
      });

      if (!response.transaction) return null;
      return formatGrpcTransaction(response.transaction, params.options);
    } catch {
      return null;
    }
  }

  async getTransactionBlocks(params: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]> {
    if (!params.digests.length) return [];

    try {
      const { response } = await this.client.ledgerService.batchGetTransactions({
        digests: params.digests,
        readMask: { paths: this.buildTransactionReadMask(params.options) },
      });

      return response.transactions.map((tx) => {
        const r = tx.result;
        if (r.oneofKind !== "transaction" || !r.transaction) {
          return { digest: "" };
        }
        return formatGrpcTransaction(r.transaction, params.options);
      });
    } catch {
      return params.digests.map(() => ({ digest: "" }));
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async queryTransactionBlocks(_params: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    // gRPC doesn't have a direct query endpoint, return empty
    // This will fallback to GraphQL in SuiMultiClient
    return { data: [], hasNextPage: false, nextCursor: null };
  }

  async executeTransactionBlock(params: ExecuteTransactionBlockTransportParams): Promise<SuiTransactionBlockResponse> {
    try {
      // Convert transaction block to Uint8Array if it's a string (base64)
      const txBytes = typeof params.transactionBlock === "string" ? new Uint8Array(Buffer.from(params.transactionBlock, "base64")) : params.transactionBlock;

      // Convert signature(s) to base64 strings if they're Uint8Array
      const signatureStrings = Array.isArray(params.signature)
        ? params.signature.map((sig) => (typeof sig === "string" ? sig : Buffer.from(sig).toString("base64")))
        : [typeof params.signature === "string" ? params.signature : Buffer.from(params.signature).toString("base64")];

      // Execute transaction without readMask (following example implementation pattern)
      // The response will include all transaction data by default
      const { response } = await this.client.transactionExecutionService.executeTransaction({
        transaction: {
          bcs: {
            value: txBytes,
          },
        },
        signatures: signatureStrings.map((sig) => {
          const sigBytes = typeof sig === "string" ? new Uint8Array(Buffer.from(sig, "base64")) : sig;
          return {
            bcs: {
              value: sigBytes,
            },
            signature: {
              oneofKind: undefined,
            },
          };
        }),
      });

      // Extract digest from response (following example implementation pattern)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const transaction = response.transaction as any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const execResponse = response as any;
      const digest = execResponse.digest || transaction?.effects?.transactionDigest || transaction?.digest || execResponse.transactionDigest;

      if (!transaction && !digest) {
        throw new Error("Transaction execution failed: no transaction or digest in response");
      }

      // If we have a digest but no transaction, return minimal response
      if (!transaction && digest) {
        return { digest };
      }

      // Format the response using our transaction formatter
      // Ensure digest is set in transaction object if missing
      if (transaction && !transaction.digest && digest) {
        transaction.digest = digest;
      }

      const formattedResponse = formatGrpcTransaction(transaction, params.options);

      // If checkpoint is missing, try to fetch full transaction details (similar to GraphQL)
      // This ensures checkpoint is available after indexing
      if (!formattedResponse.checkpoint && digest) {
        try {
          // Wait a bit for indexing, then fetch full transaction details
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const fullTx = await this.getTransactionBlock({ digest, options: params.options });
          if (fullTx?.checkpoint) {
            formattedResponse.checkpoint = fullTx.checkpoint;
          }
        } catch {
          // Ignore errors, checkpoint might not be available yet
        }
      }

      return formattedResponse;
    } catch (error) {
      throw new Error(`gRPC transaction execution failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Builds readMask paths for transaction queries based on options. */
  private buildTransactionReadMask(options?: {
    showInput?: boolean;
    showEffects?: boolean;
    showEvents?: boolean;
    showBalanceChanges?: boolean;
    showObjectChanges?: boolean;
  }): string[] {
    // ExecutedTransaction fields: digest, transaction, signatures, effects, events, checkpoint, timestamp, balance_changes, objects
    const paths = ["digest"];
    if (options?.showInput) {
      paths.push("transaction", "signatures");
    }
    if (options?.showEffects) {
      paths.push("effects", "checkpoint", "timestamp");
    }
    if (options?.showEvents) {
      paths.push("events");
    }
    if (options?.showBalanceChanges) {
      paths.push("balance_changes");
    }
    if (options?.showObjectChanges) {
      paths.push("objects");
    }
    return paths;
  }
}

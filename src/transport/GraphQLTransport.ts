/**
 * @fileoverview GraphQL transport implementation for Sui network.
 * @module transport/GraphQLTransport
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { parse } from "graphql/language/parser";
import type {
  SuiObjectDataOptions,
  SuiObjectResponse,
  PaginatedObjectsResponse,
  DynamicFieldPage,
  DynamicFieldInfo,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
} from "@mysten/sui/client";
import { deriveDynamicFieldID } from "@mysten/sui/utils";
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
import { BalanceResponse } from "../types";
import { serializeBcsValue, base64ToBytes, formatGraphQLObject, formatGraphQLTransaction } from "../utils";
import {
  GET_BALANCE_QUERY,
  GET_ALL_BALANCES_QUERY,
  HEALTH_CHECK_QUERY,
  GET_OBJECT_QUERY,
  GET_OBJECTS_QUERY,
  GET_OWNED_OBJECTS_QUERY,
  GET_DYNAMIC_FIELDS_QUERY,
  GET_TRANSACTION_BLOCK_QUERY,
  QUERY_TRANSACTION_BLOCKS_QUERY,
  EXECUTE_TRANSACTION_MUTATION,
  TRANSACTION_FIELDS_FRAGMENT,
} from "./graphql/queries";

/**
 * GraphQL transport implementation using Sui's official GraphQL API.
 * @extends Transport
 */
export class GraphQLTransport extends Transport {
  private readonly client: SuiGraphQLClient;

  constructor(endpoint: string) {
    super(endpoint);
    this.client = new SuiGraphQLClient({ url: endpoint });
  }

  async isAvailable(): Promise<boolean> {
    try {
      return !(await this.client.query({ query: HEALTH_CHECK_QUERY })).errors;
    } catch {
      return false;
    }
  }

  async getBalance(owner: string, coinType = "0x2::sui::SUI"): Promise<BalanceResponse | null> {
    try {
      const result = await this.client.query({ query: GET_BALANCE_QUERY, variables: { address: owner, coinType } });
      const balance = result.data?.address?.balance;
      if (result.errors || !balance) return null;
      return { coinType: balance.coinType?.repr || coinType, totalBalance: balance.totalBalance || "0" };
    } catch {
      return null;
    }
  }

  async getAllBalances(owner: string): Promise<BalanceResponse[]> {
    try {
      const result = await this.client.query({ query: GET_ALL_BALANCES_QUERY, variables: { address: owner } });
      const nodes = result.data?.address?.balances?.nodes;
      if (result.errors || !nodes) return [];
      return nodes.filter((n): n is NonNullable<typeof n> => n !== null).map((n) => ({ coinType: n.coinType?.repr || "", totalBalance: n.totalBalance || "0" }));
    } catch {
      return [];
    }
  }

  async getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse> {
    try {
      const result = await this.client.query({ query: GET_OBJECT_QUERY, variables: { objectId } });
      const obj = result.data?.object;
      if (result.errors || !obj) return { data: null, error: { code: "notExists", object_id: objectId } };
      return { data: formatGraphQLObject(obj, options) };
    } catch {
      return { data: null, error: { code: "notExists", object_id: objectId } };
    }
  }

  async getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]> {
    if (!objectIds.length) return [];

    try {
      const result = await this.client.query({ query: GET_OBJECTS_QUERY, variables: { ids: objectIds } });
      const nodes = result.data?.objects?.nodes;
      if (result.errors || !nodes) {
        return objectIds.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
      }

      const objectMap = new Map(nodes.filter(Boolean).map((o) => [o!.address, formatGraphQLObject(o, options)]));
      return objectIds.map((id) => {
        const data = objectMap.get(id);
        return data ? { data } : { data: null, error: { code: "notExists" as const, object_id: id } };
      });
    } catch {
      return objectIds.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
    }
  }

  async getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    try {
      const result = await this.client.query({
        query: GET_OWNED_OBJECTS_QUERY,
        variables: {
          owner: params.owner,
          type: params.filter?.structType || params.filter?.objectType,
          first: params.limit || 50,
          after: params.cursor,
        },
      });

      const objects = result.data?.address?.objects;
      if (result.errors || !objects) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: SuiObjectResponse[] = (objects.nodes || []).filter(Boolean).map((obj) => ({ data: formatGraphQLObject(obj, params.options) }));

      return {
        data,
        hasNextPage: objects.pageInfo?.hasNextPage ?? false,
        nextCursor: objects.pageInfo?.endCursor ?? null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  async getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    try {
      const result = await this.client.query({
        query: GET_DYNAMIC_FIELDS_QUERY,
        variables: {
          parentId: params.parentId,
          first: params.limit || 50,
          after: params.cursor,
        },
      });

      const dynamicFields = result.data?.object?.dynamicFields;
      if (result.errors || !dynamicFields) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: DynamicFieldInfo[] = (dynamicFields.nodes || []).filter(Boolean).map((field) => {
        const name = field!.name;
        const value = field!.value;
        const isMoveObject = value?.__typename === "MoveObject";
        const nameType = name?.type?.repr || "";
        const nameBcs = name?.bcs || "";

        // Derive field object ID
        let fieldId = "";
        try {
          fieldId = deriveDynamicFieldID(params.parentId, nameType, base64ToBytes(nameBcs));
        } catch {
          /* empty */
        }

        return {
          name: { type: nameType, value: name?.json },
          bcsName: nameBcs,
          type: isMoveObject ? "DynamicObject" : "DynamicField",
          objectType: isMoveObject ? value?.contents?.type?.repr || "" : (value as { type?: { repr?: string } })?.type?.repr || "",
          objectId: fieldId,
          version: isMoveObject ? String(value?.version || 0) : "0",
          digest: isMoveObject ? value?.digest || "" : "",
        } as DynamicFieldInfo;
      });

      return {
        data,
        hasNextPage: dynamicFields.pageInfo?.hasNextPage ?? false,
        nextCursor: dynamicFields.pageInfo?.endCursor ?? null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  async getDynamicFieldObject(params: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    try {
      const nameBcs = serializeBcsValue(params.name.type, params.name.value);
      if (!nameBcs) {
        return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
      }
      const fieldId = deriveDynamicFieldID(params.parentId, params.name.type, base64ToBytes(nameBcs));
      return this.getObject(fieldId, { showContent: true, showType: true, showOwner: true });
    } catch {
      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    }
  }

  async getTransactionBlock(params: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse | null> {
    try {
      const result = await this.client.query({
        query: GET_TRANSACTION_BLOCK_QUERY,
        variables: { digest: params.digest },
      });

      const tx = result.data?.transaction;
      if (result.errors || !tx) return null;
      return formatGraphQLTransaction(tx, params.options);
    } catch {
      return null;
    }
  }

  async getTransactionBlocks(params: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]> {
    if (!params.digests.length) return [];

    try {
      // Use GraphQL aliases to fetch multiple transactions in a single query
      const query = this.buildBatchTransactionQuery(params.digests.length);
      const variables: Record<string, string> = {};
      params.digests.forEach((digest, i) => {
        variables[`digest${i}`] = digest;
      });

      const result = await this.client.query({
        query,
        variables,
      });

      if (result.errors || !result.data) {
        return params.digests.map(() => ({ digest: "" }));
      }

      // Extract transactions from aliased results (tx0, tx1, tx2, ...)
      return params.digests.map((digest, i) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tx = (result.data as any)[`tx${i}`];
        return tx ? formatGraphQLTransaction(tx, params.options) : { digest };
      });
    } catch {
      return params.digests.map(() => ({ digest: "" }));
    }
  }

  /** Builds a batch transaction query using GraphQL aliases. */
  private buildBatchTransactionQuery(count: number) {
    // Build variable declarations
    const variables = Array.from({ length: count }, (_, i) => `$digest${i}: String!`).join(", ");

    // Build aliased transaction queries using shared transaction fields
    const aliases = Array.from({ length: count }, (_, i) => `tx${i}: transaction(digest: $digest${i}) {${TRANSACTION_FIELDS_FRAGMENT}}`).join("\n      ");

    // Construct query string and parse to DocumentNode
    const queryString = `query GetTransactionBlocks(${variables}) { ${aliases} }`;
    return parse(queryString);
  }

  async queryTransactionBlocks(params: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    try {
      const result = await this.client.query({
        query: QUERY_TRANSACTION_BLOCKS_QUERY,
        variables: {
          filter: this.mapTransactionFilter(params.filter) as null | undefined,
          first: params.order === "descending" ? undefined : params.limit || 50,
          after: params.order === "descending" ? undefined : params.cursor,
          last: params.order === "descending" ? params.limit || 50 : undefined,
          before: params.order === "descending" ? params.cursor : undefined,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const txBlocks = result.data?.transactions as any;
      if (result.errors || !txBlocks) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: SuiTransactionBlockResponse[] = (txBlocks.nodes || [])
        .filter(Boolean)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((tx: any) => formatGraphQLTransaction(tx, params.options));

      return {
        data,
        hasNextPage: txBlocks.pageInfo?.hasNextPage ?? false,
        nextCursor: txBlocks.pageInfo?.endCursor ?? null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  async executeTransactionBlock(params: ExecuteTransactionBlockTransportParams): Promise<SuiTransactionBlockResponse> {
    try {
      // Convert transaction block to base64 string if it's Uint8Array
      const txBcs = typeof params.transactionBlock === "string" ? params.transactionBlock : Buffer.from(params.transactionBlock).toString("base64");

      // Convert signature(s) to base64 strings
      const signatureBcs = Array.isArray(params.signature)
        ? params.signature.map((sig) => (typeof sig === "string" ? sig : Buffer.from(sig).toString("base64")))
        : [typeof params.signature === "string" ? params.signature : Buffer.from(params.signature).toString("base64")];

      // GraphQL mutations are sent via query() method
      const result = await this.client.query({
        query: EXECUTE_TRANSACTION_MUTATION,
        variables: {
          transactionDataBcs: txBcs,
          signatures: signatureBcs,
        },
      });

      if (result.errors) {
        throw new Error(`GraphQL mutation errors: ${result.errors.map((e) => e.message).join(", ")}`);
      }

      // GraphQL mutation returns data.executeTransaction
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const executionResult = (result.data as any)?.executeTransaction;
      if (!executionResult) {
        throw new Error("Transaction execution failed: no result in response");
      }

      // Check for execution errors
      if (executionResult.errors && executionResult.errors.length > 0) {
        throw new Error(`Transaction execution failed: ${executionResult.errors.join(", ")}`);
      }

      // Check for execution errors first
      if (executionResult.errors && executionResult.errors.length > 0) {
        // Calculate digest from transaction bytes for error response
        const { Transaction } = await import("@mysten/sui/transactions");
        const { fromBase64 } = await import("@mysten/sui/utils");
        const tx = Transaction.from(fromBase64(txBcs));
        const digest = await tx.getDigest();
        return { digest, errors: executionResult.errors };
      }

      // Calculate digest from transaction bytes (GraphQL executeTransaction doesn't return digest)
      const { Transaction } = await import("@mysten/sui/transactions");
      const { fromBase64 } = await import("@mysten/sui/utils");
      const tx = Transaction.from(fromBase64(txBcs));
      const digest = await tx.getDigest();

      // Wait a bit for indexing, then fetch full transaction details
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const txResponse = await this.getTransactionBlock({
        digest,
        options: params.options,
      });
      return txResponse || { digest };
    } catch (error) {
      throw new Error(`GraphQL transaction execution failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Maps SDK TransactionFilter to GraphQL TransactionBlockFilter. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mapTransactionFilter(filter?: any): Record<string, unknown> | undefined {
    if (!filter) return undefined;

    const gqlFilter: Record<string, unknown> = {};

    if (filter.Checkpoint) gqlFilter.atCheckpoint = Number(filter.Checkpoint);
    if (filter.MoveFunction) {
      gqlFilter.function = `${filter.MoveFunction.package}::${filter.MoveFunction.module || "*"}::${filter.MoveFunction.function || "*"}`;
    }
    if (filter.InputObject) gqlFilter.inputObject = filter.InputObject;
    if (filter.ChangedObject) gqlFilter.changedObject = filter.ChangedObject;
    if (filter.FromAddress) gqlFilter.signAddress = filter.FromAddress;
    if (filter.ToAddress) gqlFilter.recvAddress = filter.ToAddress;
    if (filter.FromAndToAddress) {
      gqlFilter.signAddress = filter.FromAndToAddress.from;
      gqlFilter.recvAddress = filter.FromAndToAddress.to;
    }
    if (filter.TransactionKind) gqlFilter.kind = filter.TransactionKind;

    return Object.keys(gqlFilter).length ? gqlFilter : undefined;
  }
}

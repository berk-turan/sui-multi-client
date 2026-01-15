/**
 * @fileoverview GraphQL transaction handler - handles transaction-related queries.
 * @module transport/handlers/graphql/TransactionHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { parse } from "graphql/language/parser";
import type { SuiTransactionBlockResponse, PaginatedTransactionResponse } from "@mysten/sui/client";
import {
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  ExecuteTransactionBlockTransportParams,
} from "../../Transport";
import { formatGraphQLTransaction } from "../../../utils";
import { GET_TRANSACTION_BLOCK_QUERY, QUERY_TRANSACTION_BLOCKS_QUERY, EXECUTE_TRANSACTION_MUTATION, TRANSACTION_FIELDS_FRAGMENT } from "../../graphql/queries";

/**
 * Handler for transaction-related GraphQL operations.
 */
export class GraphQLTransactionHandler {
  constructor(
    private readonly client: SuiGraphQLClient,
    private readonly transactionBlockHandler: { getTransactionBlock: (params: GetTransactionBlockParams) => Promise<SuiTransactionBlockResponse | null> }
  ) {}

  /**
   * Fetches a transaction block by digest.
   */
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

  /**
   * Fetches multiple transaction blocks by digests.
   */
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

  /**
   * Queries transaction blocks with filters.
   */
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

  /**
   * Executes a signed transaction block.
   */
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

      const txResponse = await this.transactionBlockHandler.getTransactionBlock({
        digest,
        options: params.options,
      });
      return txResponse || { digest };
    } catch (error) {
      throw new Error(`GraphQL transaction execution failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Builds a batch transaction query using GraphQL aliases.
   */
  private buildBatchTransactionQuery(count: number) {
    // Build variable declarations
    const variables = Array.from({ length: count }, (_, i) => `$digest${i}: String!`).join(", ");

    // Build aliased transaction queries using shared transaction fields
    const aliases = Array.from({ length: count }, (_, i) => `tx${i}: transaction(digest: $digest${i}) {${TRANSACTION_FIELDS_FRAGMENT}}`).join("\n      ");

    // Construct query string and parse to DocumentNode
    const queryString = `query GetTransactionBlocks(${variables}) { ${aliases} }`;
    return parse(queryString);
  }

  /**
   * Maps SDK TransactionFilter to GraphQL TransactionBlockFilter.
   */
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

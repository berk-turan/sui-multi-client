/**
 * @fileoverview GraphQL transaction handler - handles transaction-related queries.
 * Filters non-critical GraphQL errors (e.g. event JSON layout) so we still return transaction data.
 * executeTransactionBlock uses mutation; getTransactionBlock uses query with TRANSACTION_FIELDS_FRAGMENT.
 * @module transport/handlers/graphql/TransactionHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { parse } from "graphql/language/parser";
import type { SuiTransactionBlockResponse, PaginatedTransactionResponse, Checkpoint, TransactionFilter } from "@mysten/sui/client";
import {
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  ExecuteTransactionBlockTransportParams,
  GetCheckpointParams,
} from "../../Transport";
import { formatGraphQLTransaction } from "../../../utils";
import {
  GET_TRANSACTION_BLOCK_QUERY,
  QUERY_TRANSACTION_BLOCKS_QUERY,
  EXECUTE_TRANSACTION_MUTATION,
  TRANSACTION_FIELDS_FRAGMENT,
  GET_CHECKPOINT_BY_SEQUENCE_QUERY,
} from "../../graphql/queries";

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

      // Filter out non-critical errors (like JSON layout calculation failures for events)
      // These errors don't prevent us from getting the transaction data
      type GraphQLErrorLike = { message?: string; path?: unknown[] };
      const criticalErrors = result.errors?.filter((e: GraphQLErrorLike) => {
        // Ignore errors related to event JSON layout calculation
        if (e.path && Array.isArray(e.path)) {
          const pathStr = e.path.join(".");
          if (pathStr.includes("events") || pathStr.includes("contents") || pathStr.includes("json")) {
            return false; // Not critical
          }
        }
        return true; // Critical error
      });

      if (criticalErrors && criticalErrors.length > 0) {
        const errorMessages = criticalErrors.map((e: GraphQLErrorLike) => e.message ?? "").join(", ");
        throw new Error(`GraphQL errors: ${errorMessages}`);
      }

      const data = result.data as { transaction?: unknown } | null | undefined;
      const tx = data?.transaction;
      if (!tx) {
        // GraphQL transaction not found - return null to match base client behavior
        return null;
      }
      
      // Use options from params (defaults handled in formatGraphQLTransaction)
      // Pass result to allow event type extraction from errors
      return formatGraphQLTransaction(tx, params.options ?? {}, result);
    } catch (error) {
      // Log error for debugging
      if (error instanceof Error) {
        console.error(`getTransactionBlock error: ${error.message}`);
      }
      throw error;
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
        return params.digests.map((digest) => ({ digest }));
      }

      // Extract transactions from aliased results (tx0, tx1, tx2, ...)
      const data = result.data as Record<string, unknown>;
      return params.digests.map((digest, i) => {
        const tx = data[`tx${i}`];
        return tx ? formatGraphQLTransaction(tx, params.options) : { digest };
      });
    } catch {
      return params.digests.map((digest) => ({ digest }));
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

      const txBlocks = result.data?.transactions as { nodes?: unknown[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } } | null | undefined;
      if (result.errors || !txBlocks) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: SuiTransactionBlockResponse[] = (txBlocks.nodes || [])
        .filter(Boolean)
        .map((tx) => formatGraphQLTransaction(tx, params.options));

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
  private mapTransactionFilter(filter?: TransactionFilter): Record<string, unknown> | undefined {
    if (!filter || typeof filter !== "object") return undefined;

    const gqlFilter: Record<string, unknown> = {};
    const f = filter as Record<string, unknown>;

    if (f.Checkpoint) gqlFilter.atCheckpoint = Number(f.Checkpoint);
    if (f.MoveFunction) {
      const mf = f.MoveFunction as Record<string, unknown>;
      gqlFilter.function = `${mf.package}::${mf.module || "*"}::${mf.function || "*"}`;
    }
    if (f.InputObject) gqlFilter.inputObject = f.InputObject;
    if (f.ChangedObject) gqlFilter.changedObject = f.ChangedObject;
    if (f.FromAddress) gqlFilter.signAddress = f.FromAddress;
    if (f.ToAddress) gqlFilter.recvAddress = f.ToAddress;
    if (f.FromAndToAddress) {
      const fa = f.FromAndToAddress as Record<string, unknown>;
      gqlFilter.signAddress = fa.from;
      gqlFilter.recvAddress = fa.to;
    }
    if (f.TransactionKind) gqlFilter.kind = f.TransactionKind;

    return Object.keys(gqlFilter).length ? gqlFilter : undefined;
  }

  /**
   * Returns information about a given checkpoint.
   */
  async getCheckpoint(params: GetCheckpointParams): Promise<Checkpoint> {
    try {
      // Parse checkpoint ID - can be sequence number or digest
      // Beta schema only supports sequenceNumber directly
      // For digest, we need to first find the sequence number or use gRPC
      const isDigest = params.id.includes("0x");
      
      if (isDigest) {
        // Beta schema doesn't support querying by digest directly
        // We'd need to use a different approach or fallback to gRPC
        // For now, throw an error indicating digest lookup is not supported in GraphQL Beta
        throw new Error(`GraphQL Beta schema does not support checkpoint lookup by digest. Use sequence number or use gRPC transport.`);
      }

      // Use Beta schema format (direct sequenceNumber parameter)
      const sequenceNumber = Number(params.id);
      const result = await this.client.query({
        query: GET_CHECKPOINT_BY_SEQUENCE_QUERY,
        variables: { sequenceNumber },
      });
      interface GraphQLCheckpoint {
        epoch?: { epochId?: unknown };
        sequenceNumber?: unknown;
        digest?: string;
        networkTotalTransactions?: unknown;
        previousCheckpointDigest?: string | null;
        rollingGasSummary?: {
          computationCost?: unknown;
          storageCost?: unknown;
          storageRebate?: unknown;
          nonRefundableStorageFee?: unknown;
        };
        timestamp?: string;
        transactions?: { nodes?: { digest?: string }[] };
        validatorSignatures?: unknown;
      }
      const data = result.data as { checkpoint?: GraphQLCheckpoint } | null | undefined;
      const checkpoint = data?.checkpoint;

      if (result?.errors) {
        type GraphQLErrorLike = { message?: string; path?: unknown[]; locations?: unknown[] };
        const errorMessages = result.errors.map((e: GraphQLErrorLike) => e.message ?? JSON.stringify(e)).join(", ");
        const errorDetails = result.errors.map((e: GraphQLErrorLike) => ({ message: e.message, path: e.path, locations: e.locations }));
        throw new Error(`GraphQL errors: ${errorMessages}. Details: ${JSON.stringify(errorDetails)}`);
      }
      if (!checkpoint) {
        throw new Error(`Checkpoint ${params.id} not found`);
      }

      // Convert GraphQL checkpoint to SuiClient Checkpoint format
      // timestamp is DateTime (ISO string) in GraphQL, convert to timestampMs (milliseconds string)
      let timestampMs = "0";
      if (checkpoint.timestamp) {
        // DateTime is ISO 8601 string (e.g., "2024-01-01T00:00:00Z")
        // Convert to milliseconds since Unix epoch
        const date = new Date(checkpoint.timestamp);
        if (!isNaN(date.getTime())) {
          timestampMs = date.getTime().toString();
        }
      }

      return {
        epoch: checkpoint.epoch?.epochId?.toString() ?? "0",
        sequenceNumber: checkpoint.sequenceNumber?.toString() ?? "0",
        digest: checkpoint.digest ?? "",
        networkTotalTransactions: checkpoint.networkTotalTransactions?.toString() ?? "0",
        previousDigest: checkpoint.previousCheckpointDigest ?? null,
        epochRollingGasCostSummary: checkpoint.rollingGasSummary
          ? {
              computationCost: checkpoint.rollingGasSummary.computationCost?.toString() ?? "0",
              storageCost: checkpoint.rollingGasSummary.storageCost?.toString() ?? "0",
              storageRebate: checkpoint.rollingGasSummary.storageRebate?.toString() ?? "0",
              nonRefundableStorageFee: checkpoint.rollingGasSummary.nonRefundableStorageFee?.toString() ?? "0",
            }
          : {
              computationCost: "0",
              storageCost: "0",
              storageRebate: "0",
              nonRefundableStorageFee: "0",
            },
        timestampMs: timestampMs,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        transactions: (checkpoint.transactions?.nodes ?? []).map((tx) => (tx as { digest?: string }).digest ?? ""),
        // checkpointCommitments is not available in GraphQL Beta schema
        checkpointCommitments: [],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        validatorSignature: (checkpoint.validatorSignatures as { signature?: string } | undefined)?.signature ?? "",
      };
    } catch (error) {
      throw error instanceof Error ? error : new Error(`Failed to get checkpoint: ${String(error)}`);
    }
  }
}

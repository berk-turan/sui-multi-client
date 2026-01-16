/**
 * @fileoverview gRPC transaction handler - handles transaction-related queries.
 * @module transport/handlers/grpc/TransactionHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { SuiTransactionBlockResponse, PaginatedTransactionResponse } from "@mysten/sui/client";
import {
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  ExecuteTransactionBlockTransportParams,
} from "../../Transport";
import { formatGrpcTransaction } from "../../../utils";

/**
 * Handler for transaction-related gRPC operations.
 */
export class GrpcTransactionHandler {
  constructor(
    private readonly client: SuiGrpcClient,
    private readonly transactionBlockHandler: { getTransactionBlock: (params: GetTransactionBlockParams) => Promise<SuiTransactionBlockResponse | null> }
  ) {}

  /**
   * Fetches a transaction block by digest.
   */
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

  /**
   * Fetches multiple transaction blocks by digests.
   */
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

  /**
   * Queries transaction blocks with filters.
   * Note: gRPC doesn't have a direct query endpoint, returns empty to allow fallback.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async queryTransactionBlocks(_params: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse> {
    // gRPC doesn't have a direct query endpoint, return empty
    // This will fallback to GraphQL in SuiMultiClient
    return { data: [], hasNextPage: false, nextCursor: null };
  }

  /**
   * Executes a signed transaction block.
   */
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
          const fullTx = await this.transactionBlockHandler.getTransactionBlock({ digest, options: params.options });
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

  /**
   * Builds readMask paths for transaction queries based on options.
   */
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
      // Timestamp is needed for events even if showEffects is false
      if (!options?.showEffects && !paths.includes("timestamp")) {
        paths.push("timestamp");
      }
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

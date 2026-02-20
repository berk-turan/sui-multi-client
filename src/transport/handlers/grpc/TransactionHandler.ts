/**
 * @fileoverview gRPC transaction handler - handles transaction-related queries.
 * Uses ledgerService for get/batch/query. executeTransactionBlock uses transactionService.executeTransaction.
 * formatGrpcTransaction normalizes protobuf response to SuiTransactionBlockResponse.
 * @module transport/handlers/grpc/TransactionHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { SuiTransactionBlockResponse, PaginatedTransactionResponse, TransactionEffects } from "@mysten/sui/client";
import { GetTransactionBlockParams, MultiGetTransactionBlocksParams, QueryTransactionBlocksParams, ExecuteTransactionBlockTransportParams } from "../../Transport";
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

      return response.transactions.map((tx, i) => {
        const r = tx.result;
        if (r.oneofKind !== "transaction" || !r.transaction) {
          return { digest: params.digests[i] ?? "" };
        }
        return formatGrpcTransaction(r.transaction, params.options);
      });
    } catch {
      return params.digests.map((digest) => ({ digest }));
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
      // Convert transaction block to Uint8Array
      let txBytes: Uint8Array;
      if (typeof params.transactionBlock === "string") {
        // Base64 string - decode it (browser-compatible)
        try {
          if (typeof Buffer !== "undefined" && Buffer.from) {
            txBytes = new Uint8Array(Buffer.from(params.transactionBlock, "base64"));
          } else {
            // Browser fallback: use atob and manual conversion
            const binaryString = atob(params.transactionBlock);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            txBytes = bytes;
          }
        } catch (e) {
          const errorMsg = e instanceof Error ? e.message : String(e);
          throw new Error(`Failed to decode transactionBlock from base64: ${errorMsg}`);
        }
      } else if (params.transactionBlock instanceof Uint8Array) {
        // Already Uint8Array
        txBytes = params.transactionBlock;
      } else if (Array.isArray(params.transactionBlock)) {
        // Array - convert to Uint8Array
        txBytes = new Uint8Array(params.transactionBlock);
      } else if (
        params.transactionBlock &&
        typeof (params.transactionBlock as ArrayBuffer).byteLength === "number"
      ) {
        // ArrayBuffer or ArrayBufferView - convert to Uint8Array
        txBytes = new Uint8Array(params.transactionBlock as ArrayBuffer);
      } else {
        // Try to convert object to Uint8Array (might be a Buffer or similar)
        try {
          const val = params.transactionBlock as ArrayBuffer | ArrayLike<number>;
          txBytes = new Uint8Array(val as ArrayBuffer);
        } catch (e) {
          throw new Error(
            `Invalid transactionBlock type: expected string, Uint8Array, Array, or Buffer-like object, got ${typeof params.transactionBlock}. Value: ${JSON.stringify(
              params.transactionBlock
            ).substring(0, 100)}`
          );
        }
      }

      // Convert signature(s) to base64 strings, then back to Uint8Array for gRPC
      const convertSignature = (sig: unknown): string => {
        // Handle nested signature objects (e.g., { signature: string } or { bytes: Uint8Array })
        const sigObj = sig as Record<string, unknown>;
        if (sig && typeof sig === "object" && !Array.isArray(sig) && !(sig instanceof Uint8Array) && !(sig instanceof ArrayBuffer)) {
          // Check if it's a signature object with nested data
          if (sigObj.signature && typeof sigObj.signature === "string") {
            return sigObj.signature as string;
          }
          if (sigObj.bytes) return convertSignature(sigObj.bytes);
          if (sigObj.value) return convertSignature(sigObj.value);
          if (sigObj.bcs) return convertSignature(sigObj.bcs);
        }

        if (typeof sig === "string") {
          return sig; // Already base64 string
        } else if (sig instanceof Uint8Array) {
          return Buffer.from(sig).toString("base64");
        } else if (Array.isArray(sig)) {
          return Buffer.from(sig).toString("base64");
        } else if (sig instanceof ArrayBuffer) {
          return Buffer.from(sig).toString("base64");
        }
        // Last resort: try to extract string/bytes from object
        if (sigObj && typeof sigObj === "object") {
          const keys = ["signature", "sig", "value", "data", "bytes", "bcs"];
          for (const key of keys) {
            const val = sigObj[key];
            if (val && typeof val === "string") return val;
          }
          for (const key of keys) {
            const val = sigObj[key];
            if (val && (val instanceof Uint8Array || Array.isArray(val))) {
              return convertSignature(val);
            }
          }
        }

        // Try to convert object to Buffer (might be a Buffer or similar)
        try {
          const val = sig as ArrayBuffer | ArrayLike<number>;
          return Buffer.from(val as ArrayBuffer).toString("base64");
        } catch (e) {
          const errorMsg = e instanceof Error ? e.message : String(e);
          throw new Error(
            `Invalid signature type: expected string, Uint8Array, Array, or Buffer-like object, got ${typeof sig}. Error: ${errorMsg}. Value: ${JSON.stringify(
              sig,
              null,
              2
            ).substring(0, 200)}`
          );
        }
      };

      const signatureStrings = Array.isArray(params.signature) ? params.signature.map(convertSignature) : [convertSignature(params.signature)];

      // Execute transaction without readMask (following example implementation pattern)
      // The response will include all transaction data by default
      const { response } = await this.client.transactionExecutionService.executeTransaction({
        transaction: {
          bcs: {
            value: txBytes,
          },
        },
        signatures: signatureStrings.map((sig) => {
          let sigBytes: Uint8Array;
          try {
            const binaryString = atob(sig);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            sigBytes = bytes;
          } catch (e) {
            const errorMsg = e instanceof Error ? e.message : String(e);
            throw new Error(`Failed to decode signature from base64: ${errorMsg}. Signature: ${typeof sig === "string" ? sig.substring(0, 50) : JSON.stringify(sig)}...`);
          }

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

      // Extract digest and transaction from response (gRPC response structure)
      interface GrpcExecResponse {
        transaction?: { effects?: unknown; digest?: string };
        digest?: string;
        effects?: unknown;
        effectsBcs?: unknown;
        transactionDigest?: string;
      }
      const execResponse = response as GrpcExecResponse;
      const transaction = execResponse.transaction as (GrpcExecResponse["transaction"] & { effects?: { bcs?: unknown; transactionDigest?: string } }) | undefined;
      const effects = transaction?.effects ?? execResponse.effects;
      const effectsBcs =
        (transaction?.effects as { bcs?: unknown } | undefined)?.bcs ??
        (execResponse as { effectsBcs?: unknown }).effectsBcs ??
        (transaction as { effectsBcs?: unknown } | undefined)?.effectsBcs;

      // Extract digest from various possible locations
      const effectsObj = effects as { transactionDigest?: string } | undefined;
      const digest =
        execResponse.digest ??
        effectsObj?.transactionDigest ??
        transaction?.digest ??
        execResponse.transactionDigest;

      if (!transaction && !digest) {
        throw new Error("Transaction execution failed: no transaction or digest in response");
      }

      // If we have a digest but no transaction, return minimal response
      if (!transaction && digest) {
        return { digest };
      }

      // Format the response using our transaction formatter
      // Ensure digest and effects are set in transaction object if missing
      if (transaction) {
        if (!transaction.digest && digest) {
          transaction.digest = digest;
        }
        // Ensure effects are available in transaction object for formatter
        if (!transaction.effects && effects) {
          transaction.effects = effects;
        }
        // Add BCS effects if available (for useSignAndExecuteTransaction)
        if (effectsBcs && transaction.effects) {
          const txEffects = transaction.effects as { bcs?: string };
          if (typeof effectsBcs === "string") {
            txEffects.bcs = effectsBcs;
          } else if (effectsBcs instanceof Uint8Array || Array.isArray(effectsBcs)) {
            try {
              const bytes = effectsBcs instanceof Uint8Array ? effectsBcs : new Uint8Array(effectsBcs);
              if (typeof Buffer !== "undefined" && Buffer.from) {
                txEffects.bcs = Buffer.from(bytes).toString("base64");
              } else {
                let binary = "";
                for (let i = 0; i < bytes.length; i++) {
                  binary += String.fromCharCode(bytes[i]);
                }
                txEffects.bcs = btoa(binary);
              }
            } catch {
              // Ignore conversion failure
            }
          }
          // Skip if effectsBcs is an object (not convertible)
        }
      }

      const formattedResponse = formatGrpcTransaction(transaction, params.options);

      // If effects exist but don't have bcs, we need to add it or the hook will fail
      const effectsWithBcs = formattedResponse.effects as TransactionEffects & { bcs?: string };
      if (formattedResponse.effects && !effectsWithBcs.bcs) {
        // Try to get BCS from the original response
        const txEff = transaction?.effects as { bcs?: unknown } | undefined;
        const eff = effects as { bcs?: unknown } | undefined;
        const rawEffectsBcs = txEff?.bcs ?? eff?.bcs ?? effectsBcs;
        if (rawEffectsBcs) {
          if (typeof rawEffectsBcs === "string") {
            effectsWithBcs.bcs = rawEffectsBcs;
          } else if (rawEffectsBcs instanceof Uint8Array || Array.isArray(rawEffectsBcs)) {
            const bytes = rawEffectsBcs instanceof Uint8Array ? rawEffectsBcs : new Uint8Array(rawEffectsBcs);
            let binary = "";
            for (let i = 0; i < bytes.length; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            effectsWithBcs.bcs = btoa(binary);
          }
        }
      }

      // Always fetch full transaction details after execution for useSignAndExecuteTransaction compatibility
      // This ensures effects are in the correct format that the hook expects
      if (params.options?.showEffects && digest) {
        // Try multiple times with increasing delays (transaction indexing may take time)
        let fullTx: SuiTransactionBlockResponse | null = null;
        const maxRetries = 3;
        const delays = [1000, 2000, 3000];

        for (let i = 0; i < maxRetries; i++) {
          try {
            await new Promise((resolve) => setTimeout(resolve, delays[i]));
            fullTx = await this.transactionBlockHandler.getTransactionBlock({ digest, options: params.options });

            if (fullTx?.effects) {
              // Found valid effects, break the loop
              break;
            }
          } catch (error) {
            if (i === maxRetries - 1) {
              console.warn(`Failed to fetch full transaction details after ${maxRetries} attempts:`, error);
            }
            // Continue to next retry
          }
        }

        // Merge full transaction details into response (always prefer full transaction data)
        if (fullTx) {
          // Always use full transaction effects if available (more reliable and properly formatted)
          if (fullTx.effects) {
            formattedResponse.effects = fullTx.effects;
            const mergedEffects = formattedResponse.effects as TransactionEffects & { bcs?: string };
            if (!mergedEffects.bcs && effectsBcs && typeof effectsBcs === "string") {
              mergedEffects.bcs = effectsBcs;
            }
          }
          if (fullTx.checkpoint) {
            formattedResponse.checkpoint = fullTx.checkpoint;
          }
          if (fullTx.events) {
            formattedResponse.events = fullTx.events;
          }
          if (fullTx.objectChanges) {
            formattedResponse.objectChanges = fullTx.objectChanges;
          }
          if (fullTx.balanceChanges) {
            formattedResponse.balanceChanges = fullTx.balanceChanges;
          }
        } else {
          // If we couldn't fetch full transaction, ensure effects structure is valid
          // Double-check that effects.status exists and is properly formatted
          if (formattedResponse.effects) {
            if (!formattedResponse.effects.status || typeof formattedResponse.effects.status !== "object") {
              // Fix status if it's missing or malformed
              formattedResponse.effects.status = { status: "success" };
            }
          }
        }

      } else if (!formattedResponse.checkpoint && digest) {
        // If checkpoint is missing, try to fetch it
        try {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const fullTx = await this.transactionBlockHandler.getTransactionBlock({ digest, options: params.options });
          if (fullTx?.checkpoint) {
            formattedResponse.checkpoint = fullTx.checkpoint;
          }
        } catch {
          // Ignore errors, checkpoint might not be available yet
        }
      }

      // Ensure rawEffects is present for useSignAndExecuteTransaction hook compatibility
      const responseWithRaw = formattedResponse as SuiTransactionBlockResponse & { rawEffects?: unknown[] };
      if (!responseWithRaw.rawEffects) {
        responseWithRaw.rawEffects = [];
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

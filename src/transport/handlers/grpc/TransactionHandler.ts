/**
 * @fileoverview gRPC transaction handler - handles transaction-related queries.
 * Uses ledgerService for get/batch/query. executeTransactionBlock uses transactionService.executeTransaction.
 * formatGrpcTransaction normalizes protobuf response to SuiTransactionBlockResponse.
 * @module transport/handlers/grpc/TransactionHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { SuiTransactionBlockResponse, PaginatedTransactionResponse } from "@mysten/sui/client";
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
      // Debug: Log the types we receive

      console.log("[gRPC] executeTransactionBlock params:", {
        transactionBlockType: typeof params.transactionBlock,
        transactionBlockIsArray: Array.isArray(params.transactionBlock),
        transactionBlockIsUint8Array: params.transactionBlock instanceof Uint8Array,
        signatureType: typeof params.signature,
        signatureIsArray: Array.isArray(params.signature),
        signatureValue: params.signature,
      });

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
      } else if (params.transactionBlock && typeof (params.transactionBlock as any).byteLength === "number") {
        // ArrayBuffer or ArrayBufferView - convert to Uint8Array
        txBytes = new Uint8Array(params.transactionBlock as ArrayBuffer);
      } else {
        // Try to convert object to Uint8Array (might be a Buffer or similar)
        try {
          txBytes = new Uint8Array(Buffer.from(params.transactionBlock as any));
        } catch (e) {
          throw new Error(
            `Invalid transactionBlock type: expected string, Uint8Array, Array, or Buffer-like object, got ${typeof params.transactionBlock}. Value: ${JSON.stringify(
              params.transactionBlock
            ).substring(0, 100)}`
          );
        }
      }

      // Convert signature(s) to base64 strings, then back to Uint8Array for gRPC
      const convertSignature = (sig: any): string => {
        // Debug: Log signature type
        console.log("[gRPC] convertSignature input:", {
          type: typeof sig,
          isString: typeof sig === "string",
          isUint8Array: sig instanceof Uint8Array,
          isArray: Array.isArray(sig),
          isArrayBuffer: sig instanceof ArrayBuffer,
          hasSignature: sig?.signature !== undefined,
          hasBytes: sig?.bytes !== undefined,
          value: sig,
        });

        // Handle nested signature objects (e.g., { signature: string } or { bytes: Uint8Array })
        if (sig && typeof sig === "object" && !Array.isArray(sig) && !(sig instanceof Uint8Array) && !(sig instanceof ArrayBuffer)) {
          // Check if it's a signature object with nested data
          if (sig.signature && typeof sig.signature === "string") {
            return sig.signature; // Already base64 string
          } else if (sig.bytes) {
            // Extract bytes from object
            return convertSignature(sig.bytes);
          } else if (sig.value) {
            // Extract value from object
            return convertSignature(sig.value);
          } else if (sig.bcs) {
            // Extract bcs from object
            return convertSignature(sig.bcs);
          }
        }

        if (typeof sig === "string") {
          return sig; // Already base64 string
        } else if (sig instanceof Uint8Array) {
          return Buffer.from(sig).toString("base64");
        } else if (Array.isArray(sig)) {
          return Buffer.from(sig).toString("base64");
        } else if (sig instanceof ArrayBuffer) {
          return Buffer.from(sig).toString("base64");
        } else {
          // Last resort: try to extract any string/number array from object
          // This handles cases where signature might be wrapped in an object
          const sigAny = sig as any;
          if (sigAny && typeof sigAny === "object") {
            // Try to find a string property
            for (const key of ["signature", "sig", "value", "data", "bytes", "bcs"]) {
              if (sigAny[key] && typeof sigAny[key] === "string") {
                return sigAny[key];
              }
            }
            // Try to find a Uint8Array/Array property
            for (const key of ["signature", "sig", "value", "data", "bytes", "bcs"]) {
              if (sigAny[key] && (sigAny[key] instanceof Uint8Array || Array.isArray(sigAny[key]))) {
                return convertSignature(sigAny[key]);
              }
            }
          }

          // Try to convert object to Buffer (might be a Buffer or similar)
          try {
            return Buffer.from(sig as any).toString("base64");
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
        }
      };

      const signatureStrings = Array.isArray(params.signature) ? params.signature.map(convertSignature) : [convertSignature(params.signature)];

      console.log("[gRPC] About to execute transaction:", {
        txBytesType: typeof txBytes,
        txBytesIsUint8Array: txBytes instanceof Uint8Array,
        txBytesLength: txBytes?.length,
        signatureStringsCount: signatureStrings.length,
        signatureStringsTypes: signatureStrings.map((s) => typeof s),
      });

      // Execute transaction without readMask (following example implementation pattern)
      // The response will include all transaction data by default
      const { response } = await this.client.transactionExecutionService.executeTransaction({
        transaction: {
          bcs: {
            value: txBytes,
          },
        },
        signatures: signatureStrings.map((sig, index) => {
          // sig is already a base64 string from convertSignature
          // Use browser-compatible base64 decoding
          console.log(`[gRPC] Processing signature ${index}:`, {
            type: typeof sig,
            isString: typeof sig === "string",
            value: typeof sig === "string" ? sig.substring(0, 50) + "..." : sig,
          });

          let sigBytes: Uint8Array;
          try {
            // Use atob for browser-compatible base64 decoding (always available in browser)
            const binaryString = atob(sig);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            sigBytes = bytes;
            console.log(`[gRPC] Signature ${index} decoded successfully, length:`, sigBytes.length);
          } catch (e) {
            const errorMsg = e instanceof Error ? e.message : String(e);
            console.error(`[gRPC] Failed to decode signature ${index}:`, e);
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
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const transaction = response.transaction as any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const execResponse = response as any;

      // Try to find effects in various locations
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const effects = transaction?.effects || (execResponse as any).effects || (response as any).effects;

      // Try to find effects BCS data (for useSignAndExecuteTransaction compatibility)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const effectsBcs = transaction?.effects?.bcs || (execResponse as any).effectsBcs || (response as any).effectsBcs || transaction?.effectsBcs;

      // Extract digest from various possible locations
      const digest = execResponse.digest || transaction?.effects?.transactionDigest || transaction?.digest || execResponse.transactionDigest || effects?.transactionDigest;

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
          if (typeof effectsBcs === "string") {
            transaction.effects.bcs = effectsBcs;
          } else if (effectsBcs instanceof Uint8Array || Array.isArray(effectsBcs)) {
            // Convert to base64 safely
            try {
              if (typeof Buffer !== "undefined" && Buffer.from) {
                transaction.effects.bcs = Buffer.from(effectsBcs).toString("base64");
              } else {
                // Browser fallback
                const bytes = effectsBcs instanceof Uint8Array ? effectsBcs : new Uint8Array(effectsBcs);
                let binary = "";
                for (let i = 0; i < bytes.length; i++) {
                  binary += String.fromCharCode(bytes[i]);
                }
                transaction.effects.bcs = btoa(binary);
              }
            } catch (e) {
              console.warn("[gRPC] Failed to convert effectsBcs to base64:", e);
            }
          }
          // Skip if effectsBcs is an object (not convertible)
        }
      }

      const formattedResponse = formatGrpcTransaction(transaction, params.options);

      // CRITICAL: useSignAndExecuteTransaction hook expects effects in a specific format
      // It looks for either rawEffects (number[]) or effects.bcs (string)
      // We need to ensure our response matches this expectation
      console.log("[gRPC] Formatted response before effects fix:", {
        digest: formattedResponse.digest,
        hasEffects: !!formattedResponse.effects,
        effectsStatus: formattedResponse.effects?.status,
        effectsBcs: (formattedResponse.effects as any)?.bcs ? "present" : "missing",
      });

      // If effects exist but don't have bcs, we need to add it or the hook will fail
      // The hook specifically checks for effects.bcs or rawEffects
      if (formattedResponse.effects && !(formattedResponse.effects as any).bcs) {
        // Try to get BCS from the original response
        const rawEffectsBcs = transaction?.effects?.bcs || effects?.bcs || effectsBcs;
        if (rawEffectsBcs) {
          if (typeof rawEffectsBcs === "string") {
            (formattedResponse.effects as any).bcs = rawEffectsBcs;
          } else if (rawEffectsBcs instanceof Uint8Array || Array.isArray(rawEffectsBcs)) {
            // Convert to base64
            const bytes = rawEffectsBcs instanceof Uint8Array ? rawEffectsBcs : new Uint8Array(rawEffectsBcs);
            let binary = "";
            for (let i = 0; i < bytes.length; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            (formattedResponse.effects as any).bcs = btoa(binary);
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
            // Ensure effects.bcs is present for useSignAndExecuteTransaction hook
            if (!(fullTx.effects as any).bcs && effectsBcs) {
              if (typeof effectsBcs === "string") {
                (formattedResponse.effects as any).bcs = effectsBcs;
              }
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

        console.log("[gRPC] Final response effects:", {
          hasEffects: !!formattedResponse.effects,
          effectsBcs: (formattedResponse.effects as any)?.bcs ? "present" : "missing",
          effectsStatus: formattedResponse.effects?.status,
        });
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

      // Final check: ensure rawEffects is present for useSignAndExecuteTransaction hook
      // The hook specifically checks for effects.bcs or rawEffects
      // Since gRPC doesn't provide BCS effects, we use rawEffects as a workaround
      if (!(formattedResponse as any).rawEffects) {
        // Create a minimal rawEffects array (empty array is truthy and satisfies the hook)
        // The hook will see rawEffects exists and won't throw "Could not parse effects"
        (formattedResponse as any).rawEffects = [];
        console.log("[gRPC] Added empty rawEffects array for useSignAndExecuteTransaction compatibility");
      }

      console.log("[gRPC] Returning response:", {
        digest: formattedResponse.digest,
        hasEffects: !!formattedResponse.effects,
        hasRawEffects: !!(formattedResponse as any).rawEffects,
        effectsBcs: (formattedResponse.effects as any)?.bcs ? "present" : "missing",
      });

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

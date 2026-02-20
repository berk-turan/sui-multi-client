/**
 * @fileoverview Transaction response formatters.
 * formatGrpcTransaction: converts gRPC ExecutedTransaction to SuiTransactionBlockResponse.
 * formatGraphQLTransaction: converts GraphQL transaction to same format for consistency.
 * @module utils/formatters/transaction
 */

import type { SuiTransactionBlockResponse, SuiTransactionBlockResponseOptions, GasCostSummary, TransactionEffects } from "@mysten/sui/client";

/**
 * Normalizes parsedJson to match SuiClient format.
 * Mainly handles variant structures to match SuiClient's format.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeParsedJson(json: any): any {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    return json;
  }

  const normalized: any = {};
  for (const [key, value] of Object.entries(json)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      // Handle variant structures: SuiClient uses { variant: "Plain", fields: {...} }
      // gRPC might use { "@variant": "Plain", ... } or { "_variant_name": "Plain", ... }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const valueAny = value as any;
      if ("@variant" in valueAny || ("_variant_name" in valueAny && !("variant" in valueAny))) {
        const variantName = valueAny["@variant"] || valueAny._variant_name;
        const fields = { ...valueAny };
        // Remove @variant from fields
        if (fields["@variant"]) {
          delete fields["@variant"];
        }
        // Keep _variant_name in fields (SuiClient includes it)
        normalized[key] = {
          variant: variantName,
          fields: normalizeParsedJson(fields),
        };
      } else if ("variant" in valueAny && "fields" in valueAny) {
        // Already in SuiClient format, just normalize nested values
        normalized[key] = {
          variant: valueAny.variant,
          fields: normalizeParsedJson(valueAny.fields),
        };
      } else {
        // Recursively normalize nested objects
        normalized[key] = normalizeParsedJson(value);
      }
    } else if (Array.isArray(value)) {
      normalized[key] = value.map((item) => normalizeParsedJson(item));
    } else {
      // Keep field names as-is (Move struct fields are already correct)
      normalized[key] = value;
    }
  }
  
  return normalized;
}

/**
 * Converts protobuf Value (google.protobuf.Value) to plain JSON.
 * Protobuf Value has a oneof kind field structure.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function convertProtobufValueToJson(value: any): any {
  if (!value) {
    return value;
  }

  // Check for oneofKind structure (protobuf oneof)
  // Can be: { oneofKind: "stringValue", stringValue: "..." } 
  // Or nested: { kind: { oneofKind: "structValue", structValue: {...} } }
  const oneofKind = value.oneofKind;
  const nestedKind = value.kind;
  const actualKind = oneofKind || (nestedKind?.oneofKind ? nestedKind.oneofKind : nestedKind);
  
  if (!actualKind) {
    // If no kind, might be a plain object - try to convert nested values
    if (typeof value === "object" && !Array.isArray(value) && value !== null) {
      const result: any = {};
      for (const [key, val] of Object.entries(value)) {
        if (key !== "oneofKind" && key !== "kind") {
          result[key] = convertProtobufValueToJson(val);
        }
      }
      return Object.keys(result).length > 0 ? result : value;
    }
    return value;
  }

  if (actualKind === "nullValue" || actualKind === null) {
    return null;
  }
  if (actualKind === "numberValue") {
    return value.numberValue ?? nestedKind?.numberValue ?? null;
  }
  if (actualKind === "stringValue") {
    return value.stringValue ?? nestedKind?.stringValue ?? null;
  }
  if (actualKind === "boolValue") {
    return value.boolValue ?? nestedKind?.boolValue ?? null;
  }
  if (actualKind === "structValue") {
    const structValue = value.structValue ?? nestedKind?.structValue;
    if (structValue?.fields) {
      const result: any = {};
      for (const [key, fieldValue] of Object.entries(structValue.fields)) {
        result[key] = convertProtobufValueToJson(fieldValue);
      }
      return result;
    }
  }
  if (actualKind === "listValue") {
    const listValue = value.listValue ?? nestedKind?.listValue;
    if (listValue?.values) {
      return listValue.values.map((v: any) => convertProtobufValueToJson(v));
    }
  }

  return value;
}

/**
 * Formats a gRPC ExecutedTransaction to SuiTransactionBlockResponse.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGrpcTransaction(tx: any, opts: SuiTransactionBlockResponseOptions = {}): SuiTransactionBlockResponse {
  const response: SuiTransactionBlockResponse = {
    digest: tx.digest || "",
  };

  // Parse timestamp from protobuf Timestamp
  // timestamp.seconds and timestamp.nanos can be bigint
  if (tx.timestamp) {
    const seconds = typeof tx.timestamp.seconds === "bigint" ? Number(tx.timestamp.seconds) : Number(tx.timestamp.seconds || 0);
    const nanos = typeof tx.timestamp.nanos === "bigint" ? Number(tx.timestamp.nanos) : Number(tx.timestamp.nanos || 0);
    response.timestampMs = String(seconds * 1000 + nanos / 1_000_000);
  }

  // Parse checkpoint (bigint to string)
  // Checkpoint can be at tx.checkpoint or tx.effects.checkpoint.sequenceNumber
  if (tx.checkpoint !== undefined) {
    response.checkpoint = String(tx.checkpoint);
  }

  // Format effects - always include if showEffects is true (required by useSignAndExecuteTransaction)
  if (opts.showEffects) {
    // Try to find effects in various locations (gRPC response structure can vary)
    const effects = tx.effects || tx.data?.effects || tx.response?.effects || tx.transaction?.effects;
    
    let status: "success" | "failure" = "success";
    let executedEpoch = "0";
    let gasSummary: GasCostSummary = {
      storageCost: "0",
      storageRebate: "0",
      computationCost: "0",
      nonRefundableStorageFee: "0",
    };

    // If effects data exists, parse it
    if (effects) {
      // Checkpoint might be in effects.checkpoint.sequenceNumber
      if (!response.checkpoint && effects.checkpoint?.sequenceNumber !== undefined) {
        response.checkpoint = String(effects.checkpoint.sequenceNumber);
      }
      
      const gasUsed = effects.gasUsed || effects.gasSummary; // Support both field names
      gasSummary = {
        storageCost: String(gasUsed?.storageCost || 0),
        storageRebate: String(gasUsed?.storageRebate || 0),
        computationCost: String(gasUsed?.computationCost || 0),
        nonRefundableStorageFee: String(gasUsed?.nonRefundableStorageFee || 0),
      };

      // Parse status: ExecutionStatus has success?: boolean
      const statusValue = effects.status;
      if (statusValue?.success === true) {
        status = "success";
      } else if (statusValue?.success === false) {
        status = "failure";
      } else if (typeof statusValue === "number") {
        status = statusValue === 1 ? "success" : "failure";
      } else if (statusValue?.status) {
        status = statusValue.status === "success" ? "success" : "failure";
      }

      // Parse epoch (bigint to string)
      executedEpoch = String(effects.epoch || effects.executedEpoch || 0);

      const transactionEffects: TransactionEffects = {
        messageVersion: "v1" as const,
        status: { status },
        executedEpoch: executedEpoch,
        gasUsed: gasSummary,
        transactionDigest: tx.digest || response.digest || "",
        modifiedAtVersions: effects.modifiedAtVersions || [],
        sharedObjects: effects.sharedObjects || [],
        created: effects.created || [],
        mutated: effects.mutated || [],
        deleted: effects.deleted || [],
        gasObject: effects.gasObject || { owner: { AddressOwner: "" }, reference: { objectId: "", version: "0", digest: "" } },
        dependencies: effects.dependencies || [],
      };

      // useSignAndExecuteTransaction expects effects to be in a specific format
      // Ensure status field is properly formatted: { status: { status: "success" | "failure" } }
      response.effects = transactionEffects;
    } else {
      // If effects don't exist but showEffects is true, create minimal effects structure
      // This is required by useSignAndExecuteTransaction hook
      response.effects = {
        messageVersion: "v1" as const,
        status: { status: "success" },
        executedEpoch: "0",
        gasUsed: gasSummary,
        transactionDigest: tx.digest || response.digest || "",
        modifiedAtVersions: [],
        sharedObjects: [],
        created: [],
        mutated: [],
        deleted: [],
        gasObject: { owner: { AddressOwner: "" }, reference: { objectId: "", version: "0", digest: "" } },
        dependencies: [],
      } as TransactionEffects;
    }
  }

  // Format transaction input
  if (opts.showInput && tx.transaction) {
    response.transaction = {
      data: {
        sender: tx.transaction.sender || "",
        gasData: {
          owner: tx.transaction.gasData?.owner || "",
          price: String(tx.transaction.gasData?.price || 0),
          budget: String(tx.transaction.gasData?.budget || 0),
          payment:
            tx.transaction.gasData?.payment?.map((p: { objectId: string; version: number | bigint; digest: string }) => ({
              objectId: p.objectId,
              version: String(p.version || 0),
              digest: p.digest,
            })) || [],
        },
        messageVersion: "v1",
        transaction: tx.transaction.transactionData || { kind: "ProgrammableTransaction", inputs: [], transactions: [] },
      },
      txSignatures: tx.signatures?.map((sig: { signature?: string | Uint8Array }) => sig.signature || "") || [],
    };
  }

  // Format events
  // gRPC ExecutedTransaction has events at tx.events (TransactionEvents type)
  // TransactionEvents has an events array field: { events: Event[] }
  if (opts.showEvents) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let events: any[] = [];
    
    // gRPC ExecutedTransaction.events is TransactionEvents type which has .events array
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transactionEvents = tx.events as any;
    if (transactionEvents?.events && Array.isArray(transactionEvents.events)) {
      events = transactionEvents.events;
    }
    // Fallback: Try direct array (should not happen but handle it)
    else if (tx.events && Array.isArray(tx.events)) {
      events = tx.events;
    }
    // Fallback: Try tx.effects?.events (if events are in effects)
    else if (tx.effects?.events && Array.isArray(tx.effects.events)) {
      events = tx.effects.events;
    }
    
    if (events.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      response.events = events.map((ev: any, index: number) => {
        // Parse parsedJson from gRPC protobuf Value format
        let parsedJson: any = null;
        if (ev.json) {
          // gRPC returns google.protobuf.Value which can be converted to JSON
          // Try to parse it as JSON if it's a string, otherwise use the value directly
          if (typeof ev.json === "string") {
            try {
              parsedJson = JSON.parse(ev.json);
            } catch {
              parsedJson = ev.json;
            }
          } else if (ev.json.kind || ev.json.oneofKind) {
            // Protobuf Value type with kind/oneofKind field
            // Convert protobuf Value to plain JSON
            parsedJson = convertProtobufValueToJson(ev.json);
          } else {
            parsedJson = ev.json;
          }
        } else if (ev.parsedJson) {
          parsedJson = ev.parsedJson;
        }

        // BCS encoding: SuiClient uses base64, convert from base58 if needed
        let bcs = ev.bcs || ev.eventBcs || "";
        if (ev.contents?.value) {
          // gRPC provides BCS as Uint8Array, convert to base64
          bcs = Buffer.from(ev.contents.value).toString("base64");
        }

        // Ensure timestampMs is always set from transaction timestamp
        // Priority: event's own timestampMs > event's timestamp > transaction timestamp
        let timestampMs = ev.timestampMs || "";
        if (!timestampMs && ev.timestamp) {
          timestampMs = String(new Date(ev.timestamp).getTime());
        }
        if (!timestampMs && response.timestampMs) {
          timestampMs = response.timestampMs;
        }
        
        // Normalize parsedJson to match SuiClient format
        // SuiClient uses snake_case for Move struct fields, and specific structure for variants
        let normalizedParsedJson = parsedJson;
        if (parsedJson && typeof parsedJson === "object") {
          normalizedParsedJson = normalizeParsedJson(parsedJson);
        }

        return {
          id: { txDigest: tx.digest || "", eventSeq: String(ev.eventSeq ?? ev.sequenceNumber ?? index) },
          packageId: ev.packageId || ev.package?.address || "",
          transactionModule: ev.transactionModule ?? ev.module ?? "",
          sender: ev.sender || ev.senderAddress || "",
          type: ev.eventType ?? ev.type ?? "",
          parsedJson: normalizedParsedJson,
          bcs,
          bcsEncoding: "base64" as const, // SuiClient uses base64 for consistency
          timestampMs,
        };
      });
    } else {
      // Even if no events, set empty array if showEvents is requested (for consistency)
      response.events = [];
    }
  }

  // Format balance changes
  if (opts.showBalanceChanges && tx.balanceChanges) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    response.balanceChanges = (Array.isArray(tx.balanceChanges) ? tx.balanceChanges : []).map((bc: any) => ({
      owner: bc.address ? { AddressOwner: bc.address } : bc.owner || { AddressOwner: "" },
      coinType: bc.coinType || "",
      amount: String(bc.amount || 0),
    }));
  }

  // Format object changes from effects.changedObjects
  if (opts.showObjectChanges && tx.effects?.changedObjects) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const changedObjects = tx.effects.changedObjects as any[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    response.objectChanges = changedObjects.map((obj: any) => {
      // Determine change type from idOperation
      // idOperation: 0 = none, 1 = created, 2 = deleted
      const idOp = obj.idOperation ?? 0;
      let changeType: "created" | "mutated" | "deleted" | "published" | "transferred" | "wrapped" | "unwrapped";
      if (idOp === 2) {
        changeType = "deleted";
      } else if (idOp === 1) {
        changeType = "created";
      } else {
        changeType = "mutated";
      }

      // Use output state if available, otherwise input state
      const version = obj.outputVersion ?? obj.inputVersion ?? 0;
      const digest = obj.outputDigest ?? obj.inputDigest ?? "";
      const owner = obj.outputOwner ?? obj.inputOwner ?? { AddressOwner: "" };
      const objectType = obj.objectType || "";

      // Build base object change
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const baseChange: any = {
        type: changeType,
        objectId: obj.objectId || "",
        version: String(version),
      };

      // Add type-specific fields
      if (changeType === "created") {
        baseChange.digest = digest;
        baseChange.objectType = objectType;
        baseChange.owner = owner;
        baseChange.sender = tx.transaction?.sender || "";
      } else if (changeType === "mutated") {
        baseChange.digest = digest;
        baseChange.objectType = objectType;
        baseChange.owner = owner;
        baseChange.previousVersion = obj.inputVersion ? String(obj.inputVersion) : String(version);
        baseChange.sender = tx.transaction?.sender || "";
      } else if (changeType === "deleted") {
        baseChange.objectType = objectType;
        baseChange.sender = tx.transaction?.sender || "";
      }

      return baseChange;
    });
  }

  return response;
}

/**
 * Formats a GraphQL transaction response to SuiTransactionBlockResponse.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGraphQLTransaction(tx: any, opts: SuiTransactionBlockResponseOptions = {}, result?: any): SuiTransactionBlockResponse {
  const response: SuiTransactionBlockResponse = {
    digest: tx.digest || "",
  };

  // Always include checkpoint if available (for consistency with SuiClient response)
  if (tx.effects?.checkpoint?.sequenceNumber) {
    response.checkpoint = String(tx.effects.checkpoint.sequenceNumber);
  }
  
  // Always include timestampMs if available
  if (tx.effects?.timestamp) {
    response.timestampMs = String(new Date(tx.effects.timestamp).getTime());
  } else if (tx.timestamp) {
    response.timestampMs = String(new Date(tx.timestamp).getTime());
  }

  if (opts.showEffects && tx.effects) {
    const effects = tx.effects;
    const gasSummary: GasCostSummary = {
      storageCost: String(effects.gasEffects?.gasSummary?.storageCost || 0),
      storageRebate: String(effects.gasEffects?.gasSummary?.storageRebate || 0),
      computationCost: String(effects.gasEffects?.gasSummary?.computationCost || 0),
      nonRefundableStorageFee: String(effects.gasEffects?.gasSummary?.nonRefundableStorageFee || 0),
    };

    // Parse status: "SUCCESS" or "FAILURE" string
    const statusValue = effects.status;
    let status: "success" | "failure";
    if (statusValue === "SUCCESS") {
      status = "success";
    } else if (statusValue === "FAILURE") {
      status = "failure";
    } else {
      status = "success"; // default
    }

    response.effects = {
      messageVersion: "v1" as const,
      status: { status },
      executedEpoch: "0", // GraphQL doesn't provide this field
      gasUsed: gasSummary,
      transactionDigest: tx.digest || "",
      modifiedAtVersions: [],
      sharedObjects: [],
      created: [],
      mutated: [],
      deleted: [],
      gasObject: { owner: { AddressOwner: "" }, reference: { objectId: "", version: "0", digest: "" } },
      dependencies: [],
    } as TransactionEffects;

    if (effects.checkpoint?.sequenceNumber) {
      response.checkpoint = String(effects.checkpoint.sequenceNumber);
    }
    if (effects.timestamp) {
      response.timestampMs = String(new Date(effects.timestamp).getTime());
    }
  }

  // Format transaction input
  if (opts.showInput) {
    const gasInput = tx.gasInput || {};
    const gasPayment = gasInput.gasPayment?.nodes || [];

    response.transaction = {
      data: {
        sender: tx.sender?.address || "",
        gasData: {
          owner: gasInput.gasSponsor?.address || tx.sender?.address || "",
          price: gasInput.gasPrice || "0",
          budget: gasInput.gasBudget || "0",
          payment: gasPayment.map(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (p: any) => ({
              objectId: p.address || "",
              version: String(p.version || 0),
              digest: p.digest || "",
            })
          ),
        },
        messageVersion: "v1",
        transaction: { kind: "ProgrammableTransaction", inputs: [], transactions: [] },
      },
      txSignatures: tx.signatures?.map((sig: { signatureBytes?: string }) => sig.signatureBytes || "").filter(Boolean) || [],
    };
  }

  // Format events
  if (opts.showEvents && tx.effects?.events?.nodes) {
    response.events = tx.effects.events.nodes.map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (ev: any, index: number) => {
        // Extract event type from contents.type.repr (Beta schema)
        let eventType = ev.contents?.type?.repr || "";
        
        // If type is missing, try to extract from GraphQL errors (JSON layout calculation failures)
        // This happens when GraphQL can't calculate JSON layout but event data is still available
        if (!eventType && result?.errors) {
          // Find error for this specific event
          const errorForEvent = result.errors.find((err: any) => {
            if (err.path && Array.isArray(err.path)) {
              const pathStr = err.path.join(".");
              // Error path format: ['transaction', 'effects', 'events', 'nodes', index, ...]
              return pathStr.includes(`events.nodes.${index}`) || 
                     (err.path.length >= 5 && err.path[4] === index);
            }
            return false;
          });
          
          if (errorForEvent?.message) {
            // Extract type from error message: "Error calculating layout for 0x...::event::EventWrapper<...>"
            // Match the full type including the closing >
            const typeMatch = errorForEvent.message.match(/(0x[a-f0-9]+::[^:]+::[^>]+>?)/i);
            if (typeMatch) {
              eventType = typeMatch[1];
              // Ensure it ends with > if it's a generic type
              if (eventType.includes("<") && !eventType.endsWith(">")) {
                eventType += ">";
              }
            }
          }
        }
        
        // Ensure type ends with > if it's a generic type (for consistency with SuiClient)
        if (eventType && eventType.includes("<") && !eventType.endsWith(">")) {
          eventType += ">";
        }
        
        return {
          id: { txDigest: tx.digest || "", eventSeq: String(ev.sequenceNumber || index) },
          packageId: ev.transactionModule?.package?.address || "",
          transactionModule: ev.transactionModule?.name || "",
          sender: ev.sender?.address || "",
          type: eventType,
          parsedJson: ev.contents?.json || null,
          bcs: ev.eventBcs || ev.contents?.bcs || "",
          bcsEncoding: "base64" as const, // SuiClient uses base64 for consistency
          timestampMs: ev.timestamp ? String(new Date(ev.timestamp).getTime()) : response.timestampMs,
        };
      }
    );
  }

  // Format balance changes
  if (opts.showBalanceChanges && tx.effects?.balanceChanges?.nodes) {
    response.balanceChanges = tx.effects.balanceChanges.nodes.map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (bc: any) => ({
        owner: bc.owner?.address ? { AddressOwner: bc.owner.address } : { AddressOwner: "" },
        coinType: bc.coinType?.repr || "",
        amount: String(bc.amount || 0),
      })
    );
  }

  // Format object changes
  if (opts.showObjectChanges && tx.effects?.objectChanges?.nodes) {
    response.objectChanges = tx.effects.objectChanges.nodes.map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (oc: any) => {
        let changeType: "created" | "mutated" | "deleted" | "published" | "transferred" | "wrapped" | "unwrapped";
        if (oc.idCreated) {
          changeType = "created";
        } else if (oc.idDeleted) {
          changeType = "deleted";
        } else if (oc.outputState && oc.inputState) {
          changeType = "mutated";
        } else {
          changeType = "mutated";
        }

        return {
          type: changeType,
          objectId: oc.address || "",
          version: oc.outputState?.version ? String(oc.outputState.version) : oc.inputState?.version ? String(oc.inputState.version) : "0",
          digest: oc.outputState?.digest || oc.inputState?.digest || "",
        };
      }
    );
  }

  return response;
}

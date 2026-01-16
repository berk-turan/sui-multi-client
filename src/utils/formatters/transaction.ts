/**
 * @fileoverview Transaction response formatters.
 * @module utils/formatters/transaction
 */

import type { SuiTransactionBlockResponse, SuiTransactionBlockResponseOptions, GasCostSummary, TransactionEffects } from "@mysten/sui/client";

/**
 * Formats a gRPC ExecutedTransaction to SuiTransactionBlockResponse.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGrpcTransaction(tx: any, opts: SuiTransactionBlockResponseOptions = {}): SuiTransactionBlockResponse {
  const response: SuiTransactionBlockResponse = {
    digest: tx.digest || "",
  };

  // Parse timestamp from protobuf Timestamp
  if (tx.timestamp) {
    const seconds = Number(tx.timestamp.seconds || 0);
    const nanos = Number(tx.timestamp.nanos || 0);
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
      response.events = events.map((ev: any, index: number) => ({
        id: { txDigest: tx.digest || "", eventSeq: String(ev.eventSeq ?? ev.sequenceNumber ?? index) },
        packageId: ev.packageId || ev.package?.address || "",
        transactionModule: ev.transactionModule ?? ev.module ?? "",
        sender: ev.sender || ev.senderAddress || "",
        type: ev.eventType ?? ev.type ?? "",
        parsedJson: ev.json ?? ev.parsedJson ?? {},
        bcs: ev.contents?.value ? Buffer.from(ev.contents.value).toString("base64") : ev.bcs || ev.eventBcs || "",
        bcsEncoding: "base58" as const,
        timestampMs: response.timestampMs || ev.timestampMs || "",
      }));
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
export function formatGraphQLTransaction(tx: any, opts: SuiTransactionBlockResponseOptions = {}): SuiTransactionBlockResponse {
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
      (ev: any, index: number) => ({
        id: { txDigest: tx.digest || "", eventSeq: String(ev.sequenceNumber || index) },
        packageId: ev.transactionModule?.package?.address || "",
        transactionModule: ev.transactionModule?.name || "",
        sender: ev.sender?.address || "",
        type: ev.contents?.type?.repr || "",
        parsedJson: ev.contents?.json || {},
        bcs: ev.eventBcs || "",
        timestampMs: ev.timestamp ? String(new Date(ev.timestamp).getTime()) : response.timestampMs,
      })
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

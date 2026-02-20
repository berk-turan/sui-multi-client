/**
 * @fileoverview GraphQL response formatters.
 * Converts GraphQL object shape to SuiClient-compatible SuiObjectData format.
 * Handles AddressOwner, Shared, Immutable owner types.
 * @module utils/formatters/graphql
 */

import type { SuiObjectDataOptions, SuiObjectData, ObjectOwner } from "@mysten/sui/client";

/**
 * Formats a GraphQL object response to SuiObjectData.
 * Handles both object query (with asMoveObject) and address.objects query (direct contents).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGraphQLObject(obj: any, opts: SuiObjectDataOptions = {}): SuiObjectData {
  const data: SuiObjectData = {
    objectId: obj.address || "",
    version: String(obj.version || 0),
    digest: obj.digest || "",
  };

  // Handle both cases: asMoveObject (from object query) or direct contents (from address.objects query)
  const contents = obj.asMoveObject?.contents || obj.contents;
  const hasPublicTransfer = obj.asMoveObject?.hasPublicTransfer ?? obj.hasPublicTransfer;

  if (opts.showOwner !== false) {
    data.owner = formatGraphQLOwner(obj.owner);
  }
  if (opts.showType !== false) {
    data.type = contents?.type?.repr;
  }
  if (opts.showPreviousTransaction) {
    data.previousTransaction = obj.previousTransaction?.digest || null;
  }
  if (opts.showStorageRebate) {
    data.storageRebate = obj.storageRebate;
  }
  if (opts.showDisplay) {
    data.display = obj.display || null;
  }

  if (opts.showContent && contents?.json) {
    data.content = {
      dataType: "moveObject",
      fields: contents.json,
      type: contents.type?.repr || "",
      hasPublicTransfer: hasPublicTransfer ?? false,
    };
  }

  return data;
}

/**
 * Formats GraphQL owner to SDK ObjectOwner format.
 */
export function formatGraphQLOwner(owner: unknown): ObjectOwner | null {
  if (!owner || typeof owner !== "object") return null;
  const o = owner as Record<string, unknown>;

  // AddressOwner or ObjectOwner
  if ("address" in o && typeof o.address === "object" && o.address) {
    return { AddressOwner: (o.address as { address: string }).address };
  }
  // Shared
  if ("initialSharedVersion" in o) {
    return { Shared: { initial_shared_version: String(o.initialSharedVersion) } };
  }
  // Immutable
  if ("_" in o) {
    return "Immutable";
  }

  return null;
}

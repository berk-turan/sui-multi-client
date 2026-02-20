/**
 * @fileoverview gRPC response formatters.
 * formatGrpcObject converts protobuf object to SuiObjectData. formatGrpcOwner maps kind (1-4) to ObjectOwner.
 * buildGrpcReadMask maps SuiObjectDataOptions to gRPC read mask paths.
 * @module utils/formatters/grpc
 */

import type { SuiObjectDataOptions, SuiObjectData, ObjectOwner, SuiParsedData } from "@mysten/sui/client";

/**
 * Formats a gRPC object response to SuiObjectData.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGrpcObject(obj: any, opts: SuiObjectDataOptions = {}): SuiObjectData {
  const data: SuiObjectData = {
    objectId: obj.objectId,
    version: String(obj.version || 0),
    digest: obj.digest,
  };

  if (opts.showOwner !== false && obj.owner) {
    data.owner = formatGrpcOwner(obj.owner);
  }
  if (opts.showType !== false) {
    data.type = obj.objectType;
  }
  if (opts.showPreviousTransaction && obj.previousTransaction) {
    data.previousTransaction = obj.previousTransaction;
  }

  if (opts.showContent && obj.json) {
    data.content = {
      dataType: "moveObject",
      fields: parseGrpcJson(obj.json),
      type: obj.objectType || "",
      hasPublicTransfer: obj.hasPublicTransfer ?? false,
    } as SuiParsedData;
  }

  if (opts.showBcs && obj.contents?.value) {
    data.bcs = {
      dataType: "moveObject",
      bcsBytes: Buffer.from(obj.contents.value).toString("base64"),
      type: obj.contents.name || obj.objectType || "",
      hasPublicTransfer: obj.hasPublicTransfer ?? false,
      version: String(obj.version || 0),
    };
  }

  if (opts.showStorageRebate && obj.storageRebate != null) {
    data.storageRebate = String(obj.storageRebate);
  }

  return data;
}

/**
 * Formats gRPC owner to SDK ObjectOwner format.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function formatGrpcOwner(owner: any): ObjectOwner | null {
  if (!owner) return null;
  switch (owner.kind) {
    case 1:
      return { AddressOwner: owner.address || "" };
    case 2:
      return { ObjectOwner: owner.address || "" };
    case 3:
      return { Shared: { initial_shared_version: String(owner.version || "0") } };
    case 4:
      return "Immutable";
    default:
      return null;
  }
}

/**
 * Parses gRPC protobuf Value structure to plain JSON.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseGrpcJson(value: any): any {
  if (!value || typeof value !== "object") return value;

  if (value.kind) {
    const kind = value.kind;
    switch (kind.oneofKind) {
      case "stringValue":
        return kind.stringValue;
      case "numberValue":
        return kind.numberValue;
      case "boolValue":
        return kind.boolValue;
      case "structValue":
        return Object.fromEntries(
          Object.entries(kind.structValue.fields || {}).map(([key, val]) => [key, parseGrpcJson(val)])
        );
      case "listValue":
        return (kind.listValue.values || []).map((item: unknown) => parseGrpcJson(item));
    }
  }

  if (Array.isArray(value)) {
    return value.map((item) => parseGrpcJson(item));
  }

  return Object.fromEntries(Object.entries(value).map(([key, val]) => [key, parseGrpcJson(val)]));
}

/**
 * Builds readMask paths based on SuiObjectDataOptions.
 */
export function buildGrpcReadMask(options?: SuiObjectDataOptions): string[] {
  const paths = ["object_id", "digest", "version"];
  if (options?.showOwner !== false) paths.push("owner");
  if (options?.showType !== false) paths.push("object_type");
  if (options?.showContent) paths.push("json", "has_public_transfer");
  if (options?.showBcs) paths.push("contents", "has_public_transfer");
  if (options?.showPreviousTransaction) paths.push("previous_transaction");
  if (options?.showStorageRebate) paths.push("storage_rebate");
  return paths;
}

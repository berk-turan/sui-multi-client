/**
 * @fileoverview BCS encoding and decoding utilities.
 * Used for dynamic field names and event data. Supports Move primitives: u64, address, string, etc.
 * @module utils/bcs
 */

import { bcs } from "@mysten/sui/bcs";

/**
 * Decodes a BCS-encoded value based on its type.
 * @param type - The Move type string (e.g., "u64", "address")
 * @param value - The BCS bytes
 * @returns Decoded value or base64 string for unknown types
 */
export function decodeBcsValue(type: string, value: Uint8Array): unknown {
  try {
    switch (type) {
      case "u64":
        return bcs.u64().parse(value).toString();
      case "u128":
        return bcs.u128().parse(value).toString();
      case "u256":
        return bcs.u256().parse(value).toString();
      case "u8":
        return bcs.u8().parse(value);
      case "u16":
        return bcs.u16().parse(value);
      case "u32":
        return bcs.u32().parse(value);
      case "bool":
        return bcs.bool().parse(value);
      case "address":
        return bcs.Address.parse(value);
      case "0x1::string::String":
      case "0x1::ascii::String":
        return bcs.string().parse(value);
      default:
        return Buffer.from(value).toString("base64");
    }
  } catch {
    return Buffer.from(value).toString("base64");
  }
}

/**
 * Serializes a value to BCS bytes based on its type.
 * @param type - The Move type string
 * @param value - The value to serialize
 * @returns Base64-encoded BCS bytes or empty string on error
 */
export function serializeBcsValue(type: string, value: unknown): string {
  try {
    let bytes: Uint8Array;

    switch (type) {
      case "u64":
        bytes = bcs.u64().serialize(BigInt(String(value))).toBytes();
        break;
      case "u128":
        bytes = bcs.u128().serialize(BigInt(String(value))).toBytes();
        break;
      case "u256":
        bytes = bcs.u256().serialize(BigInt(String(value))).toBytes();
        break;
      case "u8":
        bytes = bcs.u8().serialize(Number(value)).toBytes();
        break;
      case "u16":
        bytes = bcs.u16().serialize(Number(value)).toBytes();
        break;
      case "u32":
        bytes = bcs.u32().serialize(Number(value)).toBytes();
        break;
      case "bool":
        bytes = bcs.bool().serialize(Boolean(value)).toBytes();
        break;
      case "address":
        bytes = bcs.Address.serialize(String(value)).toBytes();
        break;
      case "0x1::string::String":
      case "0x1::ascii::String":
        bytes = bcs.string().serialize(String(value)).toBytes();
        break;
      default:
        // Address-like types (starting with 0x)
        if (type.startsWith("0x")) {
          bytes = bcs.Address.serialize(String(value)).toBytes();
          break;
        }
        // For complex types, assume it's already BCS or use JSON
        if (typeof value === "string" && value.match(/^[A-Za-z0-9+/=]+$/)) {
          return value; // Already base64
        }
        bytes = new TextEncoder().encode(JSON.stringify(value));
    }

    return btoa(String.fromCharCode(...bytes));
  } catch {
    return "";
  }
}

/**
 * Converts a base64 string to Uint8Array.
 */
export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts Uint8Array to base64 string.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

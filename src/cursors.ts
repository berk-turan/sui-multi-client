import { MixedCursorError } from "./errors.js";
import type { Transport } from "./types.js";

/**
 * gRPC and GraphQL page cursors are not interchangeable: a cursor from one is rejected by the
 * other. Every cursor this client returns is prefixed with the transport that produced it, so the
 * next page goes back to that transport.
 */
const PREFIXES: Record<Transport, string> = { grpc: "grpc:", graphql: "graphql:" };

export function wrapCursor(transport: Transport, cursor: string | null | undefined): string | null {
  return cursor == null ? null : PREFIXES[transport] + cursor;
}

function unwrapCursor(cursor: string): { transport: Transport | null; cursor: string } {
  for (const transport of Object.keys(PREFIXES) as Transport[]) {
    if (cursor.startsWith(PREFIXES[transport])) {
      return { transport, cursor: cursor.slice(PREFIXES[transport].length) };
    }
  }
  return { transport: null, cursor };
}

/**
 * Strips the transport prefix from the cursor fields of `options`. Returns the unwrapped options
 * and the transport the cursors pin the call to, or `null` when they carry no prefix.
 */
export function unwrapCursorOptions<T extends object>(
  method: string,
  options: T,
  fields: readonly string[],
): { options: T; pinned: Transport | null } {
  let pinned: Transport | null = null;
  const unwrapped = { ...options } as Record<string, unknown>;

  for (const field of fields) {
    const value = unwrapped[field];
    if (typeof value !== "string") continue;

    const { transport, cursor } = unwrapCursor(value);
    unwrapped[field] = cursor;
    if (transport === null) continue;
    if (pinned !== null && pinned !== transport) throw new MixedCursorError(method);
    pinned = transport;
  }

  return { options: unwrapped as T, pinned };
}

/** Prefixes the cursor fields of a response with `transport`. */
export function wrapCursorFields<T extends object>(transport: Transport, response: T, fields: readonly string[]): T {
  const wrapped = { ...response } as Record<string, unknown>;
  for (const field of fields) {
    if (field in wrapped) wrapped[field] = wrapCursor(transport, wrapped[field] as string | null | undefined);
  }
  return wrapped as T;
}

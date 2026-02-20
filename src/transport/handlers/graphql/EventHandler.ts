/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @fileoverview GraphQL event handler - handles event-related queries.
 * Transaction filter: GraphQL Beta lacks transactionDigest in EventFilter; we fetch tx and extract events.
 * Other filters (Sender, Package, MoveEventType) use QUERY_EVENTS_QUERY.
 * @module transport/handlers/graphql/EventHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import type { PaginatedEvents, SuiEventFilter, EventId } from "@mysten/sui/client";
import { QUERY_EVENTS_QUERY } from "../../graphql/queries/event";

/**
 * Handler for event-related GraphQL operations.
 */
export class GraphQLEventHandler {
  constructor(
    private readonly client: SuiGraphQLClient,
    private readonly getTransactionBlock: (params: { digest: string; options?: { showEvents?: boolean } }) => Promise<{ events?: any[] | null } | null>
  ) {}

  /**
   * Queries events with filters.
   */
  async queryEvents(params: { query: SuiEventFilter; cursor?: EventId | null; limit?: number | null; order?: "ascending" | "descending" | null }): Promise<PaginatedEvents> {
    // For Transaction filter: GraphQL Beta doesn't support transactionDigest in EventFilter
    // So we fetch the transaction directly and extract its events
    if ("Transaction" in params.query) {
      const transactionDigest = params.query.Transaction;
      try {
        const txResponse = await this.getTransactionBlock({
          digest: transactionDigest,
          options: { showEvents: true },
        });

        if (!txResponse || !txResponse.events) {
          return { data: [], hasNextPage: false, nextCursor: null };
        }

        let events = txResponse.events || [];

        // Apply additional filters if present (e.g., event type)
        if ("EventType" in params.query || "MoveEventType" in params.query) {
          const eventType =
            ("EventType" in params.query
              ? typeof params.query.EventType === "string"
                ? params.query.EventType
                : ""
              : typeof params.query.MoveEventType === "string"
              ? params.query.MoveEventType
              : "") || "";
          events = events.filter((ev: any) => ev.type?.startsWith(eventType));
        }
        if ("Sender" in params.query) {
          const sender = typeof params.query.Sender === "string" ? params.query.Sender : "";
          events = events.filter((ev: any) => ev.sender === sender);
        }
        if ("Package" in params.query || "MoveEventPackage" in params.query) {
          const packageId =
            ("Package" in params.query
              ? typeof params.query.Package === "string"
                ? params.query.Package
                : ""
              : typeof params.query.MoveEventPackage === "string"
              ? params.query.MoveEventPackage
              : "") || "";
          events = events.filter((ev: any) => ev.packageId === packageId);
        }
        if ("Module" in params.query || "MoveEventModule" in params.query) {
          const module =
            ("Module" in params.query
              ? typeof params.query.Module === "string"
                ? params.query.Module
                : ""
              : typeof params.query.MoveEventModule === "string"
              ? params.query.MoveEventModule
              : "") || "";
          events = events.filter((ev: any) => ev.transactionModule === module || ev.transactionModule?.includes(module));
        }

        // Apply limit if specified
        const limit = params.limit || 50;
        const limitedEvents = events.slice(0, limit);

        // For transaction-specific queries, there's no pagination (all events are from one transaction)
        return {
          data: limitedEvents,
          hasNextPage: false,
          nextCursor: null,
        };
      } catch (error) {
        if (process.env.DEBUG) {
          console.error(`GraphQL queryEvents (transaction digest): ${error instanceof Error ? error.message : String(error)}`);
        }
        return { data: [], hasNextPage: false, nextCursor: null };
      }
    }

    // For other filters, use the events query
    try {
      const filter = this.mapEventFilter(params.query);

      const variables = {
        filter: Object.keys(filter || {}).length > 0 ? filter : undefined,
        first: params.order === "descending" ? undefined : params.limit || 50,
        after: params.order === "descending" ? undefined : this.formatCursor(params.cursor),
        last: params.order === "descending" ? params.limit || 50 : undefined,
        before: params.order === "descending" ? this.formatCursor(params.cursor) : undefined,
      };

      // Debug logging
      if (process.env.DEBUG) {
        console.log("GraphQL query variables:", JSON.stringify(variables, null, 2));
      }

      const result = await this.client.query({
        query: QUERY_EVENTS_QUERY,
        variables,
      });

      // Debug logging (only in DEBUG mode)
      if (process.env.DEBUG) {
        console.log("\n=== RAW GRAPHQL RESPONSE ===");
        if (result.errors) {
          console.log(`GraphQL errors count: ${result.errors.length}`);
        }
        if (result.data?.events) {
          const events = result.data.events as any;
          console.log(`Total events in response: ${events.nodes?.length || 0}`);
        }
        console.log("=== END RAW RESPONSE ===\n");
      }

      const events = result.data?.events as any;

      // GraphQL errors for individual events (like JSON layout calculation failures) don't prevent us from getting events
      // We only fail if there are critical errors that prevent the query from executing
      if (result.errors && result.errors.some((e: any) => !e.path || e.path[0] !== "events")) {
        // Critical error that's not related to individual event parsing
        console.error(
          "GraphQL critical errors:",
          result.errors.filter((e: any) => !e.path || e.path[0] !== "events")
        );
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      if (!events) {
        if (process.env.DEBUG) {
          console.log("No events in response");
        }
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      // Format events
      const formattedEvents = (events.nodes || []).map((event: any, idx: number) => {
        // If event type is missing from contents.type.repr, try to extract from error message
        // This happens when JSON layout calculation fails but event data is still available
        // GraphQL returns errors for individual events when JSON layout can't be calculated,
        // but the event data (including type info in error message) is still valid
        if (!event.contents?.type?.repr) {
          // Try to get type from corresponding error message
          // Error path format: ['events', 'nodes', index, 'contents', 'json']
          const errorForThisEvent = result.errors?.find((err: any) => {
            return err.path && Array.isArray(err.path) && err.path.length >= 3 && err.path[0] === "events" && err.path[1] === "nodes" && err.path[2] === idx;
          });

          if (errorForThisEvent?.message) {
            // Extract type from error message: "Error calculating layout for 0x...::event::EventWrapper<...>"
            // The full type is in the error message
            const typeMatch = errorForThisEvent.message.match(/(0x[a-f0-9]+::[^:]+::[^>]+)/i);
            if (typeMatch) {
              // Create a synthetic type object for the event so formatEvent can use it
              event.contents = event.contents || {};
              event.contents.type = event.contents.type || {};
              event.contents.type.repr = typeMatch[1];
            }
          }
        }

        return this.formatEvent(event);
      });

      const data = formattedEvents;

      return {
        data,
        hasNextPage: events.pageInfo?.hasNextPage ?? false,
        nextCursor: events.pageInfo?.endCursor ? this.parseCursor(events.pageInfo.endCursor) : null,
      };
    } catch (error) {
      if (error instanceof Error) {
        console.error(`queryEvents error: ${error.message}`);
        if ((error as any).cause) {
          console.error(`   Cause: ${(error as any).cause}`);
        }
      }
      // Return empty result to allow fallback mechanism to work
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  /**
   * Maps SDK SuiEventFilter to GraphQL EventFilter (Beta schema).
   * Beta EventFilter supports: sender, type, module, afterCheckpoint, atCheckpoint, beforeCheckpoint
   */
  private mapEventFilter(filter: SuiEventFilter): Record<string, unknown> | undefined {
    if (!filter) return undefined;

    const gqlFilter: Record<string, unknown> = {};

    // Handle different filter types - map to Beta schema fields
    if ("Sender" in filter) {
      gqlFilter.sender = filter.Sender;
    }
    // EventType and MoveEventType both map to "type" in Beta
    // Note: GraphQL Beta supports partial type matching (package, package::module, or full type)
    if ("EventType" in filter) {
      // If the type is just a package (ends with ::event), we can use it as-is
      // GraphQL will match any event type that starts with this
      gqlFilter.type = filter.EventType;
    }
    if ("MoveEventType" in filter) {
      // If the type is just a package (ends with ::event), we can use it as-is
      // GraphQL will match any event type that starts with this
      gqlFilter.type = filter.MoveEventType;
    }
    // Package and MoveEventPackage - Beta uses "module" which can be package or package::module
    if ("Package" in filter) {
      gqlFilter.module = filter.Package;
    }
    if ("MoveEventPackage" in filter) {
      gqlFilter.module = filter.MoveEventPackage;
    }
    // Module and MoveEventModule
    if ("Module" in filter) {
      gqlFilter.module = filter.Module;
    }
    if ("MoveEventModule" in filter) {
      // Module format: package::module
      gqlFilter.module = filter.MoveEventModule;
    }
    // TimeRange - Beta uses checkpoint-based filtering, not timestamp
    // We can't directly map TimeRange to checkpoint filters without additional queries
    if ("TimeRange" in filter) {
      console.warn("TimeRange filter not directly supported in Beta schema. Use checkpoint-based filtering instead.");
    }

    return Object.keys(gqlFilter).length ? gqlFilter : undefined;
  }

  /**
   * Formats a GraphQL event (Beta schema) to SDK SuiEvent format.
   */
  private formatEvent(event: any) {
    // Event ID: Beta schema doesn't have id field directly
    // We need to construct it from transaction.digest and sequenceNumber
    const txDigest = event.transaction?.digest || "";
    const eventSeq = event.sequenceNumber?.toString() || "";
    const eventId: { txDigest: string; eventSeq: string } = {
      txDigest,
      eventSeq,
    };

    // Handle timestamp - DateTime string in Beta
    let timestampMs: string | null = null;
    if (event.timestamp) {
      if (typeof event.timestamp === "string") {
        const date = new Date(event.timestamp);
        timestampMs = !isNaN(date.getTime()) ? date.getTime().toString() : null;
      } else if (typeof event.timestamp === "number") {
        timestampMs = event.timestamp.toString();
      }
    }

    // Event type: from contents.type.repr (Beta schema)
    const eventType = event.contents?.type?.repr || "";

    // BCS: Beta schema has eventBcs at root level or contents.bcs
    const bcs = event.eventBcs || event.contents?.bcs || "";

    // Sender: Beta schema has sender.address
    const sender = event.sender?.address || "";

    // Package ID: from transactionModule.package.address
    const packageId = event.transactionModule?.package?.address || "";

    // Transaction module: from transactionModule.name
    const transactionModule = event.transactionModule?.name || "";

    // Parsed JSON: Beta schema doesn't have contents.json, set to null
    // We could try to parse BCS if needed, but for now set to null
    const parsedJson = null;

    return {
      id: eventId,
      packageId,
      transactionModule,
      sender,
      type: eventType,
      parsedJson,
      bcs,
      bcsEncoding: "base64" as const, // SuiClient uses base64 for consistency
      timestampMs,
    };
  }

  /**
   * Formats cursor for GraphQL pagination.
   */
  private formatCursor(cursor: EventId | null | undefined): string | undefined {
    if (!cursor) return undefined;
    // GraphQL Beta uses base64-encoded JSON cursor
    // Format: { "t": timestamp, "e": eventSeq }
    const cursorObj = {
      t: cursor.txDigest ? parseInt(cursor.txDigest, 16) : 0,
      e: cursor.eventSeq ? parseInt(cursor.eventSeq, 10) : 0,
    };
    return Buffer.from(JSON.stringify(cursorObj)).toString("base64");
  }

  /**
   * Parses cursor from GraphQL pagination response.
   */
  private parseCursor(cursor: string | null | undefined): EventId | null {
    if (!cursor) return null;
    try {
      const cursorObj = JSON.parse(Buffer.from(cursor, "base64").toString());
      return {
        txDigest: cursorObj.t?.toString(16) || "",
        eventSeq: cursorObj.e?.toString() || "",
      };
    } catch {
      return null;
    }
  }
}

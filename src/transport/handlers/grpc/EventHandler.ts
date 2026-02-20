/**
 * @fileoverview gRPC event handler - handles event-related queries.
 * Transaction filter: fetches tx and extracts events. Other filters return empty to trigger GraphQL fallback.
 * gRPC event subscription APIs differ; queryEvents supports Transaction filter only for events.
 * @module transport/handlers/grpc/EventHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { PaginatedEvents, SuiEventFilter, EventId, SuiEvent } from "@mysten/sui/client";

/**
 * Handler for event-related gRPC operations.
 */
export class GrpcEventHandler {
  constructor(
    private readonly client: SuiGrpcClient,
    private readonly getTransactionBlock: (params: { digest: string; options?: { showEvents?: boolean } }) => Promise<{ events?: SuiEvent[] | null; timestampMs?: string } | null>
  ) {}

  /**
   * Queries events with filters.
   * For transaction digest filter: fetches transaction and extracts events.
   * For other filters: returns empty to allow fallback to GraphQL.
   */
  async queryEvents(params: {
    query: SuiEventFilter;
    cursor?: EventId | null;
    limit?: number | null;
    order?: "ascending" | "descending" | null;
  }): Promise<PaginatedEvents> {
    // Check if filter is Transaction (by digest)
    if ("Transaction" in params.query) {
      const transactionDigest = params.query.Transaction;
      
      try {
        // Fetch transaction with events and timestamp
        const txResponse = await this.getTransactionBlock({
          digest: transactionDigest,
          options: { showEvents: true },
        });

        if (!txResponse || !txResponse.events) {
          return { data: [], hasNextPage: false, nextCursor: null };
        }

        // Get transaction timestamp for events that don't have their own timestamp
        const txTimestampMs = txResponse.timestampMs || "";

        let events = txResponse.events || [];
        
        // Ensure all events have timestampMs from transaction if missing
        events = events.map((ev: SuiEvent) => {
          if (!ev.timestampMs && txTimestampMs) {
            return { ...ev, timestampMs: txTimestampMs };
          }
          return ev;
        });

        // Apply additional filters if present (e.g., event type)
        // Note: gRPC doesn't support complex event filtering, so we filter client-side
        if ("EventType" in params.query || "MoveEventType" in params.query) {
          const eventType = ("EventType" in params.query 
            ? (typeof params.query.EventType === "string" ? params.query.EventType : "") 
            : (typeof params.query.MoveEventType === "string" ? params.query.MoveEventType : "")) || "";
          events = events.filter((ev) => ev.type?.startsWith(eventType));
        }
        if ("Sender" in params.query) {
          const sender = typeof params.query.Sender === "string" ? params.query.Sender : "";
          events = events.filter((ev) => ev.sender === sender);
        }
        if ("Package" in params.query || "MoveEventPackage" in params.query) {
          const packageId = ("Package" in params.query 
            ? (typeof params.query.Package === "string" ? params.query.Package : "") 
            : (typeof params.query.MoveEventPackage === "string" ? params.query.MoveEventPackage : "")) || "";
          events = events.filter((ev) => ev.packageId === packageId);
        }
        if ("Module" in params.query || "MoveEventModule" in params.query) {
          const module = ("Module" in params.query 
            ? (typeof params.query.Module === "string" ? params.query.Module : "") 
            : (typeof params.query.MoveEventModule === "string" ? params.query.MoveEventModule : "")) || "";
          events = events.filter((ev) => ev.transactionModule === module || ev.transactionModule?.includes(module));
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
        // If transaction not found or error, return empty to allow fallback
        if (process.env.DEBUG) {
          console.error(`gRPC queryEvents (transaction digest): ${error instanceof Error ? error.message : String(error)}`);
        }
        return { data: [], hasNextPage: false, nextCursor: null };
      }
    }

    // For other filters (event type, sender, etc.), gRPC doesn't have a direct query endpoint
    // Return empty to allow fallback to GraphQL
    return { data: [], hasNextPage: false, nextCursor: null };
  }
}

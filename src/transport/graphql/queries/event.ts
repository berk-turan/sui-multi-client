/**
 * @fileoverview GraphQL queries for event operations.
 * Uses EventFilter. Does not support Transaction digest filter; EventHandler fetches tx for that case.
 * @module transport/graphql/queries/event
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to search/filter events with pagination (Relay-style cursor). */
export const QUERY_EVENTS_QUERY = graphql(`
  query QueryEvents($filter: EventFilter, $first: Int, $after: String, $last: Int, $before: String) {
    events(filter: $filter, first: $first, after: $after, last: $last, before: $before) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      nodes {
        contents {
          type {
            repr
          }
          bcs
        }
        eventBcs
        sender {
          address
        }
        sequenceNumber
        timestamp
        transaction {
          digest
        }
        transactionModule {
          name
          package {
            address
          }
        }
      }
    }
  }
`);

/**
 * @fileoverview Common GraphQL queries (health check, etc.).
 * HEALTH_CHECK_QUERY verifies GraphQL endpoint before using it for requests.
 * @module transport/graphql/queries/common
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to check endpoint availability. Used by GraphQLTransport.isAvailable(). */
export const HEALTH_CHECK_QUERY = graphql(`
  query HealthCheck {
    chainIdentifier
  }
`);

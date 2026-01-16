/**
 * @fileoverview Common GraphQL queries (health check, etc.).
 * @module transport/graphql/queries/common
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to check endpoint availability. */
export const HEALTH_CHECK_QUERY = graphql(`
  query HealthCheck {
    chainIdentifier
  }
`);

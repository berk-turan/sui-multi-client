/**
 * @fileoverview GraphQL object handler - handles object-related queries.
 * multiGetObjects queries each object in parallel (GraphQL Beta has no batch objectIds filter).
 * Uses formatGraphQLObject to normalize response to SuiClient format.
 * @module transport/handlers/graphql/ObjectHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import type { SuiObjectDataOptions, SuiObjectResponse, PaginatedObjectsResponse } from "@mysten/sui/client";
import { GetOwnedObjectsParams } from "../../Transport";
import { formatGraphQLObject } from "../../../utils";
import { GET_OBJECT_QUERY, GET_OWNED_OBJECTS_QUERY } from "../../graphql/queries";

/**
 * Handler for object-related GraphQL operations.
 */
export class GraphQLObjectHandler {
  constructor(private readonly client: SuiGraphQLClient) {}

  /**
   * Fetches an object by ID.
   */
  async getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse> {
    try {
      const result = await this.client.query({ query: GET_OBJECT_QUERY, variables: { objectId } });
      const obj = result.data?.object;
      if (result.errors || !obj) return { data: null, error: { code: "notExists", object_id: objectId } };
      return { data: formatGraphQLObject(obj, options) };
    } catch {
      return { data: null, error: { code: "notExists", object_id: objectId } };
    }
  }

  /**
   * Fetches multiple objects by IDs.
   */
  async getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]> {
    if (!objectIds.length) return [];

    try {
      // GraphQL Beta doesn't support objectIds filter in objects query
      // Instead, we need to query each object individually and combine results
      // Use Promise.all to query all objects in parallel
      const objectPromises = objectIds.map((id) => this.getObject(id, options));
      const results = await Promise.all(objectPromises);
      
      // Return results matching input order - match base client format
      return results.map((response): SuiObjectResponse => {
        // Match base client format: if object exists, return { data }, if not, return { data: null }
        // Base client doesn't include error field in multiGetObjects when object doesn't exist
        if (response.data) {
          return { data: response.data };
        }
        return { data: null };
      });
    } catch (error) {
      // On error, return null data for all (matching base client behavior)
      console.warn(`GraphQL getObjects exception:`, error);
      return objectIds.map(() => ({ data: null }));
    }
  }

  /**
   * Fetches objects owned by an address.
   */
  async getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    try {
      const filter: { type?: string | null } | null = params.filter
        ? {
            type: params.filter.structType || params.filter.objectType || null,
          }
        : null;

      const result = await this.client.query({
        query: GET_OWNED_OBJECTS_QUERY,
        variables: {
          address: params.owner,
          filter,
          first: params.limit || 50,
          after: params.cursor,
        },
      });

      const objects = result.data?.address?.objects;
      if (result.errors || !objects) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: SuiObjectResponse[] = (objects.nodes || []).filter(Boolean).map((obj) => ({ data: formatGraphQLObject(obj, params.options) }));

      return {
        data,
        hasNextPage: objects.pageInfo?.hasNextPage ?? false,
        nextCursor: objects.pageInfo?.endCursor ?? null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }
}

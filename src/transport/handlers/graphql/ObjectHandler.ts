/**
 * @fileoverview GraphQL object handler - handles object-related queries.
 * @module transport/handlers/graphql/ObjectHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import type { SuiObjectDataOptions, SuiObjectResponse, PaginatedObjectsResponse } from "@mysten/sui/client";
import { GetOwnedObjectsParams } from "../../Transport";
import { formatGraphQLObject } from "../../../utils";
import { GET_OBJECT_QUERY, GET_OBJECTS_QUERY, GET_OWNED_OBJECTS_QUERY } from "../../graphql/queries";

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
      const result = await this.client.query({ query: GET_OBJECTS_QUERY, variables: { ids: objectIds } });
      const nodes = result.data?.objects?.nodes;
      if (result.errors || !nodes) {
        return objectIds.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
      }

      const objectMap = new Map(nodes.filter(Boolean).map((o) => [o!.address, formatGraphQLObject(o, options)]));
      return objectIds.map((id) => {
        const data = objectMap.get(id);
        return data ? { data } : { data: null, error: { code: "notExists" as const, object_id: id } };
      });
    } catch {
      return objectIds.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
    }
  }

  /**
   * Fetches objects owned by an address.
   */
  async getOwnedObjects(params: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse> {
    try {
      const result = await this.client.query({
        query: GET_OWNED_OBJECTS_QUERY,
        variables: {
          owner: params.owner,
          type: params.filter?.structType || params.filter?.objectType,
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

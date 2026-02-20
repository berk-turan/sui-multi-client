/**
 * @fileoverview gRPC object handler - handles object-related queries.
 * batchGetObjects supports batch; formatGrpcObject and buildGrpcReadMask normalize to SuiClient format.
 * @module transport/handlers/grpc/ObjectHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { SuiObjectDataOptions, SuiObjectResponse, PaginatedObjectsResponse } from "@mysten/sui/client";
import { GetOwnedObjectsParams } from "../../Transport";
import { formatGrpcObject, buildGrpcReadMask } from "../../../utils";

/**
 * Handler for object-related gRPC operations.
 */
export class GrpcObjectHandler {
  constructor(private readonly client: SuiGrpcClient) {}

  /**
   * Fetches an object by ID.
   */
  async getObject(objectId: string, options?: SuiObjectDataOptions): Promise<SuiObjectResponse> {
    return (await this.getObjects([objectId], options))[0] ?? { data: null, error: { code: "notExists", object_id: objectId } };
  }

  /**
   * Fetches multiple objects by IDs.
   */
  async getObjects(objectIds: string[], options?: SuiObjectDataOptions): Promise<SuiObjectResponse[]> {
    if (!objectIds.length) return [];

    try {
      const { response } = await this.client.ledgerService.batchGetObjects({
        requests: objectIds.map((id) => ({ objectId: id })),
        readMask: { paths: buildGrpcReadMask(options) },
      });

      return response.objects.map((obj, i) => {
        const r = obj.result;
        if (r.oneofKind !== "object" || !r.object) {
          return { data: null, error: { code: "notExists" as const, object_id: objectIds[i] } };
        }
        return { data: formatGrpcObject(r.object, options) };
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
      const { response } = await this.client.stateService.listOwnedObjects({
        owner: params.owner,
        objectType: params.filter?.structType || params.filter?.objectType,
        pageSize: params.limit || 50,
        pageToken: params.cursor ? Buffer.from(params.cursor, "base64") : undefined,
        readMask: { paths: buildGrpcReadMask(params.options) },
      });

      const data: SuiObjectResponse[] = (response.objects || []).map((obj) => ({
        data: formatGrpcObject(obj, params.options),
      }));

      return {
        data,
        hasNextPage: !!response.nextPageToken?.length,
        nextCursor: response.nextPageToken?.length ? Buffer.from(response.nextPageToken).toString("base64") : null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }
}

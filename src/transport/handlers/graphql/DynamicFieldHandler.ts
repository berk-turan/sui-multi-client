/**
 * @fileoverview GraphQL dynamic field handler - handles dynamic field queries.
 * Uses deriveDynamicFieldID and serializeBcsValue for dynamic field name handling.
 * getDynamicFieldObject fetches by derived ID when GraphQL returns MoveObject.
 * @module transport/handlers/graphql/DynamicFieldHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { deriveDynamicFieldID } from "@mysten/sui/utils";
import type { DynamicFieldPage, DynamicFieldInfo, SuiObjectResponse } from "@mysten/sui/client";
import { GetDynamicFieldsParams, GetDynamicFieldObjectParams } from "../../Transport";
import { serializeBcsValue, base64ToBytes } from "../../../utils";
import { GET_DYNAMIC_FIELDS_QUERY } from "../../graphql/queries";

/**
 * Handler for dynamic field-related GraphQL operations.
 */
export class GraphQLDynamicFieldHandler {
  constructor(
    private readonly client: SuiGraphQLClient,
    private readonly objectHandler: { getObject: (objectId: string, options?: { showContent?: boolean; showType?: boolean; showOwner?: boolean }) => Promise<SuiObjectResponse> }
  ) {}

  /**
   * Lists dynamic fields of an object.
   */
  async getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    try {
      const result = await this.client.query({
        query: GET_DYNAMIC_FIELDS_QUERY,
        variables: {
          parentId: params.parentId,
          first: params.limit || 50,
          after: params.cursor,
        },
      });

      const dynamicFields = result.data?.object?.dynamicFields;
      if (result.errors || !dynamicFields) {
        return { data: [], hasNextPage: false, nextCursor: null };
      }

      const data: DynamicFieldInfo[] = (dynamicFields.nodes || []).filter(Boolean).map((field) => {
        const name = field!.name;
        const value = field!.value;
        const isMoveObject = value?.__typename === "MoveObject";
        const nameType = name?.type?.repr || "";
        const nameBcs = name?.bcs || "";

        // Derive field object ID
        let fieldId = "";
        try {
          fieldId = deriveDynamicFieldID(params.parentId, nameType, base64ToBytes(nameBcs));
        } catch {
          /* empty */
        }

        return {
          name: { type: nameType, value: name?.json },
          bcsName: nameBcs,
          type: isMoveObject ? "DynamicObject" : "DynamicField",
          objectType: isMoveObject ? value?.contents?.type?.repr || "" : (value as { type?: { repr?: string } })?.type?.repr || "",
          objectId: fieldId,
          version: isMoveObject ? String(value?.version || 0) : "0",
          digest: isMoveObject ? value?.digest || "" : "",
        } as DynamicFieldInfo;
      });

      return {
        data,
        hasNextPage: dynamicFields.pageInfo?.hasNextPage ?? false,
        nextCursor: dynamicFields.pageInfo?.endCursor ?? null,
      };
    } catch {
      return { data: [], hasNextPage: false, nextCursor: null };
    }
  }

  /**
   * Fetches a specific dynamic field object by parent ID and field name.
   */
  async getDynamicFieldObject(params: GetDynamicFieldObjectParams): Promise<SuiObjectResponse> {
    try {
      const nameBcs = serializeBcsValue(params.name.type, params.name.value);
      if (!nameBcs) {
        return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
      }
      const fieldId = deriveDynamicFieldID(params.parentId, params.name.type, base64ToBytes(nameBcs));
      return this.objectHandler.getObject(fieldId, { showContent: true, showType: true, showOwner: true });
    } catch {
      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    }
  }
}

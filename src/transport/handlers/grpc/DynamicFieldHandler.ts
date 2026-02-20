/**
 * @fileoverview gRPC dynamic field handler - handles dynamic field queries.
 * listDynamicFields returns pageToken for cursor. decodeBcsValue decodes field name by type.
 * getDynamicFieldObject uses objectHandler when value is Object type.
 * @module transport/handlers/grpc/DynamicFieldHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { DynamicFieldPage, DynamicFieldInfo, SuiObjectResponse } from "@mysten/sui/client";
import { GetDynamicFieldsParams, GetDynamicFieldObjectParams } from "../../Transport";
import { decodeBcsValue, bytesToBase64 } from "../../../utils";

/**
 * Handler for dynamic field-related gRPC operations.
 */
export class GrpcDynamicFieldHandler {
  constructor(
    private readonly client: SuiGrpcClient,
    private readonly objectHandler: { getObject: (objectId: string, options?: { showContent?: boolean; showType?: boolean; showOwner?: boolean }) => Promise<SuiObjectResponse> }
  ) {}

  /**
   * Lists dynamic fields of an object.
   */
  async getDynamicFields(params: GetDynamicFieldsParams): Promise<DynamicFieldPage> {
    try {
      const { response } = await this.client.stateService.listDynamicFields({
        parent: params.parentId,
        pageSize: params.limit || 50,
        pageToken: params.cursor ? Buffer.from(params.cursor, "base64") : undefined,
        readMask: { paths: ["parent", "field_id", "kind", "name", "value_type", "child_id"] },
      });

      const data: DynamicFieldInfo[] = (response.dynamicFields || []).map((field) => {
        const nameType = field.name?.name || "";
        const nameValue = field.name?.value ? decodeBcsValue(nameType, field.name.value) : null;
        const isObjectField = field.kind === 2; // OBJECT = 2

        return {
          name: { type: nameType, value: nameValue },
          bcsName: field.name?.value ? bytesToBase64(field.name.value) : "",
          type: isObjectField ? "DynamicObject" : "DynamicField",
          objectType: field.valueType || "",
          objectId: field.fieldId || "",
          version: field.fieldObject?.version ? String(field.fieldObject.version) : "0",
          digest: field.fieldObject?.digest || "",
        } as DynamicFieldInfo;
      });

      return {
        data,
        hasNextPage: !!response.nextPageToken?.length,
        nextCursor: response.nextPageToken?.length ? Buffer.from(response.nextPageToken).toString("base64") : null,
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
      const { response } = await this.client.stateService.listDynamicFields({
        parent: params.parentId,
        pageSize: 100,
        readMask: { paths: ["parent", "field_id", "kind", "name", "value_type", "child_id"] },
      });

      const targetType = params.name.type;
      const targetValue = params.name.value;

      for (const field of response.dynamicFields || []) {
        const nameType = field.name?.name || "";
        if (nameType !== targetType) continue;

        const nameValue = field.name?.value ? decodeBcsValue(nameType, field.name.value) : null;
        if (JSON.stringify(nameValue) === JSON.stringify(targetValue)) {
          const objectId = field.childId || field.fieldId;
          if (objectId) {
            return this.objectHandler.getObject(objectId, { showContent: true, showType: true, showOwner: true });
          }
        }
      }

      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    } catch {
      return { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: params.parentId } };
    }
  }
}

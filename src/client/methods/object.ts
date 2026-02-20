/**
 * @fileoverview Object-related methods for SuiMultiClient.
 * Maps SuiClient filter format (StructType, Package) to transport params (structType, objectType).
 * Returns notExists or dynamicFieldNotFound error when both transports fail.
 * @module client/methods/object
 */

import type {
  SuiObjectResponse,
  GetObjectParams,
  MultiGetObjectsParams,
  GetOwnedObjectsParams,
  PaginatedObjectsResponse,
  GetDynamicFieldsParams,
  GetDynamicFieldObjectParams,
  DynamicFieldPage,
} from "@mysten/sui/client";
import type { GraphQLTransport, GrpcTransport } from "../../transport";
import { TransportPriority } from "../../types";
import type {
  GetOwnedObjectsParams as TransportOwnedObjectsParams,
  GetDynamicFieldsParams as TransportDynamicFieldsParams,
  GetDynamicFieldObjectParams as TransportDynamicFieldObjectParams,
} from "../../transport/Transport";

/**
 * Executes getObject with fallback between transports.
 */
export async function executeGetObject(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetObjectParams
): Promise<SuiObjectResponse> {
  const tryGrpc = () => (grpc ? grpc.getObject(input.id, input.options ?? undefined).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getObject(input.id, input.options ?? undefined).catch(() => null) : Promise.resolve(null));

  let result: SuiObjectResponse | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: null, error: { code: "notExists", object_id: input.id } };
}

/**
 * Executes multiGetObjects with fallback between transports.
 */
export async function executeMultiGetObjects(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: MultiGetObjectsParams
): Promise<SuiObjectResponse[]> {
  const tryGrpc = () => (grpc ? grpc.getObjects(input.ids, input.options ?? undefined).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getObjects(input.ids, input.options ?? undefined).catch(() => null) : Promise.resolve(null));

  let result: SuiObjectResponse[] | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || input.ids.map((id) => ({ data: null, error: { code: "notExists" as const, object_id: id } }));
}

/**
 * Executes getOwnedObjects with fallback between transports.
 */
export async function executeGetOwnedObjects(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetOwnedObjectsParams
): Promise<PaginatedObjectsResponse> {
  const transportParams: TransportOwnedObjectsParams = {
    owner: input.owner,
    options: input.options ?? undefined,
    cursor: input.cursor ?? undefined,
    limit: input.limit ?? undefined,
  };

  if (input.filter) {
    const filter = input.filter;
    if ("StructType" in filter) {
      transportParams.filter = { structType: filter.StructType };
    } else if ("Package" in filter) {
      transportParams.filter = { objectType: filter.Package };
    }
  }

  const tryGrpc = () => (grpc ? grpc.getOwnedObjects(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getOwnedObjects(transportParams).catch(() => null) : Promise.resolve(null));

  let result: PaginatedObjectsResponse | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: [], hasNextPage: false, nextCursor: null };
}

/**
 * Executes getDynamicFields with fallback between transports.
 */
export async function executeGetDynamicFields(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetDynamicFieldsParams
): Promise<DynamicFieldPage> {
  const transportParams: TransportDynamicFieldsParams = {
    parentId: input.parentId,
    cursor: input.cursor ?? undefined,
    limit: input.limit ?? undefined,
  };

  const tryGrpc = () => (grpc ? grpc.getDynamicFields(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getDynamicFields(transportParams).catch(() => null) : Promise.resolve(null));

  let result: DynamicFieldPage | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: [], hasNextPage: false, nextCursor: null };
}

/**
 * Executes getDynamicFieldObject with fallback between transports.
 */
export async function executeGetDynamicFieldObject(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetDynamicFieldObjectParams
): Promise<SuiObjectResponse> {
  const transportParams: TransportDynamicFieldObjectParams = {
    parentId: input.parentId,
    name: input.name,
  };

  const tryGrpc = () => (grpc ? grpc.getDynamicFieldObject(transportParams).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getDynamicFieldObject(transportParams).catch(() => null) : Promise.resolve(null));

  let result: SuiObjectResponse | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  return result || { data: null, error: { code: "dynamicFieldNotFound", parent_object_id: input.parentId } };
}

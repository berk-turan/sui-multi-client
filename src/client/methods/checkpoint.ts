/**
 * @fileoverview Checkpoint-related methods for SuiMultiClient.
 * getCheckpoint id can be sequence number (string) or digest. Throws when both transports fail.
 * @module client/methods/checkpoint
 */

import type { GetCheckpointParams, Checkpoint } from "@mysten/sui/client";
import type { GraphQLTransport, GrpcTransport } from "../../transport";
import { TransportPriority } from "../../types";
import type { GetCheckpointParams as TransportGetCheckpointParams } from "../../transport/Transport";

/**
 * Executes getCheckpoint with fallback between transports.
 */
export async function executeGetCheckpoint(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetCheckpointParams
): Promise<Checkpoint> {
  const transportParams: TransportGetCheckpointParams = {
    id: input.id,
  };

  const errors: string[] = [];

  if (preference === TransportPriority.GRPC_ONLY || preference === TransportPriority.GRPC_FIRST) {
    if (grpc) {
      try {
        return await grpc.getCheckpoint(transportParams);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`gRPC: ${errorMsg}`);
        if (preference === TransportPriority.GRPC_ONLY) throw error;
        if (graphql) {
          try {
            return await graphql.getCheckpoint(transportParams);
          } catch (graphqlError) {
            const graphqlErrorMsg = graphqlError instanceof Error ? graphqlError.message : String(graphqlError);
            errors.push(`GraphQL: ${graphqlErrorMsg}`);
          }
        }
      }
    }
  }

  if (preference === TransportPriority.GRAPHQL_ONLY || preference === TransportPriority.GRAPHQL_FIRST || !grpc) {
    if (graphql) {
      try {
        return await graphql.getCheckpoint(transportParams);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`GraphQL: ${errorMsg}`);
        if (preference === TransportPriority.GRAPHQL_ONLY) throw error;
        if (grpc) {
          try {
            return await grpc.getCheckpoint(transportParams);
          } catch (grpcError) {
            const grpcErrorMsg = grpcError instanceof Error ? grpcError.message : String(grpcError);
            errors.push(`gRPC: ${grpcErrorMsg}`);
          }
        }
      }
    }
  }

  throw new Error(`getCheckpoint failed on both transports for id ${input.id}. Errors: ${errors.join("; ")}`);
}

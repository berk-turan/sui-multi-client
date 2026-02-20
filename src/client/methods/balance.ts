/**
 * @fileoverview Balance and coin-related methods for SuiMultiClient.
 * Each execute* function tries preferred transport, then fallback. GRPC_ONLY/GRAPHQL_ONLY throw on failure.
 * @module client/methods/balance
 */

import type { CoinBalance, GetAllBalancesParams, GetBalanceParams, GetCoinsParams, GetCoinMetadataParams, PaginatedCoins, CoinMetadata } from "@mysten/sui/client";
import type { GraphQLTransport, GrpcTransport } from "../../transport";
import { TransportPriority } from "../../types";
import type { GetCoinsParams as TransportGetCoinsParams } from "../../transport/Transport";

/**
 * Executes getBalance with fallback between transports.
 */
export async function executeGetBalance(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetBalanceParams
): Promise<CoinBalance> {
  const coinType: string | undefined = input.coinType ?? undefined;

  const tryGrpc = () => (grpc ? grpc.getBalance(input.owner, coinType).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getBalance(input.owner, coinType).catch(() => null) : Promise.resolve(null));

  let result: { coinType: string; coinObjectCount?: number; totalBalance: string | bigint } | null = null;

  if (preference === TransportPriority.GRPC_ONLY) result = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) result = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) result = (await tryGrpc()) ?? (await tryGraphQL());
  else result = (await tryGraphQL()) ?? (await tryGrpc());

  if (!result) throw new Error("Failed to get balance");
  return { coinType: result.coinType, coinObjectCount: result.coinObjectCount ?? 0, totalBalance: String(result.totalBalance), lockedBalance: {} };
}

/**
 * Executes getAllBalances with fallback between transports.
 */
export async function executeGetAllBalances(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetAllBalancesParams
): Promise<CoinBalance[]> {
  const tryGrpc = () => (grpc ? grpc.getAllBalances(input.owner).catch(() => null) : Promise.resolve(null));
  const tryGraphQL = () => (graphql ? graphql.getAllBalances(input.owner).catch(() => null) : Promise.resolve(null));

  let balances: { coinType: string; coinObjectCount?: number; totalBalance: string | bigint }[] | null = null;

  if (preference === TransportPriority.GRPC_ONLY) balances = await tryGrpc();
  else if (preference === TransportPriority.GRAPHQL_ONLY) balances = await tryGraphQL();
  else if (preference === TransportPriority.GRPC_FIRST) balances = (await tryGrpc()) ?? (await tryGraphQL());
  else balances = (await tryGraphQL()) ?? (await tryGrpc());

  if (!balances || balances.length === 0) return [];
  return balances.map((b) => ({
    coinType: b.coinType,
    coinObjectCount: b.coinObjectCount ?? 0,
    totalBalance: String(b.totalBalance),
    lockedBalance: {},
  }));
}

/**
 * Executes getReferenceGasPrice with fallback between transports.
 */
export async function executeGetReferenceGasPrice(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority
): Promise<bigint> {
  const errors: string[] = [];

  if (preference === TransportPriority.GRPC_ONLY || preference === TransportPriority.GRPC_FIRST) {
    if (grpc) {
      try {
        return await grpc.getReferenceGasPrice();
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`gRPC: ${errorMsg}`);
        if (preference === TransportPriority.GRPC_ONLY) throw error;
        if (graphql) {
          try {
            return await graphql.getReferenceGasPrice();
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
        return await graphql.getReferenceGasPrice();
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`GraphQL: ${errorMsg}`);
        if (preference === TransportPriority.GRAPHQL_ONLY) throw error;
        if (grpc) {
          try {
            return await grpc.getReferenceGasPrice();
          } catch (grpcError) {
            const grpcErrorMsg = grpcError instanceof Error ? grpcError.message : String(grpcError);
            errors.push(`gRPC: ${grpcErrorMsg}`);
          }
        }
      }
    }
  }

  throw new Error(`getReferenceGasPrice failed on both transports. Errors: ${errors.join("; ")}`);
}

/**
 * Executes getCoins with fallback between transports.
 */
export async function executeGetCoins(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetCoinsParams
): Promise<PaginatedCoins> {
  const transportParams: TransportGetCoinsParams = {
    owner: input.owner,
    coinType: input.coinType ?? undefined,
    cursor: input.cursor ?? undefined,
    limit: input.limit ?? undefined,
  };

  if (preference === TransportPriority.GRAPHQL_ONLY || preference === TransportPriority.GRAPHQL_FIRST) {
    if (graphql) {
      try {
        return await graphql.getCoins(transportParams);
      } catch (error) {
        if (preference === TransportPriority.GRAPHQL_ONLY) throw error;
        if (grpc && preference === TransportPriority.GRAPHQL_FIRST) {
          try {
            return await grpc.getCoins(transportParams);
          } catch {
            // Continue - will throw error if both fail
          }
        }
      }
    }
  }

  if (preference === TransportPriority.GRPC_ONLY || preference === TransportPriority.GRPC_FIRST || !graphql) {
    if (grpc) {
      try {
        return await grpc.getCoins(transportParams);
      } catch (error) {
        if (preference === TransportPriority.GRPC_ONLY) throw error;
        if (graphql && (preference === TransportPriority.GRPC_FIRST || preference === TransportPriority.GRAPHQL_FIRST)) {
          try {
            return await graphql.getCoins(transportParams);
          } catch {
            // Continue - will throw error if both fail
          }
        }
      }
    }
  }

  throw new Error(`getCoins failed on both transports for owner ${input.owner}`);
}

/**
 * Executes getCoinMetadata with fallback between transports.
 */
export async function executeGetCoinMetadata(
  graphql: GraphQLTransport | null,
  grpc: GrpcTransport | null,
  preference: TransportPriority,
  input: GetCoinMetadataParams
): Promise<CoinMetadata | null> {
  const errors: string[] = [];

  if (preference === TransportPriority.GRPC_ONLY || preference === TransportPriority.GRPC_FIRST) {
    if (grpc) {
      try {
        return await grpc.getCoinMetadata(input.coinType);
      } catch (error) {
        if (preference === TransportPriority.GRPC_ONLY) throw error;
      }
    }
  }

  if (preference === TransportPriority.GRAPHQL_ONLY || preference === TransportPriority.GRAPHQL_FIRST || !grpc) {
    if (graphql) {
      try {
        return await graphql.getCoinMetadata(input.coinType);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        errors.push(`GraphQL: ${errorMsg}`);
        if (preference === TransportPriority.GRAPHQL_ONLY) throw error;
        if (grpc) {
          try {
            return await grpc.getCoinMetadata(input.coinType);
          } catch (grpcError) {
            const grpcErrorMsg = grpcError instanceof Error ? grpcError.message : String(grpcError);
            errors.push(`gRPC: ${grpcErrorMsg}`);
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(`getCoinMetadata failed on both transports for coinType ${input.coinType}. Errors: ${errors.join("; ")}`);
  }
  throw new Error(`getCoinMetadata failed: no transports available`);
}

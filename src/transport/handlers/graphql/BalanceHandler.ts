/**
 * @fileoverview GraphQL balance handler - handles balance-related queries.
 * Returns null on error so transport layer can attempt fallback. Queries defined in graphql/queries/balance.
 * @module transport/handlers/graphql/BalanceHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import type { PaginatedCoins, CoinMetadata } from "@mysten/sui/client";
import { BalanceResponse } from "../../../types";
import {
  GET_BALANCE_QUERY,
  GET_ALL_BALANCES_QUERY,
  GET_REFERENCE_GAS_PRICE_QUERY,
  GET_COINS_QUERY,
  GET_COIN_METADATA_QUERY,
} from "../../graphql/queries";

/**
 * Handler for balance-related GraphQL operations.
 */
export class GraphQLBalanceHandler {
  constructor(private readonly client: SuiGraphQLClient) {}

  /**
   * Fetches the balance for a specific coin type owned by an address.
   */
  async getBalance(owner: string, coinType = "0x2::sui::SUI"): Promise<BalanceResponse | null> {
    try {
      const result = await this.client.query({
        query: GET_BALANCE_QUERY,
        variables: { address: owner, coinType },
      });
      const balance = result.data?.address?.balance;
      if (result.errors || !balance) return null;
      return {
        coinType: balance.coinType?.repr || coinType,
        totalBalance: balance.totalBalance || "0",
      };
    } catch {
      return null;
    }
  }

  /**
   * Fetches all coin balances for an address.
   */
  async getAllBalances(owner: string): Promise<BalanceResponse[]> {
    try {
      const result = await this.client.query({
        query: GET_ALL_BALANCES_QUERY,
        variables: { address: owner },
      });
      const nodes = result.data?.address?.balances?.nodes;
      if (result.errors || !nodes) return [];
      return nodes
        .filter((n): n is NonNullable<typeof n> => n !== null)
        .map((n) => ({
          coinType: n.coinType?.repr || "",
          totalBalance: n.totalBalance || "0",
        }));
    } catch {
      return [];
    }
  }

  /**
   * Gets the reference gas price for the network.
   */
  async getReferenceGasPrice(): Promise<bigint> {
    try {
      const result = await this.client.query({
        query: GET_REFERENCE_GAS_PRICE_QUERY,
      });
      
      if (result.errors) {
        throw new Error(`GraphQL errors: ${result.errors.map((e) => e.message).join(", ")}`);
      }
      
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const epoch = (result.data as any)?.epoch;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const gasPrice = epoch?.referenceGasPrice;
      
      if (gasPrice === undefined || gasPrice === null) {
        throw new Error(`Failed to get reference gas price: gasPrice is ${gasPrice}, epoch: ${JSON.stringify(epoch)}, data keys: ${Object.keys(result.data || {}).join(", ")}`);
      }
      
      return BigInt(gasPrice);
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to get reference gas price: ${String(error)}`);
    }
  }

  /**
   * Gets all Coin objects owned by an address.
   */
  async getCoins(address: string, coinType?: string, cursor?: string, limit?: number): Promise<PaginatedCoins> {
    try {
      // Convert coin type (e.g., "0x2::sui::SUI") to full struct type "0x2::coin::Coin<0x2::sui::SUI>"
      const structType = coinType ? `0x2::coin::Coin<${coinType}>` : null;

      const result = await this.client.query({
        query: GET_COINS_QUERY,
        variables: {
          address,
          coinType: structType,
          first: limit ?? null,
          after: cursor ?? null,
        },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const coinsData = (result.data as any)?.address?.objects;
      if (result.errors || !coinsData) {
        return { data: [], nextCursor: null, hasNextPage: false };
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nodes = (coinsData.nodes ?? []) as any[];
      return {
        data: nodes
          .filter((n): n is NonNullable<typeof n> => n !== null && n.contents)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((obj: any) => {
            // Extract balance from contents.json
            // Contents structure: { json: { balance: "1234567890", id: { id: "..." } }, type: { repr: "..." } }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const contents = obj.contents;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const json = contents?.json as any;
            const balance = json?.balance?.toString() ?? "0";
            
            // Extract coin type from the full type repr (e.g., "0x2::coin::Coin<0x2::sui::SUI>" -> "0x2::sui::SUI")
            let coinTypeRepr = coinType ?? "";
            if (!coinTypeRepr && contents?.type?.repr) {
              const typeRepr = contents.type.repr;
              // Match "0x2::coin::Coin<COIN_TYPE>"
              const match = typeRepr.match(/0x2::coin::Coin<(.+)>/);
              if (match && match[1]) {
                coinTypeRepr = match[1];
              } else {
                coinTypeRepr = typeRepr;
              }
            }

            return {
              coinObjectId: obj.address ?? "",
              coinType: coinTypeRepr || "0x2::sui::SUI",
              balance: balance,
              digest: obj.digest ?? "",
              previousTransaction: obj.previousTransaction?.digest ?? "",
              version: obj.version ?? "",
            };
          }),
        nextCursor: coinsData.pageInfo?.endCursor ?? null,
        hasNextPage: coinsData.pageInfo?.hasNextPage ?? false,
      };
    } catch {
      return { data: [], nextCursor: null, hasNextPage: false };
    }
  }

  /**
   * Fetches CoinMetadata for a given coin type.
   */
  async getCoinMetadata(coinType: string): Promise<CoinMetadata | null> {
    try {
      const result = await this.client.query({
        query: GET_COIN_METADATA_QUERY,
        variables: { coinType },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const metadata = (result.data as any)?.type?.coinMetadata;
      if (result.errors || !metadata) return null;

      return {
        decimals: metadata.decimals ?? 0,
        name: metadata.name ?? "",
        symbol: metadata.symbol ?? "",
        description: metadata.description ?? "",
        iconUrl: metadata.iconUrl ?? null,
        id: metadata.id?.address ?? null,
      };
    } catch {
      return null;
    }
  }
}

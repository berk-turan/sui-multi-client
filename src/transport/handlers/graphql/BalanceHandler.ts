/**
 * @fileoverview GraphQL balance handler - handles balance-related queries.
 * @module transport/handlers/graphql/BalanceHandler
 */

import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { BalanceResponse } from "../../../types";
import { GET_BALANCE_QUERY, GET_ALL_BALANCES_QUERY } from "../../graphql/queries";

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
}

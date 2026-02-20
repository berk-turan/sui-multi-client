/**
 * @fileoverview gRPC balance handler - handles balance-related queries.
 * Uses client.core.getBalance and stateService.listBalances. Returns null on error for fallback.
 * @module transport/handlers/grpc/BalanceHandler
 */

import { SuiGrpcClient } from "@mysten/sui/grpc";
import { BalanceResponse } from "../../../types";

/**
 * Handler for balance-related gRPC operations.
 */
export class GrpcBalanceHandler {
  constructor(private readonly client: SuiGrpcClient) {}

  /**
   * Fetches the balance for a specific coin type owned by an address.
   */
  async getBalance(owner: string, coinType = "0x2::sui::SUI"): Promise<BalanceResponse | null> {
    try {
      const { balance } = await this.client.core.getBalance({ address: owner, coinType });
      return balance ? { coinType: balance.coinType, totalBalance: balance.balance } : null;
    } catch {
      return null;
    }
  }

  /**
   * Fetches all coin balances for an address.
   */
  async getAllBalances(owner: string): Promise<BalanceResponse[]> {
    try {
      const result = await this.client.stateService.listBalances({
        owner,
      });
      return (
        result.response.balances?.map((balance) => ({
          coinType: balance.coinType || "",
          totalBalance: balance.balance?.toString() || "0",
        })) || []
      );
    } catch {
      return [];
    }
  }
}

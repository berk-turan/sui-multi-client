/**
 * @fileoverview Balance-related type definitions.
 * BalanceResponse is the internal format; handlers convert to SDK CoinBalance at client level.
 * @module types/balance
 */

/**
 * Internal balance response format used by transports.
 * Simpler than SDK's CoinBalance - converted at client level.
 */
export interface BalanceResponse {
  /** The coin type identifier (e.g., "0x2::sui::SUI") */
  coinType: string;
  /** Total balance in MIST (1 SUI = 10^9 MIST) */
  totalBalance: string;
  /** Number of coin objects (optional, not all APIs provide this) */
  coinObjectCount?: number;
}

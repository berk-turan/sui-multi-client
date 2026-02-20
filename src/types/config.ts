/**
 * @fileoverview Client configuration type definitions.
 * ClientConfig defines network, custom endpoints, and per-method transport preferences.
 * @module types/config
 */

import { MethodPreferences } from "./transport";

/**
 * Supported Sui network identifiers.
 */
export type Network = "mainnet" | "testnet" | "devnet" | "localnet";

/**
 * Configuration options for SuiMultiClient.
 *
 * @example
 * ```typescript
 * const config: ClientConfig = {
 *   network: "mainnet",
 *   graphqlEndpoint: "https://custom-graphql.example.com/graphql",
 *   methodPreferences: {
 *     getBalance: TransportPriority.GRAPHQL_FIRST,
 *   },
 * };
 * ```
 */
export interface ClientConfig {
  /**
   * Target network. Determines default endpoints if custom ones aren't provided.
   * @default "mainnet"
   */
  network?: Network;

  /**
   * Custom GraphQL endpoint URL.
   * If not provided, uses the default endpoint for the selected network.
   */
  graphqlEndpoint?: string;

  /**
   * Custom gRPC endpoint URL.
   * If not provided, uses the default endpoint for the selected network.
   */
  grpcEndpoint?: string;

  /**
   * Override default transport preferences for specific methods.
   * Merged with DEFAULT_METHOD_PREFERENCES.
   */
  methodPreferences?: Partial<MethodPreferences>;
}

/**
 * @fileoverview Default endpoint URLs for Sui networks.
 * Each network has separate GraphQL and gRPC URLs. Custom endpoints override these.
 * @module constants/endpoints
 */

import { Network } from "../types";

/**
 * Official Sui GraphQL API endpoints for each network.
 * @see https://docs.sui.io/references/graphql
 */
export const GRAPHQL_ENDPOINTS: Record<Network, string> = {
  mainnet: "https://graphql.mainnet.sui.io/graphql",
  testnet: "https://graphql.testnet.sui.io/graphql",
  devnet: "https://graphql.devnet.sui.io/graphql",
  localnet: "http://localhost:9125/graphql",
};

/**
 * Sui gRPC API endpoints for each network.
 * Uses fullnode endpoints. gRPC is typically faster for simple reads.
 */
export const GRPC_ENDPOINTS: Record<Network, string> = {
  mainnet: "https://fullnode.mainnet.sui.io:443",
  testnet: "https://fullnode.testnet.sui.io:443",
  devnet: "https://fullnode.devnet.sui.io:443",
  localnet: "http://localhost:9000",
};

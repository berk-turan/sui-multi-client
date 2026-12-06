/** Public gRPC (fullnode) endpoints of the networks Mysten Labs runs. */
export const GRPC_ENDPOINTS = {
  mainnet: "https://fullnode.mainnet.sui.io:443",
  testnet: "https://fullnode.testnet.sui.io:443",
  devnet: "https://fullnode.devnet.sui.io:443",
  localnet: "http://127.0.0.1:9000",
} as const;

/** Public GraphQL endpoints of the networks Mysten Labs runs. */
export const GRAPHQL_ENDPOINTS = {
  mainnet: "https://graphql.mainnet.sui.io/graphql",
  testnet: "https://graphql.testnet.sui.io/graphql",
  devnet: "https://graphql.devnet.sui.io/graphql",
  localnet: "http://127.0.0.1:9125/graphql",
} as const;

export type KnownNetwork = keyof typeof GRPC_ENDPOINTS;

export function isKnownNetwork(network: string): network is KnownNetwork {
  return Object.hasOwn(GRPC_ENDPOINTS, network);
}

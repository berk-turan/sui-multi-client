/**
 * @fileoverview GraphQL queries for balance and coin operations.
 * Uses Sui GraphQL schema (latest). coinType.repr for canonical type string.
 * @module transport/graphql/queries/balance
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to fetch a single coin balance for an address. */
export const GET_BALANCE_QUERY = graphql(`
  query GetBalance($address: SuiAddress!, $coinType: String) {
    address(address: $address) {
      balance(coinType: $coinType) {
        coinType {
          repr
        }
        totalBalance
      }
    }
  }
`);

/** Query to fetch all coin balances for an address. */
export const GET_ALL_BALANCES_QUERY = graphql(`
  query GetAllBalances($address: SuiAddress!) {
    address(address: $address) {
      balances {
        nodes {
          coinType {
            repr
          }
          totalBalance
        }
      }
    }
  }
`);

/** Query to get reference gas price. */
export const GET_REFERENCE_GAS_PRICE_QUERY = graphql(`
  query GetReferenceGasPrice {
    epoch {
      referenceGasPrice
    }
  }
`);

/** Query to get coins for an address. */
export const GET_COINS_QUERY = graphql(`
  query GetCoins($address: SuiAddress!, $coinType: String, $first: Int, $after: String) {
    address(address: $address) {
      objects(filter: { type: $coinType }, first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          address
          version
          digest
          owner {
            ... on AddressOwner {
              address {
                address
              }
            }
          }
          previousTransaction {
            digest
          }
          contents {
            type {
              repr
            }
            json
          }
          hasPublicTransfer
        }
      }
    }
  }
`);

/** Query to get coin metadata. */
export const GET_COIN_METADATA_QUERY = graphql(`
  query GetCoinMetadata($coinType: String!) {
    type(coinType: $coinType) {
      coinMetadata {
        id {
          address
        }
        decimals
        name
        symbol
        description
        iconUrl
      }
    }
  }
`);

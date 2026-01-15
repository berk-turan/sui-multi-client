/**
 * @fileoverview GraphQL queries for Sui network operations.
 * @module transport/graphql/queries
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

/** Query to check endpoint availability. */
export const HEALTH_CHECK_QUERY = graphql(`
  query HealthCheck {
    chainIdentifier
  }
`);

/** Query to fetch a single object by ID with all details. */
export const GET_OBJECT_QUERY = graphql(`
  query GetObject($objectId: SuiAddress!) {
    object(address: $objectId) {
      address
      version
      digest
      owner {
        ... on AddressOwner {
          address {
            address
          }
        }
        ... on Shared {
          initialSharedVersion
        }
        ... on Immutable {
          _
        }
        ... on ObjectOwner {
          address {
            address
          }
        }
      }
      previousTransaction {
        digest
      }
      storageRebate
      asMoveObject {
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
`);

/** Query to fetch multiple objects by IDs (batch). */
export const GET_OBJECTS_QUERY = graphql(`
  query GetObjects($ids: [SuiAddress!]!) {
    objects(filter: { objectIds: $ids }) {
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
          ... on Shared {
            initialSharedVersion
          }
          ... on Immutable {
            _
          }
          ... on ObjectOwner {
            address {
              address
            }
          }
        }
        previousTransaction {
          digest
        }
        storageRebate
        asMoveObject {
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

/** Query to fetch objects owned by an address. */
export const GET_OWNED_OBJECTS_QUERY = graphql(`
  query GetOwnedObjects($owner: SuiAddress!, $type: String, $first: Int, $after: String) {
    address(address: $owner) {
      objects(filter: { type: $type }, first: $first, after: $after) {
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
            ... on Shared {
              initialSharedVersion
            }
            ... on Immutable {
              _
            }
            ... on ObjectOwner {
              address {
                address
              }
            }
          }
          previousTransaction {
            digest
          }
          storageRebate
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

/** Query to list dynamic fields of an object. */
export const GET_DYNAMIC_FIELDS_QUERY = graphql(`
  query GetDynamicFields($parentId: SuiAddress!, $first: Int, $after: String) {
    object(address: $parentId) {
      dynamicFields(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name {
            bcs
            type {
              repr
            }
            json
          }
          value {
            __typename
            ... on MoveValue {
              type {
                repr
              }
              bcs
            }
            ... on MoveObject {
              address
              version
              digest
              contents {
                type {
                  repr
                }
              }
            }
          }
        }
      }
    }
  }
`);

/** Transaction fields fragment for reuse in batch queries. */
export const TRANSACTION_FIELDS_FRAGMENT = `
      digest
      sender {
        address
      }
      gasInput {
        gasPrice
        gasBudget
        gasSponsor {
          address
        }
        gasPayment {
          nodes {
            address
            version
            digest
          }
        }
      }
      signatures {
        signatureBytes
      }
      effects {
        status
        checkpoint {
          sequenceNumber
        }
        timestamp
        gasEffects {
          gasSummary {
            storageCost
            storageRebate
            computationCost
            nonRefundableStorageFee
          }
        }
        events {
          nodes {
            contents {
              json
              type {
                repr
              }
            }
            eventBcs
            sender {
              address
            }
            sequenceNumber
            timestamp
            transactionModule {
              name
              package {
                address
              }
            }
          }
        }
        balanceChanges {
          nodes {
            amount
            coinType {
              repr
            }
            owner {
              address
            }
          }
        }
        objectChanges {
          nodes {
            address
            idCreated
            idDeleted
            inputState {
              version
              digest
            }
            outputState {
              version
              digest
            }
          }
        }
      }`;

/** Query to fetch a transaction block by digest. */
export const GET_TRANSACTION_BLOCK_QUERY = graphql(`
  query GetTransactionBlock($digest: String!) {
    transaction(digest: $digest) {
      digest
      sender {
        address
      }
      gasInput {
        gasPrice
        gasBudget
        gasSponsor {
          address
        }
        gasPayment {
          nodes {
            address
            version
            digest
          }
        }
      }
      signatures {
        signatureBytes
      }
      effects {
        status
        checkpoint {
          sequenceNumber
        }
        timestamp
        gasEffects {
          gasSummary {
            storageCost
            storageRebate
            computationCost
            nonRefundableStorageFee
          }
        }
        events {
          nodes {
            contents {
              json
              type {
                repr
              }
            }
            eventBcs
            sender {
              address
            }
            sequenceNumber
            timestamp
            transactionModule {
              name
              package {
                address
              }
            }
          }
        }
        balanceChanges {
          nodes {
            amount
            coinType {
              repr
            }
            owner {
              address
            }
          }
        }
        objectChanges {
          nodes {
            address
            idCreated
            idDeleted
            inputState {
              version
              digest
            }
            outputState {
              version
              digest
            }
          }
        }
      }
    }
  }
`);

/** Query to search/filter transaction blocks with pagination. */
export const QUERY_TRANSACTION_BLOCKS_QUERY = graphql(`
  query QueryTransactionBlocks($filter: TransactionBlockFilter, $first: Int, $after: String, $last: Int, $before: String) {
    transactions(filter: $filter, first: $first, after: $after, last: $last, before: $before) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      nodes {
        digest
        sender {
          address
        }
        effects {
          status
          checkpoint {
            sequenceNumber
          }
          timestamp
        }
      }
    }
  }
`);

/** Mutation to execute a transaction block. */
export const EXECUTE_TRANSACTION_MUTATION = graphql(`
  mutation ExecuteTransaction($transactionDataBcs: Base64!, $signatures: [Base64!]!) {
    executeTransaction(transactionDataBcs: $transactionDataBcs, signatures: $signatures) {
      errors
    }
  }
`);

/**
 * @fileoverview GraphQL queries for transaction operations.
 * TRANSACTION_FIELDS_FRAGMENT reused for getTransactionBlock and queryTransactionBlocks.
 * EXECUTE_TRANSACTION_MUTATION for write; others are queries.
 * @module transport/graphql/queries/transaction
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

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

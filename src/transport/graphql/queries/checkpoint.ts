/**
 * @fileoverview GraphQL queries for checkpoint operations.
 * Beta schema: checkpoint by sequenceNumber. Digest lookup may require different query.
 * @module transport/graphql/queries/checkpoint
 */

import { graphql } from "@mysten/sui/graphql/schemas/latest";

/** Query to get checkpoint by sequence number (Beta schema). */
export const GET_CHECKPOINT_BY_SEQUENCE_QUERY = graphql(`
  query GetCheckpointBySequence($sequenceNumber: UInt53!) {
    checkpoint(sequenceNumber: $sequenceNumber) {
      sequenceNumber
      digest
      timestamp
      epoch {
        epochId
      }
      networkTotalTransactions
      previousCheckpointDigest
      rollingGasSummary {
        computationCost
        storageCost
        storageRebate
        nonRefundableStorageFee
      }
      transactions(first: 50) {
        nodes {
          digest
        }
      }
      validatorSignatures {
        signature
        signersMap
      }
    }
  }
`);

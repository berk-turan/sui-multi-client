/**
 * @fileoverview Example: Checkpoint operations using SuiMultiClient.
 *
 * This example demonstrates:
 * - getLatestCheckpointSequenceNumber: Get the latest checkpoint sequence number
 * - getCheckpoint: Get checkpoint by sequence number or digest
 * - Transport preferences (GraphQL vs gRPC)
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== SuiMultiClient Checkpoint Example (Testnet) ===\n");

  // ─────────────────────────────────────────────────────────────────────────
  // Example 1: Testnet with gRPC (default preference)
  // ─────────────────────────────────────────────────────────────────────────
  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getCheckpoint: TransportPriority.GRPC_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Example 2: Testnet with GraphQL preference
  // ─────────────────────────────────────────────────────────────────────────
  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getCheckpoint: TransportPriority.GRAPHQL_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: Get latest checkpoint sequence number first
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Get Latest Checkpoint Sequence Number");
  let latestSequenceNumber: string | undefined;
  try {
    latestSequenceNumber = await grpcClient.getLatestCheckpointSequenceNumber();
    console.log(`   Latest Sequence Number: ${latestSequenceNumber}`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: Get checkpoint by sequence number (gRPC)
  // ─────────────────────────────────────────────────────────────────────────
  if (latestSequenceNumber) {
    console.log("\n2. Get Checkpoint by Sequence Number (gRPC First)");
    console.log(`   Sequence Number: ${latestSequenceNumber}`);
    try {
      const checkpoint = await grpcClient.getCheckpoint({
        id: latestSequenceNumber,
      });
      console.log(`   Epoch: ${checkpoint.epoch}`);
      console.log(`   Sequence Number: ${checkpoint.sequenceNumber}`);
      console.log(`   Digest: ${checkpoint.digest}`);
      console.log(`   Timestamp: ${checkpoint.timestampMs ? new Date(Number(checkpoint.timestampMs)).toISOString() : "N/A"}`);
      console.log(`   Network Total Transactions: ${checkpoint.networkTotalTransactions}`);
      console.log(`   Transaction Count: ${checkpoint.transactions.length}`);
      console.log(`   ✓ Success`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      if (error instanceof Error) {
        console.error(`   Error: ${errorMsg || "Unknown error"}`);
        // Show more details if it's an AggregateError
        if (error.name === "AggregateError" && "errors" in error) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const aggError = error as any;
          if (aggError.errors && Array.isArray(aggError.errors)) {
            aggError.errors.forEach((e: Error, i: number) => {
              console.error(`     Error ${i + 1}: ${e.message}`);
            });
          }
        }
        if (error.stack) {
          console.error(`   Stack: ${error.stack.split('\n').slice(0, 2).join('\n')}`);
        }
      } else {
        console.error(`   Error: ${errorMsg || "Unknown error"}`);
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 3: Get checkpoint by sequence number (GraphQL)
  // ─────────────────────────────────────────────────────────────────────────
  if (latestSequenceNumber) {
    console.log("\n3. Get Checkpoint by Sequence Number (GraphQL First)");
    console.log(`   Sequence Number: ${latestSequenceNumber}`);
    try {
      const checkpoint = await graphqlClient.getCheckpoint({
        id: latestSequenceNumber,
      });
      console.log(`   Epoch: ${checkpoint.epoch}`);
      console.log(`   Sequence Number: ${checkpoint.sequenceNumber}`);
      console.log(`   Digest: ${checkpoint.digest}`);
      console.log(`   Timestamp: ${checkpoint.timestampMs ? new Date(Number(checkpoint.timestampMs)).toISOString() : "N/A"}`);
      console.log(`   Network Total Transactions: ${checkpoint.networkTotalTransactions}`);
      console.log(`   Transaction Count: ${checkpoint.transactions.length}`);
      console.log(`   ✓ Success`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      if (error instanceof Error) {
        console.error(`   Error: ${errorMsg || "Unknown error"}`);
        // Show more details if it's an AggregateError
        if (error.name === "AggregateError" && "errors" in error) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const aggError = error as any;
          if (aggError.errors && Array.isArray(aggError.errors)) {
            aggError.errors.forEach((e: Error, i: number) => {
              console.error(`     Error ${i + 1}: ${e.message}`);
            });
          }
        }
        if (error.stack) {
          console.error(`   Stack: ${error.stack.split('\n').slice(0, 2).join('\n')}`);
        }
      } else {
        console.error(`   Error: ${errorMsg || "Unknown error"}`);
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Get checkpoint by digest (if we have one)
  // ─────────────────────────────────────────────────────────────────────────
  if (latestSequenceNumber) {
    console.log("\n4. Get Checkpoint by Digest (gRPC)");
    try {
      // First get checkpoint to get digest
      const checkpoint = await grpcClient.getCheckpoint({
        id: latestSequenceNumber,
      });
      const digest = checkpoint.digest;

      if (digest) {
        console.log(`   Digest: ${digest.slice(0, 20)}...`);
        const checkpointByDigest = await grpcClient.getCheckpoint({
          id: digest,
        });
        console.log(`   Sequence Number: ${checkpointByDigest.sequenceNumber}`);
        console.log(`   Epoch: ${checkpointByDigest.epoch}`);
        console.log(`   ✓ Successfully retrieved by digest`);
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`   Error: ${errorMsg || "Unknown error"}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 5: Get checkpoint at genesis (sequence 0)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n5. Get Genesis Checkpoint (Sequence 0)");
  try {
    const checkpoint = await grpcClient.getCheckpoint({ id: "0" });
    console.log(`   Sequence Number: ${checkpoint.sequenceNumber}`);
    console.log(`   Epoch: ${checkpoint.epoch}`);
    console.log(`   Digest: ${checkpoint.digest}`);
    console.log(`   Previous Digest: ${checkpoint.previousDigest || "None (genesis)"}`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 6: Compare both transports
  // ─────────────────────────────────────────────────────────────────────────
  if (latestSequenceNumber) {
    console.log("\n6. Compare Both Transports");
    try {
      const [grpcCheckpoint, graphqlCheckpoint] = await Promise.all([
        grpcClient.getCheckpoint({ id: latestSequenceNumber }),
        graphqlClient.getCheckpoint({ id: latestSequenceNumber }),
      ]);

      console.log(`   gRPC Sequence: ${grpcCheckpoint.sequenceNumber}`);
      console.log(`   GraphQL Sequence: ${graphqlCheckpoint.sequenceNumber}`);
      console.log(`   gRPC Digest: ${grpcCheckpoint.digest.slice(0, 20)}...`);
      console.log(`   GraphQL Digest: ${graphqlCheckpoint.digest.slice(0, 20)}...`);

      if (
        grpcCheckpoint.sequenceNumber === graphqlCheckpoint.sequenceNumber &&
        grpcCheckpoint.digest === graphqlCheckpoint.digest
      ) {
        console.log(`   ✓ Both transports return the same checkpoint`);
      } else {
        console.log(`   ⚠ Different checkpoints (this should not happen)`);
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`   Error: ${errorMsg || "Unknown error"}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 7: Compare getLatestCheckpointSequenceNumber
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n7. Compare getLatestCheckpointSequenceNumber (Both Transports)");
  try {
    const [grpcLatest, graphqlLatest] = await Promise.all([
      grpcClient.getLatestCheckpointSequenceNumber(),
      graphqlClient.getLatestCheckpointSequenceNumber(),
    ]);

    console.log(`   gRPC Latest: ${grpcLatest}`);
    console.log(`   GraphQL Latest: ${graphqlLatest}`);

    if (grpcLatest === graphqlLatest) {
      console.log(`   ✓ Both transports return the same sequence number`);
    } else {
      const diff = Math.abs(Number(grpcLatest) - Number(graphqlLatest));
      console.log(`   ⚠ Different sequence numbers (diff: ${diff}, this is normal due to timing)`);
    }
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`   Error: ${errorMsg || "Unknown error"}`);
  }
}

main().catch(console.error);

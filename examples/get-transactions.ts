/**
 * @fileoverview Example: Fetching transactions using SuiMultiClient.
 * Default preferences: queryTransactionBlocks uses GraphQL first for rich data.
 *
 * This example demonstrates:
 * - Fetching a single transaction by digest
 * - Batch fetching multiple transactions
 * - Querying transactions with filters
 * - Transport comparison
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== SuiMultiClient Transaction Example (Testnet) ===\n");

  const client = new SuiMultiClient({
    network: "testnet",
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: Query recent transactions to get a digest
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Query Recent Transactions");
  let testDigest: string | undefined;

  try {
    const result = await client.queryTransactionBlocks({
      limit: 5,
      options: { showEffects: true, showInput: true, showEvents: true, showBalanceChanges: true, showObjectChanges: true },
    });

    console.log(`   Found ${result.data.length} transactions, hasNextPage: ${result.hasNextPage}`);
    result.data.forEach((tx, i) => {
      console.log(`   [${i}] Digest: ${tx.digest.slice(0, 16)}...`);
      if (!testDigest) testDigest = tx.digest;
    });
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: Fetch single transaction
  // ─────────────────────────────────────────────────────────────────────────
  if (testDigest) {
    console.log("\n2. Fetch Single Transaction");
    console.log(`   Digest: ${testDigest.slice(0, 16)}...`);

    try {
      const tx = await client.getTransactionBlock({
        digest: testDigest,
        options: { showEffects: true },
      });

      console.log(`   ✓ Found: ${tx.digest.slice(0, 16)}...`);
      if (tx.effects) {
        console.log(`   ✓ Status: ${tx.effects.status?.status || "unknown"}`);
        console.log(`   ✓ Checkpoint: ${tx.checkpoint || "N/A"}`);
      }
    } catch (error) {
      console.error(`   Error: ${error instanceof Error ? error.message : error}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 3: Batch fetch transactions
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n3. Batch Fetch Transactions");

  try {
    // Query a few transactions first
    const queryResult = await client.queryTransactionBlocks({ limit: 3 });
    const digests = queryResult.data.map((tx) => tx.digest);

    if (digests.length > 0) {
      console.log(`   Fetching ${digests.length} transactions...`);
      const txs = await client.multiGetTransactionBlocks({
        digests,
        options: { showEffects: true },
      });

      console.log(`   ✓ Fetched ${txs.length} transactions`);
      txs.forEach((tx, i) => {
        console.log(`   [${i}] ${tx.digest ? tx.digest.slice(0, 16) + "..." : "Not found"}`);
      });
    } else {
      console.log("   No transactions to fetch");
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Transport comparison
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Transport Comparison (queryTransactionBlocks)");

  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { queryTransactionBlocks: TransportPriority.GRPC_ONLY },
  });

  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { queryTransactionBlocks: TransportPriority.GRAPHQL_ONLY },
  });

  const start1 = Date.now();
  const grpcResult = await grpcClient.queryTransactionBlocks({ limit: 10 });
  const grpcTime = Date.now() - start1;

  const start2 = Date.now();
  const graphqlResult = await graphqlClient.queryTransactionBlocks({ limit: 10 });
  const graphqlTime = Date.now() - start2;

  console.log(`   gRPC:    ${grpcResult.data.length} txs (${grpcTime}ms)`);
  console.log(`   GraphQL: ${graphqlResult.data.length} txs (${graphqlTime}ms)`);
}

main().catch(console.error);

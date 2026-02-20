/**
 * @fileoverview Example: Balance and coin-related operations using SuiMultiClient.
 * Demonstrates transport preference (GraphQL vs gRPC) and fallback behavior.
 *
 * This example demonstrates:
 * - getBalance: Get balance for a specific coin type
 * - getAllBalances: Get all coin balances for an address
 * - getCoins: Get all Coin objects with pagination
 * - getCoinMetadata: Get metadata for a coin type
 * - getReferenceGasPrice: Get reference gas price
 * - Transport preferences (GraphQL vs gRPC)
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== SuiMultiClient Balance & Coin Operations Example (Testnet) ===\n");

  // Test address (system address, always exists)
  const testAddress = "0x0000000000000000000000000000000000000000000000000000000000000002";

  // ─────────────────────────────────────────────────────────────────────────
  // Example 1: Testnet with GraphQL preference
  // ─────────────────────────────────────────────────────────────────────────
  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getBalance: TransportPriority.GRAPHQL_FIRST,
      getCoins: TransportPriority.GRAPHQL_FIRST,
      getAllBalances: TransportPriority.GRAPHQL_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Example 2: Testnet with gRPC preference
  // ─────────────────────────────────────────────────────────────────────────
  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getBalance: TransportPriority.GRPC_FIRST,
      getReferenceGasPrice: TransportPriority.GRPC_FIRST,
      getCoinMetadata: TransportPriority.GRPC_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Example 1: Get balance (GraphQL)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Get Balance (GraphQL First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const balance = await graphqlClient.getBalance({ owner: testAddress });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   Coin Type: ${balance.coinType.slice(0, 20)}...`);
    console.log(`   Coin Object Count: ${balance.coinObjectCount}`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 2: Get balance (gRPC)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n2. Get Balance (gRPC First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const balance = await grpcClient.getBalance({ owner: testAddress });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   Coin Type: ${balance.coinType.slice(0, 20)}...`);
    console.log(`   Coin Object Count: ${balance.coinObjectCount}`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 3: Get all balances
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n3. Get All Balances (GraphQL First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const allBalances = await graphqlClient.getAllBalances({
      owner: testAddress,
    });
    console.log(`   Found ${allBalances.length} coin types`);
    if (allBalances.length > 0) {
      console.log(`   First Balance:`);
      console.log(`     - Coin Type: ${allBalances[0].coinType}`);
      console.log(`     - Total Balance: ${(Number(allBalances[0].totalBalance) / 1e9).toFixed(4)} ${allBalances[0].coinType.includes("sui") ? "SUI" : ""}`);
      console.log(`     - Coin Object Count: ${allBalances[0].coinObjectCount}`);
    }
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 4: Get coins with pagination
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Get Coins (GraphQL First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const coins = await graphqlClient.getCoins({
      owner: testAddress,
      coinType: "0x2::sui::SUI",
      limit: 5,
    });
    console.log(`   Found ${coins.data.length} coins`);
    console.log(`   Has Next Page: ${coins.hasNextPage}`);
    if (coins.data.length > 0) {
      console.log(`   First Coin:`);
      console.log(`     - Coin Object ID: ${coins.data[0].coinObjectId}`);
      console.log(`     - Balance: ${(Number(coins.data[0].balance) / 1e9).toFixed(4)} SUI`);
      console.log(`     - Coin Type: ${coins.data[0].coinType}`);
    }
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 5: Get coins with pagination (multiple pages)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n5. Get Coins with Pagination (GraphQL)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    let cursor: string | null | undefined = null;
    let pageCount = 0;
    let totalCoins = 0;

    do {
      const page = await graphqlClient.getCoins({
        owner: testAddress,
        coinType: "0x2::sui::SUI",
        limit: 3,
        ...(cursor ? { cursor } : {}),
      });

      pageCount++;
      totalCoins += page.data.length;
      cursor = page.nextCursor ?? null;

      console.log(`   Page ${pageCount}: ${page.data.length} coins`);
    } while (cursor && pageCount < 3); // Stop after 3 pages for demo

    console.log(`   Total coins fetched: ${totalCoins}`);
    console.log(`   ✓ Pagination works correctly`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 6: Get coin metadata
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n6. Get Coin Metadata (gRPC First)");
  try {
    const metadata = await grpcClient.getCoinMetadata({
      coinType: "0x2::sui::SUI",
    });
    if (metadata) {
      console.log(`   Coin Type: 0x2::sui::SUI`);
      console.log(`   Name: ${metadata.name}`);
      console.log(`   Symbol: ${metadata.symbol}`);
      console.log(`   Decimals: ${metadata.decimals}`);
      console.log(`   Description: ${metadata.description || "N/A"}`);
      console.log(`   Icon URL: ${metadata.iconUrl || "N/A"}`);
      console.log(`   ID: ${metadata.id || "N/A"}`);
      console.log(`   ✓ Success`);
    } else {
      console.log(`   ✗ No metadata found`);
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 7: Get reference gas price
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n7. Get Reference Gas Price (gRPC First)");
  try {
    const gasPrice = await grpcClient.getReferenceGasPrice();
    console.log(`   Gas Price: ${gasPrice.toString()} MIST`);
    console.log(`   Gas Price: ${(Number(gasPrice) / 1e9).toFixed(9)} SUI`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 8: Compare transports for getReferenceGasPrice
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n8. Compare Transports (getReferenceGasPrice)");
  try {
    const [grpcGasPrice, graphqlGasPrice] = await Promise.all([
      grpcClient.getReferenceGasPrice(),
      graphqlClient.getReferenceGasPrice(),
    ]);

    console.log(`   gRPC Gas Price: ${grpcGasPrice.toString()} MIST`);
    console.log(`   GraphQL Gas Price: ${graphqlGasPrice.toString()} MIST`);

    if (grpcGasPrice === graphqlGasPrice) {
      console.log(`   ✓ Both transports return the same value`);
    } else {
      console.log(`   ⚠ Different values (this is normal due to timing)`);
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Example 9: Transport health check
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n9. Transport Health Check");
  try {
    const status = await grpcClient.checkTransports();
    console.log(`   GraphQL: ${status.graphql ? "✓ Available" : "✗ Unavailable"}`);
    console.log(`   gRPC: ${status.grpc ? "✓ Available" : "✗ Unavailable"}`);
    console.log(`   ✓ Success`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }
}

main().catch(console.error);

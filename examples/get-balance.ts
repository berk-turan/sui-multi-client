/**
 * @fileoverview Example: Fetching balance using SuiMultiClient.
 *
 * This example demonstrates:
 * - Basic client initialization
 * - Transport preferences (GraphQL vs gRPC)
 * - Health checks
 * - Endpoint configuration
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== SuiMultiClient Balance Example (Testnet) ===\n");

  // Test address (system address, always exists)
  const testAddress = "0x0000000000000000000000000000000000000000000000000000000000000002";

  // ─────────────────────────────────────────────────────────────────────────
  // Example 1: Testnet with GraphQL (default)
  // ─────────────────────────────────────────────────────────────────────────
  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getBalance: TransportPriority.GRAPHQL_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Example 2: Testnet with gRPC preference
  // ─────────────────────────────────────────────────────────────────────────
  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getBalance: TransportPriority.GRPC_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: GraphQL transport
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Testnet (GraphQL First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const balance = await graphqlClient.getBalance({ owner: testAddress });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   Coin Type: ${balance.coinType.slice(0, 20)}...`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: gRPC transport
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n2. Testnet (gRPC First)");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const balance = await grpcClient.getBalance({ owner: testAddress });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   Coin Type: ${balance.coinType.slice(0, 20)}...`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 3: Transport health check
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n3. Transport Health Check (Testnet)");
  const status = await grpcClient.checkTransports();
  console.log(`   GraphQL: ${status.graphql ? "✓ Available" : "✗ Unavailable"}`);
  console.log(`   gRPC: ${status.grpc ? "✓ Available" : "✗ Unavailable"}`);

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Configured endpoints
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Configured Endpoints (Testnet)");
  const endpoints = grpcClient.getEndpoints();
  console.log(`   GraphQL: ${endpoints.graphql}`);
  console.log(`   gRPC: ${endpoints.grpc}`);

  // ─────────────────────────────────────────────────────────────────────────
  // Test 5: getBalance with signal parameter (AbortSignal support)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n5. Test with signal parameter");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    // Create an AbortController for demonstration
    const controller = new AbortController();
    const balance = await graphqlClient.getBalance({
      owner: testAddress,
      coinType: undefined, // Optional: can specify a custom coin type
      signal: controller.signal, // AbortSignal parameter
    });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   ✓ signal parameter works correctly`);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      console.log(`   ⚠ Request was aborted`);
    } else {
      console.error(`   Error: ${error instanceof Error ? error.message : error}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 6: getBalance with custom coin type and signal
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n6. Test with custom coin type and signal");
  console.log(`   Address: ${testAddress.slice(0, 10)}...`);
  try {
    const controller = new AbortController();
    const balance = await graphqlClient.getBalance({
      owner: testAddress,
      coinType: "0x2::sui::SUI", // Explicit SUI coin type
      signal: controller.signal,
    });
    console.log(`   Balance: ${(Number(balance.totalBalance) / 1e9).toFixed(4)} SUI`);
    console.log(`   Coin Type: ${balance.coinType}`);
    console.log(`   ✓ All parameters (owner, coinType, signal) work correctly`);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      console.log(`   ⚠ Request was aborted`);
    } else {
      console.error(`   Error: ${error instanceof Error ? error.message : error}`);
    }
  }
}

main().catch(console.error);

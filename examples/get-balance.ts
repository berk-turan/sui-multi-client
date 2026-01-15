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
}

main().catch(console.error);

/**
 * @fileoverview Example: Fetching objects using SuiMultiClient with options.
 * Uses well-known objects (clock, system state). Shows showContent, showOwner, batch fetch.
 *
 * This example demonstrates:
 * - Fetching objects with different options
 * - showContent, showOwner, showType options (from SDK)
 * - Batch fetching multiple objects (uses batch API)
 * - Transport fallback
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

// Well-known objects on all networks
const SUI_CLOCK_OBJECT = "0x0000000000000000000000000000000000000000000000000000000000000006";
const SUI_SYSTEM_STATE = "0x0000000000000000000000000000000000000000000000000000000000000005";

async function main() {
  console.log("=== SuiMultiClient Object Example (Testnet) ===\n");

  const client = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getObject: TransportPriority.GRPC_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: Fetch with default options
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Fetch Clock Object (Default Options)");
  console.log(`   Object ID: ${SUI_CLOCK_OBJECT.slice(0, 16)}...`);
  try {
    const response = await client.getObject({ id: SUI_CLOCK_OBJECT });
    if (response?.data) {
      console.log(`   ✓ Type: ${response.data.type}`);
      console.log(`   ✓ Digest: ${response.data.digest}`);
    } else if (response?.error) {
      console.log(`   ✗ Error: ${response.error.code}`);
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: Fetch with content (fields)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n2. Fetch with Content (showContent: true)");
  try {
    const response = await client.getObject({
      id: "0xb8e4e82a1580d0d97f8153b13dda8ed90aae181d49e78dc3915167bb3c4f930d",
      options: {
        showType: true,
        showOwner: true,
        showContent: true,
      },
    });
    if (response?.data) {
      console.log(`   ✓ Type: ${response.data.type}`);
      console.log(`   ✓ Owner: ${JSON.stringify(response.data.owner)}`);

      if (response.data.content && response.data.content.dataType === "moveObject") {
        const fields = response.data.content.fields as Record<string, unknown>;
        console.log(`   ✓ Fields: ${JSON.stringify(fields)}`);
      }
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 3: Fetch multiple objects (batch API)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n3. Fetch Multiple Objects (Batch API)");
  try {
    const responses = await client.multiGetObjects({
      ids: [SUI_CLOCK_OBJECT, SUI_SYSTEM_STATE],
      options: { showType: true },
    });
    console.log(`   Fetched ${responses.length} objects in single batch request`);
    responses.forEach((response, index) => {
      if (response?.data) {
        console.log(`   [${index}] ✓ ${response.data.objectId.slice(0, 16)}... - ${response.data.type?.split("::").pop() || "unknown"}`);
      } else {
        console.log(`   [${index}] ✗ Not found`);
      }
    });
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Get owned objects
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Get Owned Objects");
  const testnetWallet = "0x05d6e74a4123a30896fbdd516f69f1b2f62548a9b0ed06d549fa9a550b697453";
  try {
    const response = await client.getOwnedObjects({
      owner: testnetWallet,
      options: { showType: true, showContent: true },
      limit: 3,
    });
    console.log(`   Found ${response.data.length} objects, hasNextPage: ${response.hasNextPage}`);
    response.data.forEach((obj, i) => {
      if (obj.data) {
        console.log(`   [${i}] ✓ ${obj.data.objectId.slice(0, 16)}... - ${obj.data.type?.split("::").pop() || "unknown"}`);
      }
    });

    // Test pagination
    if (response.hasNextPage && response.nextCursor) {
      const page2 = await client.getOwnedObjects({
        owner: testnetWallet,
        options: { showType: true },
        cursor: response.nextCursor,
        limit: 3,
      });
      console.log(`   Page 2: ${page2.data.length} more objects`);
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 5: Transport comparison
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n5. Transport Comparison");

  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { getObject: TransportPriority.GRPC_ONLY },
  });

  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { getObject: TransportPriority.GRAPHQL_ONLY },
  });

  const start1 = Date.now();
  const grpcResult = await grpcClient.getObject({ id: SUI_CLOCK_OBJECT });
  const grpcTime = Date.now() - start1;

  const start2 = Date.now();
  const graphqlResult = await graphqlClient.getObject({ id: SUI_CLOCK_OBJECT });
  const graphqlTime = Date.now() - start2;

  console.log(`   gRPC:    ${grpcResult?.data ? "✓" : "✗"} (${grpcTime}ms)`);
  console.log(`   GraphQL: ${graphqlResult?.data ? "✓" : "✗"} (${graphqlTime}ms)`);
}

main().catch(console.error);

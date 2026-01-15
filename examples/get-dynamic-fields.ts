/**
 * @fileoverview Example: Fetching dynamic fields using SuiMultiClient.
 *
 * This example demonstrates:
 * - Listing dynamic fields of an object
 * - Fetching specific dynamic field by name
 * - Pagination of dynamic fields
 * - Transport comparison
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

// Sui System State object has dynamic fields (validators table, etc.)
const SUI_SYSTEM_STATE = "0x0000000000000000000000000000000000000000000000000000000000000005";

async function main() {
  console.log("=== SuiMultiClient Dynamic Fields Example (Testnet) ===\n");

  const client = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getDynamicFields: TransportPriority.GRPC_FIRST,
      getDynamicFieldObject: TransportPriority.GRPC_FIRST,
    },
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: List dynamic fields
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. List Dynamic Fields");
  console.log(`   Parent: ${SUI_SYSTEM_STATE.slice(0, 16)}...`);

  try {
    const result = await client.getDynamicFields({
      parentId: SUI_SYSTEM_STATE,
      limit: 5,
    });

    console.log(`   Found ${result.data.length} dynamic fields, hasNextPage: ${result.hasNextPage}`);

    result.data.forEach((field, i) => {
      console.log(`   [${i}] Name Type: ${field.name.type}`);
      console.log(`       Name Value: ${JSON.stringify(field.name.value)}`);
      console.log(`       Object ID: ${field.objectId?.slice(0, 16)}...`);
      console.log(`       Type: ${field.type}`);
    });

    // ─────────────────────────────────────────────────────────────────────────
    // Test 2: Pagination
    // ─────────────────────────────────────────────────────────────────────────
    if (result.hasNextPage && result.nextCursor) {
      console.log("\n2. Pagination Test");
      const page2 = await client.getDynamicFields({
        parentId: SUI_SYSTEM_STATE,
        cursor: result.nextCursor,
        limit: 3,
      });
      console.log(`   Page 2: ${page2.data.length} more fields, hasNextPage: ${page2.hasNextPage}`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Test 3: Get specific dynamic field object
    // ─────────────────────────────────────────────────────────────────────────
    if (result.data.length > 0) {
      const firstField = result.data[0];
      console.log("\n3. Get Specific Dynamic Field Object");
      console.log(`   Looking for: ${firstField.name.type} = ${JSON.stringify(firstField.name.value)}`);

      try {
        const fieldObj = await client.getDynamicFieldObject({
          parentId: SUI_SYSTEM_STATE,
          name: firstField.name,
        });

        if (fieldObj.data) {
          console.log(`   ✓ Found object: ${fieldObj.data.objectId?.slice(0, 16)}...`);
          console.log(`   ✓ Type: ${fieldObj.data.type}`);
          if (fieldObj.data.content && fieldObj.data.content.dataType === "moveObject") {
            const fields = fieldObj.data.content.fields as Record<string, unknown>;
            const keys = Object.keys(fields).slice(0, 3);
            console.log(`   ✓ Content fields: ${keys.join(", ")}${Object.keys(fields).length > 3 ? "..." : ""}`);
          }
        } else {
          console.log(`   ✗ Not found: ${fieldObj.error?.code}`);
        }
      } catch (error) {
        console.error(`   Error: ${error instanceof Error ? error.message : error}`);
      }
    }
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Transport comparison
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Transport Comparison");

  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { getDynamicFields: TransportPriority.GRPC_ONLY },
  });

  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: { getDynamicFields: TransportPriority.GRAPHQL_ONLY },
  });

  const start1 = Date.now();
  const grpcResult = await grpcClient.getDynamicFields({ parentId: SUI_SYSTEM_STATE, limit: 10 });
  const grpcTime = Date.now() - start1;

  const start2 = Date.now();
  const graphqlResult = await graphqlClient.getDynamicFields({ parentId: SUI_SYSTEM_STATE, limit: 10 });
  const graphqlTime = Date.now() - start2;

  console.log(`   gRPC:    ${grpcResult.data.length} fields (${grpcTime}ms)`);
  console.log(`   GraphQL: ${graphqlResult.data.length} fields (${graphqlTime}ms)`);
}

main().catch(console.error);

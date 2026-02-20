/**
 * @fileoverview Example: Querying events using SuiMultiClient.
 * Uses custom Talus Labs endpoints. Transaction and MoveEventType filters demonstrated.
 *
 * This example demonstrates:
 * - Querying events by transaction digest
 * - Querying events by event type
 * - Pagination with events
 * - Transport comparison
 *
 * All tests run on Mainnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== SuiMultiClient Event Query Example (Custom Endpoints) ===\n");

  // Custom Talus Labs endpoints
  const graphqlEndpoint = "https://graphql.devnet.production.taluslabs.dev/graphql";
  const grpcEndpoint = "https://grpc.ssfn.devnet.production.taluslabs.dev:443";

  console.log(`GraphQL Endpoint: ${graphqlEndpoint}`);
  console.log(`gRPC Endpoint: ${grpcEndpoint}\n`);

  const client = new SuiMultiClient({
    graphqlEndpoint,
    grpcEndpoint,
    network: "devnet", // Network type for gRPC client initialization
  });

  // Test variables - değişkenlere atanmış değerler
  const testDigest = "2VY3NYLq5FmLftw5HRRHpUvXJG6j5V29NbqYDEUFjXdP";
  // Event type can be partial (package::event) or full (package::event::EventWrapper<...>)
  const testEventType = "0xa27e1d9513271e69d2c5b78b4dacbe6b4b69ee2213391bca892323239054d5b3::event";
  // Full event type example:
  // 0xa27e1d9513271e69d2c5b78b4dacbe6b4b69ee2213391bca892323239054d5b3::event::EventWrapper<0x0f8ff4f59d4ef23c831e7f38a68aa385cc271e527260e3d37c4afd1b73fbfda6::dag::RequestWalkExecutionEvent>

  console.log(`Test Digest: ${testDigest}`);
  console.log(`Test Event Type: ${testEventType}\n`);

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: Query events by transaction digest
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Query Events by Transaction Digest");
  console.log(`   Digest: ${testDigest}`);

  try {
    const result = await client.queryEvents({
      query: {
        Transaction: testDigest,
      },
      limit: 50,
      order: "ascending",
    });

    console.log(`   ✓ Found ${result.data.length} events`);
    console.log(`   ✓ Has next page: ${result.hasNextPage}`);
    if (result.nextCursor) {
      console.log(`   ✓ Next cursor: ${JSON.stringify(result.nextCursor)}`);
    }

    if (result.data.length > 0) {
      console.log("\n   First few events:");
      result.data.slice(0, 3).forEach((event, i) => {
        console.log(`   [${i}] Event ID: ${event.id.txDigest}:${event.id.eventSeq}`);
        console.log(`       Type: ${event.type}`);
        console.log(`       Package: ${event.packageId}`);
        console.log(`       Module: ${event.transactionModule}`);
        console.log(`       Sender: ${event.sender}`);
        if (event.timestampMs) {
          const date = new Date(Number(event.timestampMs));
          console.log(`       Timestamp: ${date.toISOString()}`);
        }
        if (event.parsedJson) {
          console.log(`       JSON: ${JSON.stringify(event.parsedJson).slice(0, 100)}...`);
        }
        console.log("");
      });
    } else {
      console.log("   ⚠ No events found for this transaction");
    }
  } catch (error) {
    console.error(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
    if (error instanceof Error && error.stack) {
      console.error(`   Stack: ${error.stack}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: Query events by event type
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n2. Query Events by Event Type");
  console.log(`   Event Type: ${testEventType}`);

  try {
    const result = await client.queryEvents({
      query: {
        MoveEventType: testEventType,
      },
      limit: 20,
      order: "descending",
    });

    console.log(`   ✓ Found ${result.data.length} events`);
    console.log(`   ✓ Has next page: ${result.hasNextPage}`);

    if (result.data.length > 0) {
      console.log("\n   First few events:");
      result.data.slice(0, 3).forEach((event, i) => {
        console.log(`   [${i}] Transaction: ${event.id.txDigest}`);
        console.log(`       Event Seq: ${event.id.eventSeq}`);
        console.log(`       Type: ${event.type}`);
        console.log(`       Sender: ${event.sender}`);
        if (event.timestampMs) {
          const date = new Date(Number(event.timestampMs));
          console.log(`       Timestamp: ${date.toISOString()}`);
        }
        console.log("");
      });
    } else {
      console.log("   ⚠ No events found for this event type");
    }
  } catch (error) {
    console.error(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
    if (error instanceof Error && error.stack) {
      console.error(`   Stack: ${error.stack}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 3: Query events with both digest and event type (should find intersection)
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n3. Query Events by Transaction Digest AND Event Type");
  console.log(`   Digest: ${testDigest}`);
  console.log(`   Event Type: ${testEventType}`);

  try {
    // Note: SuiEventFilter doesn't support AND logic directly
    // We'll query by digest first, then filter by type in code
    const result = await client.queryEvents({
      query: {
        Transaction: testDigest,
      },
      limit: 50,
      order: "ascending",
    });

    const filteredEvents = result.data.filter((event) => event.type === testEventType);

    console.log(`   ✓ Found ${result.data.length} total events for transaction`);
    console.log(`   ✓ Found ${filteredEvents.length} events matching event type`);

    if (filteredEvents.length > 0) {
      console.log("\n   Matching events:");
      filteredEvents.forEach((event, i) => {
        console.log(`   [${i}] Event ID: ${event.id.txDigest}:${event.id.eventSeq}`);
        console.log(`       Type: ${event.type}`);
        if (event.parsedJson) {
          console.log(`       Data: ${JSON.stringify(event.parsedJson)}`);
        }
        console.log("");
      });
    } else {
      console.log("   ⚠ No events found matching both criteria");
    }
  } catch (error) {
    console.error(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 4: Transport comparison
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n4. Transport Comparison (queryEvents)");

  const grpcClient = new SuiMultiClient({
    grpcEndpoint,
    network: "devnet",
    methodPreferences: { queryEvents: TransportPriority.GRPC_ONLY },
  });

  const graphqlClient = new SuiMultiClient({
    graphqlEndpoint,
    network: "devnet",
    methodPreferences: { queryEvents: TransportPriority.GRAPHQL_ONLY },
  });

  try {
    const start1 = Date.now();
    const grpcResult = await grpcClient.queryEvents({
      query: { Transaction: testDigest },
      limit: 10,
    });
    const grpcTime = Date.now() - start1;

    const start2 = Date.now();
    const graphqlResult = await graphqlClient.queryEvents({
      query: { Transaction: testDigest },
      limit: 10,
    });
    const graphqlTime = Date.now() - start2;

    console.log(`   gRPC:    ${grpcResult.data.length} events (${grpcTime}ms)`);
    console.log(`   GraphQL: ${graphqlResult.data.length} events (${graphqlTime}ms)`);
  } catch (error) {
    console.error(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 5: Pagination test
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n5. Pagination Test");

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let cursor: any = null;
    let pageCount = 0;
    let totalEvents = 0;

    do {
      const result = await client.queryEvents({
        query: {
          Transaction: testDigest,
        },
        cursor,
        limit: 10,
        order: "ascending",
      });

      pageCount++;
      totalEvents += result.data.length;

      console.log(`   Page ${pageCount}: ${result.data.length} events, hasNextPage: ${result.hasNextPage}`);

      cursor = result.nextCursor;

      // Limit to 3 pages for demo
      if (pageCount >= 3) {
        break;
      }
    } while (cursor);

    console.log(`   ✓ Total: ${totalEvents} events across ${pageCount} pages`);
  } catch (error) {
    console.error(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
  }
}

main().catch(console.error);

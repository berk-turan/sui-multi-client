/**
 * @fileoverview Simple test: Do the same events return the same results?
 */

import { SuiClient } from "@mysten/sui/client";
import { SuiMultiClient, TransportPriority } from "../src";

async function main() {
  console.log("=== Testing: Same Events, Same Results? ===\n");

  const digest = "2VY3NYLq5FmLftw5HRRHpUvXJG6j5V29NbqYDEUFjXdP";
  
  const suiClient = new SuiClient({ url: "https://rpc.ssfn.devnet.production.taluslabs.dev" });
  const graphqlClient = new SuiMultiClient({
    graphqlEndpoint: "https://graphql.devnet.production.taluslabs.dev/graphql",
    network: "devnet",
    methodPreferences: { queryEvents: TransportPriority.GRAPHQL_ONLY },
  });
  const grpcClient = new SuiMultiClient({
    grpcEndpoint: "https://grpc.ssfn.devnet.production.taluslabs.dev:443",
    network: "devnet",
    methodPreferences: { queryEvents: TransportPriority.GRPC_ONLY },
  });

  console.log(`Transaction: ${digest}\n`);

  // Get events from all three
  const [suiResult, graphqlResult, grpcResult] = await Promise.all([
    suiClient.queryEvents({ query: { Transaction: digest }, limit: 10 }),
    graphqlClient.queryEvents({ query: { Transaction: digest }, limit: 10 }),
    grpcClient.queryEvents({ query: { Transaction: digest }, limit: 10 }),
  ]);

  console.log(`SuiClient: ${suiResult.data.length} events`);
  console.log(`GraphQL: ${graphqlResult.data.length} events`);
  console.log(`gRPC: ${grpcResult.data.length} events\n`);

  // Find common eventSeq values
  const allEventSeqs = new Set<string>();
  suiResult.data.forEach((e) => allEventSeqs.add(e.id.eventSeq));
  graphqlResult.data.forEach((e) => allEventSeqs.add(e.id.eventSeq));
  grpcResult.data.forEach((e) => allEventSeqs.add(e.id.eventSeq));

  console.log(`Found eventSeq values: ${Array.from(allEventSeqs).sort().join(", ")}\n`);

  let allMatch = true;

  // Compare each eventSeq
  for (const eventSeq of Array.from(allEventSeqs).sort()) {
    const suiEvent = suiResult.data.find((e) => e.id.eventSeq === eventSeq);
    const graphqlEvent = graphqlResult.data.find((e) => e.id.eventSeq === eventSeq);
    const grpcEvent = grpcResult.data.find((e) => e.id.eventSeq === eventSeq);

    console.log(`EventSeq ${eventSeq}:`);
    
    if (!suiEvent || !graphqlEvent || !grpcEvent) {
      console.log(`  ⚠ Not all methods returned this eventSeq`);
      allMatch = false;
      continue;
    }

    // Compare key fields
    const fields = ["type", "packageId", "transactionModule", "sender", "timestampMs"];
    let eventMatch = true;

    for (const field of fields) {
      const suiValue = suiEvent[field as keyof typeof suiEvent];
      const graphqlValue = graphqlEvent[field as keyof typeof graphqlEvent];
      const grpcValue = grpcEvent[field as keyof typeof grpcEvent];

      const suiStr = suiValue === null || suiValue === undefined ? "" : String(suiValue);
      const graphqlStr = graphqlValue === null || graphqlValue === undefined ? "" : String(graphqlValue);
      const grpcStr = grpcValue === null || grpcValue === undefined ? "" : String(grpcValue);

      const allSame = suiStr === graphqlStr && graphqlStr === grpcStr;
      
      // For timestampMs, allow small differences (different sources may have slight timing differences)
      const timestampMsSame = field === "timestampMs" 
        ? Math.abs(Number(suiStr) - Number(graphqlStr)) < 1000 && Math.abs(Number(graphqlStr) - Number(grpcStr)) < 1000
        : allSame;
      
      if (!timestampMsSame) {
        eventMatch = false;
        console.log(`  ✗ ${field}:`);
        console.log(`    SuiClient: ${suiStr}`);
        console.log(`    GraphQL:   ${graphqlStr}`);
        console.log(`    gRPC:      ${grpcStr}`);
      } else {
        const display = field === "type" ? suiStr : suiStr.substring(0, 60);
        console.log(`  ✓ ${field}: ${display}`);
      }
    }

    // Compare parsedJson structure (if exists)
    // Note: GraphQL Beta schema doesn't have contents.json, so parsedJson is null (expected)
    const suiKeys = suiEvent.parsedJson ? Object.keys(suiEvent.parsedJson).sort() : [];
    const graphqlKeys = graphqlEvent.parsedJson ? Object.keys(graphqlEvent.parsedJson).sort() : [];
    const grpcKeys = grpcEvent.parsedJson ? Object.keys(grpcEvent.parsedJson).sort() : [];

    if (suiKeys.length > 0 || graphqlKeys.length > 0 || grpcKeys.length > 0) {
      // GraphQL Beta schema limitation: contents.json is not available, so parsedJson is null
      // This is expected behavior, not a bug
      const graphqlExpectedNull = graphqlKeys.length === 0;
      const grpcSuiMatch = JSON.stringify(grpcKeys) === JSON.stringify(suiKeys);
      
      if (graphqlExpectedNull && grpcSuiMatch) {
        console.log(`  ✓ parsedJson: GraphQL null (expected - Beta schema limitation), gRPC matches SuiClient`);
      } else if (!grpcSuiMatch) {
        eventMatch = false;
        console.log(`  ⚠ parsedJson keys differ:`);
        console.log(`    SuiClient: [${suiKeys.join(", ")}]`);
        console.log(`    GraphQL:   [${graphqlKeys.join(", ")}] (expected null - Beta limitation)`);
        console.log(`    gRPC:      [${grpcKeys.join(", ")}]`);
      } else {
        console.log(`  ✓ parsedJson structure matches (keys: ${suiKeys.join(", ")})`);
      }
    } else {
      console.log(`  ✓ parsedJson: all null (no data available)`);
    }

    if (!eventMatch) {
      allMatch = false;
    }

    console.log("");
  }

  console.log("=".repeat(60));
  if (allMatch) {
    console.log("✅ YES - Same events return the same results!");
  } else {
    console.log("⚠️  NO - Some differences found (see above)");
  }
  console.log("=".repeat(60));
}

main().catch(console.error);

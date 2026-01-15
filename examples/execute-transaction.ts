/**
 * @fileoverview Example: Executing transactions using SuiMultiClient.
 *
 * This example demonstrates:
 * - Building a transaction (transfer SUI)
 * - Signing a transaction
 * - Executing via gRPC
 * - Executing via GraphQL
 * - Transport comparison
 *
 * All tests run on Testnet.
 */

import { SuiMultiClient, TransportPriority } from "../src";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";

const PRIVATE_KEY = "0xb6363da61e7c4da4c4d6aca45f9465c3eb94c27b51d40d1dd33736d006325045";
const RECIPIENT = "0x05d6e74a4123a30896fbdd516f69f1b2f62548a9b0ed06d549fa9a550b697453";

async function main() {
  console.log("=== SuiMultiClient Execute Transaction Example (Testnet) ===\n");

  // Create keypair from private key (hex format)
  const privateKeyBytes = Uint8Array.from(Buffer.from(PRIVATE_KEY.replace("0x", ""), "hex"));
  const keypair = Ed25519Keypair.fromSecretKey(privateKeyBytes);
  const sender = keypair.toSuiAddress();
  console.log(`Sender: ${sender}`);
  console.log(`Recipient: ${RECIPIENT}\n`);

  // Create a client for building transaction (uses gRPC for getReferenceGasPrice)
  const buildClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      getReferenceGasPrice: TransportPriority.GRPC_ONLY,
    },
  });

  // Create clients with different transport priorities for execution
  const grpcClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      executeTransactionBlock: TransportPriority.GRPC_ONLY,
    },
  });

  const graphqlClient = new SuiMultiClient({
    network: "testnet",
    methodPreferences: {
      executeTransactionBlock: TransportPriority.GRAPHQL_ONLY,
    },
  });

  // Build a simple transfer transaction
  console.log("Building transaction...");
  const tx = new Transaction();
  tx.setSender(sender); // Set sender address
  const [coin] = tx.splitCoins(tx.gas, [1000000]); // Transfer 0.001 SUI
  tx.transferObjects([coin], RECIPIENT);
  tx.setGasBudget(10000000);

  // Get reference gas price
  const gasPrice = await buildClient.getReferenceGasPrice();
  tx.setGasPrice(Number(gasPrice));

  // Build transaction block (use a standard SuiClient for building to avoid GraphQL issues)
  // We'll use JSON-RPC endpoint for building since it's more compatible
  const { SuiClient } = await import("@mysten/sui/client");
  const buildSuiClient = new SuiClient({ url: "https://fullnode.testnet.sui.io:443" });
  const txBlock = await tx.build({ client: buildSuiClient });

  // Sign transaction
  console.log("Signing transaction...");
  const signatureResult = await keypair.signTransaction(txBlock);
  // SignatureWithBytes contains { signature: string (base64), bytes: string (base64) }
  // executeTransactionBlock expects base64 string, so we use the signature directly
  const signatureBytes = signatureResult.signature;

  // Get transaction digest (will be available after execution)
  console.log("Transaction ready for execution\n");

  // ─────────────────────────────────────────────────────────────────────────
  // Test 1: Execute via gRPC
  // ─────────────────────────────────────────────────────────────────────────
  console.log("1. Executing via gRPC...");
  try {
    const grpcResult = await grpcClient.executeTransactionBlock({
      transactionBlock: txBlock,
      signature: signatureBytes,
      options: {
        showEffects: true,
        showInput: true,
        showEvents: true,
        showBalanceChanges: true,
        showObjectChanges: true,
      },
    });

    console.log("   ✓ Success!");
    console.log(`   Digest: ${grpcResult.digest}`);
    console.log(`   Status: ${grpcResult.effects?.status?.status}`);
    console.log(`   Gas Used: ${grpcResult.effects?.gasUsed?.computationCost}`);
    console.log(`   Checkpoint: ${grpcResult.checkpoint}`);
  } catch (error) {
    console.log(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Test 2: Execute via GraphQL
  // ─────────────────────────────────────────────────────────────────────────
  console.log("\n2. Executing via GraphQL...");
  try {
    const graphqlResult = await graphqlClient.executeTransactionBlock({
      transactionBlock: txBlock,
      signature: signatureBytes,
      options: {
        showEffects: true,
        showInput: true,
        showEvents: true,
        showBalanceChanges: true,
        showObjectChanges: true,
      },
    });

    console.log("   ✓ Success!");
    console.log(`   Digest: ${graphqlResult.digest}`);
    console.log(`   Status: ${graphqlResult.effects?.status?.status}`);
    console.log(`   Gas Used: ${graphqlResult.effects?.gasUsed?.computationCost}`);
    console.log(`   Checkpoint: ${graphqlResult.checkpoint}`);
  } catch (error) {
    console.log(`   ✗ Error: ${error instanceof Error ? error.message : error}`);
  }

  console.log("\n" + "=".repeat(60));
  console.log("Note: Transaction execution requires valid funds and network access.");
  console.log("Make sure the sender address has sufficient SUI balance on testnet.");
}

main().catch(console.error);

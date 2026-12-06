import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { describe, expect, it } from "vitest";

import { SuiMultiClient, type FallbackEvent } from "../src/index.js";

/**
 * Signs and executes real transactions, so it needs a funded testnet key (a `suiprivkey…` secret):
 * set SUI_TESTNET_SECRET_KEY to run it. Each run spends a little gas and sends 1000 MIST back to
 * the same address.
 */
const secretKey = process.env.SUI_TESTNET_SECRET_KEY;
const DEAD_GRPC = { baseUrl: "https://127.0.0.1:2" };

function digestOf(result: { Transaction?: { digest: string }; FailedTransaction?: { digest: string } }): string {
  return (result.Transaction ?? result.FailedTransaction)!.digest;
}

describe.skipIf(!secretKey)("testnet execution", () => {
  // The body runs during collection even when skipped, so fall back to an unused random key.
  const signer = secretKey ? Ed25519Keypair.fromSecretKey(secretKey) : new Ed25519Keypair();
  const owner = signer.toSuiAddress();

  function selfTransfer(): Transaction {
    const tx = new Transaction();
    tx.transferObjects([tx.splitCoins(tx.gas, [1000])], owner);
    return tx;
  }

  it("signs, executes and waits over gRPC", async () => {
    const client = new SuiMultiClient({ network: "testnet" });
    const result = await client.signAndExecuteTransaction({
      transaction: selfTransfer(),
      signer,
      include: { effects: true },
    });
    expect(result.Transaction?.effects?.status.success).toBe(true);
    await expect(client.waitForTransaction({ result })).resolves.toMatchObject({
      Transaction: { digest: digestOf(result) },
    });
  });

  it("builds and executes over GraphQL when gRPC is down", async () => {
    const events: FallbackEvent[] = [];
    const client = new SuiMultiClient({ network: "testnet", grpc: DEAD_GRPC, onFallback: (e) => events.push(e) });

    const result = await client.signAndExecuteTransaction({
      transaction: selfTransfer(),
      signer,
      include: { effects: true },
    });
    expect(result.Transaction?.effects?.status.success).toBe(true);
    expect(events.map((e) => e.method)).toEqual(
      expect.arrayContaining(["resolveTransactionPlugin", "executeTransaction"]),
    );
    expect(events.every((e) => e.from === "grpc" && e.to === "graphql")).toBe(true);
    await expect(client.waitForTransaction({ result, timeout: 30_000 })).resolves.toBeDefined();
  });

  it("executes the same signed transaction once, whichever transport resends it", async () => {
    const grpcOnly = new SuiMultiClient({ network: "testnet", preference: "grpc-only" });
    const graphqlOnly = new SuiMultiClient({ network: "testnet", preference: "graphql-only" });

    const tx = selfTransfer();
    tx.setSender(owner);
    const bytes = await tx.build({ client: grpcOnly });
    const { signature } = await signer.signTransaction(bytes);
    const execute = (client: SuiMultiClient) =>
      client.executeTransaction({ transaction: bytes, signatures: [signature], include: { effects: true } });

    const first = await execute(grpcOnly);
    const again = await execute(graphqlOnly);
    expect(digestOf(again)).toBe(digestOf(first));
    expect(again.Transaction?.effects?.status.success).toBe(true);
  });
});

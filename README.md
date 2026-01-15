# sui-multi-client

A multi-transport Sui blockchain client supporting both **GraphQL** and **gRPC** protocols with intelligent routing and automatic fallback.

[![npm version](https://img.shields.io/npm/v/sui-multi-client.svg)](https://www.npmjs.com/package/sui-multi-client)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Why This Library?

Sui is **deprecating JSON-RPC** (April 2026) in favor of GraphQL and gRPC. This library:

- ✅ Future-proofs your application
- ✅ Optimizes performance (gRPC for speed, GraphQL for flexibility)
- ✅ Provides automatic fallback between transports
- ✅ Maintains backward compatibility with `SuiClient`

## Installation

```bash
npm install sui-multi-client
# or
yarn add sui-multi-client
```

## Quick Start

```typescript
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({ network: "mainnet" });

// Get balance
const balance = await client.getBalance({ owner: "0x123..." });
console.log(`Balance: ${Number(balance.totalBalance) / 1e9} SUI`);

// Fetch object
const obj = await client.getObject({ id: "0x6" });
console.log(`Type: ${obj?.data?.type}`);
```

## API Examples

### Get Balance

```typescript
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({ network: "testnet" });

// SUI balance
const suiBalance = await client.getBalance({
  owner: "0x123...",
});

// Custom token balance
const usdcBalance = await client.getBalance({
  owner: "0x123...",
  coinType: "0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf::coin::COIN",
});

console.log(`SUI: ${Number(suiBalance.totalBalance) / 1e9}`);
console.log(`USDC: ${usdcBalance.totalBalance}`);
```

### Get Object

```typescript
// Basic fetch
const response = await client.getObject({
  id: "0x06df0456803f36bb0e6b94e30bba06fe8c45cdf7a410889612df7ec6f8ed9b71",
});

if (response?.data) {
  console.log(`Object ID: ${response.data.objectId}`);
  console.log(`Type: ${response.data.type}`);
  console.log(`Owner: ${JSON.stringify(response.data.owner)}`);
}
```

### Get Object Fields (Content)

To get an object's Move fields, use `showContent: true`:

```typescript
const response = await client.getObject({
  id: "0x06df...",
  options: { showContent: true },
});

if (response?.data?.content?.dataType === "moveObject") {
  const fields = response.data.content.fields as Record<string, unknown>;
  console.log(fields.amount); // "50000000000"
  console.log(fields.apy); // 2
  console.log(fields.pool_id); // "0x58d4..."
}
```

> **Note:** Both gRPC and GraphQL support `showContent`. gRPC uses `ledgerService.getObject` internally.

### Get Multiple Objects

```typescript
const responses = await client.multiGetObjects({
  ids: ["0x5", "0x6"],
  options: { showType: true },
});

responses.forEach((r, i) => {
  if (r?.data) {
    console.log(`[${i}] ${r.data.type}`);
  }
});
```

### Get Owned Objects

```typescript
// Fetch objects owned by an address with pagination
const result = await client.getOwnedObjects({
  owner: "0x123...",
  options: { showType: true, showContent: true },
  limit: 10,
});

console.log(`Found ${result.data.length} objects`);
result.data.forEach((r) => {
  if (r.data) {
    console.log(`- ${r.data.objectId}: ${r.data.type}`);
  }
});

// Pagination
if (result.hasNextPage && result.nextCursor) {
  const page2 = await client.getOwnedObjects({
    owner: "0x123...",
    cursor: result.nextCursor,
    limit: 10,
  });
}

// Filter by type
const coins = await client.getOwnedObjects({
  owner: "0x123...",
  filter: { StructType: "0x2::coin::Coin" },
  options: { showContent: true },
});
```

### Get Dynamic Fields

```typescript
// List dynamic fields of an object
const fields = await client.getDynamicFields({
  parentId: "0x5...",
  limit: 10,
});

console.log(`Found ${fields.data.length} fields`);
fields.data.forEach((f) => {
  console.log(`- ${f.name.type}: ${f.name.value} -> ${f.objectType}`);
});

// Pagination
if (fields.hasNextPage && fields.nextCursor) {
  const page2 = await client.getDynamicFields({
    parentId: "0x5...",
    cursor: fields.nextCursor,
  });
}
```

### Get Dynamic Field Object

```typescript
// Fetch a specific dynamic field by name
const field = await client.getDynamicFieldObject({
  parentId: "0x5...",
  name: { type: "u64", value: "2" },
});

if (field.data) {
  console.log(`Field object: ${field.data.objectId}`);
  console.log(`Type: ${field.data.type}`);
}
```

### Get Transaction Block

```typescript
// Fetch a single transaction by digest
const tx = await client.getTransactionBlock({
  digest: "2nxAqGx...",
  options: { showEffects: true },
});

if (tx) {
  console.log(`Digest: ${tx.digest}`);
  console.log(`Status: ${tx.effects?.status?.status}`);
  console.log(`Checkpoint: ${tx.checkpoint}`);
}
```

### Get Multiple Transaction Blocks

```typescript
// Batch fetch transactions
const txs = await client.multiGetTransactionBlocks({
  digests: ["2nxAqGx...", "3mBzRy..."],
  options: { showEffects: true },
});

txs.forEach((tx) => {
  console.log(`${tx.digest}: ${tx.effects?.status?.status}`);
});
```

### Query Transaction Blocks

```typescript
// Query transactions with filters and pagination
const result = await client.queryTransactionBlocks({
  filter: { FromAddress: "0x123..." },
  options: { showEffects: true },
  limit: 10,
});

console.log(`Found ${result.data.length} transactions`);
result.data.forEach((tx) => {
  console.log(`- ${tx.digest}`);
});

// Pagination
if (result.hasNextPage && result.nextCursor) {
  const page2 = await client.queryTransactionBlocks({
    filter: { FromAddress: "0x123..." },
    cursor: result.nextCursor,
  });
}
```

### Execute Transaction Block

```typescript
// Execute a signed transaction
const response = await client.executeTransactionBlock({
  transactionBlock: serializedTxBytes,
  signature: signature,
  options: { showEffects: true },
});

console.log(`Executed: ${response.digest}`);
```

### Get All Balances

```typescript
// Get all coin balances for an address
const balances = await client.getAllBalances({ owner: "0x123..." });

balances.forEach((balance) => {
  console.log(`${balance.coinType}: ${balance.totalBalance}`);
});
```

> **Note:** This method is inherited from `SuiClient` and uses the GraphQL transport.

### Check Transport Status

```typescript
const status = await client.checkTransports();
console.log(`GraphQL: ${status.graphql ? "✓" : "✗"}`);
console.log(`gRPC: ${status.grpc ? "✓" : "✗"}`);

const endpoints = client.getEndpoints();
console.log(`GraphQL URL: ${endpoints.graphql}`);
console.log(`gRPC URL: ${endpoints.grpc}`);
```

## Configuration

### Network Selection

```typescript
const mainnet = new SuiMultiClient({ network: "mainnet" }); // default
const testnet = new SuiMultiClient({ network: "testnet" });
const devnet = new SuiMultiClient({ network: "devnet" });
```

### Custom Endpoints

```typescript
const client = new SuiMultiClient({
  network: "mainnet",
  graphqlEndpoint: "https://custom-graphql.example.com/graphql",
  grpcEndpoint: "https://custom-grpc.example.com:443",
});
```

### Transport Preferences

```typescript
import { SuiMultiClient, TransportPriority } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "mainnet",
  methodPreferences: {
    getBalance: TransportPriority.GRPC_FIRST, // Simple reads
    getObject: TransportPriority.GRAPHQL_FIRST, // Needs showContent
    queryEvents: TransportPriority.GRAPHQL_FIRST, // Complex queries
  },
});
```

| Priority        | Behavior                                       |
| --------------- | ---------------------------------------------- |
| `GRPC_FIRST`    | Try gRPC first, fallback to GraphQL on failure |
| `GRAPHQL_FIRST` | Try GraphQL first, fallback to gRPC on failure |
| `GRPC_ONLY`     | Use only gRPC, throw error if unavailable      |
| `GRAPHQL_ONLY`  | Use only GraphQL, throw error if unavailable   |

## Default Preferences

| Method                      | Default       | Reason                                              |
| --------------------------- | ------------- | --------------------------------------------------- |
| `getObject`                 | gRPC First    | Fast, supports showContent                          |
| `multiGetObjects`           | gRPC First    | Fast, supports showContent                          |
| `getBalance`                | gRPC First    | Simple read, fast                                   |
| `getTransactionBlock`       | GraphQL First | Rich data (gasPrice, balanceChanges, objectChanges) |
| `multiGetTransactionBlocks` | GraphQL First | Rich data, batch support                            |
| `getDynamicFieldObject`     | gRPC First    | Simple lookup                                       |
| `getOwnedObjects`           | GraphQL First | Pagination support                                  |
| `getDynamicFields`          | GraphQL First | Pagination support                                  |
| `queryTransactionBlocks`    | GraphQL First | Complex filtering                                   |
| `queryEvents`               | GraphQL First | Complex filtering                                   |
| `executeTransactionBlock`   | gRPC Only     | Write operation                                     |

## Using Transports Directly

For advanced use cases:

```typescript
import { GraphQLTransport, GrpcTransport } from "sui-multi-client";

// GraphQL only
const graphql = new GraphQLTransport("https://graphql.mainnet.sui.io/graphql");
const balance = await graphql.getBalance("0x123...");

// gRPC only
const grpc = new GrpcTransport("https://fullnode.mainnet.sui.io:443", "mainnet");
const balance2 = await grpc.getBalance("0x123...");
```

## Type Exports

```typescript
import type {
  // Our types
  ClientConfig,
  Network,
  TransportPriority,
  MethodPreferences,

  // Re-exported from SDK
  SuiObjectResponse,
  SuiObjectDataOptions,
  CoinBalance,
  GetBalanceParams,
  GetObjectParams,
  MultiGetObjectsParams,
  GetOwnedObjectsParams,
  PaginatedObjectsResponse,
  GetDynamicFieldsParams,
  DynamicFieldPage,
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
  ExecuteTransactionBlockParams,
} from "sui-multi-client";
```

## SuiClient Compatibility

`SuiMultiClient` extends `SuiClient`, so all inherited methods work:

```typescript
const client = new SuiMultiClient({ network: "testnet" });

// Inherited from SuiClient (uses parent's GraphQL transport)
const coins = await client.getCoins({ owner: "0x..." });
const chainId = await client.getChainIdentifier();
const epoch = await client.getLatestSuiSystemState();
const response = await client.signAndExecuteTransaction({
  transaction: tx,
  signer: keypair,
});

// Our multi-transport overrides (support both gRPC and GraphQL)
const balance = await client.getBalance({ owner: "0x..." }); // gRPC/GraphQL
const object = await client.getObject({ id: "0x..." }); // gRPC/GraphQL
const allBalances = await client.getAllBalances({ owner: "0x..." }); // GraphQL
```

## Requirements

- Node.js >= 18.0.0
- TypeScript >= 5.0 (recommended)

## License

MIT

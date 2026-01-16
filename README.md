# sui-multi-client

> A TypeScript client for the Sui blockchain with support for both GraphQL and gRPC protocols, featuring intelligent routing and automatic fallback mechanisms.

[![npm version](https://img.shields.io/npm/v/sui-multi-client.svg)](https://www.npmjs.com/package/sui-multi-client)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org/)

## Overview

`sui-multi-client` extends the official [`@mysten/sui`](https://github.com/MystenLabs/sui/tree/main/sdk/typescript) client to provide dual-protocol support. It intelligently routes requests between GraphQL and gRPC transports based on your configuration and automatically falls back when one transport fails.

### Key Features

- 🔄 **Dual Protocol Support**: Use both GraphQL and gRPC in a single client
- 🎯 **Intelligent Routing**: Configure transport preferences per method
- 🔁 **Automatic Fallback**: Seamless failover between transports
- ✅ **Full Compatibility**: Extends `SuiClient` - all existing methods work
- 🛡️ **Type Safe**: Full TypeScript support with exported types
- ⚡ **Performance Optimized**: Choose the best transport for each use case

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   SuiMultiClient                        │
│              (extends SuiClient)                        │
└───────────────┬─────────────────────────────────────────┘
                │
        ┌───────┴───────┐
        │               │
   ┌────▼────┐    ┌────▼────┐
   │ GraphQL │    │  gRPC   │
   │Transport│    │Transport│
   └────┬────┘    └────┬────┘
        │              │
        └──────┬───────┘
               │
      ┌────────▼────────┐
      │  Sui Network    │
      └─────────────────┘
```

## Installation

```bash
npm install sui-multi-client
# or
yarn add sui-multi-client
# or
pnpm add sui-multi-client
```

### Requirements

- **Node.js**: >= 18.0.0
- **TypeScript**: >= 5.0 (recommended for TypeScript projects)

## Quick Start

```typescript
import { SuiMultiClient } from "sui-multi-client";

// Create a client with default settings (mainnet, gRPC-first for most methods)
const client = new SuiMultiClient({ network: "mainnet" });

// Get balance
const balance = await client.getBalance({
  owner: "0x123...",
});

console.log(`Balance: ${Number(balance.totalBalance) / 1e9} SUI`);

// Fetch object
const object = await client.getObject({
  id: "0x6",
});

if (object.data) {
  console.log(`Type: ${object.data.type}`);
}
```

## Configuration

### Basic Configuration

```typescript
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "testnet", // "mainnet" | "testnet" | "devnet" | "localnet"
});
```

### Custom Endpoints

```typescript
const client = new SuiMultiClient({
  network: "mainnet",
  graphqlEndpoint: "https://custom-graphql.example.com/graphql",
  grpcEndpoint: "https://custom-grpc.example.com:443",
});
```

> **Note**: If you provide only one custom endpoint, the client will disable fallback to prevent cross-network issues.

### Transport Preferences

Configure which transport to use for specific methods:

```typescript
import { SuiMultiClient, TransportPriority } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "mainnet",
  methodPreferences: {
    getBalance: TransportPriority.GRPC_FIRST, // Simple reads → gRPC
    getObject: TransportPriority.GRAPHQL_FIRST, // Complex queries → GraphQL
    queryTransactionBlocks: TransportPriority.GRAPHQL_FIRST,
  },
});
```

#### Transport Priority Options

| Priority        | Behavior                                       |
| --------------- | ---------------------------------------------- |
| `GRPC_FIRST`    | Try gRPC first, fallback to GraphQL on failure |
| `GRAPHQL_FIRST` | Try GraphQL first, fallback to gRPC on failure |
| `GRPC_ONLY`     | Use only gRPC, throw error if unavailable      |
| `GRAPHQL_ONLY`  | Use only GraphQL, throw error if unavailable   |

#### Default Method Preferences

The following table shows the default transport preferences for each method:

| Method                      | Default Priority | Reasoning                                     |
| --------------------------- | ---------------- | --------------------------------------------- |
| `getBalance`                | `GRPC_FIRST`     | Simple read operation, gRPC is faster         |
| `getAllBalances`            | `GRPC_FIRST`     | Simple read operation, gRPC is faster         |
| `getReferenceGasPrice`      | `GRPC_FIRST`     | Simple read operation, gRPC is faster         |
| `getCoinMetadata`           | `GRPC_FIRST`     | Simple read operation, gRPC is faster         |
| `getObject`                 | `GRPC_FIRST`     | Fast object retrieval, supports `showContent` |
| `multiGetObjects`           | `GRPC_FIRST`     | Batch operation optimized for gRPC            |
| `getOwnedObjects`           | `GRAPHQL_FIRST`  | Better pagination support in GraphQL          |
| `getCoins`                  | `GRAPHQL_FIRST`  | Better pagination support in GraphQL          |
| `getDynamicFields`          | `GRAPHQL_FIRST`  | Pagination and complex queries                |
| `getDynamicFieldObject`     | `GRPC_FIRST`     | Simple lookup operation                       |
| `getTransactionBlock`       | `GRAPHQL_FIRST`  | Rich data retrieval (effects, events, etc.)   |
| `multiGetTransactionBlocks` | `GRAPHQL_FIRST`  | Complex batch queries                         |
| `queryTransactionBlocks`    | `GRAPHQL_FIRST`  | Complex filtering and querying                |
| `queryEvents`               | `GRAPHQL_FIRST`  | Complex filtering and querying                |
| `getCheckpoint`             | `GRPC_FIRST`     | Simple read operation, gRPC is faster         |
| `executeTransactionBlock`   | `GRPC_ONLY`      | Write operations prefer gRPC                  |

## API Reference

### Core Methods

All methods from `SuiClient` are available. The following methods are overridden to support dual-transport:

#### `getBalance(input: GetBalanceParams): Promise<CoinBalance>`

Get the balance for a specific coin type owned by an address.

```typescript
const balance = await client.getBalance({
  owner: "0x123...",
  coinType: "0x2::sui::SUI", // Optional, defaults to SUI
  signal: abortSignal, // Optional AbortSignal
});

console.log(balance.totalBalance); // "74035400000" (in MIST)
console.log(balance.coinObjectCount); // 3
console.log(balance.coinType); // "0x2::sui::SUI"
```

#### `getAllBalances(input: GetAllBalancesParams): Promise<CoinBalance[]>`

Get all coin balances for an address (all coin types).

```typescript
const balances = await client.getAllBalances({
  owner: "0x123...",
  signal: abortSignal, // Optional AbortSignal
});

balances.forEach((balance) => {
  console.log(`Coin Type: ${balance.coinType}`);
  console.log(`Balance: ${balance.totalBalance} MIST`);
  console.log(`Coin Count: ${balance.coinObjectCount}`);
});
```

#### `getCoins(input: GetCoinsParams): Promise<PaginatedCoins>`

Get all Coin objects owned by an address with pagination.

```typescript
// Basic usage
const result = await client.getCoins({
  owner: "0x123...",
  coinType: "0x2::sui::SUI", // Optional, filters by coin type
  limit: 10,
});

console.log(`Found ${result.data.length} coins`);
console.log(`Has more: ${result.hasNextPage}`);

// Access coin data
result.data.forEach((coin) => {
  console.log(`Coin ID: ${coin.coinObjectId}`);
  console.log(`Balance: ${coin.balance} MIST`);
  console.log(`Coin Type: ${coin.coinType}`);
});

// Pagination
if (result.hasNextPage && result.nextCursor) {
  const nextPage = await client.getCoins({
    owner: "0x123...",
    cursor: result.nextCursor,
    limit: 10,
  });
}
```

#### `getObject(input: GetObjectParams): Promise<SuiObjectResponse>`

Fetch an object by its ID.

```typescript
const response = await client.getObject({
  id: "0x6",
  options: {
    showType: true,
    showContent: true,
    showOwner: true,
    showPreviousTransaction: true,
    showDisplay: true,
    showBcs: true,
    showStorageRebate: true,
  },
});

if (response.data) {
  console.log(response.data.objectId);
  console.log(response.data.type);

  if (response.data.content && "fields" in response.data.content) {
    console.log(response.data.content.fields);
  }
}
```

#### `multiGetObjects(input: MultiGetObjectsParams): Promise<SuiObjectResponse[]>`

Batch fetch multiple objects by their IDs.

```typescript
const responses = await client.multiGetObjects({
  ids: ["0x5", "0x6", "0x7"],
  options: { showType: true },
});

responses.forEach((response, index) => {
  if (response.data) {
    console.log(`[${index}] ${response.data.type}`);
  }
});
```

#### `getOwnedObjects(input: GetOwnedObjectsParams): Promise<PaginatedObjectsResponse>`

Get all objects owned by an address with pagination.

```typescript
// Basic usage
const result = await client.getOwnedObjects({
  owner: "0x123...",
  options: { showType: true },
  limit: 10,
});

console.log(`Found ${result.data.length} objects`);
console.log(`Has more: ${result.hasNextPage}`);

// Pagination
if (result.hasNextPage && result.nextCursor) {
  const nextPage = await client.getOwnedObjects({
    owner: "0x123...",
    cursor: result.nextCursor,
    limit: 10,
  });
}

// Filter by type
const coins = await client.getOwnedObjects({
  owner: "0x123...",
  filter: { StructType: "0x2::coin::Coin<0x2::sui::SUI>" },
  options: { showContent: true },
});
```

#### `getDynamicFields(input: GetDynamicFieldsParams): Promise<DynamicFieldPage>`

List dynamic fields of an object.

```typescript
const fields = await client.getDynamicFields({
  parentId: "0x5...",
  cursor: undefined, // Optional pagination cursor
  limit: 10, // Optional limit
});

fields.data.forEach((field) => {
  console.log(`${field.name.type}: ${field.name.value}`);
  console.log(`Object type: ${field.objectType}`);
});
```

#### `getDynamicFieldObject(input: GetDynamicFieldObjectParams): Promise<SuiObjectResponse>`

Get a specific dynamic field object by parent ID and field name.

```typescript
const field = await client.getDynamicFieldObject({
  parentId: "0x5...",
  name: {
    type: "u64",
    value: "2",
  },
});

if (field.data) {
  console.log(field.data.objectId);
}
```

#### `getTransactionBlock(input: GetTransactionBlockParams): Promise<SuiTransactionBlockResponse>`

Fetch a transaction block by digest.

```typescript
const tx = await client.getTransactionBlock({
  digest: "2nxAqGx...",
  options: {
    showEffects: true,
    showEvents: true,
    showInput: true,
    showBalanceChanges: true,
    showObjectChanges: true,
  },
});

if (tx) {
  console.log(`Digest: ${tx.digest}`);
  console.log(`Status: ${tx.effects?.status?.status}`);
  console.log(`Gas used: ${tx.effects?.gasUsed.total}`);
}
```

#### `multiGetTransactionBlocks(input: MultiGetTransactionBlocksParams): Promise<SuiTransactionBlockResponse[]>`

Batch fetch multiple transaction blocks.

```typescript
const txs = await client.multiGetTransactionBlocks({
  digests: ["2nxAqGx...", "3mBzRy..."],
  options: { showEffects: true },
});

txs.forEach((tx) => {
  console.log(`${tx.digest}: ${tx.effects?.status?.status}`);
});
```

#### `queryTransactionBlocks(input: QueryTransactionBlocksParams): Promise<PaginatedTransactionResponse>`

Query transaction blocks with filters.

```typescript
const result = await client.queryTransactionBlocks({
  filter: {
    FromAddress: "0x123...",
    // Or: ToAddress, InputObject, ChangedObject, TransactionKind, etc.
  },
  options: { showEffects: true },
  cursor: undefined,
  limit: 10,
  order: "ascending", // or "descending"
});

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

#### `getCheckpoint(input: GetCheckpointParams): Promise<Checkpoint>`

Get checkpoint information by sequence number or digest.

```typescript
// Get checkpoint by sequence number
const checkpoint = await client.getCheckpoint({
  id: "12345", // Sequence number as string
});

console.log(`Sequence Number: ${checkpoint.sequenceNumber}`);
console.log(`Epoch: ${checkpoint.epoch}`);
console.log(`Digest: ${checkpoint.digest}`);
console.log(`Timestamp: ${checkpoint.timestampMs}`);
console.log(`Network Total Transactions: ${checkpoint.networkTotalTransactions}`);

// Get checkpoint by digest
const checkpointByDigest = await client.getCheckpoint({
  id: "0x123...", // Digest
});
```

#### `getCoinMetadata(input: GetCoinMetadataParams): Promise<CoinMetadata | null>`

Fetches CoinMetadata for a given coin type.

```typescript
const metadata = await client.getCoinMetadata({
  coinType: "0x2::sui::SUI",
});

if (metadata) {
  console.log(`Name: ${metadata.name}`);
  console.log(`Symbol: ${metadata.symbol}`);
  console.log(`Decimals: ${metadata.decimals}`);
  console.log(`Description: ${metadata.description}`);
}
```

#### `getReferenceGasPrice(input?: GetReferenceGasPriceParams): Promise<bigint>`

Gets the reference gas price for the network.

```typescript
const gasPrice = await client.getReferenceGasPrice();
console.log(`Gas price: ${gasPrice.toString()} MIST`);
console.log(`Gas price: ${Number(gasPrice) / 1e9} SUI`);
```

#### `queryEvents(input: QueryEventsParams): Promise<PaginatedEvents>`

Query events with various filters. Supports both GraphQL and gRPC transports with automatic fallback.

```typescript
// Query events by transaction digest
const result = await client.queryEvents({
  query: {
    Transaction: "2VY3NYLq5FmLftw5HRRHpUvXJG6j5V29NbqYDEUFjXdP",
  },
  limit: 50,
});

console.log(`Found ${result.data.length} events`);
result.data.forEach((event) => {
  console.log(`Event ID: ${event.id.txDigest}:${event.id.eventSeq}`);
  console.log(`Type: ${event.type}`);
  console.log(`Sender: ${event.sender}`);
  console.log(`Timestamp: ${event.timestampMs}`);
  if (event.parsedJson) {
    console.log(`Data: ${JSON.stringify(event.parsedJson)}`);
  }
});

// Query events by event type
const eventsByType = await client.queryEvents({
  query: {
    MoveEventType: "0x2::coin::CoinMetadata",
  },
  limit: 20,
});

// Query events by sender
const eventsBySender = await client.queryEvents({
  query: {
    Sender: "0x123...",
  },
  limit: 50,
});

// Query events by package
const eventsByPackage = await client.queryEvents({
  query: {
    Package: "0x2",
  },
  limit: 50,
});

// Pagination
if (result.hasNextPage && result.nextCursor) {
  const nextPage = await client.queryEvents({
    query: {
      Transaction: "2VY3NYLq5FmLftw5HRRHpUvXJG6j5V29NbqYDEUFjXdP",
    },
    cursor: result.nextCursor,
    limit: 50,
  });
}
```

**Supported Filters:**

- `Transaction`: Filter by transaction digest
- `Sender`: Filter by sender address
- `MoveEventType` / `EventType`: Filter by event type (e.g., `"0x2::coin::CoinMetadata"`)
- `Package` / `MoveEventPackage`: Filter by package ID
- `Module` / `MoveEventModule`: Filter by module name

**Transport Behavior:**

- **GraphQL**: Full support for all filters. For transaction digest filter, fetches transaction directly and extracts events (GraphQL Beta schema limitation).
- **gRPC**: Supports transaction digest filter by fetching transaction and extracting events. Other filters fallback to GraphQL.

**Note**: GraphQL Beta schema doesn't provide `contents.json` for events, so `parsedJson` will be `null` when using GraphQL transport. gRPC transport provides full `parsedJson` data.

#### `executeTransactionBlock(input: ExecuteTransactionBlockParams): Promise<SuiTransactionBlockResponse>`

Execute a signed transaction block.

```typescript
const response = await client.executeTransactionBlock({
  transactionBlock: serializedTxBytes, // Uint8Array or base64 string
  signature: signature, // string or string[]
  options: {
    showEffects: true,
    showEvents: true,
  },
  requestType: "WaitForEffectsCert", // Optional
});

console.log(`Executed: ${response.digest}`);
console.log(`Status: ${response.effects?.status?.status}`);
```

### Utility Methods

#### `checkTransports(): Promise<{ graphql: boolean; grpc: boolean }>`

Check the availability of both transports.

```typescript
const status = await client.checkTransports();

if (status.graphql && status.grpc) {
  console.log("Both transports available");
} else if (status.graphql) {
  console.log("Only GraphQL available");
} else if (status.grpc) {
  console.log("Only gRPC available");
} else {
  console.log("No transports available");
}
```

#### `getEndpoints(): { graphql: string | null; grpc: string | null }`

Get the configured endpoint URLs.

```typescript
const endpoints = client.getEndpoints();

console.log(`GraphQL: ${endpoints.graphql}`);
console.log(`gRPC: ${endpoints.grpc}`);
```

### Inherited Methods

Since `SuiMultiClient` extends `SuiClient`, all methods from the base class are available. The following methods are **overridden** in `SuiMultiClient` to support dual-transport routing:

**Overridden Methods (with dual-transport support):**

- `getBalance(params)` - ✅ Documented above
- `getAllBalances(params)` - ✅ Documented above
- `getCoins(params)` - ✅ Documented above
- `getCoinMetadata(params)` - ✅ Documented above
- `getReferenceGasPrice(params)` - ✅ Documented above
- `getObject(params)` - ✅ Documented above
- `multiGetObjects(params)` - ✅ Documented above
- `getOwnedObjects(params)` - ✅ Documented above
- `getDynamicFields(params)` - ✅ Documented above
- `getDynamicFieldObject(params)` - ✅ Documented above
- `getTransactionBlock(params)` - ✅ Documented above
- `multiGetTransactionBlocks(params)` - ✅ Documented above
- `queryTransactionBlocks(params)` - ✅ Documented above
- `queryEvents(params)` - ✅ Documented above
- `executeTransactionBlock(params)` - ✅ Documented above
- `getCheckpoint(params)` - ✅ Documented above

**Other Inherited Methods (use parent SuiClient's GraphQL transport):**

- `getAllCoins(params)` - Get all coins owned by an address (with pagination)
- `getTotalSupply(params)` - Get total supply of a coin
- `getCheckpoints(params)` - List checkpoints with pagination
- `getLatestCheckpointSequenceNumber()` - Get the latest checkpoint sequence number
- `getCurrentEpoch()` - Get current epoch info
- `getEpochs(params)` - List epochs
- `getProtocolConfig(params)` - Get protocol configuration
- `resolveNameServiceAddress(params)` - Resolve Sui Name Service
- `signAndExecuteTransaction(params)` - Sign and execute transaction
- And many more...

> **Note**: Inherited methods that are not overridden use the parent `SuiClient`'s GraphQL transport by default.

## Type Exports

The library exports all types you need:

```typescript
import type {
  // Client configuration
  ClientConfig,
  Network,
  TransportPriority,
  MethodPreferences,

  // SDK types (re-exported)
  CoinBalance,
  PaginatedCoins,
  CoinMetadata,
  Checkpoint,
  SuiObjectResponse,
  SuiObjectDataOptions,
  GetBalanceParams,
  GetAllBalancesParams,
  GetCoinsParams,
  GetCoinMetadataParams,
  GetCheckpointParams,
  QueryEventsParams,
  PaginatedEvents,
  GetObjectParams,
  MultiGetObjectsParams,
  GetOwnedObjectsParams,
  PaginatedObjectsResponse,
  GetDynamicFieldsParams,
  DynamicFieldPage,
  GetDynamicFieldObjectParams,
  GetTransactionBlockParams,
  MultiGetTransactionBlocksParams,
  QueryTransactionBlocksParams,
  SuiTransactionBlockResponse,
  PaginatedTransactionResponse,
  ExecuteTransactionBlockParams,
  GetReferenceGasPriceParams,
  // ... and all other SuiClient types
} from "sui-multi-client";
```

## Examples

### Example 1: Basic Usage

```typescript
import { SuiMultiClient } from "sui-multi-client";

async function main() {
  const client = new SuiMultiClient({ network: "testnet" });

  const balance = await client.getBalance({
    owner: "0x0000000000000000000000000000000000000000000000000000000000000002",
  });

  console.log(`Balance: ${Number(balance.totalBalance) / 1e9} SUI`);
}

main().catch(console.error);
```

### Example 2: Custom Transport Preferences

```typescript
import { SuiMultiClient, TransportPriority } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "mainnet",
  methodPreferences: {
    getBalance: TransportPriority.GRPC_FIRST, // Fast reads
    getObject: TransportPriority.GRAPHQL_FIRST, // Rich data
    queryTransactionBlocks: TransportPriority.GRAPHQL_FIRST, // Complex queries
  },
});

// These calls will use the preferred transports
const balance = await client.getBalance({ owner: "0x..." });
const object = await client.getObject({ id: "0x6" });
```

### Example 3: Transport Health Check

```typescript
import { SuiMultiClient } from "sui-multi-client";

async function checkHealth() {
  const client = new SuiMultiClient({ network: "mainnet" });

  const status = await client.checkTransports();
  const endpoints = client.getEndpoints();

  console.log("Transport Status:");
  console.log(`  GraphQL: ${status.graphql ? "✓" : "✗"} (${endpoints.graphql})`);
  console.log(`  gRPC: ${status.grpc ? "✓" : "✗"} (${endpoints.grpc})`);
}

checkHealth();
```

### Example 4: Querying Events

```typescript
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({ network: "devnet" });

// Query events by transaction digest
const events = await client.queryEvents({
  query: {
    Transaction: "2VY3NYLq5FmLftw5HRRHpUvXJG6j8V29NbqYDEUFjXdY",
  },
  limit: 50,
});

console.log(`Found ${events.data.length} events`);
events.data.forEach((event) => {
  console.log(`Event: ${event.id.txDigest}:${event.id.eventSeq}`);
  console.log(`Type: ${event.type}`);
  console.log(`Sender: ${event.sender}`);
});

// Query events by type
const eventsByType = await client.queryEvents({
  query: {
    MoveEventType: "0x2::coin::CoinMetadata",
  },
  limit: 20,
});

// Query events by sender with pagination
let cursor = null;
do {
  const result = await client.queryEvents({
    query: {
      Sender: "0x123...",
    },
    cursor,
    limit: 50,
  });

  console.log(`Page: ${result.data.length} events`);
  cursor = result.nextCursor;
} while (cursor);
```

### Example 5: Error Handling with Fallback

```typescript
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "mainnet",
  methodPreferences: {
    getBalance: TransportPriority.GRPC_FIRST, // Will fallback to GraphQL if gRPC fails
  },
});

try {
  const balance = await client.getBalance({ owner: "0x..." });
  console.log(`Balance: ${balance.totalBalance}`);
} catch (error) {
  // This error occurs only if BOTH transports fail
  console.error("Failed to get balance:", error);
}
```

See the [`examples/`](./examples/) directory for more complete examples:

- [`get-balance.ts`](./examples/get-balance.ts) - Balance and coin operations (`getBalance`, `getAllBalances`, `getCoins`, `getCoinMetadata`, `getReferenceGasPrice`)
- [`get-object.ts`](./examples/get-object.ts) - Object retrieval examples
- [`get-transactions.ts`](./examples/get-transactions.ts) - Transaction querying
- [`query-events.ts`](./examples/query-events.ts) - Event querying with filters (`queryEvents`)
- [`get-dynamic-fields.ts`](./examples/get-dynamic-fields.ts) - Dynamic fields
- [`get-checkpoint.ts`](./examples/get-checkpoint.ts) - Checkpoint operations
- [`execute-transaction.ts`](./examples/execute-transaction.ts) - Transaction execution

## How It Works

1. **Request Routing**: When you call a method, the client checks your `methodPreferences` configuration.
2. **Transport Selection**: Based on the preference (e.g., `GRPC_FIRST`), it attempts to use the preferred transport.
3. **Automatic Fallback**: If the preferred transport fails, it automatically falls back to the alternative (unless `ONLY` mode is set).
4. **Result Normalization**: Results from both transports are normalized to match `SuiClient`'s return types.
5. **Inheritance**: Methods not overridden pass through to the parent `SuiClient` implementation.

## Contributing

Contributions are welcome! Here's how you can help:

1. **Report Issues**: Found a bug or have a feature request? Open an issue.
2. **Submit PRs**: Improvements and bug fixes are always appreciated.
3. **Improve Documentation**: Help make the docs better for everyone.

## License

MIT License - see the [LICENSE](./LICENSE) file for details.

---

**Built with** ❤️ **for the Sui ecosystem**

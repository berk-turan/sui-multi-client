# sui-multi-client

A [`@mysten/sui`](https://sdk.mystenlabs.com/typescript) v3 client that sends each call over gRPC
or GraphQL and falls back to the other transport when the first one fails.

[![npm version](https://img.shields.io/npm/v/sui-multi-client.svg)](https://www.npmjs.com/package/sui-multi-client)
[![npm downloads](https://img.shields.io/npm/dm/sui-multi-client.svg)](https://www.npmjs.com/package/sui-multi-client)
[![CI](https://github.com/berk-turan/sui-multi-client/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/berk-turan/sui-multi-client/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org/)

`SuiMultiClient` is a regular SDK client: it implements the v3 Core API, so it works anywhere a
`SuiGrpcClient` or `SuiGraphQLClient` does, including `Transaction.build`, dapp-kit and SDK
extensions registered with `$extend`. Underneath it holds one `SuiGrpcClient` and one
`SuiGraphQLClient` and routes each call between them.

Use it when you want:

- **Availability**: a fullnode outage, rate limit or network error moves the call to the other
  transport instead of failing.
- **History**: public fullnodes prune old transactions and checkpoints; GraphQL still serves them.
  A "not found" from gRPC is retried on GraphQL.
- **One client per method**: send some methods to the transport that suits them best.

## Install

```bash
npm install sui-multi-client @mysten/sui
```

```bash
pnpm add sui-multi-client @mysten/sui
```

```bash
yarn add sui-multi-client @mysten/sui
```

Already on `@mysten/sui` v3? Add only this package, and it uses the SDK you have:

```bash
npm install sui-multi-client
```

`@mysten/sui` `^3.0.0` is a peer dependency. The package is ESM-only and needs Node.js 22 or later
(or a modern browser), like `@mysten/sui` v3.

## Quick start

```ts
import { SuiMultiClient } from "sui-multi-client";

const client = new SuiMultiClient({ network: "testnet" });

const { balance } = await client.getBalance({ owner: "0x…" });
const tx = await client.getTransaction({ digest: "…", include: { effects: true } });
```

For `mainnet`, `testnet`, `devnet` and `localnet`, the client uses the public Mysten Labs endpoints
by default. Pass your own endpoints, or ready clients, for anything else:

```ts
import { SuiGraphQLClient } from "@mysten/sui/graphql";

const client = new SuiMultiClient({
  network: "mainnet",
  grpc: { baseUrl: "https://my-fullnode.example.com" },
  graphql: new SuiGraphQLClient({
    network: "mainnet",
    url: "https://my-indexer.example.com/graphql",
    headers: { authorization: "Bearer …" },
  }),
});
```

A ready client must be for the same `network`; the constructor throws otherwise. To confirm both
endpoints serve the same chain, call `await client.checkTransports()`. It compares their chain
identifiers and throws if they differ.

### With transactions and signers

```ts
import { Transaction } from "@mysten/sui/transactions";

const tx = new Transaction();
tx.transferObjects([tx.splitCoins(tx.gas, [1_000])], recipient);

const result = await client.signAndExecuteTransaction({ transaction: tx, signer: keypair });
await client.waitForTransaction({ result });
```

Building, gas selection, execution and waiting all go through the routed Core API, so each step
falls back on its own.

### With dapp-kit

```ts
import { createDAppKit } from "@mysten/dapp-kit-core";
import { SuiMultiClient } from "sui-multi-client";

export const dAppKit = createDAppKit({
  networks: ["mainnet", "testnet"],
  createClient: (network) => new SuiMultiClient({ network }),
});
```

## Transport preferences

| Preference       | Behavior                                                          |
| ---------------- | ----------------------------------------------------------------- |
| `grpc-first`     | Try gRPC; on a fallback-eligible error, try GraphQL. **Default.** |
| `graphql-first`  | Try GraphQL; on a fallback-eligible error, try gRPC.              |
| `grpc-only`      | gRPC only. Errors are those of `SuiGrpcClient`.                   |
| `graphql-only`   | GraphQL only. Errors are those of `SuiGraphQLClient`.             |

Set one for every method with `preference`, and override single methods with `methods`:

```ts
const client = new SuiMultiClient({
  network: "mainnet",
  preference: "grpc-first",
  methods: {
    listTransactions: "graphql-first",
    listEvents: "graphql-first",
    executeTransaction: "grpc-only",
    streams: "grpc-only",
  },
});

client.transportOrder("listEvents"); // ["graphql", "grpc"]
```

The keys of `methods` are the Core API method names (`getObjects`, `listCoins`, `getTransaction`,
`executeTransaction`, `simulateTransaction`, `listEvents`, `resolveTransactionPlugin`, …) plus
`streams`. Methods the SDK builds on top of those, such as `getObject`, `getDynamicField` and
`waitForTransaction`, follow the preference of the method they call. The constructor throws on an
unknown preference or method name; `TRANSPORT_PREFERENCES` and `ROUTED_METHODS` list the valid ones.

## When a call falls back

The default policy, exported as `isFallbackError`, falls back when the failure is about the
**endpoint**, not the **request**:

| Falls back                                                                                         | Does not fall back                                     |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| gRPC `UNAVAILABLE`, `DEADLINE_EXCEEDED`, `RESOURCE_EXHAUSTED`, `INTERNAL`, `UNKNOWN`, `UNIMPLEMENTED`, `CANCELLED`, `UNAUTHENTICATED`, `PERMISSION_DENIED` | gRPC `INVALID_ARGUMENT`, `FAILED_PRECONDITION`, …       |
| gRPC `OUT_OF_RANGE`: pruned history                                                                | Failed simulations, Move aborts                        |
| GraphQL errors the SDK marks retryable (`Unavailable`, `RateLimited`, `ServerError`)               | GraphQL validation and other non-retryable errors     |
| `fetch` failures before any response                                                               | Any error once the call's `signal` is aborted          |
| `AttemptTimeoutError`: the attempt ran longer than `attemptTimeout`                                |                                                        |
| `TransactionError` with reason `notFound`, while `fallbackOnNotFound` is on                        |                                                        |

SDK errors that wrap a transport failure, such as the `SimulationError` the gRPC transaction
resolver throws when the fullnode cannot be reached, are judged by the error in their `cause`.
When the error is not eligible, it is rethrown as it is. When every allowed transport fails with
an eligible error, the client throws `AllTransportsFailedError`, whose `failures` lists each
attempt and whose `cause` is the last error. Two exceptions keep the SDK's own error: `*-only`
preferences, and a transaction that every transport answered "not found" for, which throws the
SDK's `TransactionError`.

```ts
import { AllTransportsFailedError } from "sui-multi-client";

try {
  await client.getReferenceGasPrice();
} catch (error) {
  if (error instanceof AllTransportsFailedError) {
    for (const { transport, error: cause } of error.failures) console.warn(transport, cause);
  }
  throw error;
}
```

### `fallbackOnNotFound`

On by default. A pruned fullnode answers "not found" for old transactions, and a lagging indexer
answers "not found" for very new ones, so the other transport is asked too. That costs one extra
request whenever the transaction really does not exist, including on every poll of
`waitForTransaction` until the transaction lands. Turn it off with `fallbackOnNotFound: false`.

### Your own policy

```ts
import { isFallbackError } from "sui-multi-client";

const client = new SuiMultiClient({
  network: "mainnet",
  shouldFallback: (error, context) =>
    context.method !== "executeTransaction" && isFallbackError(error, context),
  onFallback: ({ method, from, to, error }) => metrics.increment("sui.fallback", { method, from, to }),
});
```

`context` holds `method`, the failed `transport` and `fallbackOnNotFound`. `onFallback` runs before
each fallback and may be async; whatever it throws or rejects with is ignored.

## Timeouts

The SDK sets no timeout of its own, so an endpoint that accepts connections but never answers
would hold a call forever, and it would never fall back. `attemptTimeout` (30 seconds by default)
caps each attempt: when it elapses, the attempt's request is aborted and the call moves on with an
`AttemptTimeoutError`, as for any other transport failure.

```ts
const client = new SuiMultiClient({ network: "mainnet", attemptTimeout: 10_000 });
```

The timeout is per attempt, so a call that falls back can take up to twice as long. Your own
`signal` still aborts the whole call at any time, without falling back. Transaction resolution in
`Transaction.build` is never timed out: an abandoned resolver could still change the transaction
while the other transport resolves it. `attemptTimeout: false` turns timeouts off.

## Unhealthy transports

Without help, every call to a transport that is down pays for its failure, or for its whole
timeout, before falling back. The circuit breaker avoids that: after `failureThreshold` failures in
a row (3 by default), a transport is **unhealthy**, and `*-first` methods try it last for
`cooldown` milliseconds (30 000 by default). After the cooldown it is tried first again: a success
makes it healthy, a failure restarts the cooldown.

```ts
const client = new SuiMultiClient({
  network: "mainnet",
  circuitBreaker: { failureThreshold: 5, cooldown: 60_000 },
  onHealthChange: ({ transport, healthy }) => console.warn(`${transport} is ${healthy ? "back" : "down"}`),
});

client.health();
// { grpc: { healthy: false, consecutiveFailures: 5, retryAt: 1767000000000 },
//   graphql: { healthy: true, consecutiveFailures: 0, retryAt: null } }
```

Only failures that make a call fall back count; "not found" answers and errors about the request
do not. `*-only` preferences and pinned page cursors keep their transport whatever its health, and
an unhealthy transport is still tried when the other one fails too. `circuitBreaker: false` keeps
the order fixed; `health()` still counts failures.

## Pagination

gRPC and GraphQL cursors are not interchangeable: a cursor from one is rejected by the other. So
every cursor this client returns (`cursor` on object and coin lists, `startCursor` and `endCursor`
on transaction, event and checkpoint queries) carries the transport that produced it, as in
`grpc:…` or `graphql:…`. Treat cursors as opaque and pass them back unchanged.

A request with a prefixed cursor goes only to that transport, so a page sequence never switches
transport halfway. If that transport fails, the call fails instead of falling back; start the
sequence again without a cursor to let the client pick a transport. A request that mixes cursors
from both transports (`after` from one, `before` from the other) throws `MixedCursorError`.
Unprefixed cursors are passed through to the preferred transport as they are.

## Transactions

- **Execution** falls back like any other call. Sending the same signed bytes again is safe: a
  transaction has one digest and the network executes it at most once, so a resend, over either
  transport, returns the same digest and effects instead of executing twice. Use
  `executeTransaction: "grpc-only"` if you would rather handle every failure yourself.
- **Resolution** (`resolveTransactionPlugin`: gas, object versions, input types) falls back only
  until the resolver has passed control to the next build step. An error after that comes from a
  later step and is rethrown as it is.
- **Simulation** errors about the transaction itself do not fall back; the other transport would
  give the same answer.

## Streams

`streamCheckpoints`, `streamTransactions` and `streamEvents` run on the first transport of the
`streams` preference and do not fall back: the SDK reconnects and resumes them itself, and their
resume tokens belong to one transport.

## Using the inner clients

`client.grpc` and `client.graphql` are the `SuiGrpcClient` and `SuiGraphQLClient` underneath, for
features outside the Core API, such as custom GraphQL queries or gRPC services:

```ts
const { data } = await client.graphql.query({ query: myQuery, variables: { … } });
const response = await client.grpc.ledgerService.getServiceInfo({});
```

Calls made on them directly do not fall back.

## Known differences between the transports

The client does not hide them; they show up depending on which transport answers.

- **Indexer lag**: GraphQL reads from an indexer that can trail the fullnode by a few seconds, so
  a transaction just executed over gRPC may be "not found" on GraphQL for a moment.
- **Page sizes**: GraphQL rejects a `limit` above the server's cap; gRPC silently truncates.
- **Event type filters**: gRPC `listEvents` rejects short addresses in `eventType` (`0x3::…`) with
  `INVALID_ARGUMENT`, while GraphQL accepts them. Use full 64-hex-digit addresses.
- **Transport-specific fields**: `include` options and result fields that only one transport
  supports, such as gRPC's `protoJson`, are not part of this client's types.
- **GraphQL errors inside a successful response**: when the GraphQL service answers HTTP 200 with
  an `errors` list, such as a query that timed out on the server, the SDK throws a plain `Error`
  with only the server's message (or an `AggregateError` of them); the error code is not kept. The
  default policy cannot tell those from request errors, so it does not fall back on them. This
  only matters when GraphQL is tried first. To fall back on them anyway, match the message:

  ```ts
  shouldFallback: (error, context) =>
    isFallbackError(error, context) ||
    (context.transport === "graphql" && error instanceof Error && /timed out/i.test(error.message)),
  ```

## API

| Export                     | What it is                                                                 |
| -------------------------- | -------------------------------------------------------------------------- |
| `SuiMultiClient`           | The client. Same Core API methods as `SuiGrpcClient`, plus the below.      |
| `client.grpc`, `client.graphql` | The inner clients.                                                    |
| `client.transportOrder(method)` | The transports a method tries right now, in order.                    |
| `client.health()`          | Each transport's health: `healthy`, `consecutiveFailures`, `retryAt`.     |
| `client.checkTransports()` | Checks both transports serve the same chain; returns its identifier.      |
| `MultiCoreClient`          | The routing Core API client, `client.core`.                               |
| `isFallbackError`          | The default fallback policy.                                              |
| `AllTransportsFailedError` | Every allowed transport failed. `failures`, `method`, `cause`.            |
| `AttemptTimeoutError`      | An attempt ran longer than `attemptTimeout`. `method`, `transport`, `timeout`. |
| `MixedCursorError`         | One request carried cursors from both transports.                         |
| `GRPC_ENDPOINTS`, `GRAPHQL_ENDPOINTS` | The default endpoints per network.                             |
| `TRANSPORT_PREFERENCES`, `ROUTED_METHODS` | The valid `preference` values and `methods` keys.          |

### Options

| Option                | Type                                       | Default                       |
| --------------------- | ------------------------------------------ | ----------------------------- |
| `network`             | `SuiClientTypes.Network`                   | required                      |
| `grpc`                | `SuiGrpcClient \| { baseUrl }`             | public fullnode of `network`  |
| `graphql`             | `SuiGraphQLClient \| { url }`              | public GraphQL of `network`   |
| `preference`          | `TransportPreference`                      | `"grpc-first"`                |
| `methods`             | `Partial<Record<RoutedMethod, TransportPreference>>` | `{}`                |
| `fallbackOnNotFound`  | `boolean`                                  | `true`                        |
| `attemptTimeout`      | `number \| false` (milliseconds)           | `30_000`                      |
| `circuitBreaker`      | `{ failureThreshold?, cooldown? } \| false` | `{ failureThreshold: 3, cooldown: 30_000 }` |
| `onHealthChange`      | `(event: HealthChangeEvent) => unknown`    | none                          |
| `shouldFallback`      | `(error, context) => boolean`              | `isFallbackError`             |
| `onFallback`          | `(event: FallbackEvent) => unknown`        | none                          |
| `mvr`                 | `SuiClientTypes.MvrOptions`                | as in the SDK                 |
| `restrictedMoveCalls` | `readonly string[]`                        | as in the SDK                 |

`mvr` and `restrictedMoveCalls` also go to inner clients built from `{ baseUrl }` or `{ url }`;
ready clients keep their own.

## Development

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)

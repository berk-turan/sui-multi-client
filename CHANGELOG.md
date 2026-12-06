# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-12-06

Calls no longer hang on a transport that never answers, and stop paying for a transport that is
down.

### Added

- `attemptTimeout` (default 30 seconds): an attempt that runs longer is aborted and the call falls
  back with an `AttemptTimeoutError`. Before, a transport that never answered held the call
  forever, since the SDK sets no timeout. Transaction resolution is not timed out.
- A circuit breaker (`circuitBreaker`, default 3 failures and a 30-second cooldown): a transport
  that keeps failing is tried last until the cooldown passes, so calls stop paying for its
  failures. `onHealthChange` reports when a transport goes down and comes back, and
  `client.health()` reports each transport's state.

### Changed

- `transportOrder(method)` reflects transport health: a `*-first` method lists an unhealthy
  transport last.
- `MultiCoreClientOptions` is no longer exported. `MultiCoreClient` is still exported as the type
  of `client.core`; create a `SuiMultiClient` rather than constructing it.
- A test checks that `SuiMultiClient` keeps every method of `SuiGrpcClient` and that its Core API
  routes every method both transports implement, so a new SDK method cannot go unrouted.

## [0.1.1] - 2026-12-06

No code changes; this release brings the updated README to the npm package page.

### Changed

- README: npm downloads and CI badges, and install commands for pnpm and yarn.
- Releases are staged on npm through trusted publishing and go live after a maintainer approves
  them with 2FA.

## [0.1.0] - 2026-12-06

First release, built on the `@mysten/sui` v3 Core API.

### Added

- `SuiMultiClient`, a `@mysten/sui` v3 client that sends each call over gRPC or GraphQL and falls
  back to the other transport when the first fails. It works anywhere a client with the Core API
  is expected (`Transaction.build`, dapp-kit, SDK extensions).
- Per-method transport preferences: `grpc-first`, `graphql-first`, `grpc-only`, `graphql-only`.
- A default fallback policy (`isFallbackError`) that moves on transport failures and "not found"
  answers but never on errors about the request itself; replaceable with `shouldFallback`.
- `fallbackOnNotFound`, so history a pruned fullnode no longer keeps is read from GraphQL.
- Transport-prefixed page cursors that keep a page sequence on the transport that started it.
- `onFallback` for logging and metrics (sync or async; its errors are ignored),
  `AllTransportsFailedError` listing every failed attempt, and `checkTransports()` to confirm both
  transports serve the same chain.
- Runtime validation of `preference` and `methods`, with the valid values exported as
  `TRANSPORT_PREFERENCES` and `ROUTED_METHODS`.

[Unreleased]: https://github.com/berk-turan/sui-multi-client/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/berk-turan/sui-multi-client/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/berk-turan/sui-multi-client/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/berk-turan/sui-multi-client/releases/tag/v0.1.0

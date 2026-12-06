# Contributing to sui-multi-client

Thanks for helping. Please read the [Code of Conduct](./CODE_OF_CONDUCT.md) first.

## Reporting bugs and asking for features

Search the [issues](https://github.com/berk-turan/sui-multi-client/issues) first, then
open one with the [bug report](./.github/ISSUE_TEMPLATE/bug_report.md) or
[feature request](./.github/ISSUE_TEMPLATE/feature_request.md) template. For a bug, include the
`sui-multi-client` and `@mysten/sui` versions, the network, and the smallest code that shows it.
Report security issues privately, as [SECURITY.md](./SECURITY.md) describes.

## Development setup

You need Node.js 22 or later and Yarn 1.

```bash
git clone https://github.com/berk-turan/sui-multi-client.git
cd sui-multi-client
yarn install
```

| Command                 | What it does                                         |
| ----------------------- | ---------------------------------------------------- |
| `yarn lint`             | ESLint over the whole repository                     |
| `yarn typecheck`        | TypeScript, sources and tests                        |
| `yarn test`             | Unit tests (no network)                              |
| `yarn test:integration` | Tests against the public Sui testnet (needs network) |
| `yarn build`            | Compiles `src/` to `dist/`                           |

`yarn test:integration` also signs and executes small self-transfers when
`SUI_TESTNET_SECRET_KEY` holds a funded testnet key (`suiprivkey…`); without it those tests are
skipped. Use a throwaway key: fund it from the [testnet faucet](https://faucet.sui.io).

### Layout

```
src/
├── client.ts     SuiMultiClient: builds both inner clients, delegates to the core client
├── core.ts       MultiCoreClient: routing, fallback and cursor pinning for every Core API method
├── cursors.ts    Transport prefixes on page cursors
├── errors.ts     isFallbackError, AllTransportsFailedError, MixedCursorError
├── endpoints.ts  Default endpoints per network
├── types.ts      Public option and event types
└── client.test.ts
test/
└── testnet.integration.test.ts
```

## Pull requests

1. Branch from `main`.
2. Add or update tests: unit tests stub the inner clients' Core API methods with `vi.spyOn`; add an
   integration test when the behavior depends on what the real endpoints return.
3. Run `yarn lint && yarn typecheck && yarn test && yarn build`.
4. Update the README for behavior users can see, and add an entry under `[Unreleased]` in
   [CHANGELOG.md](./CHANGELOG.md).
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for messages, such as
   `fix(core): keep TransactionError when no transport has the transaction`.

## Code style

- TypeScript strict mode; no `any` outside the few marked places that reach SDK internals.
- Follow the SDK's own Core API types rather than redefining them.
- Every public export gets a doc comment saying what it does and when it throws.

# sui-graphql-grpc-adapter PR Review Standards

This document defines project-specific standards for code review. Greptile uses this to provide contextual, actionable feedback on pull requests.

## Project Overview

`sui-multi-client` is a TypeScript client for the Sui blockchain that extends `@mysten/sui` to support both GraphQL and gRPC transports with intelligent routing and automatic fallback.

**Key architecture concepts:**
- `SuiMultiClient` extends `SuiClient` for full backward compatibility
- Dual transport layer: `GraphQLTransport` and `GrpcTransport`
- Handlers: Each method has matching handlers in `src/transport/handlers/graphql/` and `src/transport/handlers/grpc/`
- Results from both transports must be normalized to match `SuiClient` return types

## Coding Standards

### TypeScript

- Use explicit types; avoid `any` (ESLint: `@typescript-eslint/no-explicit-any` is warn)
- Prefer `unknown` over `any` when type is uncertain
- Use `async/await` instead of promise chains
- Add JSDoc for all public APIs (parameters, return types, exceptions)
- Use type guards instead of type assertions where possible

### Data Structures

- Prefer `Array` over `Record`, `Set`, or `Map` when the goal can be achieved with an array
- Use arrays for collections, iteration, and when order matters

### Imports

- Do not add dynamic import unless strictly necessary
- Use static imports for all modules

### Code Style

- 2 spaces for indentation
- Single quotes for strings
- Trailing commas in multi-line objects and arrays
- Max line length: 100 characters
- Meaningful variable and function names

### Comments and Content

- No Turkish content in code, comments, or user-facing strings
- Keep all code-related text in English

## Architecture Rules

### Handler Consistency

When adding or modifying methods:

1. **GraphQL handlers** (`src/transport/handlers/graphql/`): Use `SuiGraphQLClient`, define queries in `src/transport/graphql/queries/`
2. **gRPC handlers** (`src/transport/handlers/grpc/`): Use gRPC stubs, match GraphQL handler's return shape
3. Both handlers must normalize output to `@mysten/sui/client` types
4. Update `DEFAULT_METHOD_PREFERENCES` in `src/types/transport.ts` for new methods

### Transport Fallback

- Handlers should return `null` or throw on transport failure so fallback can occur
- Do not swallow errors silently; let the `Transport` layer handle fallback logic
- `GRPC_ONLY` and `GRAPHQL_ONLY` modes must throw when preferred transport fails

### SuiClient Compatibility

- Overridden methods must match `SuiClient` method signatures exactly
- Return types must be compatible with `@mysten/sui/client` types
- Support `AbortSignal` (signal parameter) where the base client does

## GraphQL-Specific

- Define queries in `src/transport/graphql/queries/` with descriptive names
- Use cursor-based pagination for list endpoints (Relay-style when applicable)
- Handle `result.errors` and null/undefined from GraphQL responses
- GraphQL Beta schema limitations: `contents.json` may be null for events

## Error Handling

- Handle errors explicitly; do not use bare `catch` blocks
- Use specific exception types where possible
- Ensure errors propagate for fallback logic; do not catch and return default silently in handlers
- Log errors in utility functions; let handlers decide error policy

## Testing Expectations

- Add tests for new features and bug fixes
- Tests should be deterministic and independent
- Use descriptive test names
- Cover edge cases (empty arrays, null, network failures)

## Review Feedback Style

When providing feedback, follow these principles (from code-review-excellence):

- **Prioritize**: Use 🔴 blocking, 🟡 important, 🟢 nit, 💡 suggestion labels
- **Be specific**: "Consider using type guard here" not "fix types"
- **Be constructive**: Suggest alternatives with code examples when possible
- **Focus on code**: Not on the person; educational, not judgmental
- **Actionable**: Every comment should have a clear next step

## Commit Guidelines

Follow Conventional Commits:

- `feat(scope)`: New feature
- `fix(scope)`: Bug fix
- `docs(scope)`: Documentation
- `test(scope)`: Tests
- `refactor(scope)`: Refactoring
- `chore(scope)`: Maintenance

Scope examples: `client`, `transport`, `graphql`, `grpc`, `handlers`, `utils`

## References

- CONTRIBUTING.md: Full contribution guidelines
- README.md: API documentation and architecture
- NOT_OVERRIDDEN_METHODS.md: Methods that still use parent SuiClient (GraphQL only)

# Contributing to sui-multi-client

Thank you for your interest in contributing to `sui-multi-client`! This document provides guidelines and instructions for contributing.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [How Can I Contribute?](#how-can-i-contribute)
  - [Reporting Bugs](#reporting-bugs)
  - [Suggesting Enhancements](#suggesting-enhancements)
  - [Pull Requests](#pull-requests)
- [Development Setup](#development-setup)
- [Coding Standards](#coding-standards)
- [Commit Guidelines](#commit-guidelines)
- [Testing](#testing)
- [Documentation](#documentation)

## Code of Conduct

This project adheres to a code of conduct that all contributors are expected to follow. Please read [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) before participating.

## How Can I Contribute?

### Reporting Bugs

Before creating a bug report, please check if the issue has already been reported in the [Issues](https://github.com/berk-turan/sui-multi-client/issues) section.

**Good bug reports should include:**

- A clear and descriptive title
- Steps to reproduce the issue
- Expected behavior
- Actual behavior
- Environment details (Node.js version, OS, package version)
- Code samples or error messages if applicable
- Screenshots if relevant

Use the [Bug Report template](./.github/ISSUE_TEMPLATE/bug_report.md) when creating a new issue.

### Suggesting Enhancements

Enhancement suggestions are tracked as GitHub issues. When creating an enhancement suggestion, please include:

- A clear and descriptive title
- Detailed description of the proposed enhancement
- Use case: why is this enhancement useful?
- Possible implementation (if you have ideas)
- Alternatives considered (if any)

Use the [Feature Request template](./.github/ISSUE_TEMPLATE/feature_request.md) when creating a new issue.

### Pull Requests

1. **Fork the repository** and create your branch from `main`
2. **Make your changes** following our coding standards
3. **Add tests** for new functionality
4. **Update documentation** as needed
5. **Ensure all tests pass** locally
6. **Commit your changes** following our commit guidelines
7. **Push to your fork** and submit a pull request

#### Pull Request Checklist

- [ ] Code follows the project's coding standards
- [ ] Tests added/updated and passing
- [ ] Documentation updated
- [ ] Commit messages follow guidelines
- [ ] No merge conflicts
- [ ] Pull request description clearly explains changes

Use the [Pull Request template](./.github/pull_request_template.md) when submitting a PR.

## Development Setup

### Prerequisites

- **Node.js**: >= 18.0.0
- **npm/yarn/pnpm**: Latest version
- **TypeScript**: >= 5.0.0 (installed via devDependencies)

### Setup Steps

1. **Fork and clone the repository**

   ```bash
   git clone https://github.com/berk-turan/sui-multi-client.git
   cd sui-multi-client
   ```

2. **Install dependencies**

   ```bash
   npm install
   # or
   yarn install
   # or
   pnpm install
   ```

3. **Build the project**

   ```bash
   npm run build
   ```

4. **Run tests** (if available)

   ```bash
   npm test
   ```

5. **Run linter**
   ```bash
   npm run lint
   ```

### Project Structure

```
sui-multi-client/
├── src/                    # Source code
│   ├── client/            # Client implementation
│   ├── transport/         # Transport layer (GraphQL/gRPC)
│   ├── types/             # TypeScript type definitions
│   ├── constants/         # Constants and endpoints
│   └── utils/             # Utility functions
├── examples/              # Example code
├── tests/                 # Test files
├── dist/                  # Compiled output (generated)
└── docs/                  # Additional documentation
```

## Coding Standards

### TypeScript

- Use **TypeScript** for all new code
- Follow **ESLint** rules (configured in `.eslintrc.json`)
- Prefer **explicit types** over `any`
- Use **async/await** instead of promises chains when possible
- Add **JSDoc comments** for public APIs

### Code Style

- Use **2 spaces** for indentation
- Use **single quotes** for strings (follow existing codebase style)
- Use **trailing commas** in multi-line objects/arrays
- Maximum line length: **100 characters** (where reasonable)
- Use **meaningful variable and function names**

### Example

```typescript
/**
 * Fetches the balance for a specific coin type.
 * @param input - Balance query parameters
 * @returns Promise resolving to coin balance
 */
async function getBalance(input: GetBalanceParams): Promise<CoinBalance> {
  // Implementation
}
```

## Commit Guidelines

We follow the [Conventional Commits](https://www.conventionalcommits.org/) specification.

### Commit Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `test`: Adding or updating tests
- `chore`: Maintenance tasks

### Examples

```bash
feat(client): add signal parameter support to getBalance
fix(transport): handle null coinType in GraphQL transport
docs(readme): update installation instructions
test(client): add tests for transport fallback
```

### Commit Message Best Practices

- Use imperative mood ("add" not "added" or "adds")
- Keep subject line under 72 characters
- Capitalize first letter of subject
- Do not end subject with a period
- Separate subject from body with a blank line
- Wrap body at 72 characters
- Use body to explain "what" and "why" vs. "how"

## Testing

### Writing Tests

- Write tests for new features and bug fixes
- Tests should be **deterministic** and **independent**
- Use descriptive test names
- Aim for good **code coverage**

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run tests with coverage
npm test -- --coverage
```

## Documentation

### Code Documentation

- Add **JSDoc comments** to all public functions and classes
- Document **parameters**, **return types**, and **exceptions**
- Include **usage examples** for complex functions

### README Updates

- Update README.md when adding new features
- Include code examples for new functionality
- Update the API reference section if methods change

### Example Updates

- Update or add examples in `examples/` directory when adding features
- Ensure examples are runnable and demonstrate the feature clearly

## Questions?

If you have questions about contributing, feel free to:

- Open an issue with the `question` label
- Reach out to the maintainers

Thank you for contributing to `sui-multi-client`! 🎉

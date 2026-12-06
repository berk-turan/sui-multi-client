# Security Policy

## Supported Versions

We actively support and release security updates for the following versions:

| Version | Supported          |
| ------- | ------------------ |
| 0.1.x   | :white_check_mark: |
| < 0.1   | :x:                |

## Reporting a Vulnerability

We take the security of `sui-multi-client` seriously. If you discover a security vulnerability, please follow these steps:

### 1. **DO NOT** create a public GitHub issue

Security vulnerabilities should be reported privately to prevent potential exploitation.

### 2. Report the vulnerability

Please report security vulnerabilities through [GitHub Security Advisories](https://github.com/berk-turan/sui-graphql-grpc-adapter/security/advisories/new) or by opening a private security issue.

Include the following information:

- **Type of vulnerability** (e.g., authentication bypass, SQL injection, XSS, etc.)
- **Affected components** (e.g., specific files, functions, or modules)
- **Steps to reproduce** the vulnerability
- **Potential impact** of the vulnerability
- **Suggested fix** (if you have one)

### 3. What to expect

- **Initial response**: Within 48 hours
- **Status update**: Within 7 days
- **Resolution timeline**: Depends on severity and complexity

We will keep you informed throughout the process and acknowledge your contribution when the vulnerability is fixed (unless you prefer to remain anonymous).

### 4. Disclosure policy

- We will disclose the vulnerability publicly once a fix is available
- You will be credited for the discovery (unless you prefer to remain anonymous)
- We will provide a reasonable timeframe for users to update before public disclosure

## Security Best Practices

When using `sui-multi-client`, please follow these security best practices:

### 1. Keep Dependencies Updated

Regularly update your dependencies:

```bash
npm audit
npm audit fix
```

### 2. Secure Endpoint Configuration

- Use HTTPS for all network endpoints
- Validate endpoint URLs before use
- Never commit API keys or sensitive credentials to version control

### 3. Transaction Signing

- Always sign transactions securely
- Never expose private keys
- Use secure key storage solutions
- Validate transaction data before signing

### 4. Network Security

- Verify SSL/TLS certificates
- Use trusted network endpoints
- Be cautious when using custom endpoints

### 5. Error Handling

- Don't expose sensitive information in error messages
- Log errors securely without revealing internal implementation details

## Known Security Considerations

### Transport Layer

- **GraphQL**: Uses HTTPS for secure communication
- **gRPC**: Uses TLS for secure communication
- Both transports validate SSL/TLS certificates

### Dependency Security

We regularly audit our dependencies:

- `@mysten/sui` (peer dependency): the official Sui SDK, maintained by Mysten Labs. This package has no runtime dependencies of its own.

To check for known vulnerabilities:

```bash
npm audit
```

## Security Updates

Security updates will be:

- Released as patch versions (e.g., 0.1.1 → 0.1.2) for critical fixes
- Announced in release notes
- Tagged with `[SECURITY]` in the CHANGELOG

## Third-Party Security Resources

- [Sui Security](https://docs.sui.io/learn/security)
- [Node.js Security Best Practices](https://nodejs.org/en/docs/guides/security/)
- [npm Security](https://docs.npmjs.com/security-best-practices)

## Contact

For security-related questions or concerns:

- **Security Advisory**: [GitHub Security Advisories](https://github.com/berk-turan/sui-graphql-grpc-adapter/security/advisories)
- **Issues**: Open a private security issue on GitHub (not public)

---

**Thank you for helping keep `sui-multi-client` and our users safe!**

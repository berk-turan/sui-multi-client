# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Initial project structure
- SuiMultiClient with dual-transport support (GraphQL and gRPC)
- Automatic fallback mechanism between transports
- Transport priority configuration per method
- Support for all SuiClient methods
- TypeScript type definitions
- Example code in `examples/` directory
- Comprehensive documentation

### Changed
- N/A

### Deprecated
- N/A

### Removed
- N/A

### Fixed
- N/A

### Security
- N/A

## [0.1.0] - YYYY-MM-DD

### Added
- Initial release of sui-multi-client
- `SuiMultiClient` class extending `SuiClient`
- GraphQL transport implementation
- gRPC transport implementation
- Transport health check utilities
- Custom endpoint configuration
- Method-level transport preferences
- Full TypeScript support

### Methods Supported
- `getBalance`
- `getObject`
- `multiGetObjects`
- `getOwnedObjects`
- `getDynamicFields`
- `getDynamicFieldObject`
- `getTransactionBlock`
- `multiGetTransactionBlocks`
- `queryTransactionBlocks`
- `executeTransactionBlock`
- All inherited methods from `SuiClient`

---

## Release Notes Format

Each release entry follows this structure:

- **Added**: New features
- **Changed**: Changes in existing functionality
- **Deprecated**: Soon-to-be removed features
- **Removed**: Removed features
- **Fixed**: Bug fixes
- **Security**: Security-related changes

## Version Numbering

We use [Semantic Versioning](https://semver.org/):

- **MAJOR** version for incompatible API changes
- **MINOR** version for backwards-compatible functionality additions
- **PATCH** version for backwards-compatible bug fixes

## Links

- [Unreleased]: https://github.com/berk-turan/sui-multi-client/compare/v0.1.0...HEAD
- [0.1.0]: https://github.com/berk-turan/sui-multi-client/releases/tag/v0.1.0

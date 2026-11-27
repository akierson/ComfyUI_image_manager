# Changelog

All notable changes to this project are recorded here. Versions follow [semantic versioning](https://semver.org); see `docs/adr/0023-release-tagging-and-registry-publish.md`.

## [Unreleased]

### Changed
- Refactor api.py parent/root map building and positional rows (refactor-api-generation-smells, 41ac13f, 2026-11-26)

## [0.1.0]

First tagged release, published to the Comfy Registry.

### Added
- Lineage tracking for generated images (`ManagedSaveImage`, `ManagedLoadImage`), sidecar JSON plus SQLite index.
- Web UI with lineage tree, folder sidebar, lightbox, drag-select, tag filtering and visual clustering.

### Fixed

### Changed

### Breaking

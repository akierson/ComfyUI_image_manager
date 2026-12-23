# Changelog

All notable changes to this project are recorded here. Versions follow [semantic versioning](https://semver.org); see `docs/adr/0023-release-tagging-and-registry-publish.md`.

## [Unreleased]

### Changed
- Deepen an image-query filter module shared by list endpoints (image-query-filter-module-merge-fix, b0ddb50, 2026-12-23)
- Refactor view-mode toggle and card-actions smells (refactor-view-mode-and-card-actions-smells, fd758fe, 2026-12-22)
- Refactor settings drawer control consistency smells (refactor-settings-drawer-control-consistency-smells, c9d372d, 2026-12-22)
- Refactor move-images Phase 2 smells (second follow-up) (refactor-move-images-phase2-smells-followup-2, d3bfb1c, 2026-12-22)
- Refactor lineage zoom-to-fit smells (refactor-lineage-zoom-to-fit-smells, da353c0, 2026-12-22)
- Refactor button variants smells (refactor-button-variants-smells, 9ce0667, 2026-12-08)
- Refactor semantic tokens Phase 1 smells (refactor-semantic-tokens-phase1-smells, afaec2a, 2026-12-08)
- Refactor move-images Phase 2 smells (follow-up) (refactor-move-images-phase2-smells-followup, 3415aed, 2026-12-03)
- Refactor move-images Phase 1 smells (follow-up) (refactor-move-images-phase1-smells-followup, df5eaba, 2026-12-02)
- Refactor px scale sweep Phase 2 smells (refactor-px-scale-sweep-phase2-smells-merge-fix, fa20195, 2026-12-02)
- Refactor Vue shell theme Phase 1 smells (refactor-vue-shell-theme-phase1-smells, 7f52e0f, 2026-12-02)
- Refactor px scale sweep Phase 1 smells (refactor-px-scale-sweep-phase1-smells, a55129c, 2026-12-02)
- Refactor Lucide icons Phase 2 smells (refactor-lucide-icons-phase2-smells, f084632, 2026-12-02)
- Refactor context-menu shell bridge smells (refactor-context-menu-shell-bridge-smells, 82beb60, 2026-12-02)
- Refactor api.py and lineage.py lineage-map smells (refactor-api-lineage-maps-smells, d1df02d, 2026-12-02)
- Refactor move-between-folders Phase 2 smells (refactor-move-images-phase2-smells, 92ee301, 2026-11-26)
- Refactor move-between-folders Phase 1 smells (refactor-move-images-phase1-smells, 3b604a2, 2026-11-26)
- Refactor api.py parent/root map building and positional rows (refactor-api-generation-smells, 41ac13f, 2026-11-26)

### Added
- Split lineage.py by responsibility and unify sidecar mutation (split-lineage-module, 21cd6d0, 2026-12-23)
- Rebuild index imports bare images in managed folders (rebuild-index-imports-bare-images, 87bbe84, 2026-12-23)
- Design-language visible focus and interaction states (design-language-focus-and-states, 5b12e6a, 2026-12-15)
- Design-language view-mode toggle and card action layout (design-language-view-mode-and-card-actions-merge-fix, 4f62699, 2026-12-09)
- Design-language dialog and drawer consistency (design-language-dialogs-and-drawers-merge-fix, c88b2f2, 2026-12-08)
- Design-language copy sweep (sentence case and real plurals) (design-language-copy-sweep, c6b91b3, 2026-12-08)
- Move sidebar toggle to the left (move-sidebar-toggle-to-left, 843701d, 2026-12-03)
- Lineage view zoom to fit (lineage-view-zoom-to-fit, 6b5f1dc, 2026-12-03)
- Design-language Vue context menu and selection bar (design-language-vue-menu-and-selection-merge-fix, b90ef82, 2026-12-02)
- Design-language button variants and hex sweep (design-language-button-variants, eaf4241, 2026-12-02)
- Design-language PrimeVue preset (design-language-primevue-preset, 8b62a3a, 2026-12-01)
- Design-language lucide icons (design-language-lucide-icons-merge-fix, f3c5604, 2026-12-01)
- Design-language Vue shell theme sync (design-language-vue-shell-theme, d7f6b8d, 2026-12-01)
- Design-language px scale sweep (type, radius, spacing) (design-language-px-scale-sweep, 4f88fd4, 2026-12-01)
- Design-language semantic tokens and token cleanup (design-language-semantic-tokens-merge-fix, fff3512, 2026-12-01)
- Replace raw Lightbox action buttons with PrimeVue Button (ui-lightbox-raw-buttons-to-primevue, 999d7d0, 2026-11-27)
- Add "Show in file manager" to the Vue context menu (reveal-in-file-manager-vue-context-menu, 4cf3dc5, 2026-11-27)
- Reveal in file manager from the Vue lightbox (reveal-in-file-manager-vue-shell, f78ef8d, 2026-11-27)
- Mount the Vue ContextMenu in the shell and bridge the legacy page's right-click (mount-context-menu-in-vue-shell, 0c4e44e, 2026-11-26)
- Log a failed sidecar rollback in rename_folder (log-rename-folder-rollback-failure, 921c249, 2026-11-26)

### Fixed
- Refactor api-route-error-mapping-and-split smells (refactor-api-route-error-mapping-and-split-smells, 84873cf, 2026-12-22)
- Deduplicate API error mapping and split api.py routes (api-route-error-mapping-and-split, 2a808b8, 2026-12-16)
- Fix settings drawer control consistency (fix-settings-drawer-control-consistency, 8ebe3ba, 2026-12-08)
- Refactor lucide icons merge fix sidebar and settings smells (refactor-lucide-icons-merge-fix-sidebar-settings-smells, 40f3a8d, 2026-12-02)
- Refactor lucide icons merge fix theme and api smells (refactor-lucide-icons-merge-fix-theme-api-smells, c413a34, 2026-12-02)

## [0.1.0]

First tagged release, published to the Comfy Registry.

### Added
- Lineage tracking for generated images (`ManagedSaveImage`, `ManagedLoadImage`), sidecar JSON plus SQLite index.
- Web UI with lineage tree, folder sidebar, lightbox, drag-select, tag filtering and visual clustering.

### Fixed

### Changed

### Breaking

# Triage: full tests/e2e/ suite (2026-11-13)

Command: `npx playwright test --reporter=list` (chromium, 14 workers, 134 tests, 1.6m).

Result: **72 failed, 62 passed** (134 total). No flaky or skipped tests.

Real app bugs found: **none**. Every failure is a stale spec, a spec missing a mock, or a broken harness path. No `plans/fix-*.md` bug plan was filed.

## Cause categories

- **A. Missing tiff-pool route.** `web/index.html` loads `/image-manager/js/tiff-pool.js` (and `tiff-pool.js` loads `/image-manager/js/tiff-worker.js`). The test server (`python3 -m http.server`) serves the repo root, so these 404. `tiff-pool.js` defines `observeLazyImage(s)` and `resolveImageSrc`, so without it the page throws `ReferenceError`. Passing specs (background-context-menu, lightbox-tag-section, sticky-layout, tag-search) add `page.route('**/image-manager/js/tiff-pool.js', ...)` that serves `web/js/tiff-pool.js`; the failing specs below do not. Fix: add that route (ideally as a shared helper).
- **B. Selection bar reduced.** `#selection-bar` now only opens in the pick-parent phase and holds only the pick-parent controls. `#selection-count`, `#selection-link-btn`, `#selection-delete-btn` and `#link-btn` no longer exist (see `tests/test_remove_selection_bar.js`).
- **C. Toolbar moved into dropdown.** `#order-btn` and `#orphan-btn` are now `ctx-item toolbar-dropdown-item-btn` items inside a closed toolbar dropdown, not toolbar buttons.

## Per failing spec file

| Spec file | Failed | Failing tests | Cause | Decision |
|---|---|---|---|---|
| lineage-tree-reassignment | 18 | all tree tests from "non-root node shows a parent port" (line 82) through "confirming child port drop calls POST /set-parents-batch" (line 397) | A: `observeLazyImage is not defined` | Rewrite: add tiff-pool route (Phase 3); then re-check each test |
| explorable-lineage-tree-phase1 | 5 | renders nodes as SVG groups; edges drawn as SVG lines; generation number visible; cross-chain dashed border; depth 5 or more | A | Rewrite: add tiff-pool route (Phase 3) |
| explorable-lineage-tree-phase2 | 5 | drag pans; scroll zooms; zoom clamp; "Reset view"; pan/zoom resets on new tree | A | Rewrite: add tiff-pool route. Not named in the plan; add to Phase 3 scope |
| explorable-lineage-tree-phase3 | 4 | click parent collapses; click collapsed expands; collapse state resets; collapse grandparent | A | Rewrite: add tiff-pool route (Phase 3) |
| explorable-lineage-tree-phase4 | 4 | node thumbnail opens lightbox; tree visible behind lightbox; closing lightbox returns focus; cross-chain thumbnail opens tree | A | Rewrite: add tiff-pool route. Not named in the plan; add to Phase 3 scope |
| context-menu-delete-fix | 3 | Delete in selection bar shows confirmation; confirming delete clears selection and toasts; cancelling leaves selection | B: expects `#selection-bar.open` and `#selection-delete-btn`; delete is now reached through the card context menu only | Rewrite to click Delete in the context menu (Phase 3); delete a test if `node:test` already covers it |
| mass-linking-phase1 | 8 | selecting a card shows the bar; ctrl-click two cards shows "2 selected"; ctrl-click last card hides bar; double-click opens lightbox; filmstrip view clears selection and hides bar; cluster view clears selection and hides bar; single-click in cluster view selects; Link toolbar button does not activate link mode | B for the bar/count/`#link-btn` tests. A for double-click lightbox (`resolveImageSrc`) and the cluster-view tests (page cannot render cards) | Rewrite: assert `card-selected` classes instead of the bar; delete the `#link-btn` test (button removed); add tiff-pool route (Phase 2) |
| mass-linking-phase2 | 7 | ctrl-click adds to selection; plain click replaces selection; shift-click range; shift-click across date headers; single-click filmstrip thumb; double-click filmstrip thumb opens lightbox; Esc clears selection and hides bar | B (`#selection-count`, `#selection-bar.open`); lightbox test is A | Rewrite as in mass-linking-phase1 (Phase 2) |
| background-context-menu | 1 | Select All selects every visible card and shows the selection toolbar | B: expects `#selection-bar.open` | Rewrite: assert `card-selected` on every card, drop the bar assertion (Phase 2) |
| orphan-match-candidates | 2 | Orphan Mode renders best candidate thumbnail; orphan with no qualifying candidate renders unchanged | C: `#orphan-btn` is hidden inside a closed dropdown (click times out); also A (no tiff-pool route) | Rewrite: open the toolbar dropdown before clicking, add tiff-pool route (Phase 4) |
| flat-view-chain-color-coding | 1 | after gaining a parent, formerly-orphan card gets chain border and badge | A: `observeLazyImages is not defined` | Rewrite: add tiff-pool route (Phase 4) |
| light-theme-rendering | 1 | light theme: toolbar buttons have light background | C: `#order-btn` is a transparent dropdown item, so the computed background is `rgba(0,0,0,0)`, not `--im-btn-bg` | Rewrite: check a real `.toolbar-btn` such as `#flat-btn` (Phase 4) |
| folder-rename-merge | 3 | colliding name shows merge dialog; accepting re-issues PATCH with merge=true; declining leaves folders untouched | Click on `.sidebar-root-name[data-root-name="folder_a"] button[title="Rename"]` times out waiting for visibility. `.sidebar-folder-actions` is `visibility:hidden` until the row is hovered, and the spec has no tiff-pool route (A). Not yet established which of the two is decisive | Rewrite: add tiff-pool route and hover the row first; re-check in Phase 4. Not named in the plan, add to Phase 4 scope |
| tiff-lazy-thumbnail-grids | 3 | off-screen thumbnail does not fetch until scrolled; same uuid in two views fetched once; non-TIFF thumbnails still lazy | A: thumbnails never get a `blob:` src because `observeLazyImage` is undefined | Rewrite: add tiff-pool route. Not named in the plan; add to Phase 4 scope |
| tiff-lightbox-integration | 4 | managed TIFF displays decoded image; non-TIFF unchanged; undecodable TIFF shows placeholder; re-open does not decode twice | A: `resolveImageSrc is not defined` | Rewrite: add tiff-pool route (and a `tiff-worker.js` route, see below). Add to Phase 4 scope |
| tiff-decode-pipeline | 3 | decodeTiff resolves known-good TIFF; rejects corrupt TIFF; first IFD of multi-page TIFF | Broken harness: `tiff-pool.js` creates `new Worker('/image-manager/js/tiff-worker.js')`, which 404s on the test server (the fixture only serves `/web/js/...`), so the promise never settles (30s timeout). The probe test in the same file passes | Rewrite: route `**/image-manager/js/tiff-worker.js` to `web/js/tiff-worker.js` in the harness. Add to Phase 4 scope |

Failure counts per file sum to 72: 18+5+5+4+4+3+8+7+1+2+1+1+3+3+4+3.

## Passing spec files (no action)

display-settings, folder-group-rename-merge, go-to-top-button, lightbox-tag-section, link-mode-messages, sticky-layout, tag-search, view-modes, plus the passing tests inside the files above.

## Plan impact

- Phases 2 to 4 hold as written, but six failing files are not named in any phase: explorable-lineage-tree-phase2, explorable-lineage-tree-phase4, folder-rename-merge, tiff-lazy-thumbnail-grids, tiff-lightbox-integration, tiff-decode-pipeline. They should be folded into Phase 3 (lineage-tree phase2/phase4) and Phase 4 (the rest).
- The common fix for category A is one shared Playwright helper that routes `tiff-pool.js` and `tiff-worker.js`, used by every spec.

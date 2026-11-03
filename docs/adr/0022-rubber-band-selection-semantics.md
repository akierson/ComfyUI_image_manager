# ADR 0022: Rubber-band drag-select — replace-by-default, geometric, grid-scoped

## Status
Accepted

## Context
Card Selection (CONTEXT.md) already supports click, shift-click, and ctrl-click, but has no drag gesture — selecting many scattered cards requires N individual clicks. A TDD test suite (`tests/test_drag_to_select.js`) was written ahead of implementation, pinning down the geometry helpers (`rectsOverlap`, `computeDragRect`, `exceedsThreshold`, `shouldSuppressDrag`) and the DOM/wiring contract (`#select-rect`, `_dragStart`, `_pickingParent`/`_filmstripMode` suppression), but left several behavioral questions unanswered: replace-vs-additive semantics, which views participate, cross-date-group behavior, drag origin on a card vs. empty space, cancellation, and viewport auto-scroll. This ADR resolves those questions (via `/ui-review`) before implementation proceeds.

## Decision
- **Replace by default, additive with Ctrl/Cmd**: a drag with no modifier held replaces the current selection with whatever the rectangle overlaps at mouseup, mirroring plain click. Holding Ctrl/Cmd adds the rectangle's contents to the existing selection instead, mirroring ctrl-click.
- **View scope**: enabled in Grid, Flat, Cluster, and Orphan Mode (all card-grid layouts). Suppressed in Filmstrip View (rows, not a grid — `shouldSuppressDrag`'s `filmstripMode` flag) and during Pick-Parent Phase (`pickingParent` flag), where a single click already has a distinct commit meaning.
- **Cross-group geometry**: the rectangle is purely geometric (`rectsOverlap` has no group awareness) and may span multiple date-group headers in one drag, consistent with how Shift-click already crosses groups by DOM order.
- **Card-origin is drag-inert**: mousedown on a card never arms a rubber-band drag, regardless of subsequent movement — it always resolves as an ordinary Card Selection click/toggle on mouseup. Only mousedown on empty grid background can start a drag.
- **Cancellation**: Escape cancels an in-progress drag without changing selection. If mouseup never fires inside the document (pointer released outside the browser window), the drag is abandoned unconmmitted rather than left dangling.
- **Auto-scroll**: dragging near the top or bottom edge of the scrollable grid auto-scrolls the view while the drag continues, so a selection can extend beyond the initially visible viewport.
- **Selection Bar**: opens on ≥1 selected card exactly as it does for click-driven selection — no special-casing based on how the selection was made.

## Consequences
- Auto-scroll adds an edge-proximity check + scroll-loop to the mousemove handler, which the existing test suite (Phases 1–6) does not yet cover — new tests are needed for auto-scroll, cross-group overlap, card-origin inertness, and Escape/outside-mouseup cancellation before this is considered done.
- Because the rectangle is geometry-only, a drag that starts inside one date group and ends in another can select non-contiguous "visual blocks" if a collapsed group sits between them — acceptable since collapsed groups render no cards to overlap.

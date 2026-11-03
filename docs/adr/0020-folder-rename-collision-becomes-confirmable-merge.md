# ADR 0020: Folder rename collision becomes a confirmable merge, not a hard block

## Status
Accepted

## Context
`rename_folder()` has always raised on a `root_name` collision (`HTTPConflict`), since two folders sharing a target name was treated as an error. But a "folder" is purely the `root_name` string grouping images — there's no DB object representing it — so resolving a collision by merging requires no new mechanism: it's the same rename cascade, just without the conflict check. The alternative (a dedicated merge endpoint, separate from rename) would duplicate logic for an operation that is mechanically identical.

Save-time collisions (`ManagedSaveImage` resolving a `filename_prefix` into an existing `root_name`) are a separate case: same-day matches are pre-existing intentional sharing (per **Root Name** in CONTEXT.md) and must stay silent. Cross-day matches have no UI to confirm against during workflow execution, so they auto-merge and are surfaced after the fact via an in-memory, restart-losable pending-notice list — a deliberate choice to keep this a courtesy notice rather than a tracked, persistent alert, since merging two folders is harmless (folders already support multiple unrelated chains).

## Decision
`PATCH /api/folders/{root_name}` gains an optional `?merge=true` query param. Without it, behavior is unchanged: 409 on collision. With it, `rename_folder()` skips the conflict check and proceeds — the frontend sets this flag only after the user accepts a warning dialog showing both folders' image counts.

Folder Group renames (cascading across descendant leaves) pre-check all leaves client-side against `GET /api/folders` before issuing any `PATCH`, so a single dialog can list every colliding leaf pair; declining cancels the whole batch, accepting issues `merge=true` only for the colliding leaves.

Save-time cross-day collisions in `ManagedSaveImage` auto-merge without blocking, logged to an in-memory list surfaced as a dismissible banner on next web UI load. Chain Fork is explicitly out of scope — it already permits landing in an existing `root_name` by design, so there is no collision to confirm.

## Consequences
- A "merge" leaves no trace of which images came from which original folder beyond inspecting `created_at` / `uuid` per image — there's no merge-event record.
- The pending auto-merge notice is lost if the server restarts before the web UI is next opened.

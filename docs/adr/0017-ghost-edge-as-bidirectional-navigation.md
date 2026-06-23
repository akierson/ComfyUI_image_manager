# ADR 0017: Ghost Edge Is Bidirectional Navigation Between Forked Chains

## Status
Accepted

## Context
A forked chain's root (B1) retains a cross-chain `parent_uuid` pointing to its origin in Chain A. The tree panel renders this as a ghost edge: a faded dashed line and a semi-transparent thumbnail above B1. Previously, both the ghost thumbnail and the cross-chain stub node in Chain A were visually inert (pointer-events: none on the ghost; no highlighted landing in the stub's onclick).

Two affordances needed resolution:

1. **Ghost → source**: from Chain B's tree, how do you navigate to Chain A?
2. **Stub → fork**: from Chain A's tree, clicking B1 already opens Chain B — but B1 was not highlighted on arrival, making the landing context unclear.

Options considered for ghost navigation:
- **Tooltip only**: show "forked from folder_a" on hover; no click.
- **Clickable thumbnail (chosen)**: clicking the ghost thumbnail navigates to Chain A's tree with A2 (the cross-chain parent) highlighted.

## Decision
Both directions are navigable:
- The ghost thumbnail in Chain B's tree is clickable (`cursor:pointer`, hover opacity lift). Clicking calls `openTree(parent_root_uuid, parent_root_name, parent_uuid)`, landing on Chain A with A2 highlighted.
- The cross-chain stub node B1 in Chain A's tree already called `openTree(node.uuid, node.root_name)`; it now also passes `node.uuid` as `entryUuid` so B1 is highlighted in Chain B's tree on arrival.
- The tree API adds `parent_root_uuid` and `parent_root_name` to the root node when it has a cross-chain parent, so the frontend has the target chain's root UUID without a second fetch.

## Consequences
- Ghost is no longer purely decorative.
- The tooltip-only option was rejected because it provides context without enabling action; the user still has to manually find and open Chain A.
- Highlighting the entry node on cross-chain navigation provides spatial orientation: you land knowing exactly where in the target tree you came from or are going to.

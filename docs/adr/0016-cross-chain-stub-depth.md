# ADR 0016: Cross-Chain Branch Rendered as Single Stub Node

## Status
Accepted

## Context
When Chain A's lineage tree includes a fork to Chain B, the API `build_node` is called recursively for the cross-chain child (B1). The current implementation recurses into B1's descendants (B2, B3, …), which are returned with `cross_chain=False` and rendered as normal-looking nodes in Chain A's tree — visually indistinguishable from Chain A's own images. This is misleading: Chain B's content appears to be part of Chain A.

Two options:

**Option A (chosen):** Stop recursing when `cross_chain=True`. The cross-chain child (B1) is returned as a leaf node with an empty `children` list. Chain B's full subtree is only visible by navigating into Chain B.

**Option B:** Continue recursing; mark all descendants with `cross_chain=True` so the rendering dims them. Chain B's full subtree is visible inline in Chain A's tree.

## Decision
Option A. The cross-chain branch in Chain A's tree is a single stub node representing the fork entry point, not an expansion of Chain B's content.

## Consequences
- `build_node` exits early (empty children) when called with `cross_chain=True`. One-line change.
- Chain B's content is only accessible by clicking the stub node (navigates into Chain B's tree) or via the flat view.
- Option B was rejected because it embeds Chain B's lineage inside Chain A's tree, blurring chain ownership and making the tree harder to read as chains grow.

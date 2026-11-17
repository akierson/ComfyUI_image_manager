# ADR 0024: Folders are per-image; lineage no longer cascades `root_name`

## Status
Accepted. Supersedes the `root_name` cascade wording in ADR 0006 (Chain Fork "detaches ... into a new `root_uuid`/`root_name`") and ADR 0012 (reassigning a parent reassigns the chain). This is part 1 of 3 of the "lineage-independent stage buckets" work and must ship together with parts 2 and 3 (do not release it alone).

## Context
A folder is the `root_name` string, and every lineage operation used to cascade it to the whole chain. Folder and lineage were therefore coupled: moving one image to another folder left the rest of its chain behind, and a reparent overwrote `root_name`. The user wants to bucket images by stage ("iterate one", "good images", "funny images") while keeping lineage intact.

## Decision
- Lineage identity is `uuid` / `parent_uuid` / `root_uuid` only. `root_name` is a per-image folder label that lineage operations never rewrite.
- Lineage Link and Tree Port Drag (`set_parent`), Child Promote (`promote_child`), swap-adjacent, Unfork (`unfork_chain`) and Unlink Parent (`unlink_parent`) update only `parent_uuid` and `root_uuid`. `unlink_parent` no longer resets the subtree to `filename.split("/")[0]`, so nested names such as `portraits/session_a` survive.
- **New saves inherit the parent's folder**: a child saved from a parent still lands in the parent's folder. Changing that is a separate plan.
- **Chain Fork applies its name to the whole forked subtree**: the typed name becomes the `root_name` of the forked image and all its descendants, because its prompt explicitly asks for a name. Its "already in chain" check rejects only an image that is already its own chain root in that folder, so a matching `root_name` with a different `root_uuid` no longer blocks a fork.
- `delete_folder` re-roots the children of every image it deletes (the same behaviour as `delete_images`), so no `parent_uuid` dangles and descendants in other folders get a correct `root_uuid`.
- Sidecars always hold the image's own `root_name`, so Startup Scan rebuilds per-image folders that differ within one chain.
- No DB migration: the column already exists per image. Existing chains start with consistent `root_name`s that can then diverge.

## Alternatives considered
**A separate bucket / Stage concept beside `root_name`.** Rejected: it adds a parallel organising system when Tags (ADR 0021) and folders already exist. The Folder Sidebar is reused, so buckets are just folders holding images from many chains.

## Consequences
- Until part 2, views that filter by sidebar folder (filmstrip, cluster, tree) are untouched; `move_chains` still moves a whole chain by `root_uuid`.
- `unfork_chain` and `unlink_parent` responses report the image's own `root_name`.

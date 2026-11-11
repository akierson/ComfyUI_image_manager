# ADR 0023: Releases are proposed by an agent, accepted by a human, published by a version bump, tagged by CI

## Status
Accepted. The cross-project rules (scope, bump rule, classification, publish workflow, merge branch) are generalised in the hub's `docs/adr/0018-versioning-and-releases-across-projects.md`, which wins on any conflict; this record keeps the image-manager specifics.

## Context
The plugin had no git tags, `pyproject.toml` and `package.json` both claimed `1.0.0`, and nothing was published. The plugin is registered with ComfyUI Manager through the Comfy Registry. The Registry action publishes the `version` in `pyproject.toml` when it changes on `main`; Manager's "latest" is the newest Registry version. Manager does not use git tags, so a tag is a bookmark and rollback point, not the publish trigger.

## Decision
- **Vocabulary**: a **Release** (see CONTEXT.md) is a published, versioned snapshot. It has nothing to do with an image **Tag**.
- **Scheme**: semantic versions with a `v` prefix on the git tag (`v0.1.0`). The first Release is `v0.1.0`. While on `0.x`, a breaking change bumps minor; `1.0.0` is cut deliberately when the plugin is called stable.
- **Bump rule** (global): patch when the changes are all bug fixes, minor when they include new features, major when they are not backwards compatible.
- **Single source of truth**: `pyproject.toml` holds the version. `package.json` carries none.
- **Proposal**: the orchestrator's idle housekeeping files at most one release proposal in `plans/proposed/`. It triggers when changes to shipped code (anything outside `plans/`, `docs/`, `tests/`, `*.md`) have merged since the last `v*` tag. Merged plans are classified by title and ADR as fix, feature or breaking; the strictest class sets the bump. The proposal lists each plan with its class so the level can be overridden at promotion.
- **Acceptance**: the human promotes or rejects the proposal in `check-new-plans`. Promotion is the authorization to publish.
- **Publish**: the accepted plan bumps `pyproject.toml` and adds a `CHANGELOG.md` section (Added, Fixed, Changed, Breaking). After a green full suite the merge stage pushes `main`, and the Registry action publishes.
- **Tag**: the publish workflow tags `vX.Y.Z` on the published commit after a successful publish, so the runner needs no tag-push permission. The workflow skips if that tag or Registry version already exists, so an unrelated `pyproject.toml` push (such as a dependency change) cannot republish.

## Considered Options
- Tag-triggered publish workflow: rejected; it is non-standard and makes the tag push the only deliberate act, but the documented path is the version bump.
- Human pushes the tag by hand: rejected; it adds a step to remember and lets the tag drift from what was published.
- Starting at `1.0.0`: rejected; the on-disk formats (Sidecar JSON, database schema, PNG `lineage_id` chunk) are still moving.

## Consequences
- Pushing a `pyproject.toml` version bump to `main` publishes. The full suite before that push is the only gate, so it must be real.
- The first merge that changes the version publishes `v0.1.0`, provided the `REGISTRY_ACCESS_TOKEN` secret and publisher account exist. Without them the workflow fails and no tag is created.
- Publishing from the runner needs this project on `.orchestrator/push.txt` (ADR 0002 §12).

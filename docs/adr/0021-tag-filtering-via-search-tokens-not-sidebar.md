# Tag filtering lives in the search box as `#token`s, not a sidebar section

The original Image Tagging plan (Phase 3) called for a dedicated, collapsible "Tags" section in the Folder Sidebar, populated from `GET /api/tags`, with its own click-to-filter and single-tag-at-a-time semantics separate from the folder filter.

We rejected the sidebar approach in favor of extending the existing toolbar Search box (`#search-input` → `/api/search`) to recognize `#name` substrings as Tag Tokens, matched with the same fuzzy `LIKE` semantics already used for free text, and AND'd together with any other Tag Tokens, remaining free text, and the active folder filter.

Reasons:
- The sidebar would have been a second, parallel filtering UI alongside a search box that already does fuzzy multi-column filtering — two places to look for "how do I narrow the grid," and a second one only useful once tags exist.
- Search mode already disables Filmstrip/Cluster/Flat toggles and combines with `root_name` (see `enterSearchMode`), so folding tags into it required no new mode-interaction handling — all of that came for free.
- Tags as `#token`s read naturally as part of a query, consistent with how tagging conventions work elsewhere (Slack, Twitter, etc.), and impose zero UI footprint when no tags exist yet.

Consequence: the `?tag=` exact-match query param already built on `GET /api/roots` and `GET /api/all-images` (for the now-cancelled sidebar) is unused by any caller. It was kept in place rather than removed, since removing working code for no behavioral benefit wasn't worth the churn.

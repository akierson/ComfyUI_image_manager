# ADR 0025: The UI design language is a DESIGN.md pair, enforced by a check, a review axis and an audit

## Status
Accepted.

## Context
UI rules were implicit. The theming work (lora-manager token match, theme presets) produced tokens but no written rules, and its token tests were later lost. An audit of the plain-DOM page and the Vue frontend found: ten rem font sizes, radius literals of 3, 4, 5, 6, 8 and 10px beside the radius tokens, off-scale spacing (5, 6, 7, 10, 14px), raw hex in components and scripts, six shadow tokens including a resting shadow on every card, unicode glyphs as icons, and 55 raw `<button>` elements against two PrimeVue `Button` uses.

## Decision
- The language is two files: a shared base `~/projects/ui-library/vue-primevue/DESIGN.md` and a project file `frontend/DESIGN.local.md` that wins on conflict. `CLAUDE.md` imports both.
- The rules are written as CSS-variable rules so they cover both the plain-DOM page and the Vue + PrimeVue UI.
- The `design-language` skill holds only the review checklist and the "consistency beats novelty" rule; it reads whichever DESIGN.md the project points at.
- Enforcement: a grep test over the shipped CSS, JS, HTML and Vue files; a design-language check in the `review-phase` Standards axis; periodic `ui-consistency-audit` runs.
- UI vocabulary stays in DESIGN.md, not CONTEXT.md, which stays a domain glossary.
- The `frontend-design` skill is not used here.
- A reference board (`docs/design-board.html`) is reference only and is regenerated, never edited to change a rule.

## Consequences
- A rule change edits a DESIGN.md file; a non-obvious change gets an ADR.
- The shared base lives outside this repo, so a future Vue + PrimeVue project can reuse it.
- Existing code migrates by plan, not by drive-by edits.

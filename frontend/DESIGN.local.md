---
name: ComfyUI_image_manager design language (local overrides)
extends: ~/projects/ui-library/vue-primevue/DESIGN.md
version: 1
tokens:
  color:
    prefix: --im-*
    source: static/css/themes.css   # dark, light, and 5 presets (nord, midnight, dracula, monokai, solarized)
    accent: "oklch(68% 0.28 256)"   # matches comfyui-lora-manager, same hue in light
    semantic_to_add: [--im-danger, --im-success, --im-warning]
  radius: {control: "4px (--im-radius-xs)", container: "8px (--im-radius-md)"}
  icons: lucide; vendored helper static/js/icons.js for plain DOM, lucide-vue-next for Vue
---

# ComfyUI_image_manager: local overrides

Read the shared base first. Where this file and the base disagree, this file wins.
Decisions and rationale: `docs/adr/0025-ui-design-language-is-a-design-md-pair.md` and
`docs/adr/0026-image-manager-keeps-lora-manager-tokens-with-dense-flat-styling.md`.

## Two UIs, one language

The page at `/image-manager` ships two UIs side by side: plain DOM (`web/index.html`,
`static/css`, `static/js`) and Vue + PrimeVue (`frontend/src`). The rules apply to both.

- The page opens in its own tab or popup (`web/js/settings.js`); it is not embedded in ComfyUI and does not read ComfyUI theme variables.
- Plain-DOM code uses `--im-*` variables from `static/css/themes.css`. Vue code uses PrimeVue components themed by a `definePreset` that maps onto `--im-*`.
- The theme switch is `html[data-theme]` plus `data-theme-preset`. Never add a `body.light-theme` class again.
- New UI goes in Vue + PrimeVue. Plain-DOM files are migrated by their own plans, not by drive-by edits.

## Colour

- Tokens come from `themes.css`. Add a token to dark, light and all five presets in the same change.
- Status colours are `--im-danger`, `--im-success`, `--im-warning`. The sidebar error `#e06c75`, the green order-swap button and similar one-off hex values are replaced by them.
- Chain colour (`chainColor(root_uuid)`, ADR 0009) and the generation badge are the only non-token colours. The hue is hash-derived; the badge text colour must pass a 4.5:1 contrast check on the card in light and dark.
- Orphan cards use the neutral border token and no badge, as CONTEXT.md requires.

## Type

- px scale 10 / 12 / 14 / 16 only (see base). Today's rem sizes (0.65 to 1.6rem) all snap to it.
- Card name and tip, sidebar, menus: 12px. Toolbar, inputs, body: 14px. Dialog titles: 16px. Generation badge: 10px.

## Shape and elevation

- Radius: `--im-radius-xs` (4px) for controls, `--im-radius-md` (8px) for containers. Retire `--im-radius-sm` and `--im-radius-lg`; remove literal 3, 5, 6, 10px.
- `--im-radius-xl` (16px) is kept for the Lightbox chip and the dialog shell, outside the xs/md scale.
- Cards: 1px `--im-border`, no resting shadow; hover uses `--im-shadow-hover`. Selected cards use the accent border.
- Shadow tokens kept: `--im-shadow-hover` (card hover), `--im-shadow-dropdown` (menus and dropdowns), `--im-shadow-modal` (dialogs and toasts). Retire the rest.

## Icons

- Lucide, 16px, stroke 2; 14px inside small buttons. Unicode glyphs and emoji are not allowed (✓ ✕ → ↑ ↓ ✎ ▾ ⚙ 📁 and the like). Text arrows in labels such as "Parent → Child" are prose, not icons, and are allowed.
- Sidebar chevrons are icons, not glyphs.
- The one ComfyUI-side exception: the action-bar button in `web/js/settings.js` uses `icon-[lucide--images]` because ComfyUI's action bar renders only that format.

## Buttons

- Four variants: primary, secondary, text, danger. Cancel is `text`. The order-swap and card buttons use these; no per-feature button colours.
- Plain-DOM classes during migration: `.btn`, `.btn-secondary`, `.btn-text`, `.btn-danger`. The older `toolbar-btn`, `card-btn` and `order-*-btn` classes are retired.

## Enforcement

- A grep test (`tests/test_design_language.js`) fails on raw hex/rgb outside `themes.css` and the hash-hue allow-list, rem font sizes, off-scale px spacing and radius, glyph icons, and inline `box-shadow`.
- The `/design-language` skill and the `review-phase` Standards axis apply the checklist to diffs.

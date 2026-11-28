# ADR 0026: Image Manager keeps the lora-manager tokens and adds dense, flat styling

## Status
Accepted. Builds on the theming work that matched the lora-manager palette and added the theme presets.

## Context
The page already has `--im-*` tokens (dark, light and five presets) that match comfyui-lora-manager, so the two tools look like one suite. The alternatives were adopting Material 3 (as easy-lora did, ADR 0038 there) or following ComfyUI's own variables. The page opens in its own tab, so ComfyUI variables are not available to it.

## Decision
- Keep the `--im-*` / lora-manager palette as the source of colour. Do not adopt Material 3.
- PrimeVue is themed with a `definePreset` that maps its tokens onto `--im-*`, so Vue components follow the theme switch and the presets.
- Dense type scale in px: 10 / 12 / 14 / 16.
- Two radii: 4px controls, 8px containers.
- Cards are flat with a 1px border; the one documented shadow exception is a hover shadow on cards. Menus, dropdowns, dialogs and toasts are the only resting shadows.
- Spacing steps are 4, 8, 12, 16, 24px; 2px only inside chips and badges. Off-scale values snap to the nearest step.
- Lucide is the icon set (inline SVG in plain DOM, `lucide-vue-next` in Vue), 16px, 14px in small buttons. Unicode glyphs and emoji are not allowed.
- Four button variants: primary, secondary, text, danger.
- Status colours become `--im-danger`, `--im-success`, `--im-warning`, defined in every theme and preset.
- Chain colour and the generation badge hue (ADR 0009) are hash-derived and are the one non-token colour, with a contrast check.

## Alternatives considered
**Material 3 roles.** Rejected: it would discard the just-merged theming and presets and break the visual match with lora-manager.
**ComfyUI variables.** Rejected: the page is a separate tab and has no access to them.
**Rem scale or one radius.** Rejected in the design grill: px steps are easier to check mechanically, and photo cards read better with a softer radius than inputs.

## Consequences
- Roughly 330 literal values (font sizes, radii, spacing, hex, glyphs) change in sweep plans; layouts shift by one or two pixels where spacing snaps.
- `--im-radius-sm`, `--im-radius-lg` and four shadow tokens are retired.
- Every theme and preset must define the three new semantic colour tokens.

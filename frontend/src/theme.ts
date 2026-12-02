// constants:start
export const PRESETS = ['nord', 'midnight', 'dracula', 'monokai', 'solarized'] as readonly string[]
export const LIGHT_THEME_KEY = 'imageManager.lightTheme'
export const THEME_PRESET_KEY = 'imageManager.themePreset'
const LIGHT_MODE_ON = 'true'
// constants:end

function isStoredLight(): boolean {
  return localStorage.getItem(LIGHT_THEME_KEY) === LIGHT_MODE_ON
}

// Mirror of static/js/theme-early.js: apply the stored theme and preset to <html>.
export function applyStoredTheme(): void {
  const root = document.documentElement
  root.dataset.theme = isStoredLight() ? 'light' : 'dark'
  const preset = localStorage.getItem(THEME_PRESET_KEY)
  if (preset && PRESETS.includes(preset)) root.dataset.themePreset = preset
  else delete root.dataset.themePreset
}

const PRESETS = ['nord', 'midnight', 'dracula', 'monokai', 'solarized']

// Mirror of static/js/theme-early.js: apply the stored theme and preset to <html>.
export function applyStoredTheme(): void {
  const root = document.documentElement
  root.dataset.theme = localStorage.getItem('imageManager.lightTheme') === 'true' ? 'light' : 'dark'
  const preset = localStorage.getItem('imageManager.themePreset')
  if (preset && PRESETS.includes(preset)) root.dataset.themePreset = preset
  else delete root.dataset.themePreset
}

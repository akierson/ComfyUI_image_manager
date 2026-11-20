// Apply the theme before first paint (no flash of the dark theme)
document.documentElement.dataset.theme =
  localStorage.getItem('imageManager.lightTheme') === 'true' ? 'light' : 'dark';
// Theme preset (absent = default palette); applied before first paint too
var themePreset = localStorage.getItem('imageManager.themePreset');
if (['nord', 'midnight', 'dracula', 'monokai', 'solarized'].indexOf(themePreset) !== -1) {
  document.documentElement.dataset.themePreset = themePreset;
}

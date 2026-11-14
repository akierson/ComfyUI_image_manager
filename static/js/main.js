// Startup: runs last, after every module above has defined its functions and state.
initSettingsDrawer();
loadMergeNotices();
loadSidebar();
refreshTagCache();
if (_filmstripMode) {
  document.getElementById('filmstrip-btn').classList.add('active');
  document.getElementById('filmstrip-btn').textContent = 'Filmstrip ✓';
  renderFilmstrip();
} else {
  document.getElementById('flat-btn').classList.add('active');
  document.getElementById('flat-btn').textContent = 'Flat ✓';
  _showSortSelect();
  renderFlat();
}


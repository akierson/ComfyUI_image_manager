// Startup: runs last, after every module above has defined its functions and state.
initSettingsDrawer();
loadMergeNotices();
loadSidebar();
refreshTagCache();
if (_filmstripMode) {
  document.getElementById('filmstrip-btn').classList.add('active');
  document.getElementById('filmstrip-btn').innerHTML = 'Filmstrip ' + icon('check', { size: 14 });
  renderFilmstrip();
} else {
  document.getElementById('flat-btn').classList.add('active');
  document.getElementById('flat-btn').innerHTML = 'Flat ' + icon('check', { size: 14 });
  _showSortSelect();
  renderFlat();
}


// Startup: runs last, after every module above has defined its functions and state.
initSettingsDrawer();
loadMergeNotices();
loadSidebar();
refreshTagCache();
if (_filmstripMode) {
  document.getElementById('filmstrip-btn').classList.add('active');
  setActiveLabel(document.getElementById('filmstrip-btn'), 'Filmstrip', ICON_NAMES.check);
  renderFilmstrip();
} else {
  document.getElementById('flat-btn').classList.add('active');
  setActiveLabel(document.getElementById('flat-btn'), 'Flat', ICON_NAMES.check);
  _showSortSelect();
  renderFlat();
}


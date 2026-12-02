// Startup: runs last, after every module above has defined its functions and state.

// The views registered at startup. An entry gets the button #<id>-btn (created in the view switcher
// if index.html has none); restore() renders the view when the page opens in it.
const VIEWS = [
  { id: 'flat', label: 'Flat', toggle: () => toggleFlatMode(), restore: () => { _showSortSelect(); renderFlat(); } },
  { id: 'filmstrip', label: 'Filmstrip', toggle: () => toggleFilmstripMode(), restore: () => renderFilmstrip() },
];

function _registerView(view) {
  let btn = document.getElementById(view.id + '-btn');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = view.id + '-btn';
    btn.className = 'btn-secondary';
    btn.textContent = view.label;
    document.querySelector('.view-segment').appendChild(btn);
  }
  btn.onclick = view.toggle;
}

function _restoreView(view) {
  const btn = document.getElementById(view.id + '-btn');
  btn.classList.add('active');
  setActiveLabel(btn, view.label, ICON_NAMES.check);
  view.restore();
}

VIEWS.forEach(_registerView);
initSettingsDrawer();
loadMergeNotices();
loadSidebar();
refreshTagCache();
const _startViewId = _filmstripMode ? 'filmstrip' : 'flat';
_restoreView(VIEWS.find(v => v.id === _startViewId));

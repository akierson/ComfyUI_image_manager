
// The lightbox is a Vue component in the shell (frontend/src/components/Lightbox.vue).
// This page only snapshots the grid order and posts the open request to it.
function escHtml(s) {
  if (s === null || s === undefined) return '—';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// YYYY-MM-DD of an ISO timestamp in the browser's local timezone; null if missing/invalid.
function localDateKey(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function searchByTag(tag) {
  const input = document.getElementById('search-input');
  input.value = `#${tag}`;
  input.dispatchEvent(new Event('input'));
}

window.__imLightboxOpen = false;

function openLightbox(uuid, name, rootUuid) {
  if (_pickingParent) cancelPickParentPhase();
  clearSelection();
  // Snapshot current card order for arrow navigation
  const nav = [...document.querySelectorAll('#content [data-uuid]')]
    .map(el => _cardData[el.dataset.uuid])
    .filter(Boolean)
    .map(d => ({ uuid: d.lbUuid, name: d.name, rootUuid: d.lbRoot }));
  window.__imLightboxOpen = true;
  window.parent.postMessage({
    type: 'im:lightbox-open', uuid, name, rootUuid,
    nav, light: document.documentElement.dataset.theme === 'light',
  }, window.location.origin);
}

// ── Tag autocomplete in search box ──────────────────────────────

let _allTags = [];

async function refreshTagCache() {
  try {
    const resp = await fetch('/image-manager/api/tags');
    const data = await resp.json();
    _allTags = data.map(t => t.tag);
  } catch (_) { /* leave cache as-is on failure */ }
}

function _activeTagToken(input) {
  const pos = input.selectionStart;
  const value = input.value;
  const hashIdx = value.lastIndexOf('#', pos - 1);
  if (hashIdx === -1) return null;
  const between = value.slice(hashIdx + 1, pos);
  if (/\s/.test(between)) return null;
  return { start: hashIdx, end: hashIdx + 1 + between.length, partial: between };
}

let _tagSuggestIdx = -1;
let _tagSuggestMatches = [];

function _renderTagSuggestions(matches) {
  const dropdown = document.getElementById('tag-suggest-dropdown');
  _tagSuggestMatches = matches;
  _tagSuggestIdx = -1;
  if (matches.length === 0) {
    dropdown.classList.remove('open');
    dropdown.innerHTML = '';
    return;
  }
  dropdown.innerHTML = matches.map((t, i) =>
    `<div class="tag-suggest-item" data-idx="${i}">${escHtml(t)}</div>`
  ).join('');
  dropdown.classList.add('open');
}

function _updateTagSuggestions() {
  const input = document.getElementById('search-input');
  const token = _activeTagToken(input);
  if (!token) { _renderTagSuggestions([]); return; }
  const partial = token.partial.toLowerCase();
  const matches = partial
    ? _allTags.filter(t => t.includes(partial))
    : _allTags;
  _renderTagSuggestions(matches);
}

function _applyTagSuggestion(tag) {
  const input = document.getElementById('search-input');
  const token = _activeTagToken(input);
  if (!token) return;
  const value = input.value;
  const before = value.slice(0, token.start);
  const after = value.slice(token.end);
  input.value = `${before}#${tag} ${after}`;
  const caret = before.length + tag.length + 2;
  input.setSelectionRange(caret, caret);
  _renderTagSuggestions([]);
  input.dispatchEvent(new Event('input'));
  input.focus();
}

document.getElementById('search-input').addEventListener('keyup', e => {
  if (['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) return;
  _updateTagSuggestions();
});

document.getElementById('search-input').addEventListener('click', _updateTagSuggestions);

document.getElementById('search-input').addEventListener('keydown', e => {
  if (_tagSuggestMatches.length === 0) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    _tagSuggestIdx = Math.min(_tagSuggestIdx + 1, _tagSuggestMatches.length - 1);
    _highlightTagSuggestion();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    _tagSuggestIdx = Math.max(_tagSuggestIdx - 1, 0);
    _highlightTagSuggestion();
  } else if (e.key === 'Enter') {
    if (_tagSuggestIdx >= 0) {
      e.preventDefault();
      _applyTagSuggestion(_tagSuggestMatches[_tagSuggestIdx]);
    }
  } else if (e.key === 'Escape') {
    _renderTagSuggestions([]);
  }
});

function _highlightTagSuggestion() {
  document.querySelectorAll('#tag-suggest-dropdown .tag-suggest-item').forEach((el, i) => {
    el.classList.toggle('highlighted', i === _tagSuggestIdx);
  });
}

document.getElementById('tag-suggest-dropdown').addEventListener('click', e => {
  const item = e.target.closest('.tag-suggest-item');
  if (item) _applyTagSuggestion(_tagSuggestMatches[Number(item.dataset.idx)]);
});

document.addEventListener('click', e => {
  if (!e.target.closest('#search-input') && !e.target.closest('#tag-suggest-dropdown')) {
    _renderTagSuggestions([]);
  }
});

function closeLightbox() {
  if (!window.__imLightboxOpen) return;
  window.__imLightboxOpen = false;
  window.parent.postMessage({ type: 'im:lightbox-close' }, window.location.origin);
}

// ── Fork dialog ───────────────────────────────────────────────────

let _forkUuid = null;

function openForkDialog(uuid) {
  _forkUuid = uuid;
  document.getElementById('fork-folder-input').value = '';
  document.getElementById('fork-dialog-error').textContent = '';
  const btn = document.getElementById('fork-ok-btn');
  btn.disabled = false;
  btn.textContent = 'Fork';
  document.getElementById('fork-dialog').classList.add('open');
  setTimeout(() => document.getElementById('fork-folder-input').focus(), 50);
}

function closeForkDialog() {
  document.getElementById('fork-dialog').classList.remove('open');
  _forkUuid = null;
}

async function submitFork() {
  const folderName = document.getElementById('fork-folder-input').value.trim();
  if (!folderName) {
    document.getElementById('fork-dialog-error').textContent = 'Folder name is required.';
    return;
  }
  const btn = document.getElementById('fork-ok-btn');
  btn.disabled = true;
  btn.textContent = 'Forking…';
  document.getElementById('fork-dialog-error').textContent = '';
  try {
    const resp = await fetch(`/image-manager/api/fork/${_forkUuid}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({root_name: folderName}),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(text || `Server error ${resp.status}`);
    }
    closeForkDialog();
    closeLightbox();
    if (_currentTreeRootUuid) {
      openTree(_currentTreeRootUuid, _currentTreeRootName);
    }
    loadSidebar();
    loadRoots();
  } catch (e) {
    document.getElementById('fork-dialog-error').textContent = e.message;
    btn.disabled = false;
    btn.textContent = 'Fork';
  }
}

document.addEventListener('keydown', e => {
  if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (window.__imLightboxOpen && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    window.parent.postMessage({ type: 'im:lightbox-key', key: e.key }, window.location.origin);
  }
  if (e.key === 'Escape') {
    if (_dragStart) { _cancelDrag(); return; }
    if (document.getElementById('bg-context-menu').style.display !== 'none') { _hideBgContextMenu(); return; }
    if (document.getElementById('context-menu').style.display !== 'none') { _hideContextMenu(); return; }
    if (_pickingParent) { cancelPickParentPhase(); return; }
    closeLightbox(); closeTree(); closeDrawer(); closeSettings(); closeForkDialog(); closeMoveDialog(); clearSelection();
  }
  if (e.key === 'l' || e.key === 'L') { enterPickParentPhase(); }
});

// ── Toolbar dropdowns ────────────────────────────────────────────

function toggleToolbarDropdown(menuId) {
  const menu = document.getElementById(menuId);
  const wasOpen = menu.classList.contains('open');
  closeToolbarDropdowns();
  if (!wasOpen) menu.classList.add('open');
}

function closeToolbarDropdowns() {
  document.querySelectorAll('.toolbar-dropdown-menu.open').forEach(m => m.classList.remove('open'));
}

document.addEventListener('click', function(e) {
  if (!e.target.closest('.toolbar-dropdown')) closeToolbarDropdowns();
});

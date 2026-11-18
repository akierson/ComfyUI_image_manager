
let _lbUuid = null, _lbName = null;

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

function renderMetadataPanel(meta) {
  const row = (label, val) =>
    `<div class="lb-row"><span class="lb-label">${label}</span><span class="lb-val">${escHtml(val)}</span></div>`;

  const date = localDateKey(meta.created_at);
  const file = meta.filename ? meta.filename.split('/').pop() : null;

  let html = `<div class="lb-section">
    <div class="lb-section-title">Lineage</div>
    ${row('Root', meta.root_name)}
    ${row('Gen', meta.generation)}
    ${row('Date', date)}
    ${row('File', file)}
  </div>`;

  if (!meta.has_workflow) {
    html += `<div class="lb-section">
      <div class="lb-section-title">Generation Params</div>
      <div class="lb-no-workflow">No workflow data</div>
    </div>`;
    html += renderTagsSection(meta.tags || []);
    return html;
  }

  const dims = (meta.width && meta.height) ? `${meta.width} × ${meta.height}` : null;
  html += `<div class="lb-section">
    <div class="lb-section-title">Generation Params</div>
    ${row('Checkpoint', meta.checkpoint)}
    ${dims ? row('Size', dims) : ''}
    ${row('Steps', meta.steps)}
    ${row('CFG', meta.cfg)}
    ${row('Sampler', meta.sampler)}
    ${row('Scheduler', meta.scheduler)}
    ${row('Seed', meta.seed)}
    ${row('Denoise', meta.denoise)}
  </div>`;

  if (meta.positive_prompt) {
    html += `<div class="lb-prompt-block">
      <div class="lb-prompt-header">
        <span class="lb-label">Positive</span>
        <button class="lb-copy-btn" data-copy="${escHtml(meta.positive_prompt)}">copy</button>
      </div>
      <div class="lb-prompt">${escHtml(meta.positive_prompt)}</div>
    </div>`;
  }
  if (meta.negative_prompt) {
    html += `<div class="lb-prompt-block">
      <div class="lb-prompt-header">
        <span class="lb-label">Negative</span>
        <button class="lb-copy-btn" data-copy="${escHtml(meta.negative_prompt)}">copy</button>
      </div>
      <div class="lb-prompt">${escHtml(meta.negative_prompt)}</div>
    </div>`;
  }
  if (meta.loras && meta.loras.length > 0) {
    html += `<div class="lb-prompt-block">
      <span class="lb-label">LoRAs</span>
      <div class="lb-loras">${meta.loras.map(l => `<div>${escHtml(l.name)} @ ${escHtml(l.strength)}</div>`).join('')}</div>
    </div>`;
  }

  html += renderTagsSection(meta.tags || []);
  return html;
}

function renderTagChips(tags) {
  return tags.map(t => `<span class="lb-tag-chip"><span class="lb-tag-label" data-tag="${escHtml(t)}" title="Search this tag">${escHtml(t)}</span><button class="lb-tag-remove" data-tag="${escHtml(t)}" title="Remove tag">×</button></span>`).join('');
}

function searchByTag(tag) {
  closeLightbox();
  const input = document.getElementById('search-input');
  input.value = `#${tag}`;
  input.dispatchEvent(new Event('input'));
}

function renderTagsSection(tags) {
  return `<div class="lb-section">
    <div class="lb-section-title">Tags</div>
    <div class="lb-tag-chips">${renderTagChips(tags)}</div>
    <div class="lb-tag-add">
      <input type="text" id="lb-tag-input" placeholder="Add tag…">
      <button id="lb-tag-add-btn">+ Add</button>
    </div>
  </div>`;
}

let _lbNavList = [];
let _lbNavIdx = 0;

async function openLightbox(uuid, name, rootUuid) {
  if (_pickingParent) cancelPickParentPhase();
  clearSelection();
  _lbUuid = uuid; _lbName = name;

  // Snapshot current card order for arrow navigation
  _lbNavList = [...document.querySelectorAll('#content [data-uuid]')].map(el => el.dataset.uuid);
  _lbNavIdx = _lbNavList.indexOf(uuid);
  if (_lbNavIdx === -1) _lbNavIdx = 0;
  document.getElementById('lb-nav-prev').disabled = _lbNavIdx === 0;
  document.getElementById('lb-nav-next').disabled = _lbNavIdx === _lbNavList.length - 1;

  const lbImg = document.getElementById('lightbox-img');
  lbImg.classList.remove('im-decode-failed');
  lbImg.removeAttribute('title');
  resolveImageSrc(uuid).then(result => {
    if (_lbUuid !== uuid) return; // navigated away before decode finished
    if (result === window.TIFF_DECODE_FAILED) {
      lbImg.src = '';
      lbImg.classList.add('im-decode-failed');
      lbImg.setAttribute('title', 'Failed to decode image');
    } else {
      lbImg.src = result;
    }
  });
  document.getElementById('lb-send').onclick = (e) => sendToComfy(uuid, e.currentTarget);
  const lineageRoot = rootUuid || uuid;
  document.getElementById('lb-lineage').onclick = () => { closeLightbox(); openTree(lineageRoot, name, uuid); };
  document.getElementById('lb-fork').onclick = () => openForkDialog(uuid);
  document.getElementById('lb-panel-content').innerHTML =
    '<div style="color:var(--im-text-dim);font-size:0.82rem;padding:8px 0">Loading…</div>';
  document.getElementById('lightbox').classList.add('open');

  try {
    const resp = await fetch(`/image-manager/api/metadata/${uuid}`);
    if (!resp.ok) throw new Error('fetch failed');
    const meta = await resp.json();
    document.getElementById('lb-panel-content').innerHTML = renderMetadataPanel(meta);
    wireTagsSection(uuid);
  } catch (_) {
    document.getElementById('lb-panel-content').innerHTML =
      '<div class="lb-no-workflow">Could not load metadata.</div>';
  }
}

function wireTagsSection(uuid) {
  const input = document.getElementById('lb-tag-input');
  const addBtn = document.getElementById('lb-tag-add-btn');
  if (!input || !addBtn) return;
  const submit = () => addLightboxTag(uuid, input.value);
  addBtn.onclick = submit;
  input.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
}

async function addLightboxTag(uuid, tag) {
  const trimmed = tag.trim();
  if (!trimmed) return;
  const resp = await fetch(`/image-manager/api/tags/${uuid}`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({tag: trimmed}),
  });
  if (!resp.ok) return;
  const {tags} = await resp.json();
  document.querySelector('.lb-tag-chips').innerHTML = renderTagChips(tags);
  document.getElementById('lb-tag-input').value = '';
  refreshTagCache();
}

async function removeLightboxTag(uuid, tag) {
  const resp = await fetch(`/image-manager/api/tags/${uuid}/${encodeURIComponent(tag)}`, { method: 'DELETE' });
  if (!resp.ok) return;
  const {tags} = await resp.json();
  document.querySelector('.lb-tag-chips').innerHTML = renderTagChips(tags);
  refreshTagCache();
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
  document.getElementById('lightbox').classList.remove('open');
  document.getElementById('lightbox-img').src = '';
  document.getElementById('lb-panel-content').innerHTML = '';
}

function lbNavigate(delta) {
  _lbNavIdx = Math.max(0, Math.min(_lbNavList.length - 1, _lbNavIdx + delta));
  const uuid = _lbNavList[_lbNavIdx];
  if (!uuid || !_cardData[uuid]) return;
  const d = _cardData[uuid];
  openLightbox(d.lbUuid, d.name, d.lbRoot);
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
  if (document.getElementById('lightbox').classList.contains('open')) {
    if (e.key === 'ArrowRight') { lbNavigate(1); }
    if (e.key === 'ArrowLeft')  { lbNavigate(-1); }
  }
  if (e.key === 'Escape') {
    if (document.getElementById('bg-context-menu').style.display !== 'none') { _hideBgContextMenu(); return; }
    if (document.getElementById('context-menu').style.display !== 'none') { _hideContextMenu(); return; }
    if (_pickingParent) { cancelPickParentPhase(); return; }
    closeLightbox(); closeTree(); closeDrawer(); closeSettings(); closeForkDialog(); closeMoveDialog(); clearSelection();
  }
  if (e.key === 'l' || e.key === 'L') { enterPickParentPhase(); }
});

document.getElementById('lb-panel-content').addEventListener('click', e => {
  const copyBtn = e.target.closest('.lb-copy-btn');
  if (copyBtn) {
    const text = copyBtn.getAttribute('data-copy');
    navigator.clipboard.writeText(text).then(() => showToast('Copied!', false));
    return;
  }
  const removeBtn = e.target.closest('.lb-tag-remove');
  if (removeBtn) {
    removeLightboxTag(_lbUuid, removeBtn.getAttribute('data-tag'));
    return;
  }
  const tagLabel = e.target.closest('.lb-tag-label');
  if (tagLabel) {
    searchByTag(tagLabel.getAttribute('data-tag'));
  }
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

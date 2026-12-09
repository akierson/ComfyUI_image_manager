
// ── Context menu ─────────────────────────────────────────────────

// The image the open menu or running action applies to.
let _ctxUuid;

function _setCtxUuid(uuid) {
  _ctxUuid = uuid;
}

// Message types posted to the Vue shell; App.vue keeps its own copy.
const _SHELL_MSG = { menuOpen: 'im:context-menu', menuClose: 'im:context-menu-close' };

// Inside the Vue shell (iframe) the shell draws the image menu; the legacy
// #context-menu is the fallback when the page runs on its own.
function _inShell() {
  return window.parent !== window;
}

function _postToShell(message) {
  window.parent.postMessage(message, window.location.origin);
}

function _postContextMenu(request) {
  const { x, y, uuid, gridOnly, isForkedRoot, hasParent } = request;
  _postToShell({
    type: _SHELL_MSG.menuOpen, uuid, x, y, gridOnly, isForkedRoot, hasParent,
    light: document.documentElement.dataset.theme === 'light',
  });
}

function _showContextMenu(x, y, uuid) {
  _setCtxUuid(uuid);
  if (_inShell()) {
    _postContextMenu({
      x, y, uuid, gridOnly: true,
      isForkedRoot: !!_cardData[uuid]?.is_forked_root, hasParent: !!_cardData[uuid]?.hasParent,
    });
    return;
  }
  const menu = document.getElementById('context-menu');
  menu.style.display = 'block';
  // Position: keep within viewport
  const vw = window.innerWidth, vh = window.innerHeight;
  const mw = menu.offsetWidth || 160, mh = menu.offsetHeight || 200;
  menu.style.left = (x + mw > vw ? vw - mw - 4 : x) + 'px';
  menu.style.top  = (y + mh > vh ? vh - mh - 4 : y) + 'px';
  menu.querySelectorAll('.ctx-grid-only').forEach(el => { el.style.display = ''; });
  const unlinkItem = document.getElementById('ctx-unlink-item');
  if (unlinkItem) {
    const hasParent = _cardData[uuid]?.hasParent;
    unlinkItem.classList.toggle('ctx-item-disabled', !hasParent);
  }
  const unforkItem = document.getElementById('ctx-unfork-item');
  if (unforkItem) {
    const isForkedRoot = _cardData[uuid]?.is_forked_root;
    unforkItem.classList.toggle('ctx-item-disabled', !isForkedRoot);
  }
}

// Tree variant: only single-UUID items; state comes from the tree node data.
function _showTreeContextMenu(x, y, uuid) {
  if (_inShell()) {
    _setCtxUuid(uuid);
    _postContextMenu({
      x, y, uuid, gridOnly: false, isForkedRoot: true, hasParent: !!_treeNodeMap[uuid]?.parent_uuid,
    });
    return;
  }
  _showContextMenu(x, y, uuid);
  const menu = document.getElementById('context-menu');
  menu.querySelectorAll('.ctx-grid-only').forEach(el => { el.style.display = 'none'; });
  const unlinkItem = document.getElementById('ctx-unlink-item');
  if (unlinkItem) {
    const hasParent = !!_treeNodeMap[uuid]?.parent_uuid;
    unlinkItem.classList.toggle('ctx-item-disabled', !hasParent);
  }
  const unforkItem = document.getElementById('ctx-unfork-item');
  if (unforkItem) unforkItem.classList.remove('ctx-item-disabled');
}

function _treeContextMenuUuid(target) {
  const g = target && target.closest && target.closest('g.tree-node');
  if (!g) return null;
  const node = _treeNodeMap[g.dataset.uuid];
  if (!node || node.cross_chain) return null;
  return g.dataset.uuid;
}

function _onTreeContextMenu(e) {
  const uuid = _treeContextMenuUuid(e.target);
  if (!uuid) return;
  e.preventDefault();
  _showTreeContextMenu(e.clientX, e.clientY, uuid);
}

document.getElementById('tree-svg').addEventListener('contextmenu', _onTreeContextMenu);

function _hideContextMenu() {
  if (_inShell()) _postToShell({ type: _SHELL_MSG.menuClose });
  document.getElementById('context-menu').style.display = 'none';
  _setCtxUuid(null);
}

document.getElementById('content').addEventListener('contextmenu', function(e) {
  const card = e.target.closest(_SELECTABLE);
  if (!card) return;
  e.preventDefault();
  const uuid = card.dataset.uuid;
  if (!_selectedUUIDs.has(uuid)) {
    clearSelection();
    _selectedUUIDs.add(uuid);
    card.classList.add('card-selected');
    _selectionAnchor = uuid;
    _updateSelectionBar();
  }
  _showContextMenu(e.clientX, e.clientY, uuid);
});

// Background context menu
function _showBgContextMenu(x, y) {
  _hideBgContextMenu();
  const groups = document.querySelectorAll('.sidebar-group');
  const openGroups = document.querySelectorAll('.sidebar-group.open');
  document.getElementById('bg-ctx-collapse').classList.toggle('ctx-item-disabled', openGroups.length === 0);
  document.getElementById('bg-ctx-expand').classList.toggle('ctx-item-disabled', openGroups.length === groups.length);
  const menu = document.getElementById('bg-context-menu');
  menu.style.display = 'block';
  const vw = window.innerWidth, vh = window.innerHeight;
  const mw = menu.offsetWidth || 160, mh = menu.offsetHeight || 160;
  menu.style.left = (x + mw > vw ? vw - mw - 4 : x) + 'px';
  menu.style.top  = (y + mh > vh ? vh - mh - 4 : y) + 'px';
}

function _hideBgContextMenu() {
  document.getElementById('bg-context-menu').style.display = 'none';
}

document.addEventListener('contextmenu', function(e) {
  if (e.target.closest(_SELECTABLE)) return;
  if (!e.target.closest('#content')) return;
  e.preventDefault();
  _showBgContextMenu(e.clientX, e.clientY);
});

function _bgCtxSelectAll() {
  _hideBgContextMenu();
  document.querySelectorAll('#content [data-uuid]').forEach(el => {
    _selectedUUIDs.add(el.dataset.uuid);
    el.classList.add('card-selected');
  });
  _updateSelectionBar();
}

function _bgCtxDeselectAll() {
  _hideBgContextMenu();
  clearSelection();
}

function _bgCtxCollapseAll() {
  _hideBgContextMenu();
  const expanded = _getSidebarExpanded();
  document.querySelectorAll('.sidebar-group').forEach(group => {
    group.classList.remove('open');
    const children = group.nextElementSibling;
    if (children?.classList.contains('sidebar-group-children')) {
      children.classList.add('collapsed');
    }
    expanded.delete(group.dataset.path);
  });
  _setSidebarExpanded(expanded);
}

function _bgCtxExpandAll() {
  _hideBgContextMenu();
  const expanded = _getSidebarExpanded();
  document.querySelectorAll('.sidebar-group').forEach(group => {
    group.classList.add('open');
    const children = group.nextElementSibling;
    if (children?.classList.contains('sidebar-group-children')) {
      children.classList.remove('collapsed');
    }
    expanded.add(group.dataset.path);
  });
  _setSidebarExpanded(expanded);
}

document.addEventListener('click', function(e) {
  if (!e.target.closest('#context-menu')) _hideContextMenu();
  if (!e.target.closest('#bg-context-menu')) _hideBgContextMenu();
});
document.addEventListener('scroll', _hideContextMenu, true);

// ── Rubber-band drag-to-select ───────────────────────────────────────────

let _dragStart = null;
let _dragActive = false;

function rectsOverlap(a, b) {
  return a.left < b.right && a.right > b.left &&
         a.top  < b.bottom && a.bottom > b.top;
}

function computeDragRect(start, end) {
  return {
    left:   Math.min(start.x, end.x),
    top:    Math.min(start.y, end.y),
    right:  Math.max(start.x, end.x),
    bottom: Math.max(start.y, end.y),
  };
}

function exceedsThreshold(start, cur, threshold = 4) {
  return Math.abs(cur.x - start.x) > threshold ||
         Math.abs(cur.y - start.y) > threshold;
}

function shouldSuppressDrag(pickingParent, filmstripMode) {
  return pickingParent || filmstripMode;
}

function _onDragMouseMove(e) {
  if (!_dragStart) return;
  const cur = { x: e.clientX, y: e.clientY };
  if (!_dragActive) {
    if (!exceedsThreshold(_dragStart, cur)) return;
    _dragActive = true;
    document.getElementById('select-rect').style.display = 'block';
  }
  const { left, top, right, bottom } = computeDragRect(_dragStart, cur);
  const sel = document.getElementById('select-rect');
  sel.style.left   = left + 'px';
  sel.style.top    = top + 'px';
  sel.style.width  = (right - left) + 'px';
  sel.style.height = (bottom - top) + 'px';
}

function _onDragMouseUp(e) {
  document.removeEventListener('mousemove', _onDragMouseMove);
  document.removeEventListener('mouseup', _onDragMouseUp);
  document.getElementById('select-rect').style.display = 'none';
  if (!_dragActive || !_dragStart) { _dragStart = null; _dragActive = false; return; }
  const dragRect = computeDragRect(_dragStart, { x: e.clientX, y: e.clientY });
  _dragStart = null;
  _dragActive = false;
  if (!e.ctrlKey && !e.metaKey) clearSelection();
  document.querySelectorAll('#content .card[data-uuid]').forEach(card => {
    const r = card.getBoundingClientRect();
    if (rectsOverlap(r, dragRect)) {
      _selectedUUIDs.add(card.dataset.uuid);
      card.classList.add('card-selected');
    }
  });
  _updateSelectionBar();
}

// Abandon an in-progress drag without changing the selection.
function _cancelDrag() {
  document.removeEventListener('mousemove', _onDragMouseMove);
  document.removeEventListener('mouseup', _onDragMouseUp);
  document.getElementById('select-rect').style.display = 'none';
  _dragStart = null;
  _dragActive = false;
}

// Escape cancels an armed drag in the global keydown handler (early return).
// Pointer released outside the window never delivers mouseup here.
window.addEventListener('blur', function() {
  if (_dragStart) _cancelDrag();
});

document.getElementById('content').addEventListener('mousedown', function(e) {
  if (shouldSuppressDrag(_pickingParent, _filmstripMode)) return;
  if (e.target.closest('.card') || e.target.closest('.filmstrip-thumb') || e.target.closest('button')) return;
  _dragStart = { x: e.clientX, y: e.clientY };
  _dragActive = false;
  document.addEventListener('mousemove', _onDragMouseMove);
  document.addEventListener('mouseup', _onDragMouseUp);
});

function _ctxOpen() {
  const d = _cardData[_ctxUuid];
  const treeNode = _treeNodeMap[_ctxUuid];
  if (d) openLightbox(d.lbUuid, d.name, d.lbRoot);
  else if (treeNode) openLightbox(treeNode.uuid, treeNode.filename);
  _hideContextMenu();
}

async function revealInFileManager(uuid) {
  try {
    const resp = await fetch(`/image-manager/api/reveal/${uuid}`, { method: 'POST' });
    if (!resp.ok) {
      let msg = '';
      try { msg = (await resp.json()).message; } catch (_) {}
      showToast(msg || 'Could not open the file manager', true);
    }
  } catch (_) {
    showToast('Could not open the file manager', true);
  }
}

function _ctxReveal() {
  const uuid = _ctxUuid;
  _hideContextMenu();
  return revealInFileManager(uuid);
}

function _ctxLink() {
  _hideContextMenu();
  enterPickParentPhase();
}

function _ctxSendToComfy() {
  const uuid = _ctxUuid;
  _hideContextMenu();
  sendToComfy(uuid, null);
}

function _ctxFork() {
  const uuid = _ctxUuid;
  _hideContextMenu();
  openForkDialog(uuid);
}

function _ctxMove() {
  _hideContextMenu();
  openMoveDialog();
}

// Re-render the open tree after an unlink. If the node left the displayed
// chain it is now its own root, so reopen on its own chain.
async function _refreshTreeAfterUnlink(uuid, nodeName) {
  await openTree(_currentTreeRootUuid, _currentTreeRootName, _currentTreeEntryUuid);
  if (!_treeNodeMap[uuid]) await openTree(uuid, nodeName, uuid);
}

async function _ctxUnlinkParent() {
  const uuid = _ctxUuid;
  const inTree = _currentTreeRootUuid !== null && !!_treeNodeMap[uuid];
  const nodeName = inTree ? _treeNodeMap[uuid].root_name : null;
  _hideContextMenu();
  try {
    const resp = await fetch('/image-manager/api/unlink-parent', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({child_uuid: uuid}),
    });
    if (!resp.ok) {
      const msg = resp.headers.get('content-type')?.includes('json')
        ? (await resp.json()).message || 'Unlink failed'
        : await resp.text();
      showToast(msg || 'Unlink failed', true);
      return;
    }
    showToast('Unlinked', false);
    loadSidebar();
    _dispatchView();
    if (inTree) await _refreshTreeAfterUnlink(uuid, nodeName);
  } catch (e) {
    showToast('Unlink failed', true);
  }
}

async function _ctxUnfork() {
  const uuid = _ctxUuid;
  _hideContextMenu();
  try {
    const resp = await fetch(`/image-manager/api/unfork/${uuid}`, {
      method: 'POST',
    });
    if (!resp.ok) {
      const msg = resp.headers.get('content-type')?.includes('json')
        ? (await resp.json()).message || 'Unfork failed'
        : await resp.text();
      showToast(msg || 'Unfork failed', true);
      return;
    }
    const data = await resp.json();
    showToast(`Rejoined "${data.root_name}"`, false);
    loadSidebar();
    _dispatchView();
  } catch (e) {
    showToast('Unfork failed', true);
  }
}

function _imageCount(n) {
  return `${n} image${n !== 1 ? 's' : ''}`;
}

async function _deleteSelected() {
  const uuids = [..._selectedUUIDs];
  if (uuids.length === 0) return;
  _hideContextMenu();
  const confirmed = await confirmDialog({
    title: uuids.length === 1 ? 'Delete image' : 'Delete images',
    body: `Delete ${_imageCount(uuids.length)}? This cannot be undone.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!confirmed) return;
  const resp = await fetch('/image-manager/api/delete-images', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({uuids}),
  });
  if (!resp.ok) { showToast('Delete failed', true); return; }
  const data = await resp.json();
  clearSelection();
  showToast(`Deleted ${_imageCount(data.deleted)}`, false);
  await loadSidebar();
  _dispatchView();
}

function _ctxCopyUUID() {
  const uuid = _ctxUuid;
  _hideContextMenu();
  navigator.clipboard.writeText(uuid).then(() => showToast('UUID copied', false));
}

// Called by the shell's Vue ContextMenu when an item is chosen.
function imCtxAction(action, uuid) {
  const handlers = {
    'open': _ctxOpen, 'reveal': _ctxReveal, 'link': _ctxLink, 'send-to-comfy': _ctxSendToComfy, 'fork': _ctxFork,
    'unfork': _ctxUnfork, 'move': _ctxMove, 'unlink-parent': _ctxUnlinkParent,
    'delete': _deleteSelected, 'copy-uuid': _ctxCopyUUID,
  };
  const handler = handlers[action];
  if (!handler) return;
  _setCtxUuid(uuid);
  return handler();
}
window.imCtxAction = imCtxAction;

function _toggleCardSelection(uuid, cardEl) {
  if (_selectedUUIDs.has(uuid)) {
    _selectedUUIDs.delete(uuid);
    cardEl.classList.remove('card-selected');
  } else {
    _selectedUUIDs.add(uuid);
    cardEl.classList.add('card-selected');
  }
  _updateSelectionBar();
}

function _rangeSelect(targetUuid) {
  const all = [...document.getElementById('content').querySelectorAll(_SELECTABLE)];
  const anchorIdx = _selectionAnchor ? all.findIndex(el => el.dataset.uuid === _selectionAnchor) : -1;
  const targetIdx = all.findIndex(el => el.dataset.uuid === targetUuid);
  if (anchorIdx === -1 || targetIdx === -1) {
    const el = all.find(el => el.dataset.uuid === targetUuid);
    clearSelection();
    if (el) { _selectedUUIDs.add(targetUuid); el.classList.add('card-selected'); _selectionAnchor = targetUuid; _updateSelectionBar(); }
    return;
  }
  const lo = Math.min(anchorIdx, targetIdx);
  const hi = Math.max(anchorIdx, targetIdx);
  _selectedUUIDs.clear();
  document.querySelectorAll('.card.card-selected, .filmstrip-thumb.card-selected').forEach(c => c.classList.remove('card-selected'));
  for (let i = lo; i <= hi; i++) {
    const el = all[i];
    _selectedUUIDs.add(el.dataset.uuid);
    el.classList.add('card-selected');
  }
  _updateSelectionBar();
}

async function openMoveDialog() {
  if (_selectedUUIDs.size === 0) return;
  document.getElementById('move-folder-input').value = '';
  const resp = await fetch('/image-manager/api/folders');
  const folders = await resp.json();
  _renderFolderOptions(folders.map(f => f.root_name), '');
  document.getElementById('move-dialog-backdrop').classList.add('open');
  document.getElementById('move-folder-input').focus();
}

function closeMoveDialog() {
  document.getElementById('move-dialog-backdrop').classList.remove('open');
}

function filterFolderOptions(query) {
  fetch('/image-manager/api/folders')
    .then(r => r.json())
    .then(folders => _renderFolderOptions(folders.map(f => f.root_name), query));
}

function _renderFolderOptions(names, query) {
  const list = document.getElementById('move-folder-list');
  const filtered = query ? names.filter(n => n.toLowerCase().includes(query.toLowerCase())) : names;
  list.innerHTML = filtered.map(n =>
    `<div class="move-folder-option" onclick="document.getElementById('move-folder-input').value='${escHtml(n)}'">${icon('folder', { size: 14 })} ${escHtml(n)}</div>`
  ).join('');
}

// Grid chain cards move whole chains (move-chains); every other view moves only
// the selected images (move-images).
function _moveRequests(target) {
  const chainCards = [], images = [];
  for (const u of _selectedUUIDs) {
    if (_cardData[u]?.gridChain) chainCards.push(_cardData[u].chainRoot || u);
    else images.push(u);
  }
  const reqs = [];
  if (images.length) reqs.push({url: '/image-manager/api/move-images', body: {uuids: images, target_folder: target}});
  if (chainCards.length) reqs.push({url: '/image-manager/api/move-chains', body: {root_uuids: [...new Set(chainCards)], target_folder: target}});
  return reqs;
}

async function confirmMove() {
  const target = document.getElementById('move-folder-input').value.trim();
  if (!target) { showToast('Enter a folder name', 'error'); return; }
  let movedTotal = 0;
  for (const req of _moveRequests(target)) {
    const resp = await fetch(req.url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(req.body),
    });
    if (!resp.ok) { showToast('Move failed', 'error'); return; }
    movedTotal += (await resp.json()).moved;
  }
  const result = {moved: movedTotal};
  closeMoveDialog();
  clearSelection();
  if (result.moved === 0) { showToast('Nothing moved', 'warn'); return; }
  showToast(`Moved to "${target}"`, 'success');
  await loadSidebar();
  _dispatchView();
}

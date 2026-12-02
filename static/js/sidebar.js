
// ── Sidebar ──────────────────────────────────────────────────────

let _activeFilter = { rootName: null };
let _sidebarOpen = true;

function toggleSidebar() {
  _sidebarOpen = !_sidebarOpen;
  document.getElementById('sidebar').classList.toggle('collapsed', !_sidebarOpen);
  document.getElementById('sidebar-expand-btn').classList.toggle('visible', !_sidebarOpen);
}

function buildFolderTree(folders) {
  const root = { children: {} };
  for (const { root_name, count } of folders) {
    const segments = root_name.split('/');
    let node = root;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!node.children[seg]) {
        node.children[seg] = { name: seg, count: 0, children: {}, path: segments.slice(0, i + 1).join('/') };
      }
      node = node.children[seg];
      if (i === segments.length - 1) {
        node.count = count;
        node.isLeaf = true;
      }
    }
  }
  function sumAndCollect(node) {
    const childList = Object.values(node.children)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map(sumAndCollect);
    node.childList = childList;
    if (childList.length > 0) {
      node.isGroup = true;
      if (!node.isLeaf) {
        node.count = childList.reduce((s, c) => s + c.count, 0);
      }
    } else {
      node.isGroup = false;
    }
    return node;
  }
  return Object.values(root.children)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .map(sumAndCollect);
}

function collectLeaves(node) {
  const fromChildren = (node.childList || []).flatMap(collectLeaves);
  if (node.isLeaf) return [node, ...fromChildren];
  return fromChildren;
}

function groupRenamePath(oldPrefix, newPrefix, leafPath) {
  if (leafPath === oldPrefix) return newPrefix;
  if (leafPath.startsWith(oldPrefix + '/')) return newPrefix + leafPath.slice(oldPrefix.length);
  return leafPath;
}

function computeGroupRenameCollisions(folders, oldPrefix, newPrefix) {
  const renamingPaths = new Set(
    folders
      .filter(f => f.root_name === oldPrefix || f.root_name.startsWith(oldPrefix + '/'))
      .map(f => f.root_name)
  );
  const collisions = [];
  for (const f of folders) {
    if (!renamingPaths.has(f.root_name)) continue;
    const newName = groupRenamePath(oldPrefix, newPrefix, f.root_name);
    if (newName === f.root_name) continue;
    const target = folders.find(x => x.root_name === newName && !renamingPaths.has(x.root_name));
    if (target) {
      collisions.push({ oldName: f.root_name, newName, oldCount: f.count, newCount: target.count });
    }
  }
  return collisions;
}

const _SIDEBAR_EXP_KEY = 'im-sidebar-expanded';
function _getSidebarExpanded() {
  try { return new Set(JSON.parse(localStorage.getItem(_SIDEBAR_EXP_KEY) || '[]')); } catch { return new Set(); }
}
function _setSidebarExpanded(set) {
  localStorage.setItem(_SIDEBAR_EXP_KEY, JSON.stringify([...set]));
}

function _toggleSidebarGroup(path) {
  const exp = _getSidebarExpanded();
  if (exp.has(path)) exp.delete(path); else exp.add(path);
  _setSidebarExpanded(exp);
  const btn = document.querySelector(`.sidebar-group[data-path="${CSS.escape(path)}"]`);
  const children = btn && btn.nextElementSibling;
  if (btn) btn.classList.toggle('open', exp.has(path));
  if (children) children.classList.toggle('collapsed', !exp.has(path));
}

function _renderSidebarNodes(nodes, depth) {
  const exp = _getSidebarExpanded();
  const indent = depth * 12;
  return nodes.map(node => {
    if (node.isGroup) {
      const isOpen = exp.has(node.path);
      const esc = node.path.replace(/'/g, "\\'");
      const children = _renderSidebarNodes(node.childList, depth + 1);
      const labelClick = node.isLeaf
        ? `onclick="event.stopPropagation();selectRootPrefixFilter('${esc}')" style="cursor:pointer"`
        : '';
      const isActive = _activeFilter.rootPrefix === node.path;
      return `
        <div class="sidebar-group${isOpen ? ' open' : ''}${isActive ? ' active' : ''}" data-path="${escHtml(node.path)}"
          style="padding-left:${12 + indent}px"
          onclick="_toggleSidebarGroup('${esc}')">
          <span class="sidebar-group-chevron">${icon('chevron-right', { size: 14 })}</span>&nbsp;<span class="sidebar-folder-label" ${labelClick}>${escHtml(node.name)}</span>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
            <span class="sidebar-count">${node.count}</span>
            <div class="sidebar-folder-actions" onclick="event.stopPropagation()">
              <button title="Rename" aria-label="Rename" onclick="startGroupRename('${esc}')">${icon('pencil', { size: 14 })}</button>
              <button title="Delete" aria-label="Delete" onclick="openDeleteGroupDialog('${esc}',${node.count},${JSON.stringify(collectLeaves(node).map(l=>l.path))})">${icon('x', { size: 14 })}</button>
            </div>
          </div>
        </div>
        <div class="sidebar-group-children${isOpen ? '' : ' collapsed'}">${children}</div>`;
    }
    const esc = node.path.replace(/'/g, "\\'");
    const isActive = _activeFilter.rootName === node.path || _activeFilter.rootPrefix === node.path;
    return `
      <div class="sidebar-root-name${isActive ? ' active' : ''}"
        data-root-name="${escHtml(node.path)}"
        style="padding-left:${12 + indent}px"
        onclick="selectRootNameFilter('${esc}')">
        <span class="sidebar-folder-label">${escHtml(node.name)}</span>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
          <span class="sidebar-count">${node.count}</span>
          <div class="sidebar-folder-actions" onclick="event.stopPropagation()">
            <button title="Rename" aria-label="Rename" onclick="startFolderRename('${esc}')">${icon('pencil', { size: 14 })}</button>
            <button title="Delete" aria-label="Delete" onclick="openDeleteFolderDialog('${esc}',${node.count})">${icon('x', { size: 14 })}</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

let _lastFolders = [];

async function loadSidebar() {
  const folders = await fetch('/image-manager/api/folders').then(r => r.json());
  _lastFolders = folders;
  const treeEl = document.getElementById('sidebar-tree');
  const allActive = !_folderFilterActive(_activeFilter);
  const nodes = buildFolderTree(folders);
  treeEl.innerHTML = `
    <div class="sidebar-all${allActive ? ' active' : ''}" onclick="clearFilter()">All Images</div>
    ${_renderSidebarNodes(nodes, 0)}
  `;
}

let _deleteFolderTarget = null;
let _deleteFolderLeafPaths = null;

function deleteDialogMessage(base, orphaned) {
  if (!(orphaned > 0)) return base;
  const one = orphaned === 1;
  return `${base} ${orphaned} image${one ? '' : 's'} in other folders will lose ${one ? 'its' : 'their'} parent and become ${one ? 'a chain root' : 'chain roots'}.`;
}

// Warning only: fetch the orphan count and append it unless the dialog moved on.
async function _addOrphanWarning(target, base, url) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return;
    const data = await resp.json();
    if (_deleteFolderTarget !== target) return;
    document.getElementById('delete-folder-msg').textContent =
      deleteDialogMessage(base, data.orphaned_children);
  } catch (e) { /* warning is best-effort */ }
}

function openDeleteFolderDialog(rootName, count) {
  _deleteFolderTarget = rootName;
  _deleteFolderLeafPaths = null;
  const base = `Delete "${rootName}" and its ${count} image${count !== 1 ? 's' : ''}? This cannot be undone.`;
  document.getElementById('delete-folder-msg').textContent = base;
  document.getElementById('delete-folder-dialog').classList.add('open');
  _addOrphanWarning(rootName, base,
    `/image-manager/api/folders/${encodeURIComponent(rootName)}?dry_run=true`);
}

function openDeleteGroupDialog(groupPath, totalCount, leafPaths) {
  _deleteFolderTarget = groupPath;
  _deleteFolderLeafPaths = leafPaths;
  const base = `Delete group "${groupPath}" and all its ${totalCount} image${totalCount !== 1 ? 's' : ''}? This cannot be undone.`;
  document.getElementById('delete-folder-msg').textContent = base;
  document.getElementById('delete-folder-dialog').classList.add('open');
  if (!leafPaths.length) return;
  const also = leafPaths.slice(1).map(p => `&also=${encodeURIComponent(p)}`).join('');
  _addOrphanWarning(groupPath, base,
    `/image-manager/api/folders/${encodeURIComponent(leafPaths[0])}?dry_run=true${also}`);
}

function closeDeleteFolderDialog() {
  _deleteFolderTarget = null;
  _deleteFolderLeafPaths = null;
  document.getElementById('delete-folder-dialog').classList.remove('open');
}

let _mergeFolderOldName = null;
let _mergeFolderNewName = null;

function openMergeFolderDialog(oldName, newName, oldCount, newCount) {
  _mergeFolderOldName = oldName;
  _mergeFolderNewName = newName;
  document.getElementById('merge-folder-msg').textContent =
    `Folder "${newName}" already exists with ${newCount} image${newCount !== 1 ? 's' : ''}. ` +
    `Renaming will merge ${oldCount} image${oldCount !== 1 ? 's' : ''} from "${oldName}" into it.`;
  document.getElementById('merge-folder-dialog').classList.add('open');
}

async function closeMergeFolderDialog() {
  _mergeFolderOldName = null;
  _mergeFolderNewName = null;
  document.getElementById('merge-folder-dialog').classList.remove('open');
  await loadSidebar();
  await _dispatchView();
}

async function confirmMergeFolder() {
  if (!_mergeFolderOldName) return;
  const oldName = _mergeFolderOldName;
  const newName = _mergeFolderNewName;
  document.getElementById('merge-folder-dialog').classList.remove('open');
  _mergeFolderOldName = null;
  _mergeFolderNewName = null;
  const resp = await fetch(`/image-manager/api/folders/${encodeURIComponent(oldName)}?merge=true`,
    { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name: newName}) });
  if (resp.ok) {
    if (_activeFilter.rootName === oldName) _activeFilter = { rootName: newName, rootPrefix: null };
    else if (_activeFilter.rootPrefix === oldName) _activeFilter = { rootName: null, rootPrefix: newName };
    await loadSidebar();
    await _dispatchView();
  } else {
    await loadSidebar();
  }
}

async function confirmDeleteFolder() {
  if (!_deleteFolderTarget) return;
  const name = _deleteFolderTarget;
  const leafPaths = _deleteFolderLeafPaths;
  closeDeleteFolderDialog();
  if (leafPaths) {
    for (const leafPath of leafPaths) {
      await fetch(`/image-manager/api/folders/${encodeURIComponent(leafPath)}`, { method: 'DELETE' });
    }
    const an = _activeFilter.rootName, ap = _activeFilter.rootPrefix;
    const filterHit = (an && (leafPaths.includes(an) || leafPaths.some(p => an.startsWith(p + '/'))))
                   || (ap && (leafPaths.includes(ap) || leafPaths.some(p => ap === p || ap.startsWith(p + '/'))));
    if (filterHit) clearFilter();
    else { loadSidebar(); _dispatchView(); }
  } else {
    const resp = await fetch(`/image-manager/api/folders/${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (resp.ok) {
      if (_activeFilter.rootName === name || _activeFilter.rootPrefix === name) clearFilter();
      else { loadSidebar(); _dispatchView(); }
    }
  }
}

function startGroupRename(groupPath) {
  const row = document.querySelector(`.sidebar-group[data-path="${CSS.escape(groupPath)}"]`);
  if (!row) return;
  const label = row.querySelector('.sidebar-folder-label');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.className = 'sidebar-rename-input';
  input.value = groupPath;
  input.onclick = e => e.stopPropagation();
  let errorEl = row.parentElement.querySelector('.sidebar-rename-error');
  if (!errorEl) { errorEl = document.createElement('div'); errorEl.className = 'sidebar-rename-error'; }
  row.after(errorEl);
  input.onkeydown = async e => {
    if (e.key === 'Escape') { loadSidebar(); return; }
    if (e.key !== 'Enter') return;
    const newPrefix = input.value.trim();
    if (!newPrefix) { errorEl.textContent = 'Name cannot be empty.'; return; }
    const allLeaves = Array.from(document.querySelectorAll('.sidebar-root-name[data-root-name]'))
      .map(el => el.dataset.rootName)
      .filter(n => n === groupPath || n.startsWith(groupPath + '/'));
    const collisions = computeGroupRenameCollisions(_lastFolders, groupPath, newPrefix);
    if (collisions.length > 0) {
      openGroupMergeDialog(groupPath, newPrefix, allLeaves, collisions);
      return;
    }
    let failed = false;
    for (const leafPath of allLeaves) {
      const newLeafPath = groupRenamePath(groupPath, newPrefix, leafPath);
      const resp = await fetch(`/image-manager/api/folders/${encodeURIComponent(leafPath)}`,
        { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name: newLeafPath}) });
      if (!resp.ok) { failed = true; const body = await resp.text(); errorEl.textContent = body; break; }
      if (_activeFilter.rootName === leafPath) _activeFilter = { rootName: newLeafPath, rootPrefix: null };
    }
    if (!failed) { await loadSidebar(); await _dispatchView(); }
  };
  row.insertBefore(input, label);
  input.focus();
  input.select();
}

let _groupMergeState = null;

function openGroupMergeDialog(groupPath, newPrefix, allLeaves, collisions) {
  _groupMergeState = { groupPath, newPrefix, allLeaves, collisions };
  const listEl = document.getElementById('group-merge-list');
  listEl.innerHTML = collisions.map(c =>
    `<li>Folder "${escHtml(c.newName)}" already exists with ${c.newCount} image${c.newCount !== 1 ? 's' : ''}. ` +
    `Renaming will merge ${c.oldCount} image${c.oldCount !== 1 ? 's' : ''} from "${escHtml(c.oldName)}" into it.</li>`
  ).join('');
  document.getElementById('group-merge-dialog').classList.add('open');
}

function closeGroupMergeDialog() {
  _groupMergeState = null;
  document.getElementById('group-merge-dialog').classList.remove('open');
  loadSidebar();
}

async function confirmGroupMerge() {
  if (!_groupMergeState) return;
  const { groupPath, newPrefix, allLeaves, collisions } = _groupMergeState;
  const collidingOldNames = new Set(collisions.map(c => c.oldName));
  document.getElementById('group-merge-dialog').classList.remove('open');
  _groupMergeState = null;
  for (const leafPath of allLeaves) {
    const newLeafPath = groupRenamePath(groupPath, newPrefix, leafPath);
    const merge = collidingOldNames.has(leafPath) ? '?merge=true' : '';
    const resp = await fetch(`/image-manager/api/folders/${encodeURIComponent(leafPath)}${merge}`,
      { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name: newLeafPath}) });
    if (resp.ok && _activeFilter.rootName === leafPath) _activeFilter = { rootName: newLeafPath, rootPrefix: null };
  }
  await loadSidebar();
  await _dispatchView();
}

function startFolderRename(rootName) {
  const row = document.querySelector(`.sidebar-root-name[data-root-name="${CSS.escape(rootName)}"]`);
  if (!row) return;
  const label = row.querySelector('.sidebar-folder-label');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.className = 'sidebar-rename-input';
  input.value = rootName;
  input.onclick = e => e.stopPropagation();
  let errorEl = row.parentElement.querySelector('.sidebar-rename-error');
  if (!errorEl) { errorEl = document.createElement('div'); errorEl.className = 'sidebar-rename-error'; }
  row.after(errorEl);
  input.onkeydown = async e => {
    if (e.key === 'Escape') { loadSidebar(); return; }
    if (e.key !== 'Enter') return;
    const newName = input.value.trim();
    if (!newName) { errorEl.textContent = 'Name cannot be empty.'; return; }
    const resp = await fetch(`/image-manager/api/folders/${encodeURIComponent(rootName)}`,
      { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name: newName}) });
    if (resp.ok) {
      if (_activeFilter.rootName === rootName) _activeFilter = { rootName: newName, rootPrefix: null };
      await loadSidebar();
      await _dispatchView();
    } else if (resp.status === 409) {
      const oldCount = (_lastFolders.find(f => f.root_name === rootName) || {}).count ?? 0;
      const newCount = (_lastFolders.find(f => f.root_name === newName) || {}).count ?? 0;
      openMergeFolderDialog(rootName, newName, oldCount, newCount);
    } else {
      const body = await resp.text();
      errorEl.textContent = body;
    }
  };
  row.insertBefore(input, label);
  input.focus();
  input.select();
}

function selectRootNameFilter(rootName) {
  _activeFilter = { rootName, rootPrefix: null };
  clearSelection();
  loadSidebar();
  if (_searchQuery) enterSearchMode(_searchQuery);
  else _dispatchView();
}

function selectRootPrefixFilter(rootPrefix) {
  _activeFilter = { rootName: null, rootPrefix };
  clearSelection();
  loadSidebar();
  if (_searchQuery) enterSearchMode(_searchQuery);
  else _dispatchView();
}

function clearFilter() {
  _activeFilter = { rootName: null, rootPrefix: null };
  clearSelection();
  loadSidebar();
  if (_searchQuery) enterSearchMode(_searchQuery);
  else _dispatchView();
}

function _buildFilterParams() {
  const p = new URLSearchParams();
  if (_activeFilter.rootName) p.set('root_name', _activeFilter.rootName);
  if (_activeFilter.rootPrefix) p.set('root_prefix', _activeFilter.rootPrefix);
  return p.toString() ? '?' + p.toString() : '';
}

async function load() {
  const resp = await fetch('/image-manager/api/roots' + _buildFilterParams());
  const roots = await resp.json();
  if (roots.length === 0) {
    const msg = _folderFilterActive(_activeFilter)
      ? 'No images in this folder.'
      : 'No images yet. Save some with ManagedSaveImage.';
    document.getElementById('content').innerHTML = `<div class="empty">${msg}</div>`;
    return;
  }
  const cardHtml = img => {
        _cardData[img.uuid] = {lbUuid: img.latest_uuid, name: img.root_name, lbRoot: img.uuid, chainRoot: img.uuid, gridChain: true, hasParent: !!img.parent_uuid};
    const hereLabel = _chainHereLabel(img, _activeFilter);
    return `
            <div class="card" data-uuid="${img.uuid}">
              <img data-im-uuid="${img.latest_uuid}" loading="lazy" alt="${escHtml(img.root_name)}">
              <div class="card-body">
                <div class="card-name">${img.root_name}</div>
                ${img.latest_filename ? `<div class="card-tip">${img.latest_filename}</div>` : ''}
                    ${hereLabel ? `<div class="card-here">${hereLabel}</div>` : ''}
                ${img.descendant_count > 0 ? `<div style="font-size:var(--im-font-size-xs);color:var(--im-text-muted)">${img.descendant_count} refinement${img.descendant_count !== 1 ? 's' : ''}</div>` : ''}
                <div style="display:flex;gap:var(--im-space-2);margin-top:4px;">
                  <button onclick="event.stopPropagation();sendToComfy('${img.latest_uuid}',this)"
                    class="btn-secondary btn-sm btn-flex">
                    Send to Comfy
                  </button>
                  <button onclick="event.stopPropagation();openTree('${img.uuid}','${img.root_name}')"
                    class="btn-text btn-sm btn-flex">
                    Lineage
                  </button>
                </div>
              </div>
            </div>`;
  };

  const byDate = {};
  for (const img of roots) {
    const date = localDateKey(img.created_at) || 'Unknown date';
    (byDate[date] = byDate[date] || []).push(img);
  }
  const html = Object.entries(byDate)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, imgs]) => {
      imgs.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return `
      <div class="date-group">
        <div class="date-label">${date}</div>
        <div class="grid">${imgs.map(cardHtml).join('')}</div>
      </div>
      `;
    }).join('');
  document.getElementById('content').innerHTML = html;
  observeLazyImages(document.getElementById('content'));
}

async function rebuildIndex() {
  await fetch('/image-manager/api/rebuild', {method: 'POST'});
  loadSidebar();
  _dispatchView();
}

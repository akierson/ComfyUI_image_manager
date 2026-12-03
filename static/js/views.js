
// ── Flat mode ────────────────────────────────────────────────────

function toggleFlatMode() {
  if (_orphanMode) { exitOrphanMode(); return; }
  if (!_filmstripMode && !_clusterMode) return;
  enterFlatMode();
}

function exitFlatMode() {
  // no-op: flat is the permanent base state
}

async function enterFlatMode() {
  clearSelection();
  if (_clusterMode) {
    _clusterMode = false;
    document.getElementById('cluster-btn').classList.remove('active');
    setViewLabel(document.getElementById('cluster-btn'), 'Cluster', false);
    document.getElementById('cluster-progress').style.display = 'none';
  }
  if (_orderMode) {
    _orderMode = false;
    document.getElementById('order-btn').classList.remove('active');
    setViewLabel(document.getElementById('order-btn'), 'Order', false);
  }
  if (_filmstripMode) {
    _filmstripMode = false;
    document.getElementById('filmstrip-btn').classList.remove('active');
    setViewLabel(document.getElementById('filmstrip-btn'), 'Filmstrip', false);
  }
  if (_orphanMode) {
    _orphanMode = false;
    document.getElementById('orphan-btn').classList.remove('active');
    setViewLabel(document.getElementById('orphan-btn'), 'Orphans', false);
  }
  _flatMode = true;
  localStorage.setItem('imageManager.viewMode', 'flat');
  document.getElementById('flat-btn').classList.add('active');
  setViewLabel(document.getElementById('flat-btn'), 'Flat', true);
  _showSortSelect();
  await renderFlat();
}

async function renderFlat() {
  const _fp = new URLSearchParams(_buildFilterParams().replace(/^\?/, ''));
  if (_orphanMode) _fp.set('orphan', 'true');
  const resp = await fetch('/image-manager/api/all-images' + (_fp.toString() ? '?' + _fp.toString() : ''));
  const images = await resp.json();
  const content = document.getElementById('content');
  if (images.length === 0) {
    const msg = _activeFilter.rootName
      ? 'No images in this folder.'
      : 'No images yet. Save some with ManagedSaveImage.';
    content.innerHTML = `<div class="empty">${msg}</div>`;
    return;
  }
  const cardHtml = img => {
    const stem = img.filename.split('/').pop().replace(/\.[^.]+$/, '');
    _cardData[img.uuid] = {lbUuid: img.uuid, name: img.root_name, lbRoot: img.root_uuid, chainRoot: img.root_uuid, hasParent: !!img.parent_uuid, generation: img.generation, orphan: img.orphan, is_forked_root: !!img.is_forked_root};
    const borderStyle = img.orphan ? '' : `border: 3px solid ${chainColor(img.root_uuid)};`;
    const genBadge = img.orphan ? '' : `<span class="gen-badge" style="--chain-color:${chainColor(img.root_uuid)}">G${img.generation}</span>`;
    // Orphans get a wide horizontal card so candidate match thumbnails can be
    // shown large, side-by-side with the orphan image.
    if (_orphanMode && img.orphan) {
      return `
        <div class="card orphan-card" tabindex="0" data-uuid="${img.uuid}" style="${borderStyle}">
          <img class="orphan-card-img" data-im-uuid="${img.uuid}" loading="lazy" alt="${stem}">
          <div class="orphan-card-info">
            <div class="card-name">${stem}</div>
            <div class="card-root-name" style="font-size:var(--im-font-size-xs);color:var(--im-text-muted)">${img.root_name}</div>
            <div style="display:flex;gap:var(--im-space-2);margin-top:4px;">
              <button onclick="event.stopPropagation();sendToComfy('${img.uuid}',this)" class="btn-secondary btn-sm btn-flex">Send to Comfy</button>
              <button onclick="event.stopPropagation();openTree('${img.root_uuid}','${img.root_name}','${img.uuid}')" class="btn-text btn-sm btn-flex">Lineage</button>
            </div>
          </div>
        </div>`;
    }
    return `
      <div class="card" tabindex="0" data-uuid="${img.uuid}" style="${borderStyle}">
        <div style="position:relative">
          <img data-im-uuid="${img.uuid}" loading="lazy" alt="${stem}">
          ${genBadge}
        </div>
        <div class="card-body">
          <div class="card-name">${stem}</div>
          <div class="card-root-name" style="font-size:var(--im-font-size-xs);color:var(--im-text-muted);margin-bottom:2px">${img.root_name}</div>
          <div style="display:flex;gap:var(--im-space-2);margin-top:4px;">
            <button onclick="event.stopPropagation();sendToComfy('${img.uuid}',this)"
              class="btn-secondary btn-sm btn-flex">
              Send to Comfy
            </button>
            <button onclick="event.stopPropagation();openTree('${img.root_uuid}','${img.root_name}','${img.uuid}')"
              class="btn-text btn-sm btn-flex">
              Lineage
            </button>
          </div>
        </div>
      </div>`;
  };
  let sort = localStorage.getItem('imageManager.flatSort') || 'date-desc';
  if (_orphanMode && !_userPickedSort) sort = 'best-match';
  const sorted = _sortImages(images, sort);
  let html;
  if (sort === 'date-desc' || sort === 'date-asc') {
    const byDate = {};
    for (const img of sorted) {
      const date = localDateKey(img.created_at) || 'Unknown date';
      (byDate[date] = byDate[date] || []).push(img);
    }
    html = Object.entries(byDate)
      .map(([date, imgs]) => `
        <div class="date-group">
          <div class="date-label collapsible" onclick="this.closest('.date-group').classList.toggle('collapsed')">
            <span class="collapse-chevron">${icon('chevron-down', { size: ICON_SIZE_SM })}</span>${date}
          </div>
          <div class="grid">${imgs.map(cardHtml).join('')}</div>
        </div>
      `).join('');
  } else {
    html = `<div class="grid">${sorted.map(cardHtml).join('')}</div>`;
  }
  content.innerHTML = html;
  observeLazyImages(content);
}

// ── Filmstrip mode ───────────────────────────────────────────────

function toggleFilmstripMode() {
  _filmstripMode ? exitFilmstripMode() : enterFilmstripMode();
}

// Clears filmstrip mode's flag/UI without triggering a re-render — used when
// switching directly into another mode, where the caller is about to render
// its own content. Calling exitFilmstripMode() there would fire a redundant
// _dispatchView() that races the new mode's render and can win, leaving the
// grid showing the wrong view while the toolbar shows the right one active.
function _clearFilmstripModeUI() {
  if (!_filmstripMode) return;
  _filmstripMode = false;
  document.getElementById('filmstrip-btn').classList.remove('active');
  setViewLabel(document.getElementById('filmstrip-btn'), 'Filmstrip', false);
}

function exitFilmstripMode() {
  _clearFilmstripModeUI();
  _dispatchView();
}

async function enterFilmstripMode() {
  clearSelection();
  _clearClusterModeUI();
  if (_orphanMode) {
    _orphanMode = false;
    document.getElementById('orphan-btn').classList.remove('active');
    setViewLabel(document.getElementById('orphan-btn'), 'Orphans', false);
  }
  if (_flatMode) {
    _flatMode = false;
    document.getElementById('flat-btn').classList.remove('active');
    setViewLabel(document.getElementById('flat-btn'), 'Flat', false);
    _hideSortSelect();
  }
  _filmstripMode = true;
  localStorage.setItem('imageManager.viewMode', 'filmstrip');
  document.getElementById('filmstrip-btn').classList.add('active');
  setViewLabel(document.getElementById('filmstrip-btn'), 'Filmstrip', true);
  await renderFilmstrip();
}

async function renderFilmstrip() {
  const resp = await fetch('/image-manager/api/leaf-strips' + _buildFilterParams());
  const strips = await resp.json();
  const content = document.getElementById('content');
  if (strips.length === 0) {
    const msg = _folderFilterActive(_activeFilter)
      ? 'No images in this folder.'
      : 'No images yet. Save some with ManagedSaveImage.';
    content.innerHTML = `<div class="empty">${msg}</div>`;
    return;
  }

  const stemOf = name => name.replace(/\.[^.]+$/, '');
  const renderStripRow = strip => {
    const thumbHtml = strip.images.map((img, i) => {
      _cardData[img.uuid] = {lbUuid: img.uuid, name: strip.root_name, lbRoot: strip.leaf_uuid, chainRoot: strip.root_uuid, hasParent: false, is_forked_root: !!img.is_forked_root};
          return `<div class="${_filmstripThumbClass(img, i, _activeFilter)}" data-uuid="${img.uuid}">
        <img data-im-uuid="${img.uuid}" loading="lazy" alt="${strip.root_name}">
      </div>`;
    }).join('');
    return `
      <div class="filmstrip-row">
        <div class="filmstrip-row-header">${strip.root_name} / ${stemOf(strip.leaf_name)} – Gen ${strip.generation}</div>
        <div class="filmstrip-track">${thumbHtml}</div>
      </div>
    `;
  };

  const byDate = {};
  for (const strip of strips) {
    const date = localDateKey(strip.images[0].created_at) || 'Unknown date';
    (byDate[date] = byDate[date] || []).push(strip);
  }
  const html = Object.entries(byDate)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, dateStrips]) => `
      <div class="date-group">
        <div class="date-label">${date}</div>
        ${dateStrips.map(renderStripRow).join('')}
      </div>
    `).join('');
  content.innerHTML = html;
  observeLazyImages(content);
}

// ── Cluster mode ────────────────────────────────────────────────

const _chainColorCache = new Map();
function chainColor(rootUuid) {
  if (_chainColorCache.has(rootUuid)) return _chainColorCache.get(rootUuid);
  let h = 0;
  for (let i = 0; i < Math.min(6, rootUuid.length); i++) h = (h * 31 + rootUuid.charCodeAt(i)) & 0xffff;
  const color = `hsl(${h % 360}, 65%, 55%)`;
  _chainColorCache.set(rootUuid, color);
  return color;
}

function toggleClusterMode() {
  _clusterMode ? exitClusterMode() : enterClusterMode();
}

function toggleClusterGroup(i) {
  document.getElementById('cluster-group-' + i).classList.toggle('collapsed');
}

// See _clearFilmstripModeUI() for why this exists separately from exitClusterMode().
function _clearClusterModeUI() {
  if (!_clusterMode) return;
  _clusterMode = false;
  document.getElementById('cluster-btn').classList.remove('active');
  setViewLabel(document.getElementById('cluster-btn'), 'Cluster', false);
  document.getElementById('cluster-progress').style.display = 'none';
}

function exitClusterMode() {
  _clearClusterModeUI();
  _dispatchView();
}

async function enterClusterMode() {
  clearSelection();
  _clearFilmstripModeUI();
  if (_orphanMode) {
    _orphanMode = false;
    document.getElementById('orphan-btn').classList.remove('active');
    setViewLabel(document.getElementById('orphan-btn'), 'Orphans', false);
  }
  if (_flatMode) {
    _flatMode = false;
    document.getElementById('flat-btn').classList.remove('active');
    setViewLabel(document.getElementById('flat-btn'), 'Flat', false);
    _hideSortSelect();
  }
  _clusterMode = true;
  const btn = document.getElementById('cluster-btn');
  btn.classList.add('active');
  btn.textContent = 'Clustering…';

  const progressEl = document.getElementById('cluster-progress');
  const bar = document.getElementById('cluster-bar');
  const label = document.getElementById('cluster-backend-label');
  const content = document.getElementById('content');

  progressEl.style.display = 'block';
  content.innerHTML = '';
  bar.value = 0;
  label.textContent = '';

  try {
    const kScale = parseFloat(localStorage.getItem('imageManager.clusterKScale') || '1');
    const clusterParams = new URLSearchParams(_buildFilterParams().replace(/^\?/, ''));
    clusterParams.set('k_scale', kScale.toFixed(4));
    const resp = await fetch('/image-manager/api/cluster?' + clusterParams.toString(), {method: 'POST'});
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let clusters = null;

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buf += decoder.decode(value, {stream: true});
      const chunks = buf.split('\n\n');
      buf = chunks.pop();
      for (const chunk of chunks) {
        if (!chunk.startsWith('data:')) continue;
        const ev = JSON.parse(chunk.slice(5).trim());
        if (ev.status === 'backend') {
          label.textContent = ev.msg;
        } else if (ev.status === 'progress') {
          bar.max = ev.total;
          bar.value = ev.current;
        } else if (ev.status === 'done') {
          clusters = ev.clusters;
        }
      }
    }

    progressEl.style.display = 'none';
    setViewLabel(btn, 'Cluster', true);

    if (!clusters || Object.keys(clusters).length === 0) {
      content.innerHTML = '<div class="empty">No images to cluster.</div>';
      return;
    }

    const html = Object.entries(clusters)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([label_id, items], i) => {
        const cardHtml = items.map(item => {
          const borderStyle = item.orphan
            ? 'border: 3px dashed var(--im-text-dim);'
            : `border: 3px solid ${chainColor(item.root_uuid)};`;
          const badge = item.orphan ? '' : `<span class="gen-badge" style="--chain-color:${chainColor(item.root_uuid)}">G${item.generation}</span>`;
          const rootName = item.filename ? item.filename.split('/').slice(-2, -1)[0] || item.filename : '';
          const shortName = item.filename ? item.filename.split('/').pop().replace(/\.[^.]+$/, '') : item.uuid.slice(0, 8);
          _cardData[item.uuid] = {lbUuid: item.uuid, name: rootName, lbRoot: item.root_uuid, chainRoot: item.root_uuid, hasParent: !!item.parent_uuid};
          return `
            <div class="card" tabindex="0" data-uuid="${item.uuid}" style="${borderStyle}">
              ${badge}
              <img data-im-uuid="${item.uuid}" loading="lazy" alt="${escHtml(rootName)}">
              <div class="card-body">
                <div class="card-name">${rootName}</div>
                <div class="card-tip">${shortName}</div>
                <div style="display:flex;gap:var(--im-space-2);margin-top:4px;">
                  <button onclick="event.stopPropagation();sendToComfy('${item.uuid}',this)"
                    class="btn-secondary btn-sm btn-flex">
                    Send to Comfy
                  </button>
                  <button onclick="event.stopPropagation();openTree('${item.root_uuid}','${rootName}','${item.uuid}')"
                    class="btn-text btn-sm btn-flex">
                    Lineage
                  </button>
                </div>
              </div>
            </div>`;
        }).join('');
        return `
          <div class="date-group" id="cluster-group-${i}">
            <div class="date-label collapsible" onclick="toggleClusterGroup(${i})">
              <span class="collapse-chevron">${icon('chevron-down', { size: ICON_SIZE_SM })}</span>
              Cluster ${i + 1} &middot; ${items.length} image${items.length !== 1 ? 's' : ''}
            </div>
            <div class="grid">${cardHtml}</div>
          </div>
        `;
      }).join('');
    content.innerHTML = html;
    observeLazyImages(content);
  } catch (e) {
    progressEl.style.display = 'none';
    btn.classList.remove('active');
    setViewLabel(btn, 'Cluster', false);
    _clusterMode = false;
    content.innerHTML = `<div class="empty">Clustering failed: ${e}</div>`;
  }
}

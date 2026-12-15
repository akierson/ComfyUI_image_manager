
let _dragEnterCount = 0;

document.addEventListener('dragenter', e => {
  if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
  _dragEnterCount++;
  document.getElementById('drop-overlay').classList.add('active');
});

document.addEventListener('dragleave', e => {
  if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
  _dragEnterCount--;
  if (_dragEnterCount <= 0) {
    _dragEnterCount = 0;
    document.getElementById('drop-overlay').classList.remove('active');
  }
});

document.addEventListener('dragover', e => {
  if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault();
});

document.addEventListener('drop', async e => {
  if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  _dragEnterCount = 0;
  document.getElementById('drop-overlay').classList.remove('active');
  const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  for (const file of files) {
    const fd = new FormData();
    fd.append('file', file);
    await fetch('/image-manager/api/import', { method: 'POST', body: fd });
  }
  await load();
});

const _savedView = localStorage.getItem('imageManager.viewMode');
if (!_savedView || _savedView === 'grid') localStorage.setItem('imageManager.viewMode', 'flat');
let _filmstripMode = _savedView === 'filmstrip';
let _flatMode = _savedView !== 'filmstrip';
let _clusterMode = false;
let _orderMode = false;
let _orphanMode = false;
let _searchQuery = '';
let _searchDebounce = null;
let _orphanMatches = {};
let _orphanMatchesFetched = false;
let _userPickedSort = false;

function _sortImages(imgs, sort) {
  sort = sort || localStorage.getItem('imageManager.flatSort') || 'date-desc';
  const copy = [...imgs];
  switch (sort) {
    case 'date-asc':  copy.sort((a, b) => a.created_at.localeCompare(b.created_at)); break;
    case 'name-asc':  copy.sort((a, b) => a.filename.localeCompare(b.filename)); break;
    case 'name-desc': copy.sort((a, b) => b.filename.localeCompare(a.filename)); break;
    case 'best-match':
      copy.sort((a, b) => {
        const aScore = _orphanMatches[a.uuid] ? _orphanMatches[a.uuid][0].score : null;
        const bScore = _orphanMatches[b.uuid] ? _orphanMatches[b.uuid][0].score : null;
        if (aScore == null && bScore == null) return b.created_at.localeCompare(a.created_at);
        if (aScore == null) return 1;
        if (bScore == null) return -1;
        return bScore - aScore;
      });
      break;
    case 'gen-asc':
      copy.sort((a, b) => {
        if (a.orphan !== b.orphan) return a.orphan ? -1 : 1;
        return a.generation - b.generation;
      });
      break;
    case 'gen-desc':
      copy.sort((a, b) => {
        const aKey = a.orphan ? 0.5 : a.generation;
        const bKey = b.orphan ? 0.5 : b.generation;
        return bKey - aKey;
      });
      break;
    default:          copy.sort((a, b) => b.created_at.localeCompare(a.created_at)); break;
  }
  return copy;
}

const _sortSelect = document.getElementById('sort-select');
_sortSelect.value = localStorage.getItem('imageManager.flatSort') || 'date-desc';
_sortSelect.addEventListener('change', function() {
  _userPickedSort = true;
  localStorage.setItem('imageManager.flatSort', this.value);
  _dispatchView();
});

function _showSortSelect() { _sortSelect.style.display = ''; }
function _hideSortSelect() { _sortSelect.style.display = 'none'; }

document.getElementById('search-input').addEventListener('input', function() {
  clearTimeout(_searchDebounce);
  const q = this.value.trim();
  document.getElementById('search-clear-btn').style.display = this.value ? 'block' : 'none';
  _searchDebounce = setTimeout(() => {
    if (q) enterSearchMode(q);
    else exitSearchMode();
  }, 300);
});

document.getElementById('search-clear-btn').addEventListener('click', () => {
  const input = document.getElementById('search-input');
  input.value = '';
  input.focus();
  document.getElementById('search-clear-btn').style.display = 'none';
  exitSearchMode();
});

async function enterSearchMode(q) {
  _searchQuery = q;
  const params = new URLSearchParams({q});
  if (_activeFilter.rootName) params.set('root_name', _activeFilter.rootName);
  if (_activeFilter.rootPrefix) params.set('root_prefix', _activeFilter.rootPrefix);
  const resp = await fetch('/image-manager/api/search?' + params.toString());
  const images = await resp.json();
  const content = document.getElementById('content');
  ['flat-btn', 'filmstrip-btn', 'cluster-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.disabled = true; el.style.opacity = '0.4'; }
  });
  if (images.length === 0) {
    content.innerHTML = `<div class="empty">No results for "${escHtml(q)}".</div>`;
    return;
  }
  const cardHtml = img => {
    const stem = img.filename.split('/').pop().replace(/\.[^.]+$/, '');
    _cardData[img.uuid] = {lbUuid: img.uuid, name: img.root_name, lbRoot: img.root_uuid, chainRoot: img.root_uuid, hasParent: !!img.parent_uuid};
    return `
      <div class="card" tabindex="0" data-uuid="${img.uuid}">
        <img data-im-uuid="${img.uuid}" loading="lazy" alt="${escHtml(stem)}">
        <div class="card-body">
          <div class="card-name">${escHtml(img.root_name)}</div>
          <div style="font-size:var(--im-font-size-xs);color:var(--im-text-muted);margin-bottom:2px">${escHtml(stem)}</div>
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
  content.innerHTML = `<div class="grid">${images.map(cardHtml).join('')}</div>`;
  observeLazyImages(content);
}

function exitSearchMode() {
  _searchQuery = '';
  ['flat-btn', 'filmstrip-btn', 'cluster-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.disabled = false; el.style.opacity = ''; }
  });
  _dispatchView();
}

async function _dispatchView() {
  if (_clusterMode) await enterClusterMode();
  else if (_orderMode) await renderOrderChecker();
  else if (_filmstripMode) await renderFilmstrip();
  else if (_orphanMode) { await renderFlat(); await _loadOrphanMatches(); }
  else await enterFlatMode();
}

async function loadMergeNotices() {
  const notices = await fetch('/image-manager/api/merge-notices').then(r => r.json());
  const container = document.getElementById('merge-notices');
  container.innerHTML = notices.map(n => `
    <div class="merge-notice" data-id="${n.id}">
      <span>${plural(n.merged_count, 'image')} auto-merged into existing folder '${escHtml(n.root_name)}' from a previous save.</span>
      <button onclick="dismissMergeNotice('${n.id}')" title="Dismiss" aria-label="Dismiss">${icon('x', { size: 14 })}</button>
    </div>`).join('');
}

async function dismissMergeNotice(id) {
  await fetch(`/image-manager/api/merge-notices/${id}`, { method: 'DELETE' });
  const el = document.querySelector(`.merge-notice[data-id="${id}"]`);
  if (el) el.remove();
}

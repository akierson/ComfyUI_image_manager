
// ── Order Checker Mode ───────────────────────────────────────────

function toggleOrderMode() {
  _orderMode ? exitOrderMode() : enterOrderMode();
}

function exitOrderMode() {
  _orderMode = false;
  document.getElementById('order-btn').classList.remove('active');
  document.getElementById('order-btn').textContent = 'Order';
  enterFlatMode();
}

function enterOrderMode() {
  _clearClusterModeUI();
  _clearFilmstripModeUI();
  if (_orphanMode) {
    _orphanMode = false;
    document.getElementById('orphan-btn').classList.remove('active');
    document.getElementById('orphan-btn').textContent = 'Orphans';
  }
  if (_flatMode) {
    _flatMode = false;
    document.getElementById('flat-btn').classList.remove('active');
    document.getElementById('flat-btn').textContent = 'Flat';
    _hideSortSelect();
  }
  _orderMode = true;
  const btn = document.getElementById('order-btn');
  btn.classList.add('active');
  btn.innerHTML = 'Order ' + icon('check', { size: 14 });
  renderOrderChecker();
}

// ── Orphan Filter Mode ───────────────────────────────────────────

function toggleOrphanMode() {
  _orphanMode ? exitOrphanMode() : enterOrphanMode();
}

function exitOrphanMode() {
  _orphanMode = false;
  document.getElementById('orphan-btn').classList.remove('active');
  document.getElementById('orphan-btn').textContent = 'Orphans';
  _dispatchView();
}

async function enterOrphanMode() {
  clearSelection();
  if (_filmstripMode) {
    _filmstripMode = false;
    document.getElementById('filmstrip-btn').classList.remove('active');
    document.getElementById('filmstrip-btn').textContent = 'Filmstrip';
  }
  if (_clusterMode) {
    _clusterMode = false;
    document.getElementById('cluster-btn').classList.remove('active');
    document.getElementById('cluster-btn').textContent = 'Cluster';
    document.getElementById('cluster-progress').style.display = 'none';
  }
  if (_orderMode) {
    _orderMode = false;
    document.getElementById('order-btn').classList.remove('active');
    document.getElementById('order-btn').textContent = 'Order';
  }
  _flatMode = true;
  _orphanMode = true;
  _orphanMatchesFetched = false;
  document.getElementById('flat-btn').classList.add('active');
  document.getElementById('flat-btn').innerHTML = 'Flat ' + icon('check', { size: 14 });
  _showSortSelect();
  document.getElementById('orphan-btn').classList.add('active');
  document.getElementById('orphan-btn').innerHTML = 'Orphans ' + icon('check', { size: 14 });
  if (!_userPickedSort) _sortSelect.value = 'best-match';
  await _loadOrphanMatches(); // fetches scores so renderFlat can sort by best-match
  await renderFlat();
  await _loadOrphanMatches(); // cards now exist; attaches the candidate strips
}

async function _loadOrphanMatches() {
  if (!_orphanMode) return;
  if (!_orphanMatchesFetched) {
    try {
      const threshold = localStorage.getItem('imageManager.matchThreshold') || '0.3';
      const resp = await fetch('/image-manager/api/orphan-matches?threshold=' + encodeURIComponent(threshold));
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let matches = {};
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buf += decoder.decode(value, {stream: true});
        const chunks = buf.split('\n\n');
        buf = chunks.pop();
        for (const chunk of chunks) {
          if (!chunk.startsWith('data:')) continue;
          const ev = JSON.parse(chunk.slice(5).trim());
          if (ev.status === 'done') matches = ev.matches;
        }
      }
      _orphanMatches = matches;
    } catch (e) {
      _orphanMatches = {};
    }
    _orphanMatchesFetched = true;
  }
  if (!_orphanMode) return;
  for (const [orphanUuid, candidates] of Object.entries(_orphanMatches)) {
    const card = document.querySelector(`.card[data-uuid="${orphanUuid}"]`);
    if (!card) continue;
    const strip = document.createElement('div');
    strip.className = 'orphan-match-strip';
    strip.innerHTML = candidates.map(c => `
      <div class="orphan-match-candidate" onclick="_onOrphanMatchClick(event, '${orphanUuid}', '${c.uuid}')">
        <img data-im-match-uuid="${c.uuid}" src="/image-manager/api/image/${c.uuid}" alt="match candidate">
        <span class="orphan-match-score">${c.score.toFixed(2)}</span>
      </div>
    `).join('');
    card.appendChild(strip);
  }
}

function _onOrphanMatchClick(event, orphanUuid, candidateUuid) {
  event.stopPropagation();
  _commitOrphanMatch(orphanUuid, candidateUuid);
}

let _orphanMatchFlow = false;

function _commitOrphanMatch(orphanUuid, candidateUuid) {
  _orphanMatchFlow = true;
  _selectedUUIDs = new Set([orphanUuid]);
  _pendingParentUuid = candidateUuid;
  document.getElementById('selection-bar').classList.add('open');
  document.getElementById('pick-parent-message').style.display = 'none';
  document.getElementById('pick-parent-cancel-btn').style.display = 'none';
  document.getElementById('pick-parent-confirm-msg').textContent =
    'Link this orphan as a child of the selected candidate?';
  document.getElementById('pick-parent-confirm-yes').onclick = () => {
    document.getElementById('pick-parent-confirm').style.display = 'none';
    _orphanMatchFlow = false;
    _doSetParentsBatch(_pendingParentUuid);
  };
  document.getElementById('pick-parent-confirm').style.display = '';
}

const _skippedViolations = new Set();

async function renderOrderChecker() {
  const content = document.getElementById('content');
  const scrollY = window.scrollY;
  content.innerHTML = '<div class="empty">Loading order violations…</div>';
  let violations;
  try {
    const resp = await fetch('/image-manager/api/order-violations');
    violations = await resp.json();
  } catch (e) {
    content.innerHTML = `<div class="empty">Failed to load violations: ${e}</div>`;
    return;
  }
  const visible = violations.filter(v => !_skippedViolations.has(v.parent_uuid + ':' + v.child_uuid));
  if (visible.length === 0) {
    content.innerHTML = '<div class="empty">No order violations found — all parent→child links are in chronological order.</div>';
    window.scrollTo(0, scrollY);
    return;
  }
  content.innerHTML = visible.map(v => `
    <div class="order-violation-card" id="ovc-${v.child_uuid}">
      <div class="order-violation-pair">
        <div class="order-violation-row">
          <img class="order-violation-thumb" data-im-uuid="${v.parent_uuid}" alt="">
          <div class="order-violation-info">
            <div>${escHtml(v.parent_filename || v.parent_uuid.slice(0, 8))} <em style="color:var(--im-text-muted)">(parent)</em></div>
            <div class="ts">${v.parent_created_at} ← newer · wrong direction</div>
          </div>
        </div>
        <div class="order-violation-arrow">↓ assigned as parent of</div>
        <div class="order-violation-row">
          <img class="order-violation-thumb" data-im-uuid="${v.child_uuid}" alt="">
          <div class="order-violation-info">
            <div>${escHtml(v.child_filename || v.child_uuid.slice(0, 8))} <em style="color:var(--im-text-muted)">(child)</em></div>
            <div class="ts">${v.child_created_at} ← older</div>
          </div>
        </div>
      </div>
      <div class="order-violation-suggestion">
        Promote: <strong>${escHtml(v.suggested_filename || v.suggested_uuid.slice(0, 8))}</strong> becomes parent of all siblings
      </div>
      <div class="order-violation-actions">
        <button class="order-swap-btn" onclick="promoteOrderViolation(${escHtml(JSON.stringify(v))})">Promote ${icon('arrow-up', { size: 14 })}</button>
        <button class="order-skip-btn" onclick="skipOrderViolation('${v.parent_uuid}','${v.child_uuid}')">Skip</button>
      </div>
    </div>
  `).join('');
  observeLazyImages(content);
  window.scrollTo(0, scrollY);
}

async function promoteOrderViolation(v) {
  try {
    const scrollY = window.scrollY;
    const resp = await fetch('/image-manager/api/promote-child', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({parent_uuid: v.parent_uuid, promoted_uuid: v.suggested_uuid}),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      showToast(err.reason || 'Promote failed', 'error');
      return;
    }
    await renderOrderChecker();
    window.scrollTo(0, scrollY);
  } catch (e) {
    showToast('Promote failed: ' + e, 'error');
  }
}

function skipOrderViolation(parentUuid, childUuid) {
  _skippedViolations.add(parentUuid + ':' + childUuid);
  document.getElementById('ovc-' + childUuid)?.remove();
  const content = document.getElementById('content');
  if (!content.querySelector('.order-violation-card')) {
    content.innerHTML = '<div class="empty">No order violations found — all parent→child links are in chronological order.</div>';
  }
}

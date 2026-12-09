// ── Card data registry + event delegation ───────────────────────

let _cardData = {};

let _clickTimer = null;
let _clickTimerCard = null;

document.getElementById('content').addEventListener('click', function(e) {
  if (e.target.closest('button')) return;
  const card = e.target.closest(_SELECTABLE);
  if (!card) { clearSelection(); return; }
  const uuid = card.dataset.uuid;
  if (!_cardData[uuid]) return;

  if (_pickingParent && !_selectedUUIDs.has(uuid)) {
    if (_selectedUUIDs.size === 0) {
      // No children selected yet — add this as first child
      _selectedUUIDs.add(uuid);
      card.classList.add('card-selected');
      _selectionAnchor = uuid;
      _updateSelectionBar();
    } else {
      _commitPickParent(uuid);
    }
    return;
  }

  if (e.shiftKey) {
    // Flush any pending plain-click so the anchor is set before range-selecting
    if (_clickTimer && _clickTimerCard) {
      clearTimeout(_clickTimer);
      const pc = _clickTimerCard; _clickTimer = null; _clickTimerCard = null;
      const pu = pc.dataset.uuid;
      clearSelection();
      _selectedUUIDs.add(pu); pc.classList.add('card-selected'); _selectionAnchor = pu; _updateSelectionBar();
    }
    _rangeSelect(uuid);
    return;
  }

  if (e.ctrlKey || e.metaKey) {
    _toggleCardSelection(uuid, card);
    _selectionAnchor = uuid;
    return;
  }

  // Plain click: 200ms timer to distinguish from dblclick; replaces selection
  if (_clickTimerCard === card) clearTimeout(_clickTimer);
  _clickTimerCard = card;
  _clickTimer = setTimeout(() => {
    _clickTimer = null; _clickTimerCard = null;
    clearSelection();
    _selectedUUIDs.add(uuid);
    card.classList.add('card-selected');
    _selectionAnchor = uuid;
    _updateSelectionBar();
  }, 200);
});

document.getElementById('content').addEventListener('dblclick', function(e) {
  if (e.target.closest('button')) return;
  const card = e.target.closest(_SELECTABLE);
  if (!card) return;
  const uuid = card.dataset.uuid;
  const d = _cardData[uuid];
  if (!d) return;
  if (_clickTimerCard === card) { clearTimeout(_clickTimer); _clickTimer = null; _clickTimerCard = null; }
  openLightbox(d.lbUuid, d.name, d.lbRoot);
});

// ── Always-on selection ──────────────────────────────────────────

const _SELECTABLE = '.card[data-uuid], .filmstrip-thumb[data-uuid]';

let _selectedUUIDs = new Set();
let _selectionAnchor = null;
let _pickingParent = false;
let _pendingParentUuid = null;

function clearSelection() {
  _selectedUUIDs.clear();
  _selectionAnchor = null;
  document.querySelectorAll('.card.card-selected, .filmstrip-thumb.card-selected').forEach(c => c.classList.remove('card-selected'));
  _updateSelectionBar();
}

function _updateSelectionBar() {
  const bar = document.getElementById('selection-bar');
  if (_pickingParent) {
    bar.classList.add('open');
    document.getElementById('pick-parent-message').style.display = '';
    document.getElementById('pick-parent-cancel-btn').style.display = '';
  } else {
    bar.classList.remove('open');
    document.getElementById('pick-parent-message').style.display = 'none';
    document.getElementById('pick-parent-cancel-btn').style.display = 'none';
    document.getElementById('pick-parent-confirm').style.display = 'none';
  }
}

const LINK_MODE_CHILD_TOAST = 'Select a child image first';
const LINK_MODE_PARENT_PROMPT = 'Now select the parent image — Esc to cancel';
document.getElementById('pick-parent-message').textContent = LINK_MODE_PARENT_PROMPT;

function enterPickParentPhase() {
  _pickingParent = true;
  document.body.classList.add('picking-parent');
  if (_selectedUUIDs.size === 0) showToast(LINK_MODE_CHILD_TOAST, false);
  _updateSelectionBar();
}

function cancelPickParentPhase() {
  _pickingParent = false;
  _pendingParentUuid = null;
  document.body.classList.remove('picking-parent');
  _updateSelectionBar();
}

function cancelPickParentConfirm() {
  _pendingParentUuid = null;
  document.getElementById('pick-parent-confirm').style.display = 'none';
  if (_orphanMatchFlow) {
    _orphanMatchFlow = false;
    clearSelection();
    return;
  }
  document.getElementById('pick-parent-message').style.display = '';
  document.getElementById('pick-parent-cancel-btn').style.display = '';
}

async function _doSetParentsBatch(parentUuid) {
  const pairs = [..._selectedUUIDs].map(u => ({child_uuid: u, parent_uuid: parentUuid}));
  const resp = await fetch('/image-manager/api/set-parents-batch', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({pairs}),
  });
  const data = await resp.json();
  cancelPickParentPhase();
  clearSelection();
  if (data.errors && data.errors.length > 0) {
    showToast(`Could not link ${plural(data.errors.length, 'image')} (linked ${data.results.length}). Select and link again`, true);
  } else {
    showToast(`Linked ${plural(data.results.length, 'image')}`, false);
  }
  _dispatchView();
}

async function _commitPickParent(parentUuid) {
  const haveParent = [..._selectedUUIDs].filter(u => _cardData[u]?.hasParent);
  if (haveParent.length > 0) {
    _pendingParentUuid = parentUuid;
    document.getElementById('pick-parent-confirm-msg').textContent =
      `${haveParent.length} image${haveParent.length !== 1 ? 's' : ''} already have parents — reassign?`;
    document.getElementById('pick-parent-confirm-yes').onclick = () => {
      document.getElementById('pick-parent-confirm').style.display = 'none';
      _doSetParentsBatch(_pendingParentUuid);
    };
    document.getElementById('pick-parent-confirm').style.display = '';
    document.getElementById('pick-parent-message').style.display = 'none';
    document.getElementById('pick-parent-cancel-btn').style.display = 'none';
  } else {
    await _doSetParentsBatch(parentUuid);
  }
}

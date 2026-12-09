
// ── Confirm dialog ───────────────────────────────────────────────

// Settles the open request, if any.
let _confirmSettle = null;

// Resolves true on the confirm button; false on Cancel, Escape or a backdrop click.
function confirmDialog({ title, body, confirmLabel, danger = false }) {
  if (_confirmSettle) _confirmSettle(false);
  const overlay = document.getElementById('confirm-dialog');
  const cancel = document.getElementById('confirm-dialog-cancel');
  const ok = document.getElementById('confirm-dialog-ok');
  document.getElementById('confirm-dialog-title').textContent = title;
  document.getElementById('confirm-dialog-body').textContent = body;
  ok.textContent = confirmLabel;
  ok.className = danger ? 'btn-danger' : 'btn';

  return new Promise(resolve => {
    // Capture on window so page shortcuts (Escape clears the selection) never
    // see keys while the dialog is open. Button activation is unaffected.
    const onKey = e => {
      e.stopPropagation();
      if (e.key !== 'Escape') return;
      e.preventDefault();
      _confirmSettle(false);
    };
    _confirmSettle = result => {
      _confirmSettle = null;
      window.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('open');
      resolve(result);
    };
    cancel.onclick = () => _confirmSettle(false);
    ok.onclick = () => _confirmSettle(true);
    overlay.onclick = e => { if (e.target === overlay) _confirmSettle(false); };
    window.addEventListener('keydown', onKey, true);
    overlay.classList.add('open');
    // Inside the Vue shell the menu click leaves focus in the parent document.
    window.focus();
    cancel.focus();
  });
}

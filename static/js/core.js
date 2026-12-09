// Apply display settings immediately to avoid flash
if (localStorage.getItem('imageManager.hideGenBadges') === 'true')
  document.body.classList.add('hide-gen-badges');
if (localStorage.getItem('imageManager.hideChainColor') === 'true')
  document.body.classList.add('hide-chain-color');

// "1 image", "3 images". Regular plurals only.
function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

let _toastTimer = null;
function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.toggle('error', isError);
  t.classList.toggle('success', !isError);
  t.classList.add('visible');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('visible'), 2500);
}

function sendToComfy(uuid, btn) {
  const idleLabel = btn ? btn.textContent.trim() : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  fetch(`/image-manager/api/send-to-comfy/${uuid}`, { method: 'POST' })
    .then(r => { if (!r.ok) throw new Error('fetch failed'); return r.json(); })
    .then(() => {
      showToast('Loaded in ComfyUI ✓');
    })
    .catch(() => {
      showToast('Could not load the workflow. Check that the image has one and try again', true);
    })
    .finally(() => {
      if (btn) { btn.disabled = false; btn.textContent = idleLabel || 'Send to Comfy'; }
    });
}

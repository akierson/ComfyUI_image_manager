
// ── Settings Drawer ─────────────────────────────────────────────

function kScaleMultiplier(sliderVal) {
  // log scale: slider 0→100 maps multiplier 0.1→10, with 1.0 at slider 50
  return 0.1 * Math.pow(100, sliderVal / 100);
}

function onKScaleInput(val) {
  const multiplier = kScaleMultiplier(Number(val));
  const display = multiplier.toFixed(2) + '×';
  document.getElementById('settings-k-scale-readout').textContent = display;
  localStorage.setItem('imageManager.clusterKScale', String(multiplier));
}

function onEnforceChronologicalChange(checked) {
  localStorage.setItem('imageManager.enforceChronological', String(checked));
}

function onMatchThresholdInput(val) {
  const threshold = Number(val) / 100;
  document.getElementById('settings-match-threshold-readout').textContent = threshold.toFixed(2);
  localStorage.setItem('imageManager.matchThreshold', String(threshold));
}

function initSettingsDrawer() {
  const stored = localStorage.getItem('imageManager.clusterKScale');
  const multiplier = stored ? parseFloat(stored) : 1.0;
  const sliderVal = stored
    ? Math.round(100 * Math.log(multiplier / 0.1) / Math.log(100))
    : 50;
  const clampedVal = Math.max(0, Math.min(100, sliderVal));
  document.getElementById('settings-k-scale').value = clampedVal;
  document.getElementById('settings-k-scale-readout').textContent =
    multiplier.toFixed(2) + '×';
  if (!stored) localStorage.setItem('imageManager.clusterKScale', '1');
  const enforceStored = localStorage.getItem('imageManager.enforceChronological');
  document.getElementById('settings-enforce-chronological').checked = enforceStored === 'true';
  const thresholdStored = localStorage.getItem('imageManager.matchThreshold');
  const threshold = thresholdStored ? parseFloat(thresholdStored) : 0.3;
  document.getElementById('settings-match-threshold').value = Math.round(threshold * 100);
  document.getElementById('settings-match-threshold-readout').textContent = threshold.toFixed(2);
  if (!thresholdStored) localStorage.setItem('imageManager.matchThreshold', '0.3');
}

function _initDisplaySettings() {
  document.getElementById('settings-hide-gen-badges').checked =
    localStorage.getItem('imageManager.hideGenBadges') === 'true';
  document.getElementById('settings-hide-chain-color').checked =
    localStorage.getItem('imageManager.hideChainColor') === 'true';
  document.getElementById('settings-light-theme').checked =
    localStorage.getItem('imageManager.lightTheme') === 'true';
  document.getElementById('settings-theme-preset').value =
    document.documentElement.dataset.themePreset || '';
}

// Mirror the theme into the Vue shell, which hosts this page in an iframe.
function postThemeToShell() {
  const root = document.documentElement;
  window.parent.postMessage({
    type: 'im:theme',
    light: root.dataset.theme === 'light',
    preset: root.dataset.themePreset || '',
  }, window.location.origin);
}

document.getElementById('settings-hide-gen-badges').addEventListener('change', function() {
  document.body.classList.toggle('hide-gen-badges', this.checked);
  localStorage.setItem('imageManager.hideGenBadges', this.checked);
});
document.getElementById('settings-hide-chain-color').addEventListener('change', function() {
  document.body.classList.toggle('hide-chain-color', this.checked);
  localStorage.setItem('imageManager.hideChainColor', this.checked);
});
document.getElementById('settings-light-theme').addEventListener('change', function() {
  document.documentElement.dataset.theme = this.checked ? 'light' : 'dark';
  localStorage.setItem('imageManager.lightTheme', this.checked);
  postThemeToShell();
});

document.getElementById('settings-theme-preset').addEventListener('change', function() {
  if (this.value) {
    document.documentElement.dataset.themePreset = this.value;
    localStorage.setItem('imageManager.themePreset', this.value);
  } else {
    delete document.documentElement.dataset.themePreset;
    localStorage.removeItem('imageManager.themePreset');
  }
  postThemeToShell();
});

_initDisplaySettings();
postThemeToShell();

function openSettings() {
  document.getElementById('settings-drawer').classList.add('open');
  document.getElementById('drawer-backdrop').classList.add('open');
}
function closeSettings() {
  document.getElementById('settings-drawer').classList.remove('open');
  document.getElementById('drawer-backdrop').classList.remove('open');
}

// ── Import Drawer ───────────────────────────────────────────────

function openDrawer() {
  document.getElementById('import-drawer').classList.add('open');
  document.getElementById('drawer-backdrop').classList.add('open');
}
function closeDrawer() {
  document.getElementById('import-drawer').classList.remove('open');
  document.getElementById('drawer-backdrop').classList.remove('open');
}

async function startImport() {
  const path = document.getElementById('import-drawer-path').value.trim();
  if (!path) return;
  const btn = document.getElementById('import-drawer-go');
  const log = document.getElementById('import-drawer-log');
  btn.disabled = true;
  log.innerHTML = '';

  const appendLine = (status, text) => {
    const line = document.createElement('div');
    line.className = 'log-line ' + status;
    line.textContent = text;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  };

  try {
    const resp = await fetch('/image-manager/api/import-folder', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({path}),
    });
    if (!resp.ok) {
      appendLine('', `Error: ${await resp.text()}`);
      return;
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buf += decoder.decode(value, {stream: true});
      const events = buf.split('\n\n');
      buf = events.pop();
      for (const ev of events) {
        if (!ev.startsWith('data: ')) continue;
        const data = JSON.parse(ev.slice(6));
        if (data.status === 'done') {
          appendLine('done', `✓ ${data.msg}`);
        } else if (data.status === 'skip') {
          appendLine('skip', `– skip  ${data.msg}`);
        } else {
          appendLine('ok', `✓ moved ${data.msg}`);
        }
      }
    }
    _dispatchView();
  } catch (e) {
    appendLine('', `Error: ${e}`);
  } finally {
    btn.disabled = false;
  }
}

// Go-to-top button: #main-area is the scroll container (body is overflow:hidden).
function updateGoTopButton() {
  const main = document.getElementById('main-area');
  const btn = document.getElementById('go-top-btn');
  btn.classList.toggle('visible', main.scrollTop > main.clientHeight);
}
function goToTop() {
  document.getElementById('main-area').scrollTo({ top: 0, behavior: 'smooth' });
}
document.getElementById('main-area').addEventListener('scroll', updateGoTopButton, { passive: true });

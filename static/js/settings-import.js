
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
  initClusterScaleSetting();
  initChronologicalSetting();
  initMatchThresholdSetting();
}

function initClusterScaleSetting() {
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
}

function initChronologicalSetting() {
  const enforceStored = localStorage.getItem('imageManager.enforceChronological');
  document.getElementById('settings-enforce-chronological').checked = enforceStored === 'true';
}

function initMatchThresholdSetting() {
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

function applyBodyClassSetting(className, storageKey, on) {
  document.body.classList.toggle(className, on);
  localStorage.setItem(storageKey, on);
}

function applyLightTheme(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  localStorage.setItem('imageManager.lightTheme', light);
  postThemeToShell();
}

// An empty preset means the default palette.
function applyThemePreset(preset) {
  if (preset) {
    document.documentElement.dataset.themePreset = preset;
    localStorage.setItem('imageManager.themePreset', preset);
  } else {
    delete document.documentElement.dataset.themePreset;
    localStorage.removeItem('imageManager.themePreset');
  }
  postThemeToShell();
}

function bindDisplaySettings() {
  const onChange = (id, handler) => document.getElementById(id).addEventListener('change', function() { handler(this); });
  onChange('settings-hide-gen-badges',
    el => applyBodyClassSetting('hide-gen-badges', 'imageManager.hideGenBadges', el.checked));
  onChange('settings-hide-chain-color',
    el => applyBodyClassSetting('hide-chain-color', 'imageManager.hideChainColor', el.checked));
  onChange('settings-light-theme', el => applyLightTheme(el.checked));
  onChange('settings-theme-preset', el => applyThemePreset(el.value));
}

bindDisplaySettings();
_initDisplaySettings();
postThemeToShell();

// ── Drawers ─────────────────────────────────────────────────────

function setDrawerOpen(drawerId, open) {
  document.getElementById(drawerId).classList.toggle('open', open);
  document.getElementById('drawer-backdrop').classList.toggle('open', open);
}
function openSettings() { setDrawerOpen('settings-drawer', true); }
function closeSettings() { setDrawerOpen('settings-drawer', false); }
function openDrawer() { setDrawerOpen('import-drawer', true); }
function closeDrawer() { setDrawerOpen('import-drawer', false); }

// ── Folder Import ───────────────────────────────────────────────

// Splits buffered server-sent-event text into complete `data:` payloads and the unfinished tail.
function splitEventStream(buffer) {
  const events = buffer.split('\n\n');
  const rest = events.pop();
  const payloads = events.filter(ev => ev.startsWith('data: ')).map(ev => ev.slice(6));
  return { payloads, rest };
}

async function readImportEvents(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    const { payloads, rest } = splitEventStream(buf + decoder.decode(value, {stream: true}));
    buf = rest;
    for (const payload of payloads) onEvent(JSON.parse(payload));
  }
}

function importLogEntry(data) {
  if (data.status === 'done') return { status: 'done', text: `✓ ${data.msg}` };
  if (data.status === 'skip') return { status: 'skip', text: `– skip  ${data.msg}` };
  return { status: 'ok', text: `✓ moved ${data.msg}` };
}

function appendImportLine(log, status, text) {
  const line = document.createElement('div');
  line.className = 'log-line ' + status;
  line.textContent = text;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}

async function startImport() {
  const path = document.getElementById('import-drawer-path').value.trim();
  if (!path) return;
  const btn = document.getElementById('import-drawer-go');
  const log = document.getElementById('import-drawer-log');
  btn.disabled = true;
  log.innerHTML = '';

  try {
    const resp = await fetch('/image-manager/api/import-folder', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({path}),
    });
    if (!resp.ok) {
      appendImportLine(log, '', `Error: ${await resp.text()}`);
      return;
    }
    await readImportEvents(resp.body, data => {
      const { status, text } = importLogEntry(data);
      appendImportLine(log, status, text);
    });
    _dispatchView();
  } catch (e) {
    appendImportLine(log, '', `Error: ${e}`);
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

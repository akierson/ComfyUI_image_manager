// One unit test per responsibility in static/js/settings-import.js.
// Run: node --test tests/test_settings_import.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'settings-import.js'), 'utf8');

function mkEl() {
  const classes = new Set();
  return {
    listeners: {}, value: '', checked: false, textContent: '', style: {}, dataset: {},
    children: [], scrollTop: 0, scrollHeight: 42,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    addEventListener(t, f) { this.listeners[t] = f; },
    appendChild(child) { this.children.push(child); },
  };
}

// Loads the script into a fresh fake page; `posted` collects messages to the shell.
function load(store = {}) {
  const els = {};
  const posted = [];
  const ctx = {
    TextDecoder,
    window: { location: { origin: 'http://x' }, parent: { postMessage: (m) => posted.push({ ...m }) } },
    document: {
      documentElement: mkEl(), body: mkEl(), createElement: mkEl,
      getElementById: (id) => (els[id] ??= mkEl()),
    },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  vm.runInNewContext(src, ctx);
  posted.length = 0;
  return { ctx, els, posted, store };
}

describe('settings drawer values', () => {
  it('initClusterScaleSetting places the slider and stores the default', () => {
    const { ctx, els, store } = load();
    ctx.initClusterScaleSetting();
    assert.equal(els['settings-k-scale'].value, 50);
    assert.equal(els['settings-k-scale-readout'].textContent, '1.00×');
    assert.equal(store['imageManager.clusterKScale'], '1');
  });

  it('initChronologicalSetting checks the box from storage', () => {
    const { ctx, els } = load({ 'imageManager.enforceChronological': 'true' });
    ctx.initChronologicalSetting();
    assert.equal(els['settings-enforce-chronological'].checked, true);
  });

  it('initMatchThresholdSetting places the slider and stores the 0.3 default', () => {
    const { ctx, els, store } = load();
    ctx.initMatchThresholdSetting();
    assert.equal(els['settings-match-threshold'].value, 30);
    assert.equal(els['settings-match-threshold-readout'].textContent, '0.30');
    assert.equal(store['imageManager.matchThreshold'], '0.3');
  });
});

describe('settings drawer inputs', () => {
  it('initSettingsDrawer fills all three controls', () => {
    const { ctx, els } = load({ 'imageManager.enforceChronological': 'true' });
    ctx.initSettingsDrawer();
    assert.equal(els['settings-k-scale'].value, 50);
    assert.equal(els['settings-enforce-chronological'].checked, true);
    assert.equal(els['settings-match-threshold'].value, 30);
  });

  it('kScaleMultiplier maps the slider to a log scale', () => {
    const { ctx } = load();
    assert.equal(ctx.kScaleMultiplier(50).toFixed(2), '1.00');
    assert.equal(ctx.kScaleMultiplier(100).toFixed(2), '10.00');
  });

  it('onKScaleInput, onEnforceChronologicalChange and onMatchThresholdInput persist values', () => {
    const { ctx, els, store } = load();
    ctx.onKScaleInput('100');
    ctx.onEnforceChronologicalChange(true);
    ctx.onMatchThresholdInput('45');
    assert.equal(Number(store['imageManager.clusterKScale']).toFixed(2), '10.00');
    assert.equal(store['imageManager.enforceChronological'], 'true');
    assert.equal(store['imageManager.matchThreshold'], '0.45');
    assert.equal(els['settings-match-threshold-readout'].textContent, '0.45');
  });
});

describe('display settings', () => {
  it('_initDisplaySettings reflects stored choices in the controls', () => {
    const { ctx, els } = load({ 'imageManager.hideGenBadges': 'true' });
    ctx._initDisplaySettings();
    assert.equal(els['settings-hide-gen-badges'].checked, true);
    assert.equal(els['settings-light-theme'].checked, false);
  });

  it('applyBodyClassSetting toggles the class and stores the choice', () => {
    const { ctx, store } = load();
    ctx.applyBodyClassSetting('hide-gen-badges', 'imageManager.hideGenBadges', true);
    assert.ok(ctx.document.body.classList.contains('hide-gen-badges'));
    assert.equal(store['imageManager.hideGenBadges'], 'true');
  });

  it('applyLightTheme sets the theme, stores it and tells the shell', () => {
    const { ctx, posted, store } = load();
    ctx.applyLightTheme(true);
    assert.equal(ctx.document.documentElement.dataset.theme, 'light');
    assert.equal(store['imageManager.lightTheme'], 'true');
    assert.equal(posted.at(-1).light, true);
  });

  it('applyThemePreset sets or clears the preset and tells the shell', () => {
    const { ctx, posted, store } = load();
    ctx.applyThemePreset('nord');
    assert.equal(store['imageManager.themePreset'], 'nord');
    assert.equal(posted.at(-1).preset, 'nord');
    ctx.applyThemePreset('');
    assert.equal('themePreset' in ctx.document.documentElement.dataset, false);
    assert.equal('imageManager.themePreset' in store, false);
    assert.equal(posted.at(-1).preset, '');
  });

  it('bindDisplaySettings wires each control to its setting', () => {
    const { ctx, els, store } = load();
    for (const id of Object.keys(els)) els[id].listeners = {};
    ctx.bindDisplaySettings();
    els['settings-hide-chain-color'].listeners.change.call({ checked: true });
    assert.equal(store['imageManager.hideChainColor'], 'true');
    assert.ok(els['settings-hide-gen-badges'].listeners.change);
    assert.ok(els['settings-light-theme'].listeners.change);
    assert.ok(els['settings-theme-preset'].listeners.change);
  });
});

describe('drawers', () => {
  it('the settings and import open/close functions drive their own drawer', () => {
    const { ctx, els } = load();
    ctx.openSettings();
    ctx.openDrawer();
    assert.ok(els['settings-drawer'].classList.contains('open'));
    assert.ok(els['import-drawer'].classList.contains('open'));
    ctx.closeSettings();
    ctx.closeDrawer();
    assert.equal(els['settings-drawer'].classList.contains('open'), false);
    assert.equal(els['import-drawer'].classList.contains('open'), false);
  });

  it('setDrawerOpen opens and closes a drawer with the backdrop', () => {
    const { ctx, els } = load();
    ctx.setDrawerOpen('import-drawer', true);
    assert.ok(els['import-drawer'].classList.contains('open'));
    assert.ok(els['drawer-backdrop'].classList.contains('open'));
    ctx.setDrawerOpen('import-drawer', false);
    assert.equal(els['import-drawer'].classList.contains('open'), false);
    assert.equal(els['drawer-backdrop'].classList.contains('open'), false);
  });
});

describe('folder import', () => {
  it('startImport logs each event, refreshes the view and re-enables the button', async () => {
    const { ctx, els } = load();
    const chunks = [new TextEncoder().encode('data: {"status":"done","msg":"ok"}\n\n')];
    ctx.fetch = async () => ({
      ok: true,
      body: { getReader: () => ({ read: async () => ({ done: !chunks.length, value: chunks.shift() }) }) },
    });
    let refreshed = false;
    ctx._dispatchView = () => { refreshed = true; };
    ctx.document.getElementById('import-drawer-path').value = '/tmp/x';
    await ctx.startImport();
    assert.deepEqual(els['import-drawer-log'].children.map((c) => c.textContent), ['✓ ok']);
    assert.equal(refreshed, true);
    assert.equal(els['import-drawer-go'].disabled, false);
  });

  it('splitEventStream returns whole data payloads and keeps the partial tail', () => {
    const { ctx } = load();
    const { payloads, rest } = ctx.splitEventStream('data: {"a":1}\n\n: ping\n\ndata: {"b"');
    assert.deepEqual([...payloads], ['{"a":1}']);
    assert.equal(rest, 'data: {"b"');
  });

  it('importLogEntry words each status', () => {
    const { ctx } = load();
    const entry = (status) => ({ ...ctx.importLogEntry({ status, msg: 'a.png' }) });
    assert.deepEqual(entry('done'), { status: 'done', text: '✓ a.png' });
    assert.deepEqual(entry('skip'), { status: 'skip', text: '– skip  a.png' });
    assert.deepEqual(entry('moved'), { status: 'ok', text: '✓ moved a.png' });
  });

  it('appendImportLine adds a line and scrolls to it', () => {
    const { ctx } = load();
    const log = mkEl();
    ctx.appendImportLine(log, 'ok', 'hello');
    assert.equal(log.children[0].className, 'log-line ok');
    assert.equal(log.children[0].textContent, 'hello');
    assert.equal(log.scrollTop, 42);
  });

  it('readImportEvents reassembles events split across chunks', async () => {
    const { ctx } = load();
    const chunks = ['data: {"status":"sk', 'ip","msg":"a"}\n\ndata: {"status":"done","msg":"b"}\n\n']
      .map((s) => new TextEncoder().encode(s));
    const body = { getReader: () => ({ read: async () => ({ done: !chunks.length, value: chunks.shift() }) }) };
    const seen = [];
    await ctx.readImportEvents(body, (data) => seen.push(data.msg));
    assert.deepEqual(seen, ['a', 'b']);
  });
});

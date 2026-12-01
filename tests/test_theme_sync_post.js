// Legacy page posts im:theme to the Vue shell (design-language-vue-shell-theme, Phase 2).
// Run: node --test tests/test_theme_sync_post.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'settings-import.js'), 'utf8');

function load({ light = false, preset = '' } = {}) {
  const posted = [];
  const els = {};
  const mkEl = () => ({
    listeners: {}, value: '', checked: false, textContent: '', style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(t, f) { this.listeners[t] = f; },
  });
  const documentElement = { dataset: {} };
  if (preset) documentElement.dataset.themePreset = preset;
  documentElement.dataset.theme = light ? 'light' : 'dark';
  const store = { 'imageManager.lightTheme': String(light) };
  const win = { location: { origin: 'http://x' } };
  win.parent = { postMessage: (m, o) => posted.push([JSON.parse(JSON.stringify(m)), o]) };
  const ctx = {
    window: win,
    document: {
      documentElement, body: { classList: { toggle() {} } },
      getElementById: (id) => (els[id] ??= mkEl()),
    },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  vm.runInNewContext(src, ctx);
  return { els, posted, documentElement };
}

describe('im:theme post', () => {
  it('posts light and preset on load', () => {
    const { posted } = load({ light: true, preset: 'nord' });
    assert.deepEqual(posted.at(-1), [{ type: 'im:theme', light: true, preset: 'nord' }, 'http://x']);
  });

  it('posts light and preset after the preset select changes', () => {
    const { els, posted, documentElement } = load();
    els['settings-theme-preset'].value = 'dracula';
    els['settings-theme-preset'].listeners.change.call(els['settings-theme-preset']);
    assert.equal(documentElement.dataset.themePreset, 'dracula');
    assert.deepEqual(posted.at(-1), [{ type: 'im:theme', light: false, preset: 'dracula' }, 'http://x']);
  });

  it('posts an empty preset when Default is chosen', () => {
    const { els, posted } = load({ preset: 'nord' });
    els['settings-theme-preset'].value = '';
    els['settings-theme-preset'].listeners.change.call(els['settings-theme-preset']);
    assert.deepEqual(posted.at(-1)[0], { type: 'im:theme', light: false, preset: '' });
  });

  it('posts after the light theme toggle changes', () => {
    const { els, posted } = load();
    const cb = els['settings-light-theme'];
    cb.checked = true;
    cb.listeners.change.call(cb);
    assert.deepEqual(posted.at(-1)[0], { type: 'im:theme', light: true, preset: '' });
  });
});

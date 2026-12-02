// Four-step px type scale (design-language px scale sweep, Phase 1).
// Run: node --test tests/test_type_scale.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { collect } = require('./helpers/scan_files');

const ROOT = path.join(__dirname, '..');
const SCALE = { '2xs': 10, xs: 12, sm: 14, base: 16 };

const decls = collect(/font-size\s*:\s*([^;}"'`]+)/g);

const css = fs.readFileSync(path.join(ROOT, 'static/css/components.css'), 'utf8');
const themes = fs.readFileSync(path.join(ROOT, 'static/css/themes.css'), 'utf8');

function sizeOf(selector) {
  const esc = selector.replace(/[.#]/g, '\\$&');
  const m = css.match(new RegExp('(?:^|\\n)' + esc + '\\s*\\{([^}]*)\\}'));
  assert.ok(m, 'rule not found: ' + selector);
  const v = m[1].match(/font-size\s*:\s*([^;]+)/);
  assert.ok(v, 'no font-size in ' + selector);
  const t = v[1].trim().match(/^var\(--im-font-size-([\w]+)\)$/);
  return t ? SCALE[t[1]] : v[1].trim();
}

describe('type scale tokens', () => {
  it('defines 2xs/xs/sm/base as 10/12/14/16px', () => {
    for (const [k, px] of Object.entries(SCALE)) {
      assert.match(themes, new RegExp('--im-font-size-' + k + ':\\s*' + px + 'px'));
    }
  });
});

describe('font-size values', () => {
  it('found declarations to check', () => assert.ok(decls.length > 50));
  it('none use rem or em', () => {
    assert.deepEqual(decls.filter(d => /\d(rem|em)\b/.test(d.value)), []);
  });
  it('are tokens or 10/12/14/16px', () => {
    const ok = v => /^var\(--im-font-size-(2xs|xs|sm|base)\)$/.test(v) || /^(10|12|14|16)px$/.test(v);
    assert.deepEqual(decls.filter(d => !ok(d.value)), []);
  });
});

describe('role sizes', () => {
  it('card name/tip, menus and sidebar use 12px', () => {
    for (const s of ['.card-name', '.card-tip', '.ctx-item', '.sidebar-all']) assert.equal(sizeOf(s), 12, s);
  });
  it('toolbar and inputs use 14px', () => {
    for (const s of ['.btn-secondary', '.toolbar-select', '.toolbar-input', '.settings-select']) assert.equal(sizeOf(s), 14, s);
  });
});

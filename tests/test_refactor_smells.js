// Refactor guards: shared active-label helper, one data-theme setter, theme PRESETS parity.
// Run: node --test tests/test_refactor_smells.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('setActiveLabel', () => {
  const { setActiveLabel, ICON_NAMES } = require('../static/js/icons.js');
  it('writes the label followed by a 14px icon', () => {
    const btn = { innerHTML: '' };
    setActiveLabel(btn, 'Flat', ICON_NAMES.check);
    assert.match(btn.innerHTML, /^Flat <svg/);
    assert.match(btn.innerHTML, /width="14"/);
  });
  it('ICON_NAMES is frozen', () => {
    assert.ok(Object.isFrozen(ICON_NAMES));
  });
  it('callers do not inline the active-label markup', () => {
    for (const f of ['main.js', 'views.js', 'order-orphan.js']) {
      assert.doesNotMatch(read('static/js/' + f), /innerHTML = '[A-Za-z]+ ' \+ icon\(/, f);
    }
  });
});

describe('App.vue theme attribute', () => {
  it('sets data-theme from exactly one place', () => {
    const src = read('frontend/src/App.vue');
    assert.equal((src.match(/setAttribute\('data-theme'/g) || []).length, 1);
  });
});

describe('theme PRESETS parity', () => {
  it('theme.ts and theme-early.js list the same presets', () => {
    const ts = read('frontend/src/theme.ts').match(/PRESETS\s*=\s*\[([^\]]*)\]/)[1];
    const early = read('static/js/theme-early.js').match(/\[([^\]]*)\]\.indexOf\(themePreset\)/)[1];
    const names = (s) => [...s.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(names(ts), names(early));
    assert.ok(names(ts).length > 0);
  });
});

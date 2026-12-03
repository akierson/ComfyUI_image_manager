const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('view toggle active style', () => {
  const css = read('static/css/components.css');

  it('has no per-button .active rule', () => {
    assert.deepEqual(css.match(/#(flat|filmstrip|cluster|order|orphan)-btn\.active[^{]*\{[^}]*\}/g) ?? [], []);
  });

  it('has one shared .view-segment .active rule built from the accent token', () => {
    assert.match(css, /\.view-segment \.active[^{]*\{[^}]*var\(--im-accent\)/);
  });
});

describe('setViewLabel', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(read('static/js/icons.js'), ctx);

  for (const active of [true, false]) {
    it('sets aria-pressed=' + active + ' and leaves the label unchanged', () => {
      const attrs = {};
      const btn = { textContent: 'Flat', innerHTML: 'Flat', setAttribute: (k, v) => { attrs[k] = String(v); } };
      ctx.setViewLabel(btn, 'Flat', active);
      assert.equal(attrs['aria-pressed'], String(active));
      assert.equal(btn.textContent, 'Flat');
      assert.equal(btn.innerHTML, 'Flat');
    });
  }
});

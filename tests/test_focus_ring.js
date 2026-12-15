const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const cssDir = path.join(__dirname, '..', 'static', 'css');
const read = (f) => fs.readFileSync(path.join(cssDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

test('--im-focus-ring exists in dark, light and all five presets', () => {
  const blocks = rules(read('themes.css'));
  const selectors = [':root[data-theme="dark"]', ':root[data-theme="light"]'];
  for (const p of ['nord', 'midnight', 'dracula', 'monokai', 'solarized']) {
    selectors.push(`:root[data-theme-preset="${p}"]`, `:root[data-theme="dark"][data-theme-preset="${p}"]`);
  }
  for (const s of selectors) {
    const block = blocks.find((b) => b.selector.split(',').map((x) => x.trim()).includes(s));
    assert.ok(block, `missing block ${s}`);
    assert.match(block.body, /--im-focus-ring:\s*var\(--im-accent\)/, s);
  }
});

test('global :focus-visible rule uses --im-focus-ring', () => {
  const rule = rules(read('base.css')).find((r) => r.selector === ':focus-visible');
  assert.ok(rule);
  assert.match(rule.body, /outline:\s*2px solid var\(--im-focus-ring\)/);
});

test('no shipped CSS removes an outline without a :focus-visible replacement', () => {
  for (const f of fs.readdirSync(cssDir).filter((n) => n.endsWith('.css'))) {
    for (const r of rules(read(f))) {
      if (!/outline:\s*(none|0)\s*(!important\s*)?(;|$)/.test(r.body.trim())) continue;
      assert.ok(r.selector.includes(':focus-visible'), `${f}: ${r.selector}`);
    }
  }
});

// Lucide icon helper tests (design-language-lucide-icons, Phase 1).
// Run: node --test tests/test_icons.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { icon } = require('../static/js/icons.js');

describe('icon()', () => {
  it('returns an svg with lucide attributes', () => {
    const svg = icon('check');
    assert.match(svg, /^<svg\b/);
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /stroke-width="2"/);
    assert.match(svg, /class="icon"/);
  });

  it('defaults to 16px and honours size', () => {
    assert.match(icon('x'), /width="16"[^>]*height="16"/);
    assert.match(icon('x', { size: 14 }), /width="14"[^>]*height="14"/);
  });

  it('knows every icon the plan lists', () => {
    for (const n of ['check', 'x', 'arrow-up', 'arrow-down', 'pencil',
      'chevron-down', 'chevron-right', 'settings', 'folder']) {
      assert.match(icon(n), /<svg/);
    }
  });

  it('throws a clear error for an unknown name', () => {
    assert.throws(() => icon('nope'), /Unknown icon "nope"/);
  });
});

describe('index.html', () => {
  it('loads icons.js before cards.js', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
    const i = html.indexOf('/js/icons.js');
    const c = html.indexOf('/js/cards.js');
    assert.ok(i !== -1, 'icons.js not loaded');
    assert.ok(i < c, 'icons.js must precede cards.js');
  });
});

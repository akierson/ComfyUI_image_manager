// Structural tests for Orphan Match Candidates, Phase 4 (Best Match default sort).
// Run: node --test tests/test_orphan_best_match_sort.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(
  path.join(__dirname, '..', 'web', 'index.html'),
  'utf8'
);

function extractFn(name) {
  const fnMatch = html.match(new RegExp(`function ${name}\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n    \\}`));
  return fnMatch ? fnMatch[0] : '';
}

describe('Phase 4 — _sortImages supports best-match', () => {
  it('has a best-match case keyed off per-orphan match scores', () => {
    const fn = extractFn('_sortImages');
    assert.match(fn, /case 'best-match'/);
  });
});

describe('Phase 4 — matches are fetched before the grid renders, scores tracked module-wide', () => {
  it('_loadOrphanMatches stores fetched matches in a module-level map', () => {
    const fn = extractFn('_loadOrphanMatches');
    assert.match(fn, /_orphanMatches\s*=/);
  });

  it('enterOrphanMode fetches matches before rendering the grid', () => {
    const fn = extractFn('enterOrphanMode');
    const matchIdx = fn.indexOf('_loadOrphanMatches');
    const renderIdx = fn.indexOf('renderFlat');
    assert.ok(matchIdx !== -1 && renderIdx !== -1, 'expected both calls present');
    assert.ok(matchIdx < renderIdx, '_loadOrphanMatches should be called before renderFlat');
  });
});

describe('Phase 4 — Best Match is the default sort while in Orphan Mode unless explicitly overridden', () => {
  it('tracks whether the user explicitly picked a sort option', () => {
    assert.match(html, /_userPickedSort/);
  });

  it('the sort-select change handler marks the choice as explicit', () => {
    const idx = html.indexOf("_sortSelect.addEventListener('change'");
    const handler = html.slice(idx, idx + 300);
    assert.match(handler, /_userPickedSort\s*=\s*true/);
  });

  it('renderFlat applies best-match while in Orphan Mode unless the user explicitly picked another sort', () => {
    const fn = extractFn('renderFlat');
    assert.match(fn, /_orphanMode/);
    assert.match(fn, /_userPickedSort/);
    assert.match(fn, /'best-match'/);
  });
});

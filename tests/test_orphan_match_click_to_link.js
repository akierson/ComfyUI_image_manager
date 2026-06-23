// Structural tests for Orphan Match Candidates Core, Phase 2 (top-3 ranked + click-to-link).
// Run: node --test tests/test_orphan_match_click_to_link.js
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

describe('Phase 2 — orphan card renders up to 3 ranked candidates with scores', () => {
  const fn = extractFn('_loadOrphanMatches');

  it('_loadOrphanMatches is defined', () => {
    assert.ok(fn, '_loadOrphanMatches function not found');
  });

  it('iterates the candidates array per orphan rather than a single match object', () => {
    assert.match(fn, /candidates\.map|for\s*\(\s*const\s+\w+\s+of\s+candidates/);
  });

  it('renders a visible similarity score for each candidate', () => {
    assert.match(fn, /score/);
    assert.match(fn, /toFixed/);
  });

  it('wires a click handler on each candidate element', () => {
    assert.match(fn, /_onOrphanMatchClick/);
  });
});

describe('Phase 2 — clicking a candidate drives the existing confirm-reassignment path', () => {
  it('_onOrphanMatchClick is defined and stops propagation', () => {
    const fn = extractFn('_onOrphanMatchClick');
    assert.ok(fn, '_onOrphanMatchClick function not found');
    assert.match(fn, /stopPropagation/);
  });

  it('_commitOrphanMatch is defined and reuses the pick-parent-confirm dialog', () => {
    const fn = extractFn('_commitOrphanMatch');
    assert.ok(fn, '_commitOrphanMatch function not found');
    assert.match(fn, /pick-parent-confirm/);
    assert.match(fn, /_doSetParentsBatch/);
  });

  it('_commitOrphanMatch selects the orphan as the pending child', () => {
    const fn = extractFn('_commitOrphanMatch');
    assert.match(fn, /_selectedUUIDs\s*=\s*new Set/);
  });

  it('cancelPickParentConfirm resets orphan-match flow state on cancel without reopening pick-parent UI', () => {
    const fn = extractFn('cancelPickParentConfirm');
    assert.match(fn, /_orphanMatchFlow/);
  });
});

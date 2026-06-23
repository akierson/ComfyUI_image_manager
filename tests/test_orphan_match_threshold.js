// Structural tests for Orphan Match Candidates, Phase 3 (configurable Match Threshold).
// Run: node --test tests/test_orphan_match_threshold.js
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

describe('Phase 3 — settings drawer has a Match Threshold control', () => {
  it('renders a range input for the match threshold', () => {
    assert.match(html, /id="settings-match-threshold"/);
  });

  it('input updates the readout and persists to localStorage on input', () => {
    const fn = extractFn('onMatchThresholdInput');
    assert.ok(fn, 'onMatchThresholdInput function not found');
    assert.match(fn, /localStorage\.setItem\('imageManager\.matchThreshold'/);
  });

  it('initSettingsDrawer initializes the threshold control from localStorage with a 0.3 default', () => {
    const fn = extractFn('initSettingsDrawer');
    assert.match(fn, /imageManager\.matchThreshold/);
    assert.match(fn, /0\.3/);
  });
});

describe('Phase 3 — _loadOrphanMatches sends the stored threshold to the API', () => {
  it('reads imageManager.matchThreshold from localStorage and passes it as a query param', () => {
    const fn = extractFn('_loadOrphanMatches');
    assert.match(fn, /imageManager\.matchThreshold/);
    assert.match(fn, /threshold=/);
  });
});

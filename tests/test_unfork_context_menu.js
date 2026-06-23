// Tests for "Unfork — Rejoin a Forked Chain to Its Origin" plan, Phase 3.
// Run: node --test tests/test_unfork_context_menu.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(
  path.join(__dirname, '..', 'web', 'index.html'),
  'utf8'
);

const menuStart = html.indexOf('<div id="context-menu"');
const menuEnd = html.indexOf('<!-- Drawer backdrop -->', menuStart);
const menuHtml = html.slice(menuStart, menuEnd);

function extractFn(name) {
  const startMatch = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\)\\s*\\{`));
  if (!startMatch) return '';
  const start = startMatch.index;
  let depth = 0;
  for (let i = start; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  return '';
}

describe('Criterion 1 — "Unfork" item exists in context menu', () => {
  it('context menu contains an "Unfork" item next to "Fork chain"', () => {
    assert.match(menuHtml, /Unfork/, 'context menu must have an "Unfork" item');
  });

  it('"Unfork" item calls _ctxUnfork()', () => {
    assert.match(menuHtml, /onclick="_ctxUnfork\(\)"[^>]*>Unfork/, '"Unfork" item must call _ctxUnfork()');
  });

  it('"Unfork" item has an id for greying out', () => {
    assert.match(menuHtml, /id="ctx-unfork-item"/, '"Unfork" item must have id="ctx-unfork-item"');
  });
});

describe('Criterion 2 — _showContextMenu greys out "Unfork" based on is_forked_root', () => {
  const fn = extractFn('_showContextMenu');

  it('_showContextMenu reads is_forked_root from _cardData', () => {
    assert.match(fn, /is_forked_root/, '_showContextMenu must check is_forked_root');
  });

  it('_showContextMenu toggles ctx-item-disabled on the unfork item', () => {
    assert.match(fn, /ctx-unfork-item[\s\S]*?ctx-item-disabled/, 'must toggle ctx-item-disabled on ctx-unfork-item');
  });
});

describe('Criterion 3/4 — _ctxUnfork() implementation', () => {
  const fn = extractFn('_ctxUnfork');

  it('_ctxUnfork() is defined', () => {
    assert.ok(fn.length > 0, '_ctxUnfork() function not found in HTML');
  });

  it('_ctxUnfork() POSTs to /image-manager/api/unfork/{uuid}', () => {
    assert.match(fn, /\/image-manager\/api\/unfork\//, '_ctxUnfork() must POST to the unfork route');
    assert.match(fn, /method:\s*'POST'/);
  });

  it('_ctxUnfork() shows a success toast and refreshes the view on success', () => {
    assert.match(fn, /showToast\(/);
    assert.match(fn, /loadSidebar\(\)/);
    assert.match(fn, /_dispatchView\(\)/);
  });

  it('_ctxUnfork() shows an error toast on failure', () => {
    const lines = fn.split('showToast(');
    assert.ok(lines.length >= 2, '_ctxUnfork() must call showToast at least twice (success + error)');
  });
});

describe('Criterion: _cardData carries is_forked_root for flat and filmstrip views', () => {
  it('renderFlat populates _cardData with is_forked_root', () => {
    const fn = extractFn('renderFlat');
    assert.match(fn, /is_forked_root/, 'renderFlat must store is_forked_root in _cardData');
  });

  it('renderFilmstrip populates _cardData with is_forked_root', () => {
    const fn = extractFn('renderFilmstrip');
    assert.match(fn, /is_forked_root/, 'renderFilmstrip must store is_forked_root in _cardData');
  });
});

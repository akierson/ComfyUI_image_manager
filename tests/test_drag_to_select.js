// Tests for Click-and-Drag Rubber-Band Selection.
// Run: node --test tests/test_drag_to_select.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Page markup/JS plus the extracted stylesheets (static/css), CSS first.
const html = ['themes', 'base', 'components']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'static', 'css', f + '.css'), 'utf8'))
  .concat(fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8'))
  .join('\n');

// ── Pure functions under test, loaded from index.html (the shipped code) ──────

function loadFunction(name) {
  const m = html.match(new RegExp(`function ${name}\\(`));
  assert.ok(m, `function ${name} must be defined in web/index.html`);
  let i = html.indexOf('{', m.index);
  let depth = 0;
  let j = i;
  for (; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}' && --depth === 0) break;
  }
  return new Function(`${html.slice(m.index, j + 1)}; return ${name};`)();
}

const rectsOverlap = (...a) => loadFunction('rectsOverlap')(...a);
const computeDragRect = (...a) => loadFunction('computeDragRect')(...a);
const exceedsThreshold = (...a) => loadFunction('exceedsThreshold')(...a);
const shouldSuppressDrag = (...a) => loadFunction('shouldSuppressDrag')(...a);

// ── Phase 1: rectsOverlap ─────────────────────────────────────────────────────

describe('rectsOverlap — geometry', () => {
  it('clearly separated rects do not overlap', () => {
    const a = { left: 0, top: 0, right: 50, bottom: 50 };
    const b = { left: 100, top: 100, right: 200, bottom: 200 };
    assert.equal(rectsOverlap(a, b), false);
  });

  it('overlapping rects return true', () => {
    const a = { left: 0, top: 0, right: 100, bottom: 100 };
    const b = { left: 50, top: 50, right: 150, bottom: 150 };
    assert.equal(rectsOverlap(a, b), true);
  });

  it('one rect fully contained inside the other', () => {
    const outer = { left: 0, top: 0, right: 200, bottom: 200 };
    const inner = { left: 50, top: 50, right: 100, bottom: 100 };
    assert.equal(rectsOverlap(outer, inner), true);
  });

  it('rects that only share an edge do not overlap (exclusive boundaries)', () => {
    const a = { left: 0, top: 0, right: 50, bottom: 50 };
    const b = { left: 50, top: 0, right: 100, bottom: 50 };
    assert.equal(rectsOverlap(a, b), false);
  });

  it('rects that overlap in x but not y do not overlap', () => {
    const a = { left: 0, top: 0, right: 100, bottom: 50 };
    const b = { left: 0, top: 60, right: 100, bottom: 110 };
    assert.equal(rectsOverlap(a, b), false);
  });
});

// ── Phase 2: computeDragRect ──────────────────────────────────────────────────

describe('computeDragRect — normalise two mouse points', () => {
  it('top-left to bottom-right drag', () => {
    const r = computeDragRect({ x: 10, y: 20 }, { x: 80, y: 90 });
    assert.deepEqual(r, { left: 10, top: 20, right: 80, bottom: 90 });
  });

  it('bottom-right to top-left drag is normalised', () => {
    const r = computeDragRect({ x: 80, y: 90 }, { x: 10, y: 20 });
    assert.deepEqual(r, { left: 10, top: 20, right: 80, bottom: 90 });
  });

  it('horizontal-only drag', () => {
    const r = computeDragRect({ x: 30, y: 50 }, { x: 130, y: 50 });
    assert.deepEqual(r, { left: 30, top: 50, right: 130, bottom: 50 });
  });

  it('zero-size rect when start equals end', () => {
    const r = computeDragRect({ x: 40, y: 40 }, { x: 40, y: 40 });
    assert.deepEqual(r, { left: 40, top: 40, right: 40, bottom: 40 });
  });
});

// ── Phase 3: exceedsThreshold ─────────────────────────────────────────────────

describe('exceedsThreshold — click vs drag disambiguation', () => {
  it('movement within 4px in both axes is below threshold', () => {
    assert.equal(exceedsThreshold({ x: 0, y: 0 }, { x: 3, y: 3 }), false);
  });

  it('movement of exactly 4px is not above threshold (strict >)', () => {
    assert.equal(exceedsThreshold({ x: 0, y: 0 }, { x: 4, y: 0 }), false);
  });

  it('movement of 5px in x exceeds threshold', () => {
    assert.equal(exceedsThreshold({ x: 0, y: 0 }, { x: 5, y: 0 }), true);
  });

  it('movement of 5px in y exceeds threshold', () => {
    assert.equal(exceedsThreshold({ x: 0, y: 0 }, { x: 0, y: 5 }), true);
  });

  it('negative delta is measured by absolute value', () => {
    assert.equal(exceedsThreshold({ x: 10, y: 10 }, { x: 4, y: 10 }), true);
  });
});

// ── Phase 4: shouldSuppressDrag ───────────────────────────────────────────────

describe('shouldSuppressDrag — guard conditions', () => {
  it('suppressed when picking parent', () => {
    assert.equal(shouldSuppressDrag(true, false), true);
  });

  it('suppressed in filmstrip mode', () => {
    assert.equal(shouldSuppressDrag(false, true), true);
  });

  it('suppressed when both flags are true', () => {
    assert.equal(shouldSuppressDrag(true, true), true);
  });

  it('not suppressed in normal grid mode', () => {
    assert.equal(shouldSuppressDrag(false, false), false);
  });
});

// ── Phase 5: HTML structure — #select-rect element ───────────────────────────

describe('#select-rect HTML structure', () => {
  it('#select-rect element exists in HTML', () => {
    assert.match(html, /id="select-rect"/);
  });

  it('#select-rect has position: fixed', () => {
    assert.match(html, /#select-rect\s*\{[^}]*position\s*:\s*fixed/);
  });

  it('#select-rect has pointer-events: none', () => {
    assert.match(html, /#select-rect\s*\{[^}]*pointer-events\s*:\s*none/);
  });

  it('#select-rect defaults to display: none', () => {
    assert.match(html, /#select-rect\s*\{[^}]*display\s*:\s*none/);
  });

  it('#select-rect uses --im-accent for border color', () => {
    assert.match(html, /#select-rect\s*\{[^}]*var\(--im-accent/);
  });
});

// ── Phase 6: JS wiring ────────────────────────────────────────────────────────

describe('drag-to-select JS wiring in index.html', () => {
  it('_dragStart variable declared', () => {
    assert.match(html, /let\s+_dragStart\s*=/);
  });

  it('mousedown listener on #content or contentEl', () => {
    assert.match(html, /['"]mousedown['"]/);
  });

  it('mousemove listener wired to document during drag', () => {
    assert.match(html, /document\.addEventListener\(['"]mousemove['"]/);
  });

  it('mouseup listener wired to document during drag', () => {
    assert.match(html, /document\.addEventListener\(['"]mouseup['"]/);
  });

  it('mousemove listener removed after drag ends', () => {
    assert.match(html, /document\.removeEventListener\(['"]mousemove['"]/);
  });

  it('mouseup listener removed after drag ends', () => {
    assert.match(html, /document\.removeEventListener\(['"]mouseup['"]/);
  });

  it('Ctrl/Cmd modifier checked during mouseup (ctrlKey or metaKey)', () => {
    assert.match(html, /ctrlKey|metaKey/);
  });

  it('_dragStart suppressed when _pickingParent is true', () => {
    assert.match(html, /_pickingParent/);
  });

  it('_dragStart suppressed in filmstrip mode', () => {
    assert.match(html, /_filmstripMode/);
  });
});

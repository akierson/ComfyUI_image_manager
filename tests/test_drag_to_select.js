// Tests for Click-and-Drag Rubber-Band Selection.
// Run: node --test tests/test_drag_to_select.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Page markup/JS plus the extracted stylesheets (static/css), CSS first.
const html = ['themes', 'base', 'components']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'static', 'css', f + '.css'), 'utf8'))
  .concat(require('./page_source').readPageHtml())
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

// ── Phase 2: drag lifecycle (runs the shipped block against a fake DOM) ───────

function makeDragHarness() {
  const start = html.indexOf('// ── Rubber-band drag-to-select');
  const end = html.indexOf('function _ctxOpen');
  assert.ok(start >= 0 && end > start, 'rubber-band block must be present');
  const block = html.slice(start, end);

  const docListeners = {};
  const winListeners = {};
  const addTo = (store) => (t, fn) => { (store[t] ||= new Set()).add(fn); };
  const removeFrom = (store) => (t, fn) => { store[t]?.delete(fn); };
  const rectEl = { style: { display: 'none' } };
  let contentMousedown = null;
  const contentEl = { addEventListener: (t, fn) => { if (t === 'mousedown') contentMousedown = fn; } };
  const fakeDocument = {
    getElementById: (id) => (id === 'select-rect' ? rectEl : contentEl),
    addEventListener: addTo(docListeners),
    removeEventListener: removeFrom(docListeners),
    querySelectorAll: () => [],
  };
  const fakeWindow = { addEventListener: addTo(winListeners), removeEventListener: removeFrom(winListeners) };
  const selected = new Set(['keep-me']);
  const factory = new Function(
    'document', 'window', '_pickingParent', '_filmstripMode', '_selectedUUIDs', 'clearSelection', '_updateSelectionBar',
    block + '; return { getStart: () => _dragStart };'
  );
  const api = factory(fakeDocument, fakeWindow, false, false, selected, () => selected.clear(), () => {});
  const fire = (store, type, ev = {}) => [...(store[type] || [])].forEach(fn => fn(ev));
  return {
    rectEl, selected, docListeners, winListeners, api,
    mousedown: (target) => contentMousedown({ target, clientX: 10, clientY: 10 }),
    fireDoc: (t, ev) => fire(docListeners, t, ev),
    fireWin: (t, ev) => fire(winListeners, t, ev),
  };
}

const emptyBg = { closest: () => null };
const cardEl = { closest: (sel) => (sel === '.card' ? {} : null) };

describe('drag lifecycle — origin, cancel, blur', () => {
  it('mousedown on a card never arms _dragStart', () => {
    const h = makeDragHarness();
    h.mousedown(cardEl);
    assert.equal(h.api.getStart(), null);
    assert.equal(h.docListeners.mousemove?.size ?? 0, 0);
  });

  it('mousedown on empty background arms _dragStart', () => {
    const h = makeDragHarness();
    h.mousedown(emptyBg);
    assert.notEqual(h.api.getStart(), null);
  });

  it('window blur during an armed drag abandons it and removes listeners', () => {
    const h = makeDragHarness();
    h.mousedown(emptyBg);
    h.fireDoc('mousemove', { clientX: 100, clientY: 100 });
    h.fireWin('blur');
    assert.equal(h.api.getStart(), null);
    assert.equal(h.rectEl.style.display, 'none');
    assert.equal(h.docListeners.mousemove.size, 0);
    assert.equal(h.docListeners.mouseup.size, 0);
    assert.deepEqual([...h.selected], ['keep-me']);
  });

  it('listeners do not leak across repeated drags', () => {
    const h = makeDragHarness();
    for (let i = 0; i < 3; i++) {
      h.mousedown(emptyBg);
      h.fireDoc('mouseup', { clientX: 10, clientY: 10 });
    }
    assert.equal(h.docListeners.mousemove.size, 0);
    assert.equal(h.docListeners.mouseup.size, 0);
  });
});

// ── Phase 2: Escape through the real global keydown handler chain ─────────────

describe('Escape during an armed drag runs the real global keydown handler', () => {
  function makeChain() {
    const gStart = html.indexOf("document.addEventListener('keydown', e => {\n  if (document.activeElement");
    const gEnd = html.indexOf('// ── Toolbar dropdowns', gStart);
    assert.ok(gStart >= 0 && gEnd > gStart, 'global keydown handler must be present');
    const globalBlock = html.slice(gStart, gEnd);
    const dStart = html.indexOf('// ── Rubber-band drag-to-select');
    const dEnd = html.indexOf('function _ctxOpen');
    const dragBlock = html.slice(dStart, dEnd);

    const docListeners = {};
    const winListeners = {};
    const addTo = (store) => (t, fn) => { (store[t] ||= []).push(fn); };
    const removeFrom = (store) => (t, fn) => { store[t] = (store[t] || []).filter(f => f !== fn); };
    const rectEl = { style: { display: 'none' } };
    let contentMousedown = null;
    const hidden = { style: { display: 'none' }, classList: { contains: () => false } };
    const els = {
      'select-rect': rectEl,
      content: { addEventListener: (t, fn) => { if (t === 'mousedown') contentMousedown = fn; } },
    };
    const fakeDocument = {
      activeElement: null,
      getElementById: (id) => els[id] || hidden,
      addEventListener: addTo(docListeners),
      removeEventListener: removeFrom(docListeners),
      querySelectorAll: () => [],
    };
    const fakeWindow = { addEventListener: addTo(winListeners), removeEventListener: removeFrom(winListeners) };
    const selected = new Set(['keep-me']);
    const calls = [];
    const rec = (n) => () => { calls.push(n); };
    const body =
      'let _pickingParent = false; let _filmstripMode = false;\n' +
      globalBlock + '\n' + dragBlock + '\nreturn { getStart: () => _dragStart };';
    const factory = new Function(
      'document', 'window', '_selectedUUIDs', 'clearSelection', '_updateSelectionBar',
      '_hideBgContextMenu', '_hideContextMenu', 'cancelPickParentPhase', 'enterPickParentPhase',
      'closeLightbox', 'closeTree', 'closeDrawer', 'closeSettings', 'closeForkDialog', 'closeMoveDialog',
      body
    );
    const api = factory(
      fakeDocument, fakeWindow, selected,
      () => { calls.push('clearSelection'); selected.clear(); }, () => {},
      rec('_hideBgContextMenu'), rec('_hideContextMenu'), rec('cancelPickParentPhase'), rec('enterPickParentPhase'),
      rec('closeLightbox'), rec('closeTree'), rec('closeDrawer'), rec('closeSettings'),
      rec('closeForkDialog'), rec('closeMoveDialog')
    );
    return {
      api, selected, calls, rectEl,
      mousedown: () => contentMousedown({ target: { closest: () => null }, clientX: 10, clientY: 10 }),
      fireDoc: (t, ev) => [...(docListeners[t] || [])].forEach(fn => fn(ev)),
    };
  }

  it('cancels the drag and skips clearSelection and the dialog closers', () => {
    const h = makeChain();
    h.mousedown();
    h.fireDoc('mousemove', { clientX: 100, clientY: 100 });
    h.calls.length = 0;
    h.fireDoc('keydown', { key: 'Escape' });
    assert.equal(h.api.getStart(), null);
    assert.equal(h.rectEl.style.display, 'none');
    assert.deepEqual([...h.selected], ['keep-me']);
    assert.deepEqual(h.calls, []);
  });

  it('without an armed drag Escape still clears selection', () => {
    const h = makeChain();
    h.fireDoc('keydown', { key: 'Escape' });
    assert.ok(h.calls.includes('clearSelection'));
    assert.ok(h.calls.includes('closeLightbox'));
  });
});

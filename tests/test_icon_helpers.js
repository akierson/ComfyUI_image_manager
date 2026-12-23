// Icon label and size helpers (refactor-lucide-icons-phase2-smells, Phase 1).
// The expected HTML below was captured from the code before the refactor.
// Run: node --test tests/test_icon_helpers.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const icons = require('../static/js/icons.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

const svg = (size, body) => '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
  ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
const CHEVRON = svg(14, '<path d="m6 9 6 6 6-6"/>');
const ARROW_UP = svg(14, '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>');
const DOWNLOAD = svg(16, '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>');
const STETHOSCOPE = svg(16, '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>');
const pair = (name, body) => '<span data-icon="' + name + '">' + body + '</span> ' +
  '<span data-icon="chevron-down" data-icon-size="14">' + CHEVRON + '</span>';

// Loads one app script against a fake DOM and fake fetch.
function load(file, { json = [], extra = {} } = {}) {
  const els = {};
  const el = () => ({ innerHTML: '', textContent: '', style: {}, attrs: {}, classList: { add() {}, remove() {} }, setAttribute(k, v) { this.attrs[k] = v; } });
  const noop = () => {};
  const ctx = {
    ...icons,
    document: { getElementById: (id) => (els[id] = els[id] || el()) },
    window: { scrollY: 0, scrollTo: noop },
    localStorage: { getItem: () => null, setItem: noop },
    fetch: async () => ({ json: async () => json, body: { getReader: () => ({ read: async () => ({ done: true }) }) } }),
    URLSearchParams, TextDecoder,
    _buildFilterParams: () => '', _activeFilter: {}, _folderFilterActive: () => false,
    _showSortSelect: noop, _hideSortSelect: noop, clearSelection: noop, observeLazyImages: noop,
    escHtml: (s) => String(s),
    ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(read('static/js/' + file), ctx);
  return { ctx, els };
}

describe('view buttons mark the active view', () => {
  for (const [file, enter, id, label] of [
    ['views.js', 'enterFlatMode', 'flat-btn', 'Flat'],
    ['views.js', 'enterFilmstripMode', 'filmstrip-btn', 'Filmstrip'],
    ['views.js', 'enterClusterMode', 'cluster-btn', 'Cluster'],
    ['order-orphan.js', 'enterOrderMode', 'order-btn', 'Order'],
    ['order-orphan.js', 'enterOrphanMode', 'orphan-btn', 'Orphans'],
  ]) {
    it(label + ' active', async () => {
      const noop = () => {};
      const { ctx, els } = load(file, {
        extra: {
          _clusterMode: false, _orderMode: false, _filmstripMode: false, _orphanMode: false, _flatMode: false,
          _userPickedSort: true, _orphanMatches: {}, _clearClusterModeUI: noop, _clearFilmstripModeUI: noop,
          renderFlat: async () => {},
        },
      });
      await ctx[enter]();
      assert.equal(els[id].attrs['aria-pressed'], 'true');
      assert.equal(els[id].textContent, label);
    });
  }
});

describe('other converted markup renders as before', () => {
  it('date group chevron', async () => {
    const { ctx, els } = load('views.js', {
      json: [{ uuid: 'u', filename: 'a.png', root_name: 'r', root_uuid: 'r', created_at: 'x' }],
      extra: { _orphanMode: false, _cardData: {}, localDateKey: () => 'D', _sortImages: (i) => i },
    });
    await ctx.renderFlat();
    assert.ok(els.content.innerHTML.includes('<span class="collapse-chevron">' + CHEVRON + '</span>D'));
  });

  it('order violation promote button', async () => {
    const { ctx, els } = load('order-orphan.js', {
      json: [{ parent_uuid: 'p', child_uuid: 'c', suggested_uuid: 's' }],
      extra: { _skippedViolations: new Set() },
    });
    await ctx.renderOrderChecker();
    assert.ok(els.content.innerHTML.includes('>Promote ' + ARROW_UP + '</button>'));
  });

  it('toolbar dropdown triggers', () => {
    const html = read('web/index.html');
    const marks = [...html.matchAll(/<span data-icon-pair="([^"]+)"><\/span>/g)].map((m) => ({ dataset: { iconPair: m[1] }, outerHTML: '' }));
    icons.hydrateIcons({ querySelectorAll: (s) => (s === '[data-icon-pair]' ? marks : []) });
    assert.deepEqual(marks.map((m) => m.outerHTML), [pair('download', DOWNLOAD), pair('stethoscope', STETHOSCOPE)]);
  });
});

describe('helpers', () => {
  it('setViewButton restores the plain label', () => {
    const btn = { innerHTML: '', textContent: '', setAttribute() {} };
    icons.setViewButton(btn, 'Flat', false);
    assert.equal(btn.textContent, 'Flat');
    assert.equal(btn.innerHTML, '');
  });

  it('view modules do not write view labels by hand', () => {
    for (const f of ['main.js', 'views.js', 'order-orphan.js']) {
      assert.doesNotMatch(read('static/js/' + f), /textContent = (view\.label|'(Flat|Filmstrip|Cluster|Order|Orphans)')/, f);
    }
  });

  it('view modules have no icon size literal', () => {
    for (const f of ['main.js', 'views.js', 'order-orphan.js']) {
      assert.doesNotMatch(read('static/js/' + f), /size: 14|, 14\)/, f);
    }
  });

  it('index.html names each dropdown icon once', () => {
    const html = read('web/index.html');
    for (const n of ['download', 'chevron-down']) assert.equal(html.split(n).length - 1, 1, n);
  });
});

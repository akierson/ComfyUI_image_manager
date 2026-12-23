// Refactor guards: shared active-label helper, one data-theme setter, theme PRESETS parity.
// Run: node --test tests/test_refactor_smells.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('setViewButton', () => {
  const { setViewButton, ICON_NAMES } = require('../static/js/icons.js');
  it('marks the active view without adding an icon', () => {
    const attrs = {};
    const btn = { textContent: 'Flat', setAttribute: (k, v) => { attrs[k] = v; } };
    setViewButton(btn, 'Flat', true);
    assert.equal(attrs['aria-pressed'], 'true');
    assert.equal(btn.innerHTML, undefined);
  });
  it('ICON_NAMES is frozen', () => {
    assert.ok(Object.isFrozen(ICON_NAMES));
  });
  it('callers do not inline the active-label markup', () => {
    for (const f of ['main.js', 'views.js', 'order-orphan.js']) {
      assert.doesNotMatch(read('static/js/' + f), /innerHTML = '[A-Za-z]+ ' \+ icon\(/, f);
    }
  });
});

describe('retired view-button helper name', () => {
  const retired = 'setView' + 'Label';
  function walk(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', '__pycache__'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(js|ts|vue|html|css|py)$/.test(e.name)) out.push(p);
    }
    return out;
  }
  it('appears nowhere under static/, tests/ or web/', () => {
    const files = ['static', 'tests', 'web'].flatMap((d) => walk(path.join(root, d)));
    assert.deepEqual(files.filter((f) => fs.readFileSync(f, 'utf8').includes(retired)), []);
  });
});

describe('sidebar folder action buttons', () => {
  const vm = require('node:vm');
  const icons = require('../static/js/icons.js');
  function render(nodes, extra = {}) {
    const ctx = {
      ...icons,
      escHtml: (s) => String(s),
      localStorage: { getItem: () => null, setItem() {} },
      ...extra,
    };
    vm.runInNewContext(read('static/js/sidebar.js'), ctx);
    return ctx._renderSidebarNodes(ctx.buildFolderTree(nodes), 0);
  }
  const folders = [{ root_name: 'a/b', count: 1 }, { root_name: 'c', count: 2 }];

  it('iconButton writes a labelled button holding a 14px icon', () => {
    assert.equal(
      icons.iconButton('Rename', icons.ICON_NAMES.pencil, "go('x')"),
      `<button title="Rename" aria-label="Rename" onclick="go('x')">${icons.icon('pencil', { size: 14 })}</button>`,
    );
  });

  it('every Rename and Delete button comes from the shared helper', () => {
    const calls = [];
    const html = render(folders, { iconButton: (label) => { calls.push(label); return `[${label}]`; } });
    assert.deepEqual(calls.sort(), ['Delete', 'Delete', 'Delete', 'Rename', 'Rename', 'Rename']);
    assert.doesNotMatch(html, /<button/);
  });

  it('wires the buttons to the group and folder actions', () => {
    const html = render(folders);
    for (const call of ["startGroupRename('a')", "openDeleteGroupDialog('a',1,", "startFolderRename('c')", "openDeleteFolderDialog('c',2)"]) {
      assert.ok(html.includes(call), call);
    }
    assert.match(html, /aria-label="Rename"/);
    assert.match(html, /aria-label="Delete"/);
  });
});

describe('App.vue theme attribute', () => {
  it('sets data-theme from exactly one place', () => {
    const src = read('frontend/src/App.vue');
    assert.equal((src.match(/setAttribute\('data-theme'/g) || []).length, 1);
  });
});

describe('theme PRESETS parity', () => {
  it('theme.ts and theme-early.js list the same presets', () => {
    const ts = read('frontend/src/theme.ts').match(/PRESETS\s*=\s*\[([^\]]*)\]/)[1];
    const early = read('static/js/theme-early.js').match(/\[([^\]]*)\]\.indexOf\(themePreset\)/)[1];
    const names = (s) => [...s.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(names(ts), names(early));
    assert.ok(names(ts).length > 0);
  });
});

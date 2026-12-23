// Design-language button variants, Phase 1. Run: node --test tests/test_button_variants.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readPageHtml } = require('./page_source');

const ROOT = path.join(__dirname, '..');
const RETIRED = ['toolbar-btn', 'card-btn', 'card-btn-secondary', 'order-swap-btn', 'order-skip-btn'];
const css = fs.readFileSync(path.join(ROOT, 'static/css/components.css'), 'utf8');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(css|js|html|vue|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

function rule(selector) {
  // Finds the rule whose selector list contains `selector`.
  const re = /(?:^|\n)([^{}\n@][^{}]*)\{([^}]*)\}/g;
  for (const m of css.matchAll(re)) {
    if (m[1].split(',').map((s) => s.trim()).includes(selector)) return m[2];
  }
  return null;
}

describe('retired button classes', () => {
  it('no longer appear in static/, web/ or tests page sources', () => {
    const files = [...walk(path.join(ROOT, 'static')), ...walk(path.join(ROOT, 'web'))];
    const re = new RegExp('(?<![\\w-])(' + RETIRED.join('|') + ')(?![\\w-])');
    const hits = files.filter((f) => re.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(hits, []);
    assert.doesNotMatch(readPageHtml(), re);
  });
});

describe('button variant classes', () => {
  for (const cls of ['.btn', '.btn-secondary', '.btn-text', '.btn-danger']) {
    it(`${cls} sets background, text colour and a hover rule from --im-* tokens`, () => {
      const body = rule(cls);
      assert.ok(body, `${cls} rule missing`);
      assert.match(body, /background:\s*[^;]*var\(--im-/);
      assert.match(body, /(?<![-\w])color:\s*[^;]*var\(--im-/);
      const hover = rule(cls + ':hover');
      assert.ok(hover, `${cls}:hover rule missing`);
      assert.match(hover, /var\(--im-/);
    });
  }
  for (const [cls, prop, token] of [
    ['.btn', 'border-radius', 'var(--im-radius-xs)'],
    ['.btn', 'font-size', 'var(--im-font-size-sm)'],
    ['.btn-sm', 'font-size', 'var(--im-font-size-xs)'],
  ]) {
    it(`${cls} sets ${prop} to ${token}`, () => {
      assert.ok(rule(cls).includes(prop + ': ' + token));
    });
  }
});

describe('shared secondary-button colours', () => {
  it('background and text declarations appear once in components.css', () => {
    const count = (re) => (css.match(re) || []).length;
    assert.equal(count(/background:\s*var\(--im-btn-bg\)/g), 1);
    assert.equal(count(/(?<![-\w])color:\s*var\(--im-btn-text\)/g), 1);
  });
});

describe('per-mode view-button rules', () => {
  const themes = fs.readFileSync(path.join(ROOT, 'static/css/themes.css'), 'utf8');
  it('components.css has no per-button hue rule and no hue use', () => {
    for (const m of ['cluster', 'filmstrip', 'flat', 'order', 'orphan']) {
      assert.doesNotMatch(css, new RegExp('#' + m + '-btn[^{}]*\\{[^}]*--im-mode-hue'), m);
    }
    assert.doesNotMatch(css, /--im-mode-hue/);
  });
  for (const selector of [':root[data-theme="dark"]', ':root[data-theme="light"]']) {
    it(`${selector} keeps only the mode tokens that are read`, () => {
      const start = themes.indexOf(selector + ' {');
      assert.ok(start >= 0);
      const body = themes.slice(start, themes.indexOf('}', start));
      const tokens = [...body.matchAll(/(--im-mode-[\w-]+)\s*:/g)].map((m) => m[1]).sort();
      assert.deepEqual(tokens, ['--im-mode-cluster', '--im-mode-filmstrip']);
    });
  }
  it('no preset block redefines a retired mode token', () => {
    assert.doesNotMatch(themes, /--im-mode-(flat|order|orphan)\b/);
  });
});

describe('Lightbox theme blocks', () => {
  const vue = fs.readFileSync(path.join(ROOT, 'frontend/src/components/Lightbox.vue'), 'utf8');
  it('light block declares only the backdrop override', () => {
    const m = vue.match(/\[data-theme='light'\]\s*\{([^}]*)\}/);
    assert.ok(m);
    const props = [...m[1].matchAll(/(--[\w-]+)\s*:/g)].map((x) => x[1]);
    assert.deepEqual(props, ['--im-lb-backdrop']);
  });
});

describe('card action buttons helper', () => {
  const src = fs.readFileSync(path.join(ROOT, 'static/js/views.js'), 'utf8');
  it('builds the Send to Comfy and Lineage pair', () => {
    const ctx = { document: { getElementById: () => ({}) } };
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    const html = ctx.cardActionsHtml('u1', 'r1', 'Root');
    assert.match(html, /^<div class="card-actions">[\s\S]*<\/div>$/);
    assert.match(html, /sendToComfy\('u1',this\)"\s*class="btn-secondary btn-sm btn-flex" title="Send to Comfy">\s*Send\s*<\/button>/);
    assert.match(html, /openTree\('r1','Root','u1'\)"\s*class="btn-text btn-sm btn-flex">\s*Lineage\s*<\/button>/);
  });
  it('views.js has no inline copy of the button markup', () => {
    assert.equal((src.match(/sendToComfy\('/g) || []).length, 1);
  });
  it('writes the card-actions wrapper once, inside cardActionsHtml', () => {
    assert.equal(src.split('class="card-actions"').length - 1, 1);
    const helper = src.match(/function cardActionsHtml\([^)]*\) \{[\s\S]*?\n\}/);
    assert.ok(helper, 'cardActionsHtml missing');
    assert.ok(helper[0].includes('class="card-actions"'));
  });
  it('is called by the Flat, orphan and cluster card markup', () => {
    for (const args of ['img.uuid, img.root_uuid, img.root_name', 'item.uuid, item.root_uuid, rootName']) {
      assert.ok(src.includes('${cardActionsHtml(' + args + ')}'), args);
    }
    assert.equal(src.split('${cardActionsHtml(').length - 1, 3);
  });
});

describe('dialog cancel buttons', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  const cancels = [...html.matchAll(/<button\b[^>]*>\s*Cancel\s*<\/button>/g)].map((m) => m[0]);
  it('finds the cancel buttons', () => assert.ok(cancels.length >= 6));
  for (const [i, c] of cancels.entries()) {
    it(`Cancel button #${i} uses .btn-text`, () => {
      assert.match(c, /class="[^"]*\bbtn-text\b/);
    });
  }
});

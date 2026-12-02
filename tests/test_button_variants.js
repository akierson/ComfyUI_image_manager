// Design-language button variants, Phase 1. Run: node --test tests/test_button_variants.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
  const esc = selector.replace(/[.\-]/g, '\\$&');
  const m = css.match(new RegExp('(?:^|\\n)' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[1] : null;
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
  it('.btn uses the control radius and 14px default type', () => {
    assert.match(rule('.btn'), /border-radius:\s*var\(--im-radius-xs\)/);
    assert.match(rule('.btn'), /font-size:\s*var\(--im-font-size-sm\)/);
  });
  it('.btn-sm is 12px type', () => {
    assert.match(rule('.btn-sm'), /font-size:\s*var\(--im-font-size-xs\)/);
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

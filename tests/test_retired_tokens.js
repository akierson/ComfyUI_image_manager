// Retired radius/shadow tokens (design-language plan, Phase 2).
// Run: node --test tests/test_retired_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const RETIRED = ['--im-radius-sm', '--im-radius-lg', '--im-shadow-sm', '--im-shadow-lg',
  '--im-shadow-card', '--im-shadow-dark-lg', '--im-shadow-elevated', '--im-shadow-xl'];
const SKIP = new Set(['node_modules', 'dist', '.git']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(css|js|html|vue|ts|json)$/.test(e.name)) out.push(p);
  }
  return out;
}

const css = fs.readFileSync(path.join(ROOT, 'static/css/components.css'), 'utf8');
const themes = fs.readFileSync(path.join(ROOT, 'static/css/themes.css'), 'utf8');

describe('retired tokens', () => {
  it('names appear nowhere in static/, web/ or frontend/src', () => {
    const files = ['static', 'web', 'frontend/src'].flatMap(d => walk(path.join(ROOT, d)));
    const hits = [];
    for (const f of files) {
      const txt = fs.readFileSync(f, 'utf8');
      for (const t of RETIRED) if (new RegExp(t + '(?![\\w-])').test(txt)) hits.push(`${path.relative(ROOT, f)}: ${t}`);
    }
    assert.deepEqual(hits, []);
  });
});

describe('.card elevation', () => {
  const rule = css.match(/(?:^|\n)\.card\s*\{([^}]*)\}/)[1];
  const hover = css.match(/(?:^|\n)\.card:hover\s*\{([^}]*)\}/)[1];
  it('has no resting box-shadow and a 1px border', () => {
    assert.doesNotMatch(rule, /box-shadow/);
    assert.match(rule, /border\s*:\s*1px solid var\(--im-border\)/);
  });
  it('hover uses --im-shadow-hover', () => {
    assert.match(hover, /box-shadow\s*:\s*var\(--im-shadow-hover\)/);
  });
});

describe('radius tokens', () => {
  const root = themes.match(/:root(?:\[data-theme="dark"\])?[^{]*\{([^}]*)\}/)[1];
  it('xs is 4px and md is 8px', () => {
    assert.match(root, /--im-radius-xs:\s*4px/);
    assert.match(root, /--im-radius-md:\s*8px/);
  });
});

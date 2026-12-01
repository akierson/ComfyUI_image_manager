// Radius and spacing scale (design-language px scale sweep, Phase 2).
// Run: node --test tests/test_radius_spacing_scale.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(css|js|html|vue|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = ['static', 'web', 'frontend/src'].flatMap(d => walk(path.join(ROOT, d)))
  .filter(f => !/[\\/]web[\\/]js[\\/](utif|tiff-)/.test(f));

function collect(re, skipThemes) {
  const out = [];
  for (const f of files) {
    if (skipThemes && /themes\.css$/.test(f)) continue;
    const txt = fs.readFileSync(f, 'utf8');
    for (const m of txt.matchAll(re)) out.push({ file: path.relative(ROOT, f), value: m[1].trim() });
  }
  return out;
}

describe('border-radius', () => {
  const decls = collect(/border-radius\s*:\s*([^;}"'`]+)/g, true);
  it('found declarations to check', () => assert.ok(decls.length > 20));
  it('outside themes.css are tokens, 50% or 0, never px literals', () => {
    const ok = v => /^((var\(--im-radius-(xs|md|xl)\)|0)\s*)+$/.test(v) || /^(50%|0|inherit)$/.test(v);
    assert.deepEqual(decls.filter(d => !ok(d.value)), []);
  });
});

describe('padding, margin and gap', () => {
  const decls = collect(/(?<![\w-])(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left))?\s*:\s*([^;}"'`]+)/g, false);
  it('found declarations to check', () => assert.ok(decls.length > 100));
  it('never use 5, 6, 7, 10 or 14px', () => {
    const bad = decls.filter(d => /(?<![\w.-])(5|6|7|10|14)px\b/.test(d.value));
    assert.deepEqual(bad, []);
  });
});

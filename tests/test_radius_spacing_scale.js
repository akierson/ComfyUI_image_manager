// Radius and spacing scale (design-language px scale sweep, Phase 2).
// Run: node --test tests/test_radius_spacing_scale.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { collect } = require('./helpers/scan_files');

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

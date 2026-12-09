// Retired radius/shadow tokens (design-language plan, Phase 2).
// Run: node --test tests/test_retired_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  ROOT, DARK_SELECTOR, readSource, readStylesheet, sourceFiles, ruleBody,
} = require('./css_tokens');

const RETIRED = ['--im-radius-sm', '--im-radius-lg', '--im-shadow-sm', '--im-shadow-lg',
  '--im-shadow-card', '--im-shadow-dark-lg', '--im-shadow-elevated', '--im-shadow-xl'];
const SOURCES = { pattern: /\.(css|js|html|vue|ts|json)$/, skip: new Set(['node_modules', 'dist', '.git']) };

const css = readStylesheet('components.css');
const themes = readStylesheet('themes.css');

describe('retired tokens', () => {
  it('names appear nowhere in static/, web/ or frontend/src', () => {
    const files = ['static', 'web', 'frontend/src'].flatMap(d => sourceFiles(path.join(ROOT, d), SOURCES));
    const hits = [];
    for (const f of files) {
      const txt = readSource(f);
      for (const t of RETIRED) if (new RegExp(t + '(?![\\w-])').test(txt)) hits.push(`${path.relative(ROOT, f)}: ${t}`);
    }
    assert.deepEqual(hits, []);
  });
});

describe('.card elevation', () => {
  const rule = ruleBody(css, '.card');
  const hover = ruleBody(css, '.card:hover');
  it('has no resting box-shadow and a 1px border', () => {
    assert.doesNotMatch(rule, /box-shadow/);
    assert.match(rule, /border\s*:\s*1px solid var\(--im-border\)/);
  });
  it('hover uses --im-shadow-hover', () => {
    assert.match(hover, /box-shadow\s*:\s*var\(--im-shadow-hover\)/);
  });
});

describe('radius tokens', () => {
  const root = ruleBody(themes, DARK_SELECTOR);
  it('xs is 4px and md is 8px', () => {
    assert.match(root, /--im-radius-xs:\s*4px/);
    assert.match(root, /--im-radius-md:\s*8px/);
  });
});

// Token tests keep CSS reading and parsing in css_tokens.js and name their tokens once.
// Run: node --test tests/test_css_tokens_usage.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readSource } = require('./css_tokens');

const source = name => readSource(path.join(__dirname, name));
const occurrences = (text, re) => (text.match(re) || []).length;

for (const name of ['test_semantic_tokens.js', 'test_retired_tokens.js']) {
  describe(name, () => {
    const text = source(name);
    it('reads CSS through css_tokens.js', () => {
      assert.match(text, /require\('\.\/css_tokens'\)/);
      assert.doesNotMatch(text, /require\('(node:)?fs'\)/);
    });
  });
}

describe('test_semantic_tokens.js', () => {
  const text = source('test_semantic_tokens.js');

  it('defines no helpers of its own', () => {
    assert.doesNotMatch(text, /\bfunction\b/);
    assert.doesNotMatch(text, /new RegExp\([^)]*\\\{/);
  });

  it('spells each token name and colour literal once, in the named table', () => {
    const literals = text.match(/--im-[\w-]+(?=')|#[0-9a-fA-F]{6}\b/g) || [];
    assert.ok(literals.length > 0);
    for (const literal of new Set(literals)) {
      assert.equal(occurrences(text, new RegExp(`${literal}(?![\\w-])`, 'g')), 1, literal);
    }
  });
});

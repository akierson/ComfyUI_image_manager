// Design-language copy sweep, Phase 1: sentence-case labels in plain-DOM strings.
// Run: node --test tests/test_sentence_case.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// Proper nouns (and the Gn badge notation) that stay capitalised.
const PROPER = /\b(Image Manager|ComfyUI|Comfy|UUID|Gn)\b/g;

// True when one sentence of the text holds two or more capitalised words.
function isTitleCase(text) {
  return text.replace(/\$\{[^}]*\}/g, ' ').replace(/&[a-z]+;/g, '&').replace(PROPER, ' ')
    .split(/[.!?·…]+(?:\s|$)|·/)
    .some(s => (s.match(/\b[A-Z][a-z]+/g) || []).length >= 2);
}

const texts = src => [...src.matchAll(/>([^<>]+)</g)].map(m => m[1].trim()).filter(Boolean);
const attrs = src => [...src.matchAll(/\b(?:title|placeholder|aria-label)="([^"]*)"/g)].map(m => m[1]);

describe('sentence case in web/index.html', () => {
  const html = read('web', 'index.html').replace(/<!--[\s\S]*?-->/g, '');

  it('no element text has two or more capitalised words', () => {
    assert.deepEqual(texts(html).filter(isTitleCase), []);
  });

  it('no title, placeholder or aria-label has two or more capitalised words', () => {
    assert.deepEqual(attrs(html).filter(isTitleCase), []);
  });

  it('the audit labels read in sentence case', () => {
    const found = new Set(texts(html));
    const labels = ['Import folder', 'Rebuild index', 'Best match', 'Delete folder', 'Folder already exists',
      'Select all', 'Deselect all', 'Collapse all', 'Expand all', 'Orphan matching', 'Match threshold'];
    assert.deepEqual(labels.filter(l => !found.has(l)), []);
  });
});

describe('sentence case in static/js markup', () => {
  const dir = path.join(ROOT, 'static', 'js');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));

  it('no button, heading or div markup has two or more capitalised words', () => {
    const offenders = [];
    for (const f of files) {
      const src = read('static', 'js', f);
      for (const m of src.matchAll(/<(button|h[1-6]|div)\b(?:\$\{[^}]*\}|=>|[^>])*>([^<`]*)<\/\1>/g)) {
        const text = m[2].trim();
        if (isTitleCase(text)) offenders.push(`${f}: ${text}`);
      }
    }
    assert.deepEqual(offenders, []);
  });
});

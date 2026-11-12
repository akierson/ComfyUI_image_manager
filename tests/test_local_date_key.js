// Tests for localDateKey: grouping dates use the browser's local timezone.
// Run: node --test tests/test_local_date_key.js
// TZ must be set before any Date is created (Node reads it once).
process.env.TZ = 'America/Bogota'; // UTC-5, no DST

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

function loadFunction(name) {
  const m = html.match(new RegExp(`function ${name}\\(`));
  assert.ok(m, `function ${name} must be defined in web/index.html`);
  const i = html.indexOf('{', m.index);
  let depth = 0;
  let j = i;
  for (; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}' && --depth === 0) break;
  }
  return new Function(`${html.slice(m.index, j + 1)}; return ${name};`)();
}

const localDateKey = (...a) => loadFunction('localDateKey')(...a);

describe('localDateKey', () => {
  it('maps early-UTC timestamps to the previous local day at UTC-5', () => {
    assert.equal(localDateKey('2026-06-05T02:30:00+00:00'), '2026-06-04');
  });

  it('keeps a 23:30 local save under its local date', () => {
    assert.equal(localDateKey('2026-06-05T04:30:00+00:00'), '2026-06-04');
  });

  it('pads month and day', () => {
    assert.equal(localDateKey('2026-01-02T12:00:00Z'), '2026-01-02');
  });

  it('returns null for missing or invalid input without throwing', () => {
    assert.equal(localDateKey(undefined), null);
    assert.equal(localDateKey(null), null);
    assert.equal(localDateKey(''), null);
    assert.equal(localDateKey('not a date'), null);
  });
});

describe('index.html grouping sites', () => {
  it('no created_at.slice(0, 10) grouping remains', () => {
    assert.doesNotMatch(html, /created_at\s*\.slice\(\s*0\s*,\s*10\s*\)/);
  });
});

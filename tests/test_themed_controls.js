// Themed native controls (fix-settings-drawer-control-consistency, Phase 2).
// Run: node --test tests/test_themed_controls.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'static', 'css', 'components.css'), 'utf8');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }));

describe('range slider track', () => {
  for (const pseudo of ['::-webkit-slider-runnable-track', '::-moz-range-track']) {
    it(`${pseudo} rule takes its colours only from --im-* variables`, () => {
      const rule = rules.find(r => r.selector.endsWith(pseudo));
      assert.ok(rule, `no ${pseudo} rule`);
      const vars = [...rule.body.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);
      for (const v of vars) assert.match(v, /^--im-/);
      const background = rule.body.match(/(?:^|;)\s*background:\s*([^;]+)/);
      assert.ok(background, 'track sets no background');
      assert.match(background[1].trim(), /^var\(--im-[\w-]+\)$/);
      // Nothing outside var() may name a colour.
      const literals = rule.body.replace(/var\([^)]*\)/g, '');
      assert.doesNotMatch(literals, /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|white|black|gr[ae]y|silver)\b/i);
    });
  }
});

describe('range slider vendor pairs', () => {
  const PAIRS = {
    track: ['::-webkit-slider-runnable-track', '::-moz-range-track'],
    thumb: ['::-webkit-slider-thumb', '::-moz-range-thumb'],
  };
  // border-radius stays in each rule: test_radius_spacing_scale.js allows only radius tokens or 50%.
  const SHARED = {
    track: ['height', 'background'],
    thumb: ['width', 'height', 'background', 'border'],
  };
  for (const [part, pseudos] of Object.entries(PAIRS)) {
    it(`${part} rules read the same custom properties, each declared once`, () => {
      const [webkit, moz] = pseudos.map(pseudo => {
        const { body } = rules.find(r => r.selector.endsWith(pseudo));
        return SHARED[part].map(property => {
          const value = body.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`));
          assert.ok(value, `${pseudo} sets no ${property}`);
          const read = value[1].trim().match(/^var\((--im-range-[\w-]+)\)$/);
          assert.ok(read, `${pseudo} ${property} is not a shared property: ${value[1].trim()}`);
          return read[1];
        });
      });
      assert.deepEqual(webkit, moz);
      for (const name of webkit) {
        assert.equal([...css.matchAll(new RegExp(`${name}\\s*:`, 'g'))].length, 1, name);
      }
    });
  }
});

describe('text input declarations', () => {
  const { parseRules } = require('./css_tokens');
  const INPUTS = ['#import-drawer-path', '#fork-folder-input', '.settings-select'];
  const declared = property => parseRules(css)
    .filter(r => r.selectors.some(s => INPUTS.includes(s)))
    .filter(r => new RegExp(`(?:^|;)\\s*${property}\\s*:`).test(r.body))
    .map(r => r.selectors);

  for (const property of ['width', 'border', 'border-radius', 'font-size']) {
    it(`${property} is declared once for all three controls`, () => {
      assert.deepEqual(declared(property), [INPUTS]);
    });
  }
  for (const property of ['background', 'padding']) {
    it(`${property} is declared once for the two text inputs`, () => {
      const owners = declared(property).filter(s => !s.includes('.settings-select') || s.length > 1);
      assert.deepEqual(owners, [['#import-drawer-path', '#fork-folder-input']]);
    });
  }
});

describe('control height', () => {
  const { parseRules } = require('./css_tokens');
  const heightRules = parseRules(css).filter(r => r.body.includes('var(--im-control-height)'));

  it('is set without naming element ids', () => {
    assert.equal(heightRules.length, 1);
    assert.ok(heightRules[0].selectors.includes('.im-control'));
    assert.deepEqual(heightRules[0].selectors.filter(s => s.includes('#')), []);
  });
});

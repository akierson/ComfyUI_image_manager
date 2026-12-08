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

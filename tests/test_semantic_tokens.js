// Semantic status tokens (design-language plan, Phase 1).
// Run: node --test tests/test_semantic_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  ROOT, THEMES_CSS_PATH, PRESETS, DARK_SELECTOR, LIGHT_SELECTOR, presetSelector,
  readSource, readStylesheet, sourceFiles,
  ruleBody, declarations, sixDigitHex, tokenAsHex, contrastRatio,
} = require('./css_tokens');

const TOKEN = {
  background: '--im-bg',
  danger: '--im-danger',
  success: '--im-success',
  warning: '--im-warning',
  accent: '--im-accent',
  onAccent: '--im-on-accent',
  inputBorder: '--im-input-border',
};
const STATUS_TOKENS = [TOKEN.danger, TOKEN.success, TOKEN.warning];
// One-off status colours that the tokens replaced.
const RETIRED_HEX = { danger: '#e06c75', successBackground: '#3a5a3a' };
const MIN_CONTRAST = { text: 4.5, control: 3 };

const themesCss = readStylesheet('themes.css');
const BASE_THEMES = [['dark', DARK_SELECTOR], ['light', LIGHT_SELECTOR]];
const THEME_SELECTORS = [
  ...BASE_THEMES.map(([, selector]) => selector),
  ...PRESETS.flatMap(p => [presetSelector('light', p), presetSelector('dark', p)]),
];

describe('semantic tokens are defined everywhere', () => {
  for (const selector of THEME_SELECTORS) {
    it(`${selector} defines danger, success and warning`, () => {
      const names = declarations(ruleBody(themesCss, selector)).map(d => d.name);
      for (const token of STATUS_TOKENS) assert.ok(names.includes(token), `${token} in ${selector}`);
    });
  }
});

describe(`semantic token contrast against ${TOKEN.background}`, () => {
  for (const [mode, selector] of BASE_THEMES) {
    const body = ruleBody(themesCss, selector);
    for (const token of STATUS_TOKENS) {
      it(`${token} in ${mode} is at least ${MIN_CONTRAST.text}:1`, () => {
        const ratio = contrastRatio(sixDigitHex(body, token), sixDigitHex(body, TOKEN.background));
        assert.ok(ratio >= MIN_CONTRAST.text, `${token} ${mode} contrast ${ratio.toFixed(2)}`);
      });
    }
  }
});

describe('one-off status hex values are retired', () => {
  const retired = Object.values(RETIRED_HEX);
  it(`${retired.join(' and ')} appear nowhere outside themes.css`, () => {
    const retiredPattern = new RegExp(retired.join('|'), 'i');
    const offenders = sourceFiles(ROOT, {
      pattern: /\.(css|js|vue|html|ts|py)$/,
      skip: new Set(['node_modules', '.git', '.venv', 'plans', 'docs', 'tests']),
    })
      .filter(file => file !== THEMES_CSS_PATH && retiredPattern.test(readSource(file)))
      .map(file => path.relative(ROOT, file));
    assert.deepEqual(offenders, []);
  });
});

describe(`${TOKEN.onAccent} contrast against ${TOKEN.accent}`, () => {
  for (const selector of THEME_SELECTORS) {
    it(`${selector} on-accent text is at least ${MIN_CONTRAST.text}:1`, () => {
      const body = ruleBody(themesCss, selector);
      const ratio = contrastRatio(tokenAsHex(body, TOKEN.onAccent), tokenAsHex(body, TOKEN.accent));
      assert.ok(ratio >= MIN_CONTRAST.text, `${selector} ${ratio.toFixed(2)}`);
    });
  }
});

describe(`${TOKEN.inputBorder} contrast against ${TOKEN.background}`, () => {
  for (const [, selector] of BASE_THEMES) {
    it(`${selector} is at least ${MIN_CONTRAST.control}:1`, () => {
      const body = ruleBody(themesCss, selector);
      const ratio = contrastRatio(tokenAsHex(body, TOKEN.inputBorder), tokenAsHex(body, TOKEN.background));
      assert.ok(ratio >= MIN_CONTRAST.control, `${selector} ${ratio.toFixed(2)}`);
    });
  }
});

// Mirrored theme tokens are derived with var(), not repeated per block.
// Run: node --test tests/test_theme_mirrors.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  PRESETS, readStylesheet, parseRules, declarations, computedTokens,
} = require('./css_tokens');

const themesCss = readStylesheet('themes.css');
const MODES = ['dark', 'light'];

// Tokens that equal another token in every theme.
const ALWAYS_MIRRORED = { '--im-input-bg': '--im-bg-input', '--im-input-text': '--im-text' };
// Tokens that equal --im-border under a preset, but have their own value without one.
const PRESET_MIRRORED = ['--im-border-sub', '--im-input-border'];
const UNPRESET_VALUES = {
  dark: { '--im-border-sub': '#333', '--im-input-border': '#6b6b6b' },
  light: { '--im-border-sub': '#ebebeb', '--im-input-border': '#8a8a8a' },
};

describe('computed values of mirrored tokens', () => {
  for (const mode of MODES) {
    for (const preset of [null, ...PRESETS]) {
      it(`${mode}${preset ? ' + ' + preset : ''}`, () => {
        const computed = computedTokens(themesCss, { mode, preset });
        for (const [mirror, source] of Object.entries(ALWAYS_MIRRORED)) {
          assert.ok(computed[source], `${source} defined`);
          assert.equal(computed[mirror], computed[source], mirror);
        }
        for (const mirror of PRESET_MIRRORED) {
          const expected = preset ? computed['--im-border'] : UNPRESET_VALUES[mode][mirror];
          assert.equal(computed[mirror], expected, mirror);
        }
      });
    }
  }
});

describe('mirrored tokens are declared once', () => {
  const all = parseRules(themesCss).flatMap(rule =>
    declarations(rule.body).map(d => ({ ...d, selector: rule.selectors.join(', ') })));
  const declared = token => all.filter(d => d.name === token);

  for (const [mirror, source] of Object.entries(ALWAYS_MIRRORED)) {
    it(`${mirror} is only var(${source})`, () => {
      assert.deepEqual(declared(mirror).map(d => d.value), [`var(${source})`]);
    });
  }

  for (const mirror of PRESET_MIRRORED) {
    it(`${mirror} is derived from --im-border once for all presets`, () => {
      const underPreset = declared(mirror).filter(d => d.selector.includes('data-theme-preset'));
      assert.deepEqual(underPreset.map(d => [d.selector, d.value]),
        [[':root[data-theme-preset]', 'var(--im-border)']]);
    });
  }
});

// The group order documented in the themes.css header comment.
const GROUPS = {
  bg: /^--im-bg(-card|-elevated|-subtle|-input)?$/,
  text: /^--im-text(-muted|-dim|-faint)?$/,
  border: /^--im-border(-sub|-dim|-faint)?$/,
  input: /^--im-input-(bg|text|border)$/,
  accent: /^--im-(accent|on-accent|accent-subtle)$/,
};

describe('token group order', () => {
  const groupOf = name => Object.keys(GROUPS).find(g => GROUPS[g].test(name));

  for (const rule of parseRules(themesCss)) {
    it(`${rule.selectors.join(', ')} keeps bg, text, border, input, accent`, () => {
      const seen = declarations(rule.body).map(d => groupOf(d.name)).filter(Boolean);
      const runs = seen.filter((g, i) => g !== seen[i - 1]);
      assert.deepEqual(runs, Object.keys(GROUPS).filter(g => seen.includes(g)));
    });
  }

  it('is documented once in the header comment', () => {
    const header = themesCss.match(/^\/\*([\s\S]*?)\*\//);
    assert.ok(header, 'header comment');
    assert.match(header[1], /bg, text, border, input, accent/);
  });
});

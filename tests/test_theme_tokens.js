// Colour-token tests: Image Manager palette matches the LoRA Manager (theming plan, Phase 1).
// Run: node --test tests/test_theme_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];

const rootBlock = css.match(/:root\s*\{([^}]*)\}/)[1];
const lightBlock = css.match(/body\.light-theme\s*\{([^}]*)\}/)[1];

function tokens(block) {
  const out = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const dark = tokens(rootBlock);
const light = { ...dark, ...tokens(lightBlock) };

describe('LoRA Manager colour palette', () => {
  it('dark theme matches LoRA Manager dark values', () => {
    assert.equal(dark['--im-bg'], '#1a1a1a');
    assert.equal(dark['--im-bg-card'], '#2d2d2d');
    assert.equal(dark['--im-text'], '#e0e0e0');
    assert.equal(dark['--im-border'], '#404040');
  });

  it('light theme matches LoRA Manager light values', () => {
    assert.equal(tokens(lightBlock)['--im-bg-card'], '#ffffff');
    assert.equal(tokens(lightBlock)['--im-text'], '#333333');
    assert.equal(tokens(lightBlock)['--im-border'], '#e0e0e0');
  });

  it('--im-accent is defined in both themes', () => {
    assert.match(dark['--im-accent'], /^oklch\(68% 0\.28 256\)$/);
    assert.match(tokens(lightBlock)['--im-accent'], /^oklch\(\d+% 0\.28 256\)$/);
  });

  it('selected-card rule uses var(--im-accent)', () => {
    const m = css.match(/\.card\.card-selected[^{]*\{([^}]*)\}/);
    assert.ok(m, 'selected-card rule exists');
    assert.match(m[1], /var\(--im-accent\)/);
  });

  it(':focus-visible outline uses var(--im-accent)', () => {
    const m = css.match(/:focus-visible\s*\{([^}]*)\}/);
    assert.ok(m, ':focus-visible rule exists');
    assert.match(m[1], /outline\s*:[^;]*var\(--im-accent\)/);
  });

  it('green selected colours are gone', () => {
    assert.doesNotMatch(css, /#5abf5a|#2a9a2a|#1a2a1a|#e0f4e0/);
  });
});

// Status colours, overlays and per-mode button tints that intentionally stay literal.
const ALLOWED_HEX = new Set([
  // overlays (drop zone, lightbox nav, badges on images)
  '#fff', '#eee', '#aaa', '#555',
  // error / warning / success status colours
  '#ef8080', '#7a3a3a', '#e06c75', '#e07070', '#e07050',
  '#3a2a1a', '#6a4a2a', '#d4935a', '#6a9f6a', '#e8a060', '#5a3a1a',
  '#3a5a3a', '#8fcf8f', '#3a7a3a', '#5a7a5a',
  // mode-button active tints and action buttons
  '#1a3a5a', '#8fc0ef', '#5a8fbf', '#3a1a5a', '#c08fef', '#8f5abf',
  '#1a3a2a', '#8fefb0', '#5abf80', '#bf8f3a', '#efb060',
  '#3a1a1a', '#ef8f8f', '#bf5a5a',
  '#3a5a8a', '#9fcfef', '#4a6a9a', '#3a5a7a', '#4a6a8a',
]);

describe('no hard-coded component colours', () => {
  const stripped = css
    .replace(/:root\s*\{[^}]*\}/, '')
    .replace(/body\.light-theme\s*\{[^}]*\}/, '');
  const props = /(?:^|[;{\s])(background(?:-color)?|color|border(?:-(?:top|right|bottom|left))?(?:-color)?)\s*:\s*([^;}]+)/g;

  it('background/text/border use tokens, apart from the allow-list', () => {
    const offenders = [];
    for (const m of stripped.matchAll(props)) {
      for (const hex of m[2].match(/#[0-9a-fA-F]{3,8}\b/g) || []) {
        if (!ALLOWED_HEX.has(hex.toLowerCase())) offenders.push(`${m[1]}: ${m[2].trim()}`);
      }
    }
    assert.deepEqual(offenders, []);
  });
});

function lum(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('WCAG AA contrast (4.5:1)', () => {
  const pairs = [
    ['--im-text', '--im-bg'], ['--im-text', '--im-bg-card'],
    ['--im-text-muted', '--im-bg'], ['--im-text-muted', '--im-bg-card'],
    ['--im-btn-text', '--im-btn-bg'],
  ];
  for (const [name, theme] of [['dark', dark], ['light', light]]) {
    for (const [fg, bg] of pairs) {
      it(`${name}: ${fg} on ${bg}`, () => {
        const ratio = contrast(theme[fg], theme[bg]);
        assert.ok(ratio >= 4.5, `${theme[fg]} on ${theme[bg]} = ${ratio.toFixed(2)}`);
      });
    }
  }
});

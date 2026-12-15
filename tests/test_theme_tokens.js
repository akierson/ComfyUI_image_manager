// Colour-token tests: Image Manager palette matches the LoRA Manager (theming plan, Phase 1).
// Run: node --test tests/test_theme_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The styles live in static/css/*.css (split out of index.html), loaded in link order.
const css = ['themes.css', 'base.css', 'components.css']
  .map(f => fs.readFileSync(path.join(__dirname, '..', 'static', 'css', f), 'utf8'))
  .join('\n');

const rootBlock = css.match(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/)[1];
const lightBlock = css.match(/:root\[data-theme="light"\]\s*\{([^}]*)\}/)[1];
// Everything except the theme token blocks (default, light and presets).
const TOKEN_BLOCKS = /:root[^{]*\{[^}]*\}/g;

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

  it(':focus-visible outline uses var(--im-focus-ring)', () => {
    const m = css.match(/:focus-visible\s*\{([^}]*)\}/);
    assert.ok(m, ':focus-visible rule exists');
    assert.match(m[1], /outline\s*:[^;]*var\(--im-focus-ring\)/);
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
  '#ef8080', '#7a3a3a', '#e07070', '#e07050',
  '#3a2a1a', '#6a4a2a', '#d4935a', '#6a9f6a', '#e8a060', '#5a3a1a',
  '#8fcf8f', '#3a7a3a', '#5a7a5a',
  // mode-button active tints and action buttons
  '#1a3a5a', '#8fc0ef', '#5a8fbf', '#3a1a5a', '#c08fef', '#8f5abf',
  '#1a3a2a', '#8fefb0', '#5abf80', '#bf8f3a', '#efb060',
  '#3a1a1a', '#ef8f8f', '#bf5a5a',
  '#3a5a8a', '#9fcfef', '#4a6a9a', '#3a5a7a', '#4a6a8a',
]);

describe('no hard-coded component colours', () => {
  const stripped = css.replace(TOKEN_BLOCKS, '');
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

// Phase 2: spacing, radius, shadow and font tokens.
const RADII = { xs: 4, md: 8, xl: 16 };
const SPACE = { '0-5': 2, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80 };
const cssOutsideTokens = css.replace(TOKEN_BLOCKS, '');

function declarations(src, propRe) {
  const out = [];
  const re = new RegExp(`(?:^|[;{\\s])(${propRe})\\s*:\\s*([^;}]+)`, 'g');
  for (const m of src.matchAll(re)) out.push({ prop: m[1], value: m[2].trim() });
  return out;
}
// Literal px values (not negative, not part of a longer number) in a declaration value.
function pxValues(value) {
  return [...value.matchAll(/(?<![\w.-])(\d+)px/g)].map(m => Number(m[1]));
}

describe('radius and spacing tokens', () => {
  it(':root defines LoRA Manager radius and spacing values', () => {
    for (const [k, v] of Object.entries(RADII)) assert.equal(dark[`--im-radius-${k}`], `${v}px`);
    for (let i = 1; i <= 6; i++) assert.equal(dark[`--im-space-${i}`], `${[4, 8, 12, 16, 20, 24][i - 1]}px`);
    for (const [k, v] of Object.entries(SPACE)) assert.equal(dark[`--im-space-${k}`], `${v}px`);
  });

  it('no border-radius uses a literal px that equals a radius token', () => {
    const steps = new Set(Object.values(RADII));
    const offenders = declarations(cssOutsideTokens, 'border(?:-(?:top|bottom)-(?:left|right))?-radius')
      .filter(d => pxValues(d.value).some(v => steps.has(v)));
    assert.deepEqual(offenders, []);
  });

  it('no padding/margin/gap uses a literal px that equals a spacing step', () => {
    const steps = new Set(Object.values(SPACE));
    const offenders = declarations(cssOutsideTokens, '(?:padding|margin|(?:row-|column-)?gap)(?:-(?:top|right|bottom|left))?')
      .filter(d => pxValues(d.value).some(v => steps.has(v)));
    assert.deepEqual(offenders, []);
  });
});

describe('font and shadow tokens', () => {
  it('every font-family outside the token block uses var(--im-font-*)', () => {
    const decls = declarations(cssOutsideTokens, 'font-family');
    assert.ok(decls.length > 0);
    assert.deepEqual(decls.filter(d => !/^var\(--im-font-[\w-]+\)$/.test(d.value)), []);
  });

  it(':root defines font and shadow tokens', () => {
    for (const k of ['--im-font-body', '--im-font-mono', '--im-shadow-hover', '--im-shadow-dropdown', '--im-shadow-modal']) {
      assert.ok(dark[k], `${k} defined`);
    }
  });

  const ruleBody = sel => {
    const esc = sel.replace(/[.#]/g, '\\$&');
    const m = css.match(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, 'm'));
    assert.ok(m, `${sel} rule exists`);
    return m[1];
  };
  for (const [sel, token] of [
    ['.card:hover', 'hover'], ['.toolbar-dropdown-menu', 'dropdown'], ['#toast', 'modal'], ['#tree-toast', 'modal'],
    ['#delete-folder-dialog-inner', 'modal'], ['#merge-folder-dialog-inner', 'modal'],
    ['#group-merge-dialog-inner', 'modal'], ['#fork-dialog-inner', 'modal'],
  ]) {
    it(`${sel} box-shadow uses var(--im-shadow-${token})`, () => {
      assert.match(ruleBody(sel), new RegExp(`box-shadow\\s*:\\s*var\\(--im-shadow-${token}\\)`));
    });
  }

  it('no component box-shadow is a literal drop shadow', () => {
    const offenders = declarations(cssOutsideTokens, 'box-shadow')
      // Zero-offset, zero-blur rings (inset or not) are border cues, not drop shadows.
      .filter(d => !/^var\(--im-shadow-/.test(d.value) && !/^(inset )?0 0 0 /.test(d.value));
    assert.deepEqual(offenders, []);
  });
});

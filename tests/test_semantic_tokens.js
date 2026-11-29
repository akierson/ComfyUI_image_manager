// Semantic status tokens (design-language plan, Phase 1).
// Run: node --test tests/test_semantic_tokens.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const themes = fs.readFileSync(path.join(ROOT, 'static', 'css', 'themes.css'), 'utf8');
const SEMANTIC = ['--im-danger', '--im-success', '--im-warning'];

function blockFor(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = themes.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `block ${selector} exists`);
  return m[1];
}

const BLOCKS = [
  ':root[data-theme="dark"]',
  ':root[data-theme="light"]',
  ...['nord', 'midnight', 'dracula', 'monokai', 'solarized'].flatMap(p => [
    `:root[data-theme-preset="${p}"]`,
    `:root[data-theme="dark"][data-theme-preset="${p}"]`,
  ]),
];

describe('semantic tokens are defined everywhere', () => {
  for (const sel of BLOCKS) {
    it(`${sel} defines danger, success and warning`, () => {
      const block = blockFor(sel);
      for (const t of SEMANTIC) assert.match(block, new RegExp(`${t}\\s*:`), `${t} in ${sel}`);
    });
  }
});

function lum(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function tok(block, name) {
  const m = block.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  assert.ok(m, `${name} is a 6-digit hex`);
  return m[1];
}

describe('semantic token contrast against --im-bg', () => {
  const dark = blockFor(':root[data-theme="dark"]');
  const light = blockFor(':root[data-theme="light"]');
  const cases = [['dark', dark, tok(dark, '--im-bg')], ['light', light, tok(light, '--im-bg')]];
  for (const [name, block, bg] of cases) {
    for (const t of SEMANTIC) {
      it(`${t} in ${name} is at least 4.5:1`, () => {
        const ratio = contrast(tok(block, t), bg);
        assert.ok(ratio >= 4.5, `${t} ${name} contrast ${ratio.toFixed(2)}`);
      });
    }
  }
});

describe('one-off status hex values are retired', () => {
  it('#e06c75 and #3a5a3a appear nowhere outside themes.css', () => {
    const offenders = [];
    const skip = new Set(['node_modules', '.git', '.venv', 'plans', 'docs', 'tests']);
    (function walk(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(e.name)) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(css|js|vue|html|ts|py)$/.test(e.name) && p !== path.join(ROOT, 'static', 'css', 'themes.css')) {
          if (/#e06c75|#3a5a3a/i.test(fs.readFileSync(p, 'utf8'))) offenders.push(path.relative(ROOT, p));
        }
      }
    })(ROOT);
    assert.deepEqual(offenders, []);
  });
});

// --- on-accent and input-border contrast ---
function oklchToHex(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return '#' + lin.map(v => {
    const c = Math.min(1, Math.max(0, v));
    const g = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(g * 255).toString(16).padStart(2, '0');
  }).join('');
}
function color(block, name) {
  const re = new RegExp(`${name}\\s*:\\s*([^;]+);`);
  const m = block.match(re);
  assert.ok(m, `${name} defined`);
  const v = m[1].trim();
  if (v.startsWith('#') && v.length === 7) return v;
  const o = v.match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  assert.ok(o, `${name} parseable: ${v}`);
  return oklchToHex(parseFloat(o[1]) / 100, parseFloat(o[2]), parseFloat(o[3]));
}

describe('--im-on-accent contrast against --im-accent', () => {
  for (const sel of BLOCKS) {
    it(`${sel} on-accent text is at least 4.5:1`, () => {
      const block = blockFor(sel);
      const ratio = contrast(color(block, '--im-on-accent'), color(block, '--im-accent'));
      assert.ok(ratio >= 4.5, `${sel} ${ratio.toFixed(2)}`);
    });
  }
});

describe('--im-input-border contrast against --im-bg', () => {
  for (const sel of [':root[data-theme="dark"]', ':root[data-theme="light"]']) {
    it(`${sel} is at least 3:1`, () => {
      const block = blockFor(sel);
      const ratio = contrast(color(block, '--im-input-border'), color(block, '--im-bg'));
      assert.ok(ratio >= 3, `${sel} ${ratio.toFixed(2)}`);
    });
  }
});

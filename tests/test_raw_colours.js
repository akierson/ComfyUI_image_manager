// Button variants plan, Phase 2: no raw colours outside themes.css and the allow-list.
// Run: node --test tests/test_raw_colours.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// Allow-list: web/favicon.svg is a standalone asset that cannot read CSS tokens.
// The hash-derived chain colour is hsl() (views.js), so it never matches the raw pattern.
const ALLOW = new Set(['web/favicon.svg']);
const RAW = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/;
const EXT = /\.(css|js|html|vue|ts|svg)$/;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXT.test(e.name)) out.push(p);
  }
  return out;
}

describe('no raw colours outside themes.css and the allow-list', () => {
  it('static/, web/ and frontend/src contain no hex, rgb( or rgba(', () => {
    const files = [...walk(path.join(ROOT, 'static'), []), ...walk(path.join(ROOT, 'web'), []),
      ...walk(path.join(ROOT, 'frontend', 'src'), [])];
    const offenders = [];
    for (const f of files) {
      const rel = path.relative(ROOT, f).split(path.sep).join('/');
      if (rel === 'static/css/themes.css' || ALLOW.has(rel)) continue;
      read(rel).split('\n').forEach((line, i) => { if (RAW.test(line)) offenders.push(`${rel}:${i + 1}`); });
    }
    assert.deepEqual(offenders, []);
  });
});

const themes = read('static', 'css', 'themes.css');
const PRESETS = ['nord', 'midnight', 'dracula', 'monokai', 'solarized'];
const NEW_TOKENS = [
  '--im-overlay', '--im-overlay-text', '--im-overlay-border',
  '--im-warning-bg', '--im-warning-border',
  '--im-mode-cluster', '--im-mode-filmstrip', '--im-mode-flat', '--im-mode-order', '--im-mode-orphan',
  '--im-port-parent', '--im-port-child',
  '--im-badge-base', '--im-badge-text',
];

function block(selector) {
  const start = themes.indexOf(selector + ' {');
  if (start < 0) return null;
  const body = themes.slice(start, themes.indexOf('}', start));
  const vars = {};
  for (const m of body.matchAll(/(--im-[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
const BASE = {
  dark: { ...block(':root,\n:root[data-theme="dark"]') },
  light: block(':root[data-theme="light"]'),
};
// Effective value of a token in a theme (+ optional preset): preset block over base block.
function resolve(mode, preset, token) {
  if (preset) {
    const sel = mode === 'dark' ? `:root[data-theme="dark"][data-theme-preset="${preset}"]` : `:root[data-theme-preset="${preset}"]`;
    const b = block(sel);
    assert.ok(b, `${sel} block exists`);
    if (token in b) return b[token];
  }
  return BASE[mode][token];
}

describe('new tokens exist in every theme and preset', () => {
  it('dark base block parses', () => assert.ok(BASE.dark['--im-bg']));
  for (const mode of ['dark', 'light']) {
    for (const preset of [null, ...PRESETS]) {
      it(`${mode}${preset ? ' + ' + preset : ''} defines every new token`, () => {
        for (const t of NEW_TOKENS) assert.ok(resolve(mode, preset, t), `${t} missing`);
      });
    }
  }
});

// ── contrast of the generation badge over sampled chain hues ──
function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)].map((v) => v * 255);
}
function hexToRgb(hex) {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  assert.ok(m, `6-digit hex expected, got ${hex}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

describe('generation badge contrast', () => {
  const css = read('static', 'css', 'components.css');
  const m = css.match(/\.gen-badge\s*\{[^}]*background:\s*color-mix\(in srgb,\s*var\(--chain-color\)\s*(\d+)%,\s*var\(--im-badge-base\)\)/);
  it('gen-badge mixes the chain colour into --im-badge-base', () => assert.ok(m));
  it('views.js passes the chain colour to the badge', () => {
    assert.match(read('static', 'js', 'views.js'), /gen-badge" style="--chain-color:\$\{chainColor/);
  });
  for (const mode of ['dark', 'light']) {
    it(`${mode}: badge text is at least 4.5:1 for sampled chain hues`, () => {
      const pct = +m[1] / 100;
      const base = hexToRgb(resolve(mode, null, '--im-badge-base'));
      const text = hexToRgb(resolve(mode, null, '--im-badge-text'));
      for (let h = 0; h < 360; h += 15) {
        const chain = hslToRgb(h, 0.65, 0.55);
        const bg = chain.map((c, i) => c * pct + base[i] * (1 - pct));
        assert.ok(contrast(text, bg) >= 4.5, `hue ${h}: ${contrast(text, bg).toFixed(2)}`);
      }
    });
  }
});

// Theme preset palettes (theme-presets-and-picker, Phase 1).
// Run: node --test tests/test_theme_presets.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const PRESETS = ['nord', 'midnight', 'dracula', 'monokai', 'solarized'];
const REQUIRED = ['--im-bg', '--im-bg-card', '--im-text', '--im-border', '--im-accent'];

function block(selector) {
  const start = html.indexOf(selector + ' {');
  if (start < 0) return null;
  const body = html.slice(start + selector.length + 2, html.indexOf('}', start));
  const vars = {};
  for (const m of body.matchAll(/(--im-[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
const lightSel = (p) => `:root[data-theme-preset="${p}"]`;
const darkSel = (p) => `:root[data-theme="dark"][data-theme-preset="${p}"]`;

// ── colour maths ──
function oklchToRgb(L, C, h) {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((v) => Math.min(1, Math.max(0, v))); // linear sRGB
}
function toLinear(value) {
  const v = value.trim();
  let m = v.match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)/);
  if (m) return oklchToRgb(+m[1] / 100, +m[2], +m[3]);
  m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    let hex = m[1];
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    return [0, 2, 4].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  }
  throw new Error('unparsable colour: ' + value);
}
function lum(value) {
  const [r, g, b] = toLinear(value);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('Phase 1 — preset token blocks', () => {
  for (const p of PRESETS) {
    for (const [mode, sel] of [['light', lightSel(p)], ['dark', darkSel(p)]]) {
      it(`${p} ${mode} block overrides the core tokens`, () => {
        const vars = block(sel);
        assert.ok(vars, `missing block ${sel}`);
        for (const v of REQUIRED) assert.ok(vars[v], `${sel} lacks ${v}`);
      });
    }
  }
});

describe('Phase 1 — preset applied before first paint', () => {
  it('head script reads imageManager.themePreset and sets data-theme-preset only when saved', () => {
    const head = html.slice(0, html.indexOf('<style>'));
    assert.match(head, /imageManager\.themePreset/);
    assert.match(head, /dataset\.themePreset\s*=/);
    assert.match(head, /if\s*\(/);
  });
});

describe('Phase 1 — contrast >= 4.5:1', () => {
  for (const p of PRESETS) {
    for (const [mode, sel] of [['light', lightSel(p)], ['dark', darkSel(p)]]) {
      it(`${p} ${mode}: text and muted text on bg and card`, () => {
        const v = block(sel);
        for (const t of ['--im-text', '--im-text-muted']) {
          assert.ok(v[t], `${sel} lacks ${t}`);
          for (const bg of ['--im-bg', '--im-bg-card']) {
            const r = contrast(v[t], v[bg]);
            assert.ok(r >= 4.5, `${p} ${mode} ${t} on ${bg} = ${r.toFixed(2)}`);
          }
        }
      });
    }
  }
});

describe('preset picker markup (Phase 2)', () => {
  it('has a labelled select with Default plus 5 presets, in order', () => {
    assert.match(html, /<label[^>]*for="settings-theme-preset"[^>]*>\s*Theme preset\s*<\/label>/);
    const m = html.match(/<select id="settings-theme-preset"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(m, 'select exists');
    const opts = [...m[1].matchAll(/<option value="([^"]*)">([^<]+)<\/option>/g)].map(x => [x[1], x[2]]);
    assert.deepEqual(opts, [['', 'Default'], ['nord', 'Nord'], ['midnight', 'Midnight'],
      ['dracula', 'Dracula'], ['monokai', 'Monokai'], ['solarized', 'Solarized']]);
  });
  it('sits below the Light theme row', () => {
    assert.ok(html.indexOf('id="settings-theme-preset"') > html.indexOf('id="settings-light-theme"'));
  });
});

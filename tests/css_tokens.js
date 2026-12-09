// Reading and parsing helpers for the CSS token tests.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CSS_DIR = path.join(ROOT, 'static', 'css');
const THEMES_CSS_PATH = path.join(CSS_DIR, 'themes.css');

const PRESETS = ['nord', 'midnight', 'dracula', 'monokai', 'solarized'];
const DARK_SELECTOR = ':root[data-theme="dark"]';
const LIGHT_SELECTOR = ':root[data-theme="light"]';
const presetSelector = (mode, preset) =>
  `${mode === 'dark' ? DARK_SELECTOR : ':root'}[data-theme-preset="${preset}"]`;

// ── reading ──

const readSource = file => fs.readFileSync(file, 'utf8');
const readStylesheet = name => readSource(path.join(CSS_DIR, name));

// Files below dir whose name matches `pattern`, ignoring entries named in `skip`.
function sourceFiles(dir, { pattern, skip }, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, { pattern, skip }, out);
    else if (pattern.test(e.name)) out.push(p);
  }
  return out;
}

// ── parsing ──

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Body of the first rule whose selector line starts with `selector`.
function ruleBody(css, selector) {
  const m = css.match(new RegExp(`(?:^|\\n)${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`no rule for ${selector}`);
  return m[1];
}

// Flat rules (no at-rule nesting), in source order.
function parseRules(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...bare.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(m => ({
    selectors: m[1].split(',').map(s => s.trim()),
    body: m[2],
  }));
}

function declarations(body) {
  const bare = body.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...bare.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => ({ name: m[1], value: m[2].trim() }));
}

function declaredValue(body, name) {
  const found = declarations(body).find(d => d.name === name);
  if (!found) throw new Error(`${name} is not defined`);
  return found.value;
}

// Specificity of a :root theme selector against <html>, or 0 when it does not match.
function rootSpecificity(selector, attributes) {
  if (!/^:root(\[[^\]]+\])*$/.test(selector)) return 0;
  const tests = [...selector.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)];
  const matches = tests.every(([, name, value]) =>
    attributes[name] != null && (value === undefined || attributes[name] === value));
  return matches ? 1 + tests.length : 0;
}

// Token values on <html> for a theme: cascade the :root rules, then resolve var().
function computedTokens(css, { mode, preset }) {
  const attributes = { 'data-theme': mode, 'data-theme-preset': preset };
  const matched = parseRules(css)
    .map((rule, order) => ({
      body: rule.body,
      order,
      specificity: Math.max(...rule.selectors.map(s => rootSpecificity(s, attributes))),
    }))
    .filter(rule => rule.specificity > 0)
    .sort((a, b) => a.specificity - b.specificity || a.order - b.order);
  const cascaded = {};
  for (const rule of matched) {
    for (const d of declarations(rule.body)) cascaded[d.name] = d.value;
  }
  const resolve = value => value.replace(/var\((--[\w-]+)\)/g, (_, name) => resolve(cascaded[name]));
  return Object.fromEntries(Object.entries(cascaded).map(([name, value]) => [name, resolve(value)]));
}

// ── colours ──

function sixDigitHex(body, name) {
  const value = declaredValue(body, name);
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) throw new Error(`${name} is not a 6-digit hex: ${value}`);
  return value;
}

function oklchToHex(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return '#' + linear.map(v => {
    const clamped = Math.min(1, Math.max(0, v));
    const gamma = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(gamma * 255).toString(16).padStart(2, '0');
  }).join('');
}

// A hex or opaque oklch() token value as #rrggbb.
function tokenAsHex(body, name) {
  const value = declaredValue(body, name);
  if (value.startsWith('#') && value.length === 7) return value;
  const o = value.match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!o) throw new Error(`${name} is not parseable: ${value}`);
  return oklchToHex(parseFloat(o[1]) / 100, parseFloat(o[2]), parseFloat(o[3]));
}

function relativeLuminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

module.exports = {
  ROOT, THEMES_CSS_PATH, PRESETS, DARK_SELECTOR, LIGHT_SELECTOR, presetSelector,
  readSource, readStylesheet, sourceFiles,
  ruleBody, parseRules, declarations,
  computedTokens, sixDigitHex, tokenAsHex, contrastRatio,
};

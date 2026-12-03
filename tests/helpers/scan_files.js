// Source-file scanning shared by the px scale tests.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SKIP = new Set(['node_modules', 'dist', '.git']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(css|js|html|vue|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Excludes the vendored TIFF libraries.
const isScanned = f => !/[\\/]web[\\/]js[\\/](utif|tiff-)/.test(f);

const files = ['static', 'web', 'frontend/src'].flatMap(d => walk(path.join(ROOT, d))).filter(isScanned);

// First capture group of every match of `re` (global) across the scanned files.
function collect(re, skipThemes) {
  const out = [];
  for (const f of files) {
    if (skipThemes && /themes\.css$/.test(f)) continue;
    const txt = fs.readFileSync(f, 'utf8');
    for (const m of txt.matchAll(re)) out.push({ file: path.relative(ROOT, f), value: m[1].trim() });
  }
  return out;
}

module.exports = { walk, isScanned, files, collect };

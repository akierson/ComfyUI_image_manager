// Lucide icon helper tests (design-language-lucide-icons, Phase 1).
// Run: node --test tests/test_icons.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { icon } = require('../static/js/icons.js');

describe('icon()', () => {
  it('returns an svg with lucide attributes', () => {
    const svg = icon('check');
    assert.match(svg, /^<svg\b/);
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /stroke-width="2"/);
    assert.match(svg, /class="icon"/);
  });

  it('defaults to 16px and honours size', () => {
    assert.match(icon('x'), /width="16"[^>]*height="16"/);
    assert.match(icon('x', { size: 14 }), /width="14"[^>]*height="14"/);
  });

  it('knows every icon the plan lists', () => {
    for (const n of ['check', 'x', 'arrow-up', 'arrow-down', 'pencil',
      'chevron-down', 'chevron-right', 'settings', 'folder']) {
      assert.match(icon(n), /<svg/);
    }
  });

  it('throws a clear error for an unknown name', () => {
    assert.throws(() => icon('nope'), /Unknown icon "nope"/);
  });
});

describe('index.html', () => {
  it('loads icons.js before cards.js', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
    const i = html.indexOf('/js/icons.js');
    const c = html.indexOf('/js/cards.js');
    assert.ok(i !== -1, 'icons.js not loaded');
    assert.ok(i < c, 'icons.js must precede cards.js');
  });
});

// ── Phase 2: glyph icons replaced ────────────────────────────────────────────

function shippedFiles() {
  const root = path.join(__dirname, '..');
  const out = [path.join(root, 'web', 'index.html')];
  const jsDir = path.join(root, 'static', 'js');
  for (const f of fs.readdirSync(jsDir)) if (f.endsWith('.js')) out.push(path.join(jsDir, f));
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(vue|js|ts)$/.test(e.name)) out.push(p);
    }
  };
  walk(path.join(root, 'frontend', 'src'));
  return out;
}

describe('glyph icons', () => {
  it('no glyph icon appears in a button, menu item or sidebar control', () => {
    const glyphs = /[✓✕×↑↓✎▾⚙📁›‹📥🩺]|&#9660;|&#8593;|&#10005;|&#8249;|&#8250;|&times;/;
    const control = /<button|<\/button>|ctx-item|move-folder-option|sidebar-group-chevron|collapse-chevron|btn['"]\)\.textContent|btn\.textContent/;
    const offenders = [];
    for (const f of shippedFiles()) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (control.test(line) && glyphs.test(line)) offenders.push(`${path.basename(f)}:${i + 1}: ${line.trim()}`);
      });
    }
    assert.deepEqual(offenders, []);
  });

  it('every icon-only button in index.html has an aria-label', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
    const bad = [];
    for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const text = m[2].replace(/<[^>]*>/g, '').replace(/\s+/g, '');
      if (!/[A-Za-z0-9]/.test(text) && !/aria-label=/.test(m[1])) bad.push(m[0].slice(0, 80));
    }
    assert.deepEqual(bad, []);
  });

  it('every icon-only button in JS templates has an aria-label', () => {
    const jsDir = path.join(__dirname, '..', 'static', 'js');
    const bad = [];
    for (const f of fs.readdirSync(jsDir).filter((n) => n.endsWith('.js'))) {
      const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
      for (const m of src.matchAll(/<button\b([^>]*)>((?:(?!<\/button>)[\s\S])*?)<\/button>/g)) {
        const text = m[2].replace(/\$\{\s*icon\([^)]*\)\s*\}/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '');
        const iconOnly = m[2].includes('icon(') && !/[A-Za-z]{2}/.test(text);
        if ((iconOnly || !text) && !/aria-label=/.test(m[1])) bad.push(`${f}: ${m[0].slice(0, 80)}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('rendered sidebar folder actions carry aria-labels', () => {
    const ctx = {
      ...require('../static/js/icons.js'),
      escHtml: (s) => String(s),
      localStorage: { getItem: () => null },
    };
    const src = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'sidebar.js'), 'utf8');
    require('node:vm').runInNewContext(src, ctx);
    const out = ctx._renderSidebarNodes(ctx.buildFolderTree([{ root_name: 'c', count: 1 }]), 0);
    assert.match(out, /aria-label="Rename"/);
    assert.match(out, /aria-label="Delete"/);
  });
});

describe('icon size', () => {
  it('.icon css does not force a width/height that overrides the size option', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'static', 'css', 'components.css'), 'utf8');
    const rule = css.match(/\.icon\s*\{([^}]*)\}/);
    assert.ok(rule, '.icon rule missing');
    assert.doesNotMatch(rule[1], /(^|[;\s])(width|height)\s*:/);
  });
});

describe('hydrateIcons', () => {
  it('fills data-icon elements', () => {
    const { hydrateIcons } = require('../static/js/icons.js');
    const el = { dataset: { icon: 'x', iconSize: '14' }, innerHTML: '' };
    hydrateIcons({ querySelectorAll: () => [el] });
    assert.match(el.innerHTML, /width="14"/);
  });
});

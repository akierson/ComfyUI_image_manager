// Structural tests for CSS variable refactor (light-theme plan).
// Run: node --test tests/test_light_theme.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pageHtml = require('./page_source').readPageHtml();
// Stylesheets live in static/css (outside ComfyUI's auto-loaded web/ tree).
const cssDir = path.join(__dirname, '..', 'static', 'css');
const css = ['themes.css', 'base.css', 'components.css']
  .map((f) => fs.readFileSync(path.join(cssDir, f), 'utf8'))
  .join('\n');
// `html` below is the stylesheet text (CSS-rule assertions); markup assertions
// use `pageHtml` via a local shadow in the Phase 3 block.
const html = css;

// ─── Phase 1: CSS variable palette ───────────────────────────────────────────

describe('Phase 1 — :root CSS variable palette', () => {
  const vars = [
    '--im-bg', '--im-bg-card', '--im-bg-elevated', '--im-bg-subtle', '--im-bg-input',
    '--im-text', '--im-text-muted', '--im-text-dim', '--im-text-faint',
    '--im-border', '--im-border-sub', '--im-border-dim', '--im-border-faint',
    '--im-btn-bg', '--im-btn-text',
    '--im-input-bg', '--im-input-text', '--im-input-border',
  ];

  for (const v of vars) {
    it(`:root defines ${v}`, () => {
      assert.match(html, new RegExp(`:root(?:,\\s*:root\\[data-theme="dark"\\])?\\s*\\{[^}]*${v.replace('-', '\\-')}\\s*:`));
    });
  }

  it('[data-theme="light"] overrides --im-bg to light value', () => {
    assert.match(html, /:root\[data-theme="light"\]\s*\{[^}]*--im-bg\s*:/);
  });

  it('[data-theme="light"] overrides --im-btn-bg', () => {
    assert.match(html, /:root\[data-theme="light"\]\s*\{[^}]*--im-btn-bg\s*:/);
  });
});

// ─── Phase 2: toolbar CSS classes ────────────────────────────────────────────

describe('Phase 2 — toolbar CSS classes', () => {
  it('.btn-secondary class defined using --im-btn-bg', () => {
    assert.match(html, /\.btn-secondary\b[^{}]*\{[^}]*var\(--im-btn-bg\)/);
  });

  it('.btn-secondary class defined using --im-btn-text', () => {
    assert.match(html, /\.btn-secondary\b[^{}]*\{[^}]*var\(--im-btn-text\)/);
  });

  it('.toolbar-select class defined using --im-bg-input', () => {
    assert.match(html, /\.toolbar-select\s*\{[^}]*var\(--im-bg-input\)/);
  });

  it('.toolbar-input class defined using --im-bg-input', () => {
    assert.match(html, /\.toolbar-input\s*\{[^}]*var\(--im-bg-input\)/);
  });
});

// ─── Phase 3: toolbar elements stripped of inline color styles ────────────────

describe('Phase 3 — toolbar inline styles replaced with classes', () => {
  const html = pageHtml;
  it('index.html has no inline <style> block', () => {
    assert.doesNotMatch(html, /<style[\s>]/);
  });

  // order-btn / orphan-btn now live in the Diagnostics dropdown as themed menu items;
  // link-btn was replaced by the 'L' shortcut; Rebuild Index is a menu item in the Actions dropdown.
  const btnIds = ['flat-btn', 'filmstrip-btn', 'cluster-btn', 'order-btn', 'orphan-btn'];
  const dropdownItemIds = ['order-btn', 'orphan-btn'];

  for (const id of btnIds) {
    it(`#${id} has class="btn-secondary" or is a themed dropdown item`, () => {
      const cls = dropdownItemIds.includes(id) ? 'ctx-item toolbar-dropdown-item-btn' : 'btn-secondary';
      assert.match(html, new RegExp(`id="${id}"[^>]*class="${cls}"|class="${cls}"[^>]*id="${id}"`));
    });

    it(`#${id} has no inline background: #444`, () => {
      // Button element lines should not have both the id and a hardcoded background color
      const btnRegex = new RegExp(`id="${id}"[^\\n]*style="[^"]*background\\s*:`);
      assert.doesNotMatch(html, btnRegex);
    });
  }

  it('Rebuild Index is a themed ctx-item in the Actions dropdown', () => {
    assert.match(html, /class="ctx-item"[^>]*rebuildIndex\(\)/);
  });

  it('#sort-select has class="toolbar-select"', () => {
    assert.match(html, /id="sort-select"[^>]*class="toolbar-select"|class="toolbar-select"[^>]*id="sort-select"/);
  });

  it('#sort-select retains display:none inline style', () => {
    assert.match(html, /id="sort-select"[^>]*style="display:none"/);
  });

  it('#search-input has class="toolbar-input"', () => {
    assert.match(html, /id="search-input"[^>]*class="toolbar-input"|class="toolbar-input"[^>]*id="search-input"/);
  });

  it('#search-input has no inline background style', () => {
    assert.doesNotMatch(html, /id="search-input"[^>]*style="[^"]*background\s*:/);
  });
});

// ─── Phase 4: existing CSS rules converted to variables ───────────────────────

describe('Phase 4 — CSS rules use --im-* variables', () => {
  it('body rule uses --im-bg for background', () => {
    assert.match(html, /body\s*\{[^}]*background\s*:\s*var\(--im-bg\)/);
  });

  it('body rule uses --im-text for color', () => {
    assert.match(html, /body\s*\{[^}]*color\s*:\s*var\(--im-text\)/);
  });

  it('.card uses --im-bg-card for background', () => {
    assert.match(html, /\.card\s*\{[^}]*background\s*:\s*var\(--im-bg-card\)/);
  });

  it('#sidebar uses --im-bg-elevated for background', () => {
    assert.match(html, /#sidebar\s*\{[^}]*background\s*:\s*var\(--im-bg-elevated\)/);
  });

  it('#context-menu uses --im-bg-elevated for background', () => {
    assert.match(html, /#context-menu\s*\{[^}]*background\s*:\s*var\(--im-bg-elevated\)/);
  });

  it('#toast uses --im-bg-card for background', () => {
    assert.match(html, /#toast\s*\{[^}]*background\s*:\s*var\(--im-bg-card\)/);
  });
});

// ─── Phase 5: old per-element [data-theme="light"] overrides removed ──────────────

describe('Phase 5 — per-element [data-theme="light"] overrides removed', () => {
  it('no [data-theme="light"] .card rule exists', () => {
    assert.doesNotMatch(html, /:root\[data-theme="light"\]\s+\.card\s*\{/);
  });

  it('no [data-theme="light"] #lb-panel rule exists', () => {
    assert.doesNotMatch(html, /:root\[data-theme="light"\]\s+#lb-panel\s*\{/);
  });

  it('no [data-theme="light"] #sidebar rule exists', () => {
    assert.doesNotMatch(html, /:root\[data-theme="light"\]\s+#sidebar\s*\{/);
  });

  it('no [data-theme="light"] .ctx-item rule exists', () => {
    assert.doesNotMatch(html, /:root\[data-theme="light"\]\s+\.ctx-item\s*\{/);
  });
});

// ─── data-theme attribute adoption ───────────────────────────────────────────

describe('html[data-theme] replaces body.light-theme', () => {
  it('index.html has no light-theme class selector or classList call', () => {
    assert.doesNotMatch(html, /\.light-theme\b/);
    assert.doesNotMatch(html, /classList\.[a-z]+\(\s*'light-theme'/);
  });

  it('early-apply script in <head> sets dataset.theme', () => {
    const raw = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
    const head = raw.slice(0, raw.indexOf('</head>'));
    assert.match(head, /<script src="\/image-manager\/app\/js\/theme-early\.js"><\/script>/);
    const early = fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'theme-early.js'), 'utf8');
    assert.match(early, /documentElement\.dataset\.theme\s*=/);
  });
});

// Tests for "Open image in the file manager" plan, Phase 2 (context menu + lightbox entry).
// Run: node --test tests/test_reveal_in_file_manager_ui.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

function extractFn(name) {
  const m = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\)\\s*\\{`));
  if (!m) return '';
  let depth = 0;
  for (let i = m.index; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') {
      depth--;
      if (depth === 0) return html.slice(m.index, i + 1);
    }
  }
  return '';
}

function makeCtx({ ok = true, reject = false } = {}) {
  const calls = [];
  const toasts = [];
  const hidden = [];
  const ctx = {
    _ctxUuid: 'ctx-uuid',
    _hideContextMenu: () => hidden.push(true),
    showToast: (msg, isError) => toasts.push({ msg, isError }),
    fetch: async (url, opts) => {
      calls.push({ url, opts });
      if (reject) throw new Error('network');
      return { ok, text: async () => '', json: async () => ({}), headers: { get: () => '' } };
    },
  };
  vm.createContext(ctx);
  ctx.renderTagsSection = () => '';
  for (const fn of ['escHtml', 'localDateKey', 'revealInFileManager', '_ctxReveal', 'renderMetadataPanel']) {
    vm.runInContext(extractFn(fn), ctx);
  }
  return { ctx, calls, toasts, hidden };
}

const flush = () => new Promise(r => setTimeout(r, 0));

describe('context menu item', () => {
  it('shows "Show in file manager" right after "Open"', () => {
    const start = html.indexOf('<div id="context-menu"');
    const full = html.slice(start, html.indexOf('<div id="bg-context-menu"'));
    assert.match(full, /onclick="_ctxOpen\(\)">Open<\/div>\s*<div class="ctx-item" onclick="_ctxReveal\(\)">Show in file manager<\/div>/);
  });

  it('click POSTs to the reveal endpoint for the right-clicked image and hides the menu', async () => {
    const { ctx, calls, hidden } = makeCtx();
    vm.runInContext('_ctxReveal()', ctx);
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/image-manager/api/reveal/ctx-uuid');
    assert.equal(calls[0].opts.method, 'POST');
    assert.equal(hidden.length, 1);
  });

  it('a failed response toasts an error', async () => {
    const { ctx, toasts } = makeCtx({ ok: false });
    vm.runInContext('_ctxReveal()', ctx);
    await flush();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].isError, true);
  });

  it('a network error toasts an error', async () => {
    const { ctx, toasts } = makeCtx({ reject: true });
    vm.runInContext('_ctxReveal()', ctx);
    await flush();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].isError, true);
  });
});

describe('lightbox File section', () => {
  const meta = { uuid: 'lb-uuid', filename: 'a/b.png', abs_path: '/home/u/out/b.png', root_name: 'r', generation: 0 };
  const render = (ctx) => {
    ctx.meta = meta;
    return vm.runInContext('renderMetadataPanel(meta)', ctx);
  };
  const onclickOf = (out) => out.match(/lb-reveal-btn[^>]*onclick="([^"]*)"/)[1];

  it('shows the absolute path and an icon-only arrow button labelled "Show in file manager"', () => {
    const { ctx } = makeCtx();
    const out = render(ctx);
    assert.match(out, /lb-section-title">File</);
    assert.ok(out.includes('/home/u/out/b.png'));
    const btn = out.match(/<button[^>]*lb-reveal-btn[^>]*>([^<]*)<\/button>/);
    assert.ok(btn, 'reveal button present');
    assert.equal(btn[1], '↗');
    assert.match(btn[0], /title="Show in file manager"/);
    assert.match(btn[0], /aria-label="Show in file manager"/);
  });

  it('clicking the button POSTs to the reveal endpoint for the open image', async () => {
    const { ctx, calls } = makeCtx();
    vm.runInContext(onclickOf(render(ctx)), ctx);
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/image-manager/api/reveal/lb-uuid');
    assert.equal(calls[0].opts.method, 'POST');
  });

  it('a failed request from the button toasts an error', async () => {
    const { ctx, toasts } = makeCtx({ ok: false });
    vm.runInContext(onclickOf(render(ctx)), ctx);
    await flush();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].isError, true);
  });
});

// Phase 2 of split-index-html-assets: the page's script lives in static/js/*.js,
// loaded in order by plain <script src> tags (outside ComfyUI's auto-loaded web/ tree).
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
const jsDir = path.join(root, 'static', 'js');
const MAX_LINES = 600;

const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];

describe('index.html script split', () => {
  it('has no inline <script> body', () => {
    for (const m of scriptTags) {
      assert.match(m[1], /\bsrc=/, 'every <script> must have a src');
      assert.strictEqual(m[2].trim(), '', 'script tag must have no inline body');
    }
  });

  it('loads app modules from /image-manager/app/js/ and ends with main.js', () => {
    const srcs = scriptTags.map((m) => /src="([^"]+)"/.exec(m[1])[1])
      .filter((s) => s.startsWith('/image-manager/app/js/') && !s.endsWith('/theme-early.js'));
    assert.ok(srcs.length >= 5, 'expected several app modules');
    assert.strictEqual(srcs[srcs.length - 1], '/image-manager/app/js/main.js');
    assert.deepStrictEqual(srcs.slice(0, 2), ['/image-manager/app/js/icons.js', '/image-manager/app/js/core.js']);
    for (const s of srcs) {
      assert.ok(fs.existsSync(path.join(jsDir, path.basename(s))), `${s} must exist`);
    }
  });

  it(`no static/js file exceeds ${MAX_LINES} lines`, () => {
    for (const f of fs.readdirSync(jsDir).filter((n) => n.endsWith('.js'))) {
      const n = fs.readFileSync(path.join(jsDir, f), 'utf8').split('\n').length;
      assert.ok(n <= MAX_LINES, `${f} has ${n} lines`);
    }
  });

  it('no extracted JS lives under web/js (ComfyUI auto-loads that tree)', () => {
    const webJs = fs.readdirSync(path.join(root, 'web', 'js'));
    assert.deepStrictEqual(webJs.sort(), ['settings.js', 'tiff-pool.js', 'tiff-worker.js', 'utif.js']);
  });
});

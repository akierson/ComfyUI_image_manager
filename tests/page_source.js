// Shared helper for JS unit tests that grep or extract code from the page.
// The page's script now lives in static/js/*.js (see web/index.html), so the
// "page source" is index.html followed by those files in <script src> order.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function readPageHtml() {
  const html = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script\s+src="\/image-manager\/app\/js\/([^"]+)"/g)].map((m) => m[1]);
  const js = srcs.map((f) => fs.readFileSync(path.join(root, 'static', 'js', f), 'utf8'));
  const hrefs = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\/image-manager\/css\/([^"]+)"/g)].map((m) => m[1]);
  const css = hrefs.map((f) => fs.readFileSync(path.join(root, 'static', 'css', f), 'utf8'));
  return [html, ...js, ...css].join('\n');
}

module.exports = { readPageHtml };

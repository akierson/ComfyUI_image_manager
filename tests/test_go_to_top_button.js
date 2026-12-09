// Tests for the go-to-top button. Run: node --test tests/test_go_to_top_button.js
// The scroll container is #main-area (body is overflow:hidden), not window.
// Playwright-level checks (bounding-rect overlap with #selection-bar) are not covered here.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Page markup/JS plus the extracted stylesheets (static/css), CSS first.
const html = ['themes', 'base', 'components']
  .map((f) => fs.readFileSync(path.join(__dirname, '..', 'static', 'css', f + '.css'), 'utf8'))
  .concat(require('./page_source').readPageHtml())
  .join('\n');

function extractFunction(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' must exist');
  let i = html.indexOf('{', start), depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}' && --depth === 0) break;
  }
  return html.slice(start, i + 1);
}

function makeEnv(scrollTop, clientHeight) {
  const calls = [];
  const main = { scrollTop, clientHeight, scrollTo: (o) => calls.push(o) };
  const btn = { classList: { _s: new Set(),
    toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); },
    contains(c) { return this._s.has(c); } } };
  const doc = { getElementById: (id) => (id === 'main-area' ? main : id === 'go-top-btn' ? btn : null) };
  const ctx = vm.createContext({ document: doc });
  vm.runInContext(extractFunction('updateGoTopButton') + extractFunction('goToTop'), ctx);
  return { ctx, main, btn, calls };
}

describe('go-to-top button behaviour', () => {
  it('is hidden at scrollTop 0', () => {
    const e = makeEnv(0, 800);
    e.ctx.updateGoTopButton();
    assert.equal(e.btn.classList.contains('visible'), false);
  });
  it('is hidden exactly at the threshold (clientHeight)', () => {
    const e = makeEnv(800, 800);
    e.ctx.updateGoTopButton();
    assert.equal(e.btn.classList.contains('visible'), false);
  });
  it('is shown just above the threshold', () => {
    const e = makeEnv(801, 800);
    e.ctx.updateGoTopButton();
    assert.equal(e.btn.classList.contains('visible'), true);
  });
  it('hides again after scrolling back up', () => {
    const e = makeEnv(1500, 800);
    e.ctx.updateGoTopButton();
    e.main.scrollTop = 10;
    e.ctx.updateGoTopButton();
    assert.equal(e.btn.classList.contains('visible'), false);
  });
  it('click smooth-scrolls #main-area to top', () => {
    const e = makeEnv(1500, 800);
    e.ctx.goToTop();
    assert.equal(JSON.stringify(e.calls), JSON.stringify([{ top: 0, behavior: 'smooth' }]));
  });
});

describe('go-to-top button markup and styling', () => {
  it('button exists with aria-label and is wired to goToTop', () => {
    assert.match(html, /<button[^>]*id="go-top-btn"[^>]*>/);
    assert.match(html, /id="go-top-btn"[^>]*aria-label="Back to top"/);
    assert.match(html, /id="go-top-btn"[^>]*onclick="goToTop\(\)"/);
  });
  it('scroll listener is on #main-area', () => {
    assert.match(html, /getElementById\('main-area'\)\.addEventListener\('scroll',\s*updateGoTopButton/);
  });
  const rule = (sel) => { const m = html.match(new RegExp(sel.replace(/[.#]/g, '\\$&') + '\\s*\\{[^}]*\\}')); assert.ok(m, sel); return m[0]; };
  it('is a 44px fixed circle at z-index 150, hidden by default', () => {
    const r = rule('#go-top-btn');
    assert.match(r, /position:\s*fixed/);
    assert.match(r, /width:\s*44px/);
    assert.match(r, /height:\s*44px/);
    assert.match(r, /border-radius:\s*50%/);
    assert.match(r, /right:\s*20px/);
    assert.match(r, /bottom:\s*20px/);
    assert.match(r, /z-index:\s*150/);
    assert.match(r, /display:\s*none/);
  });
  it('uses only --im-* variables for colour (no hard-coded colours)', () => {
    const r = rule('#go-top-btn');
    assert.match(html, /#go-top-btn[^{}]*\{[^}]*background:\s*var\(--im-btn-bg\)[^}]*color:\s*var\(--im-btn-text\)/);
    assert.doesNotMatch(r.replace(/box-shadow:[^;]*;/, ''), /#[0-9a-fA-F]{3,6}\b|rgba?\(/);
  });
  it('is covered while the lightbox is open (the Vue lightbox overlays the whole page)', () => {
    const lb = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'components', 'Lightbox.vue'), 'utf8');
    assert.match(lb, /\.im-lb\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*z-index:\s*200/);
    assert.match(rule('#go-top-btn.visible'), /display:\s*flex/);
  });
});

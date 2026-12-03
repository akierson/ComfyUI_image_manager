// Shared dialog button classes, scan helper and radius docs (px scale sweep Phase 2 smells).
// Run: node --test tests/test_dialog_buttons.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const html = read('web/index.html');
const tagFor = fn => html.match(new RegExp('<button\\s+onclick="' + fn + '\\(\\)"[^>]*>'))[0];

describe('dialog buttons', () => {
  it('have no inline dialog padding', () => {
    assert.doesNotMatch(html, /padding:var\(--im-space-2\) 16px/);
  });
  for (const [fn, mod] of [['confirmDeleteFolder', 'danger'], ['confirmMergeFolder', 'info'], ['confirmGroupMerge', 'info']]) {
    it(`${fn} uses .dialog-confirm--${mod}`, () => {
      assert.match(tagFor(fn), new RegExp(`class="dialog-confirm dialog-confirm--${mod}"`));
      assert.doesNotMatch(tagFor(fn), /style=/);
    });
  }
  for (const fn of ['closeDeleteFolderDialog', 'closeMergeFolderDialog', 'closeGroupMergeDialog']) {
    it(`${fn} uses the shared cancel class`, () => {
      assert.match(tagFor(fn), /class="btn-text dialog-cancel"/);
    });
  }
  it('cancel padding is declared after .btn-text so it wins', () => {
    const css = read('static/css/components.css');
    assert.ok(css.indexOf('\n.dialog-cancel {') > css.indexOf('\n.btn-text {'));
  });
});

describe('scan helper', () => {
  it('exports walk, file filter and collect, excluding vendored utif and tiff-', () => {
    const h = require('./helpers/scan_files');
    assert.equal(typeof h.walk, 'function');
    assert.equal(typeof h.collect, 'function');
    assert.equal(h.isScanned('/x/web/js/utif.js'), false);
    assert.equal(h.isScanned('/x/web/js/tiff-loader.js'), false);
    assert.equal(h.isScanned('/x/static/js/browse.js'), true);
    assert.ok(h.files.length > 0 && h.files.every(h.isScanned));
  });
  for (const t of ['tests/test_radius_spacing_scale.js', 'tests/test_type_scale.js']) {
    it(`${t} imports it and defines none locally`, () => {
      const src = read(t);
      assert.match(src, /require\('\.\/helpers\/scan_files'\)/);
      assert.doesNotMatch(src, /function (walk|collect)\b|const (SKIP|files)\b/);
    });
  }
});

describe('radius docs', () => {
  it('documents --im-radius-xl for the Lightbox chip and dialog shell', () => {
    assert.match(read('frontend/DESIGN.local.md'), /--im-radius-xl.*Lightbox chip.*dialog shell.*outside the xs\/md scale/);
  });
});

// Design-language dialogs, Phase 2. Run: node --test tests/test_confirm_dialog.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Just enough of the DOM for confirmDialog, including window capture listeners.
function loadDialog() {
  const el = () => {
    const classes = new Set();
    return {
      textContent: '', className: '', onclick: null,
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      focus() { document.activeElement = this; },
    };
  };
  const els = {};
  const document = { activeElement: null, getElementById: (id) => (els[id] ||= el()) };
  const listeners = new Set();
  const window = {
    focus() {},
    addEventListener: (type, fn, capture) => { assert.equal(capture, true); listeners.add(fn); },
    removeEventListener: (type, fn) => listeners.delete(fn),
  };
  const confirmDialog = new Function('document', 'window', `${read('static/js/dialog.js')}\nreturn confirmDialog;`)(document, window);
  const press = (key) => {
    const event = {
      key, stopped: false, prevented: false,
      stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; },
    };
    for (const fn of [...listeners]) fn(event);
    return event;
  };
  return { confirmDialog, document, listeners, press, $: document.getElementById };
}

const OPTS = { title: 'Delete image', body: 'Sure?', confirmLabel: 'Delete', danger: true };

describe('confirmDialog', () => {
  it('fills the dialog, opens it and focuses Cancel', () => {
    const { confirmDialog, document, $ } = loadDialog();
    confirmDialog(OPTS);
    assert.equal($('confirm-dialog-title').textContent, 'Delete image');
    assert.equal($('confirm-dialog-body').textContent, 'Sure?');
    assert.equal($('confirm-dialog-ok').textContent, 'Delete');
    assert.equal($('confirm-dialog-ok').className, 'btn-danger');
    assert.ok($('confirm-dialog').classList.contains('open'));
    assert.equal(document.activeElement, $('confirm-dialog-cancel'));
  });

  it('uses the primary variant when not dangerous', () => {
    const { confirmDialog, $ } = loadDialog();
    confirmDialog({ ...OPTS, danger: false });
    assert.equal($('confirm-dialog-ok').className, 'btn');
  });

  it('resolves false on Escape, closing without letting the page see the key', async () => {
    const { confirmDialog, listeners, press, $ } = loadDialog();
    const result = confirmDialog(OPTS);
    const event = press('Escape');
    assert.equal(await result, false);
    assert.ok(event.stopped && event.prevented);
    assert.ok(!$('confirm-dialog').classList.contains('open'));
    assert.equal(listeners.size, 0);
  });

  it('keeps other keys from page shortcuts but leaves their default action', () => {
    const { confirmDialog, press, $ } = loadDialog();
    confirmDialog(OPTS);
    const event = press('l');
    assert.ok(event.stopped);
    assert.ok(!event.prevented);
    assert.ok($('confirm-dialog').classList.contains('open'));
  });

  it('resolves false on Cancel', async () => {
    const { confirmDialog, $ } = loadDialog();
    const result = confirmDialog(OPTS);
    $('confirm-dialog-cancel').onclick();
    assert.equal(await result, false);
  });

  it('resolves true on the danger button', async () => {
    const { confirmDialog, listeners, $ } = loadDialog();
    const result = confirmDialog(OPTS);
    $('confirm-dialog-ok').onclick();
    assert.equal(await result, true);
    assert.equal(listeners.size, 0);
  });

  it('resolves false on a backdrop click but not on a click inside the dialog', async () => {
    const { confirmDialog, $ } = loadDialog();
    const result = confirmDialog(OPTS);
    const overlay = $('confirm-dialog');
    overlay.onclick({ target: $('confirm-dialog-body') });
    assert.ok(overlay.classList.contains('open'));
    overlay.onclick({ target: overlay });
    assert.equal(await result, false);
  });

  it('cancels a still-open request when a new one replaces it', async () => {
    const { confirmDialog, listeners } = loadDialog();
    const first = confirmDialog(OPTS);
    confirmDialog(OPTS);
    assert.equal(await first, false);
    assert.equal(listeners.size, 1);
  });

  it('is loaded by the page', () => {
    assert.match(read('web/index.html'), /<script src="\/image-manager\/app\/js\/dialog\.js"><\/script>/);
  });
});

describe('image delete confirmation', () => {
  const src = read('static/js/context-menu.js');
  const pluralFn = read('static/js/core.js').match(/^function plural\([\s\S]*?^\}/m)[0];
  const deleteFns = `${pluralFn}\n${src.slice(src.indexOf('async function _deleteSelected('), src.indexOf('function _ctxCopyUUID('))}`;

  async function requestFor(count) {
    let request;
    const confirmDialog = async (opts) => { request = opts; return false; };
    const run = new Function('_selectedUUIDs', '_hideContextMenu', 'confirmDialog', 'fetch',
      `${deleteFns}\nreturn _deleteSelected();`);
    const selected = new Set(Array.from({ length: count }, (_, i) => `u${i}`));
    await run(selected, () => {}, confirmDialog, () => assert.fail('cancelled delete must not call the API'));
    return request;
  }

  it('says "1 image" for one image', async () => {
    const { body, danger, confirmLabel } = await requestFor(1);
    assert.match(body, /\b1 image\b/);
    assert.equal(danger, true);
    assert.equal(confirmLabel, 'Delete');
  });

  it('says "3 images" for three images', async () => {
    assert.match((await requestFor(3)).body, /\b3 images\b/);
  });
});

describe('native confirm', () => {
  const jsFiles = ['static/js', 'web/js', 'frontend/src'].flatMap((dir) =>
    fs.readdirSync(path.join(root, dir), { recursive: true })
      .filter((f) => /\.(js|ts|vue)$/.test(f))
      .map((f) => path.join(dir, f)));

  it('is absent from shipped JS and page markup', () => {
    assert.ok(jsFiles.length > 10);
    for (const file of [...jsFiles, 'web/index.html']) {
      assert.doesNotMatch(read(file), /(?<![\w$])confirm\s*\(/, file);
    }
  });
});

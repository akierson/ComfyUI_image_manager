// Design-language dialogs, Phase 1. Run: node --test tests/test_dialog_structure.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web/index.html'), 'utf8');
const DIALOGS = [
  'fork-dialog', 'delete-folder-dialog', 'merge-folder-dialog',
  'group-merge-dialog', 'move-dialog-backdrop', 'import-drawer', 'confirm-dialog',
];

// Markup of the element with this id, including all of its descendants.
function block(id) {
  const start = html.indexOf(`<div id="${id}"`);
  assert.ok(start >= 0, `#${id} missing`);
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(start, re.lastIndex);
  }
  throw new Error(`#${id} is not closed`);
}

describe('dialog footers', () => {
  for (const id of DIALOGS) {
    it(`#${id} lists a .btn-text Cancel before the primary or danger action`, () => {
      const markup = block(id);
      const at = markup.search(/class="[^"]*\bdialog-footer\b/);
      assert.ok(at >= 0, 'no .dialog-footer');
      const buttons = [...markup.slice(at).matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
      assert.equal(buttons.length, 2);
      const [cancel, action] = buttons;
      assert.equal(cancel[2].trim(), 'Cancel');
      assert.match(cancel[1], /class="[^"]*\bbtn-text\b/);
      assert.match(action[1], /class="(?:[^"]*\s)?(btn|btn-danger)(?:\s[^"]*)?"/);
    });
  }
  it('delete folder uses the danger variant', () => {
    assert.match(block('delete-folder-dialog'), /class="btn-danger"/);
  });
});

describe('dialog inline styles', () => {
  for (const id of DIALOGS) {
    it(`#${id} markup has no inline background or color`, () => {
      for (const [, style] of block(id).matchAll(/style="([^"]*)"/g)) {
        assert.doesNotMatch(style, /(^|;)\s*(background(-color)?|color)\s*:/);
      }
    });
  }
});

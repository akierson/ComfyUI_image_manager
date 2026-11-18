// Delete-folder / delete-group dialogs warn about images in other folders losing their parent.
// Run: node --test tests/test_delete_folder_orphan_warning.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

function extractFn(name) {
  const m = html.match(new RegExp(`function ${name}\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n    \\}`));
  assert.ok(m, `${name} not found`);
  return m[0];
}

const deleteDialogMessage = new Function(`${extractFn('deleteDialogMessage')}; return deleteDialogMessage;`)();

describe('deleteDialogMessage', () => {
  const base = 'Delete "x" and its 3 images? This cannot be undone.';

  it('is unchanged when no images are orphaned', () => {
    assert.equal(deleteDialogMessage(base, 0), base);
    assert.equal(deleteDialogMessage(base, undefined), base);
  });

  it('adds a warning line (singular) when one image is orphaned', () => {
    const msg = deleteDialogMessage(base, 1);
    assert.ok(msg.startsWith(base));
    assert.match(msg, /1 image in other folders will lose its parent and become a chain root/);
  });

  it('adds a warning line (plural) when several images are orphaned', () => {
    assert.match(deleteDialogMessage(base, 4), /4 images in other folders will lose their parent and become chain roots/);
  });
});

describe('dialogs fetch the dry-run count', () => {
  it('folder dialog queries dry_run', () => {
    assert.match(extractFn('openDeleteFolderDialog'), /dry_run=true/);
  });
  it('group dialog queries dry_run with the other leaf folders as also=', () => {
    const fn = extractFn('openDeleteGroupDialog');
    assert.match(fn, /dry_run=true/);
    assert.match(fn, /also=/);
  });
});

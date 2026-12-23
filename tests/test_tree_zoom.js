// Run: node --test tests/test_tree_zoom.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const readScript = name => fs.readFileSync(path.join(__dirname, '..', 'static', 'js', name), 'utf8');
const treeViewSource = readScript('tree-view.js');

function loadTreeViewScript() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(treeViewSource, context);
  return context;
}

const { _zoomTreeAbout } = loadTreeViewScript();

describe('lineage view zoom about the pointer', () => {
  it('keeps the point under the pointer fixed', () => {
    const view = { scale: 1, panX: 0, panY: 0 };
    const zoomed = { ..._zoomTreeAbout(view, 2, 100, 50) };
    assert.deepEqual(zoomed, { scale: 2, panX: -100, panY: -50 });

    const pointUnderPointer = { x: (100 - view.panX) / view.scale, y: (50 - view.panY) / view.scale };
    assert.equal(zoomed.panX + pointUnderPointer.x * zoomed.scale, 100);
    assert.equal(zoomed.panY + pointUnderPointer.y * zoomed.scale, 50);
    assert.deepEqual(view, { scale: 1, panX: 0, panY: 0 });
  });

  it('is written by the wheel handler through _setTreeView only', () => {
    const start = treeViewSource.indexOf("addEventListener('wheel'");
    const end = treeViewSource.indexOf('passive: false', start);
    assert.ok(start >= 0 && end > start, 'wheel handler found');
    const handler = treeViewSource.slice(start, end);
    assert.doesNotMatch(handler, /window\._tree(Scale|PanX|PanY)\s*[-+*/]?=(?!=)/);
    assert.match(handler, /_setTreeView\(\s*_zoomTreeAbout\(/);
  });
});

describe('lineage view reset on open', () => {
  it('openTree applies the named identity view, not an inline literal', () => {
    const treeSource = readScript('tree.js');
    const start = treeSource.indexOf('async function openTree(');
    const body = treeSource.slice(start, treeSource.indexOf('function closeTree(', start));
    assert.match(body, /_setTreeView\(TREE_IDENTITY_VIEW\)/);
    assert.match(treeViewSource, /const TREE_IDENTITY_VIEW\b/);
  });
});

// Tests the lineage view's zoom-to-fit calculation.
// Run: node --test tests/test_tree_fit.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadTreeViewScript() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'static', 'js', 'tree-view.js'), 'utf8'), context);
  return context;
}

const { _computeTreeFit } = loadTreeViewScript();
const MARGIN = 16;

function screenBox(bbox, fit) {
  return {
    left: fit.panX + bbox.x * fit.scale,
    top: fit.panY + bbox.y * fit.scale,
    right: fit.panX + (bbox.x + bbox.width) * fit.scale,
    bottom: fit.panY + (bbox.y + bbox.height) * fit.scale,
  };
}

function assertCentred(box, width, height) {
  assert.ok(Math.abs(box.left - (width - box.right)) < 1e-6, 'centred horizontally');
  assert.ok(Math.abs(box.top - (height - box.bottom)) < 1e-6, 'centred vertically');
}

describe('lineage view fit calculation', () => {
  it('scales a tree wider than the container below 1 and keeps it fully inside', () => {
    const bbox = { x: -40, y: 10, width: 2000, height: 300 };
    const fit = _computeTreeFit(bbox, 1000, 600, MARGIN);
    assert.ok(fit.scale < 1, `scale ${fit.scale}`);
    const box = screenBox(bbox, fit);
    assert.ok(box.left >= MARGIN - 1e-6 && box.right <= 1000 - MARGIN + 1e-6);
    assert.ok(box.top >= MARGIN - 1e-6 && box.bottom <= 600 - MARGIN + 1e-6);
    assertCentred(box, 1000, 600);
  });

  it('scales a small tree up, never above 4.0, and centres it', () => {
    const bbox = { x: 5, y: 10, width: 90, height: 84 };
    const fit = _computeTreeFit(bbox, 1000, 600, MARGIN);
    assert.equal(fit.scale, 4.0);
    assertCentred(screenBox(bbox, fit), 1000, 600);
  });

  it('never goes below the 0.2 wheel limit', () => {
    const fit = _computeTreeFit({ x: 0, y: 0, width: 100000, height: 100 }, 1000, 600, MARGIN);
    assert.equal(fit.scale, 0.2);
  });

  it('returns a finite scale and pan for a 0x0 container', () => {
    const fit = _computeTreeFit({ x: 0, y: 10, width: 200, height: 184 }, 0, 0, MARGIN);
    assert.equal(fit.scale, 1);
    assert.ok(Number.isFinite(fit.panX) && Number.isFinite(fit.panY));
  });
});

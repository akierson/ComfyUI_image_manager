const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const TREE_TWO_NODES = {
  uuid: 'root-1',
  filename: 'portrait/root.png',
  root_name: 'portrait',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  parent_uuid: null,
  children: [{
    uuid: 'child-1',
    filename: 'portrait/child.png',
    root_name: 'portrait',
    generation: 1,
    created_at: '2024-01-01T01:00:00',
    cross_chain: false,
    parent_uuid: 'root-1',
    children: []
  }]
};

const TREE_THREE_NODES = {
  uuid: 'root-1',
  filename: 'portrait/root.png',
  root_name: 'portrait',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  parent_uuid: null,
  children: [{
    uuid: 'child-1',
    filename: 'portrait/child.png',
    root_name: 'portrait',
    generation: 1,
    created_at: '2024-01-01T01:00:00',
    cross_chain: false,
    parent_uuid: 'root-1',
    children: [{
      uuid: 'grandchild-1',
      filename: 'portrait/grandchild.png',
      root_name: 'portrait',
      generation: 2,
      created_at: '2024-01-01T02:00:00',
      cross_chain: false,
      parent_uuid: 'child-1',
      children: []
    }]
  }]
};

const TREE_CROSS_CHAIN_ROOT = {
  uuid: 'fork-root',
  filename: 'derived/root.png',
  root_name: 'derived',
  generation: 0,
  created_at: '2024-01-01T01:00:00',
  cross_chain: false,
  parent_uuid: 'origin-uuid',
  children: []
};

async function setupPage(page) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/clusters**', route => route.fulfill({ status: 200, json: { groups: [] } }));
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
}

async function openTreeWith(page, treeData) {
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: treeData }));
  await page.evaluate(() => openTree('root-1', 'test-tree'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });
  await page.waitForSelector('#tree-viewport');
}

// ── Criterion 1: non-root nodes show a parent port ───────────────────────────

test('non-root node shows a parent port (top-center circle)', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const port = page.locator('g.tree-node[data-uuid="child-1"] circle.port-parent');
  await expect(port).toHaveCount(1);
});

// ── Criterion 2: leaf nodes show no child port; nodes with children do ────────

test('node with children shows a child port', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const port = page.locator('g.tree-node[data-uuid="child-1"] circle.port-child');
  await expect(port).toHaveCount(1);
});

test('leaf node shows no child port', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-child');
  await expect(port).toHaveCount(0);
});

// ── Criterion 3: root nodes (no parent) have no parent port ──────────────────

test('root node shows no parent port', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const port = page.locator('g.tree-node[data-uuid="root-1"] circle.port-parent');
  await expect(port).toHaveCount(0);
});

test('root node with children shows a child port', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const port = page.locator('g.tree-node[data-uuid="root-1"] circle.port-child');
  await expect(port).toHaveCount(1);
});

// ── Criterion 4: cross-chain root shows ghost edge, no ports ─────────────────

test('cross-chain root node shows no parent port', async ({ page }) => {
  await setupPage(page);
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_CROSS_CHAIN_ROOT }));
  await page.evaluate(() => openTree('fork-root', 'derived'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });

  const port = page.locator('g.tree-node[data-uuid="fork-root"] circle.port-parent');
  await expect(port).toHaveCount(0);
});

test('cross-chain root node shows a ghost edge', async ({ page }) => {
  await setupPage(page);
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_CROSS_CHAIN_ROOT }));
  await page.evaluate(() => openTree('fork-root', 'derived'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });

  const ghost = page.locator('#tree-viewport line.ghost-edge');
  await expect(ghost).toHaveCount(1);
});

// ── Criterion 5: dragging from parent port draws a temp edge ─────────────────

test('dragging from a parent port draws a dashed drag-edge line', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const port = page.locator('g.tree-node[data-uuid="child-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  const cx = portBox.x + portBox.width / 2;
  const cy = portBox.y + portBox.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 50, cy + 50);

  const dragEdge = page.locator('#drag-edge');
  await expect(dragEdge).toHaveCount(1);
});

// ── Criterion 6: descendants marked invalid during drag ───────────────────────

test('during drag from parent port, dragged node and its descendants get drag-invalid class', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const port = page.locator('g.tree-node[data-uuid="child-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  const cx = portBox.x + portBox.width / 2;
  const cy = portBox.y + portBox.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy + 60);

  const invalidChild = page.locator('g.tree-node[data-uuid="child-1"].drag-invalid');
  await expect(invalidChild).toHaveCount(1);
  const invalidGrand = page.locator('g.tree-node[data-uuid="grandchild-1"].drag-invalid');
  await expect(invalidGrand).toHaveCount(1);
});

// ── Criterion 7: valid target highlighted on hover during drag ────────────────

test('hovering a valid node during drag applies drag-valid class', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();

  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);

  const validRoot = page.locator('g.tree-node[data-uuid="root-1"].drag-valid');
  await expect(validRoot).toHaveCount(1);
});

// ── Criterion 8: drop on valid target calls POST /set-parent ─────────────────

test('dropping on a valid target calls POST /set-parent with correct uuids', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  let captured = null;
  await page.route('**/image-manager/api/set-parent', async route => {
    captured = await route.request().postDataJSON();
    await route.fulfill({ json: { child_uuid: 'grandchild-1', parent_uuid: 'root-1', root_uuid: 'root-1', root_name: 'portrait', had_existing_parent: true, descendants_updated: 0 } });
  });
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_THREE_NODES }));

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();

  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  await page.mouse.up();

  await page.waitForFunction(() => document.querySelector('#tree-viewport') !== null);
  expect(captured).not.toBeNull();
  expect(captured.child_uuid).toBe('grandchild-1');
  expect(captured.parent_uuid).toBe('root-1');
});

// ── Criterion 9: pan/zoom preserved after drop ────────────────────────────────

test('pan and zoom state is preserved after a successful drop', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  // Set a known pan/zoom state
  await page.evaluate(() => {
    window._treePanX = 42;
    window._treePanY = 17;
    window._treeScale = 1.5;
    _applyTreeTransform();
  });

  await page.route('**/image-manager/api/set-parent', route =>
    route.fulfill({ json: { child_uuid: 'grandchild-1', parent_uuid: 'root-1', root_uuid: 'root-1', root_name: 'portrait', had_existing_parent: true, descendants_updated: 0 } })
  );
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_THREE_NODES }));

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();

  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  await page.mouse.up();

  await page.waitForFunction(() => document.querySelector('#tree-viewport') !== null);

  const state = await page.evaluate(() => ({ x: window._treePanX, y: window._treePanY, s: window._treeScale }));
  expect(state.x).toBe(42);
  expect(state.y).toBe(17);
  expect(state.s).toBe(1.5);
});

// ── Criterion 10: undo toast appears after commit ─────────────────────────────

test('undo toast appears after a successful drop', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  await page.route('**/image-manager/api/set-parent', route =>
    route.fulfill({ json: { child_uuid: 'grandchild-1', parent_uuid: 'root-1', root_uuid: 'root-1', root_name: 'portrait', had_existing_parent: true, descendants_updated: 0 } })
  );
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_THREE_NODES }));

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();
  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  await page.mouse.up();

  await page.waitForSelector('#tree-toast', { state: 'visible' });
  await expect(page.locator('#tree-toast')).toContainText('Undo');
});

// ── Criterion 11: undo reverses the reassignment ──────────────────────────────

test('clicking Undo in the tree toast calls POST /set-parent with original parent', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const calls = [];
  await page.route('**/image-manager/api/set-parent', async route => {
    calls.push(await route.request().postDataJSON());
    await route.fulfill({ json: { child_uuid: 'grandchild-1', parent_uuid: calls.length === 1 ? 'root-1' : 'child-1', root_uuid: 'root-1', root_name: 'portrait', had_existing_parent: true, descendants_updated: 0 } });
  });
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_THREE_NODES }));

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();
  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  await page.mouse.up();

  await page.waitForSelector('#tree-toast', { state: 'visible' });
  await page.locator('#tree-toast button:has-text("Undo")').click();

  await page.waitForFunction(() => {
    // wait for second set-parent call
    return window._treeUndoCalls >= 1;
  }).catch(() => {});

  // give the undo request time to fire
  await page.waitForTimeout(300);
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect(calls[1].child_uuid).toBe('grandchild-1');
  expect(calls[1].parent_uuid).toBe('child-1');
});

// ── Criterion 12: drop on invalid target cancels silently ────────────────────

test('releasing on empty SVG space cancels drag with no API call', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  let called = false;
  await page.route('**/image-manager/api/set-parent', route => { called = true; route.fulfill({ json: {} }); });

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();
  // Move far to the right — well outside any node (tree is ~90px wide, single branch)
  await page.mouse.move(portBox.x + portBox.width / 2 + 400, portBox.y + portBox.height / 2);
  await page.mouse.up();

  await page.waitForTimeout(200);
  expect(called).toBe(false);
  const dragEdge = page.locator('#drag-edge');
  await expect(dragEdge).toHaveCount(0);
});

// ── Criterion 13: backend cycle error shows error toast ───────────────────────

test('cycle error from backend shows error toast and cancels drag', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  await page.route('**/image-manager/api/set-parent', route =>
    route.fulfill({ status: 400, json: { error: 'cycle detected' } })
  );

  const port = page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();
  const rootBox = await page.locator('g.tree-node[data-uuid="root-1"]').boundingBox();
  await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
  await page.mouse.up();

  await page.waitForSelector('#tree-toast', { state: 'visible' });
  await expect(page.locator('#tree-toast')).toHaveClass('error');
  await expect(page.locator('#tree-toast')).toContainText('Could not reassign the parent');
});

// ── Criterion 14: child port drop shows confirmation dialog ───────────────────

test('dropping from child port on a valid target shows confirmation dialog', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  const port = page.locator('g.tree-node[data-uuid="root-1"] circle.port-child');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();

  // drag to grandchild-1 as the new parent
  const gcBox = await page.locator('g.tree-node[data-uuid="grandchild-1"]').boundingBox();
  await page.mouse.move(gcBox.x + gcBox.width / 2, gcBox.y + gcBox.height / 2);
  await page.mouse.up();

  await page.waitForSelector('#tree-reparent-confirm', { state: 'visible' });
  await expect(page.locator('#tree-reparent-confirm')).toBeVisible();
});

// ── Criterion 15: confirming child port drop calls set-parents-batch ──────────

test('confirming child port drop calls POST /set-parents-batch with all child uuids', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_THREE_NODES);

  let captured = null;
  await page.route('**/image-manager/api/set-parents-batch', async route => {
    captured = await route.request().postDataJSON();
    await route.fulfill({ json: { results: [{ child_uuid: 'child-1' }], errors: [] } });
  });
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_THREE_NODES }));

  const port = page.locator('g.tree-node[data-uuid="root-1"] circle.port-child');
  const portBox = await port.boundingBox();
  await page.mouse.move(portBox.x + portBox.width / 2, portBox.y + portBox.height / 2);
  await page.mouse.down();

  const gcBox = await page.locator('g.tree-node[data-uuid="grandchild-1"]').boundingBox();
  await page.mouse.move(gcBox.x + gcBox.width / 2, gcBox.y + gcBox.height / 2);
  await page.mouse.up();

  await page.waitForSelector('#tree-reparent-confirm', { state: 'visible' });
  await page.locator('#tree-reparent-confirm button.confirm-yes').click();

  await page.waitForTimeout(300);
  expect(captured).not.toBeNull();
  expect(captured.pairs).toContainEqual({ child_uuid: 'child-1', parent_uuid: 'grandchild-1' });
});

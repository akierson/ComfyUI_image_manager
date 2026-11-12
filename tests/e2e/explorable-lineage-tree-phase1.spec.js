const { test, expect } = require('@playwright/test');

const TREE_TWO_NODES = {
  uuid: 'root-1',
  filename: 'portrait/root.png',
  root_name: 'portrait',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  children: [{
    uuid: 'child-1',
    filename: 'portrait/child.png',
    root_name: 'portrait',
    generation: 1,
    created_at: '2024-01-01T01:00:00',
    cross_chain: false,
    children: []
  }]
};

const TREE_CROSS_CHAIN = {
  uuid: 'root-2',
  filename: 'sketch/root.png',
  root_name: 'sketch',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  children: [{
    uuid: 'fork-1',
    filename: 'other/fork.png',
    root_name: 'other-chain',
    generation: 1,
    created_at: '2024-01-01T01:00:00',
    cross_chain: true,
    children: []
  }]
};

const TREE_DEEP = (() => {
  let node = { uuid: 'deep-5', filename: 'deep/5.png', root_name: 'deep', generation: 4, created_at: '2024-01-01T00:00:00', cross_chain: false, children: [] };
  for (let i = 3; i >= 0; i--) {
    node = { uuid: `deep-${i}`, filename: `deep/${i}.png`, root_name: 'deep', generation: i, created_at: '2024-01-01T00:00:00', cross_chain: false, children: [node] };
  }
  return node;
})();

async function setupPage(page) {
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
}

// ── Criterion 1: all nodes render as SVG elements ─────────────────────────────

test('opening tree overlay renders nodes as SVG tree-node groups', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const nodeGroups = await page.locator('#tree-svg g.tree-node').count();
  expect(nodeGroups).toBe(2);
});

// ── Criterion 2: parent–child edges drawn as lines ────────────────────────────

test('parent-child edges are drawn as SVG lines', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const edges = await page.locator('#tree-svg line').count();
  expect(edges).toBeGreaterThanOrEqual(1);
});

// ── Criterion 3: generation number visible on each node ───────────────────────

test('generation number is visible on each tree node', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  const genTexts = await page.locator('#tree-svg .tree-node .node-generation').allTextContents();
  expect(genTexts.some(t => t.includes('0'))).toBe(true);
  expect(genTexts.some(t => t.includes('1'))).toBe(true);
});

// ── Criterion 4: cross-chain nodes have dashed border ─────────────────────────

test('cross-chain nodes are visually distinct with dashed border', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_CROSS_CHAIN);

  const dashedRects = await page.locator('#tree-svg rect[stroke-dasharray]').count();
  expect(dashedRects).toBeGreaterThanOrEqual(1);
});

// ── Criterion 5: depth ≥ 5 renders correctly ──────────────────────────────────

test('tree renders correctly for chains of depth 5 or more', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_DEEP);

  const nodeGroups = await page.locator('#tree-svg g.tree-node').count();
  expect(nodeGroups).toBe(5);
  const edges = await page.locator('#tree-svg line').count();
  expect(edges).toBe(4);
});

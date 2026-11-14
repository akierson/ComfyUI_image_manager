const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const TREE_WITH_CHILDREN = {
  uuid: 'root-1',
  filename: 'portrait/root.png',
  root_name: 'portrait',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  children: [
    {
      uuid: 'child-1',
      filename: 'portrait/child1.png',
      root_name: 'portrait',
      generation: 1,
      created_at: '2024-01-01T01:00:00',
      cross_chain: false,
      children: [{
        uuid: 'grandchild-1',
        filename: 'portrait/gc1.png',
        root_name: 'portrait',
        generation: 2,
        created_at: '2024-01-01T02:00:00',
        cross_chain: false,
        children: []
      }]
    },
    {
      uuid: 'child-2',
      filename: 'portrait/child2.png',
      root_name: 'portrait',
      generation: 1,
      created_at: '2024-01-01T01:30:00',
      cross_chain: false,
      children: []
    }
  ]
};

// Grandparent → parent → child (3 levels deep)
const TREE_DEEP_3 = {
  uuid: 'gp-1',
  filename: 'deep/gp.png',
  root_name: 'deep',
  generation: 0,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  children: [{
    uuid: 'p-1',
    filename: 'deep/p.png',
    root_name: 'deep',
    generation: 1,
    created_at: '2024-01-01T01:00:00',
    cross_chain: false,
    children: [{
      uuid: 'c-1',
      filename: 'deep/c.png',
      root_name: 'deep',
      generation: 2,
      created_at: '2024-01-01T02:00:00',
      cross_chain: false,
      children: []
    }]
  }]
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

// ── Criterion 1: clicking a parent collapses children, +N badge appears ───────

test('clicking a parent node collapses children and shows +N badge', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_WITH_CHILDREN);

  const beforeCount = await page.locator('#tree-svg g.tree-node').count();
  expect(beforeCount).toBe(4); // root + 2 children + 1 grandchild

  // Click below the image area (gen text zone at y~68) to trigger collapse
  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"]').click({ position: { x: 45, y: 68 } });
  await page.waitForTimeout(100);

  const afterCount = await page.locator('#tree-svg g.tree-node').count();
  expect(afterCount).toBe(1); // only root visible

  const badge = await page.locator('#tree-svg .collapse-badge').first().textContent();
  expect(badge).toMatch(/\+3/);
});

// ── Criterion 2: clicking again expands children ──────────────────────────────

test('clicking a collapsed parent expands its children', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_WITH_CHILDREN);

  // Collapse root
  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"]').click({ position: { x: 45, y: 68 } });
  await page.waitForTimeout(100);
  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(1);

  // Expand root
  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"]').click({ position: { x: 45, y: 68 } });
  await page.waitForTimeout(100);
  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(4);
});

// ── Criterion 3: collapse state resets on close ───────────────────────────────

test('collapse state resets when the overlay is closed and reopened', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_WITH_CHILDREN);

  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"]').click({ position: { x: 45, y: 68 } });
  await page.waitForTimeout(100);
  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(1);

  await page.evaluate(() => closeTree());
  await page.evaluate(() => openTree('root-1', 'test-tree'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });
  await page.waitForSelector('#tree-viewport');

  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(4);
});

// ── Criterion 4: collapsing grandparent hides grandchildren ───────────────────

test('collapsing a grandparent hides all descendants', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_DEEP_3);

  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(3);

  await page.locator('#tree-svg g.tree-node[data-uuid="gp-1"]').click({ position: { x: 45, y: 68 } });
  await page.waitForTimeout(100);

  expect(await page.locator('#tree-svg g.tree-node').count()).toBe(1);

  const badge = await page.locator('#tree-svg .collapse-badge').first().textContent();
  expect(badge).toMatch(/\+2/);
});

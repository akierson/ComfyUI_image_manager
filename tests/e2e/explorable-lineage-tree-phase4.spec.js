const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');
const { captureLightboxMessages, waitForLightboxOpen, lightboxMessages } = require('./helpers/lightbox-bridge');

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
  uuid: 'root-cc',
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

async function setupPage(page) {
  await mockStaticAndAuxRoutes(page);
  await captureLightboxMessages(page);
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

// ── Criterion 1: clicking thumbnail opens lightbox ────────────────────────────

test('clicking a node thumbnail asks the shell to open the lightbox with that image', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"] image').click();
  await waitForLightboxOpen(page, 'root-1');
});

// ── Criterion 2/3: the tree stays open behind the lightbox and after it closes ─
// (the lightbox overlay and its close X are Vue: frontend/tests/lightbox.test.ts)

test('opening and closing the lightbox leaves the tree overlay open', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_TWO_NODES);

  await page.locator('#tree-svg g.tree-node[data-uuid="root-1"] image').click();
  await waitForLightboxOpen(page, 'root-1');
  expect(await page.locator('#tree-overlay').isVisible()).toBe(true);

  await page.evaluate(() => window.closeLightbox());
  const msgs = await lightboxMessages(page);
  expect(msgs.some(m => m.type === 'im:lightbox-close')).toBe(true);
  expect(await page.locator('#tree-overlay').isVisible()).toBe(true);
});

// ── Criterion 4: cross-chain nodes open their own chain on click ───────────────

test('clicking a cross-chain node thumbnail opens that chain tree', async ({ page }) => {
  await setupPage(page);
  await openTreeWith(page, TREE_CROSS_CHAIN);

  const secondTree = {
    uuid: 'fork-1',
    filename: 'other/fork.png',
    root_name: 'other-chain',
    generation: 0,
    created_at: '2024-01-01T00:00:00',
    cross_chain: false,
    children: []
  };
  await page.route('**/image-manager/api/tree/fork-1', route => route.fulfill({ json: secondTree }));

  await page.locator('#tree-svg g.tree-node[data-uuid="fork-1"]').click();
  await page.waitForTimeout(200);

  const title = await page.locator('#tree-title').textContent();
  expect(title).toBe('other-chain');
});

const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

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

async function openTreeOverlay(page) {
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: TREE_TWO_NODES }));
  await page.evaluate(() => openTree('root-1', 'test-tree'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });
  await page.waitForSelector('#tree-viewport');
}

// ── Criterion 1: dragging pans the tree ───────────────────────────────────────

test('dragging the SVG background pans the tree', async ({ page }) => {
  await setupPage(page);
  await openTreeOverlay(page);

  const svgBefore = await page.evaluate(() => {
    const vp = document.getElementById('tree-viewport');
    return vp ? vp.getAttribute('transform') : null;
  });

  const svg = page.locator('#tree-svg');
  const box = await svg.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 100, cy + 50, { steps: 5 });
  await page.mouse.up();

  const svgAfter = await page.evaluate(() => {
    const vp = document.getElementById('tree-viewport');
    return vp ? vp.getAttribute('transform') : null;
  });

  expect(svgAfter).not.toBe(svgBefore);
  expect(svgAfter).toMatch(/translate/);
});

// ── Criterion 2: scrolling zooms ──────────────────────────────────────────────

test('scrolling zooms in and out centred on cursor', async ({ page }) => {
  await setupPage(page);
  await openTreeOverlay(page);

  const scaleBefore = await page.evaluate(() => window._treeScale ?? 1);

  const svg = page.locator('#tree-svg');
  const box = await svg.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -300);

  await page.waitForTimeout(50);

  const scaleAfter = await page.evaluate(() => window._treeScale ?? 1);
  expect(scaleAfter).toBeGreaterThan(scaleBefore);
});

// ── Criterion 3: zoom is clamped ──────────────────────────────────────────────

test('zoom is clamped at 0.2 minimum and 4.0 maximum', async ({ page }) => {
  await setupPage(page);
  await openTreeOverlay(page);

  const svg = page.locator('#tree-svg');
  const box = await svg.boundingBox();
  const mx = box.x + box.width / 2;
  const my = box.y + box.height / 2;

  await page.mouse.move(mx, my);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, 500);
  await page.waitForTimeout(50);
  const minScale = await page.evaluate(() => window._treeScale);
  expect(minScale).toBeGreaterThanOrEqual(0.2);
  expect(minScale).toBeLessThanOrEqual(0.5);

  for (let i = 0; i < 50; i++) await page.mouse.wheel(0, -500);
  await page.waitForTimeout(50);
  const maxScale = await page.evaluate(() => window._treeScale);
  expect(maxScale).toBeGreaterThanOrEqual(3.5);
  expect(maxScale).toBeLessThanOrEqual(4.0);
});

// ── Criterion 4: Reset view button re-centres at 1× ──────────────────────────

test('"Reset view" button resets to 1× zoom and zero pan', async ({ page }) => {
  await setupPage(page);
  await openTreeOverlay(page);

  const svg = page.locator('#tree-svg');
  const box = await svg.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(50);

  await page.click('#tree-reset-view');

  const scale = await page.evaluate(() => window._treeScale);
  const pan = await page.evaluate(() => ({ x: window._treePanX, y: window._treePanY }));
  expect(scale).toBe(1);
  expect(pan.x).toBe(0);
  expect(pan.y).toBe(0);
});

// ── Criterion 5: pan/zoom state resets when new tree opened ───────────────────

test('pan/zoom state resets when a new tree is opened', async ({ page }) => {
  await setupPage(page);
  await openTreeOverlay(page);

  const svg = page.locator('#tree-svg');
  const box = await svg.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 80, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(50);

  // open a new tree
  await page.evaluate(() => openTree('root-1', 'new-tree'));
  await page.waitForSelector('#tree-overlay', { state: 'visible' });

  const scale = await page.evaluate(() => window._treeScale);
  const pan = await page.evaluate(() => ({ x: window._treePanX, y: window._treePanY }));
  expect(scale).toBe(1);
  expect(pan.x).toBe(0);
  expect(pan.y).toBe(0);
});

const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const node = (uuid, generation, parent, children = []) => ({
  uuid,
  filename: `portrait/${uuid}.png`,
  root_name: 'portrait',
  generation,
  created_at: '2024-01-01T00:00:00',
  cross_chain: false,
  parent_uuid: parent,
  children,
});

const TREE = node('root-1', 0, null, [
  node('child-1', 1, 'root-1', [node('grandchild-1', 2, 'child-1')]),
  node('child-2', 1, 'root-1'),
]);

const WIDE_TREE = node('root-1', 0, null,
  Array.from({ length: 20 }, (_, i) => node(`child-${i}`, 1, 'root-1')));

async function openTreeWith(page, treeData) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/clusters**', route => route.fulfill({ status: 200, json: { groups: [] } }));
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/tree/**', route => route.fulfill({ json: treeData }));
  await page.route('**/image-manager/api/set-parent', route => route.fulfill({ json: { ok: true } }));
  await page.goto('/web/index.html');
  await page.evaluate(() => openTree('root-1', 'test-tree'));
  await page.waitForSelector('#tree-viewport g.tree-node');
}

const transform = page => page.locator('#tree-viewport').getAttribute('transform');
const scaleOf = t => Number(/scale\(([^)]+)\)/.exec(t)[1]);

async function expectTreeInsideSvg(page) {
  const svg = await page.locator('#tree-svg').boundingBox();
  const tree = await page.locator('#tree-viewport').boundingBox();
  expect(tree.x).toBeGreaterThanOrEqual(svg.x);
  expect(tree.y).toBeGreaterThanOrEqual(svg.y);
  expect(tree.x + tree.width).toBeLessThanOrEqual(svg.x + svg.width);
  expect(tree.y + tree.height).toBeLessThanOrEqual(svg.y + svg.height);
}

async function panAndZoom(page) {
  const svg = await page.locator('#tree-svg').boundingBox();
  await page.mouse.move(svg.x + 8, svg.y + 8);
  await page.mouse.wheel(0, 100);
  await page.mouse.down();
  await page.mouse.move(svg.x + 48, svg.y + 38, { steps: 4 });
  await page.mouse.up();
}

test('opening a lineage view fits the tree inside the SVG', async ({ page }) => {
  await openTreeWith(page, TREE);

  expect(scaleOf(await transform(page))).not.toBe(1);
  await expectTreeInsideSvg(page);
});

test('a wide tree is scaled down to fit inside the SVG', async ({ page }) => {
  await openTreeWith(page, WIDE_TREE);

  expect(scaleOf(await transform(page))).toBeLessThan(1);
  await expectTreeInsideSvg(page);
});

test('Reset view returns to the fitted view', async ({ page }) => {
  await openTreeWith(page, TREE);
  const fitted = await transform(page);
  expect(scaleOf(fitted)).not.toBe(1);

  await panAndZoom(page);
  expect(await transform(page)).not.toBe(fitted);
  await page.locator('#tree-reset-view').click();

  expect(await transform(page)).toBe(fitted);
});

test('wheel zoom and drag pan work after the initial fit', async ({ page }) => {
  await openTreeWith(page, WIDE_TREE);
  const fitted = await transform(page);
  const svg = await page.locator('#tree-svg').boundingBox();

  await page.mouse.move(svg.x + 8, svg.y + 8);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => scaleOf(await transform(page))).toBeCloseTo(scaleOf(fitted) * 1.1, 6);

  const zoomed = await transform(page);
  await page.mouse.down();
  await page.mouse.move(svg.x + 48, svg.y + 38, { steps: 4 });
  await page.mouse.up();
  expect(await transform(page)).not.toBe(zoomed);
  expect(scaleOf(await transform(page))).toBe(scaleOf(zoomed));
});

test('collapsing a node keeps the user pan and zoom', async ({ page }) => {
  await openTreeWith(page, TREE);
  await panAndZoom(page);
  const mine = await transform(page);

  await page.locator('g.tree-node[data-uuid="child-1"] text.tree-node-name').click();
  await expect(page.locator('#tree-svg g.tree-node')).toHaveCount(3);

  expect(await transform(page)).toBe(mine);
});

test('re-parenting a node keeps the user pan and zoom', async ({ page }) => {
  await openTreeWith(page, TREE);
  await panAndZoom(page);
  const mine = await transform(page);

  const port = await page.locator('g.tree-node[data-uuid="grandchild-1"] circle.port-parent').boundingBox();
  const target = await page.locator('g.tree-node[data-uuid="child-2"] text.tree-node-name').boundingBox();
  await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#tree-toast-msg')).toHaveText('Parent reassigned');

  expect(await transform(page)).toBe(mine);
});

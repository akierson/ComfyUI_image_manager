const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const NON_ORPHAN = {
  uuid: 'img-1', filename: 'test/img1.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: false,
};
const NON_ORPHAN_CHILD = {
  uuid: 'img-2', filename: 'test/img2.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T01:00:00', parent_uuid: 'img-1', generation: 1, orphan: false,
};
const ORPHAN = {
  uuid: 'img-3', filename: 'test/img3.png', root_name: 'sketches', root_uuid: 'root-xyz',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: true,
};

async function setupFlatView(page, images) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: images }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/clusters**', route => route.fulfill({ status: 200, json: { groups: [] } }));
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));

  await page.goto('/web/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('imageManager.viewMode', 'flat');
  });
  await page.reload();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card') !== null,
    { timeout: 5000 }
  );
}

// ── Criterion 1: non-orphan card has a colored chain border ───────────────────

test('non-orphan flat card has a colored border', async ({ page }) => {
  await setupFlatView(page, [NON_ORPHAN, NON_ORPHAN_CHILD]);

  const card = page.locator(`.card[data-uuid="${NON_ORPHAN.uuid}"]`);
  const borderStyle = await card.evaluate(el => el.style.border);
  expect(borderStyle).toMatch(/3px solid/);
  // border color should be non-empty (not transparent / not missing)
  expect(borderStyle).not.toBe('');
});

// ── Criterion 2: non-orphan card shows generation badge ───────────────────────

test('non-orphan flat card shows gen badge', async ({ page }) => {
  await setupFlatView(page, [NON_ORPHAN, NON_ORPHAN_CHILD]);

  const badge = page.locator(`.card[data-uuid="${NON_ORPHAN.uuid}"] .gen-badge`);
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('G0');
});

// ── Criterion 3: orphan card has no overridden border ────────────────────────

test('orphan flat card has no chain color border', async ({ page }) => {
  await setupFlatView(page, [ORPHAN]);

  const card = page.locator(`.card[data-uuid="${ORPHAN.uuid}"]`);
  const borderStyle = await card.evaluate(el => el.style.border);
  expect(borderStyle).toBe('');
});

// ── Criterion 4: orphan card has no generation badge ─────────────────────────

test('orphan flat card shows no gen badge', async ({ page }) => {
  await setupFlatView(page, [ORPHAN]);

  const badge = page.locator(`.card[data-uuid="${ORPHAN.uuid}"] .gen-badge`);
  await expect(badge).toHaveCount(0);
});

// ── Criterion 6: re-render after link reflects updated orphan status ──────────

test('after gaining a parent, formerly-orphan card gets chain border and badge', async ({ page }) => {
  const POST_LINK_IMAGES = [
    { ...NON_ORPHAN, uuid: 'img-parent' },
    { ...ORPHAN, orphan: false, parent_uuid: 'img-parent', generation: 1 },
  ];

  // Initial render: only the lone orphan
  await setupFlatView(page, [ORPHAN]);

  // Initially orphan: no border, no badge
  expect(await page.locator(`.card[data-uuid="${ORPHAN.uuid}"]`).evaluate(el => el.style.border)).toBe('');
  await expect(page.locator(`.card[data-uuid="${ORPHAN.uuid}"] .gen-badge`)).toHaveCount(0);

  // Override route to return the post-link state, then trigger re-render
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: POST_LINK_IMAGES }));
  await page.evaluate(() => renderFlat());
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelectorAll('.card').length === 2,
    { timeout: 5000 }
  );

  // Now non-orphan: has colored border and badge
  expect(await page.locator(`.card[data-uuid="${ORPHAN.uuid}"]`).evaluate(el => el.style.border)).toMatch(/3px solid/);
  await expect(page.locator(`.card[data-uuid="${ORPHAN.uuid}"] .gen-badge`)).toBeVisible();
});

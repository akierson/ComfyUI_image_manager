const { test, expect } = require('@playwright/test');

const MOCK_IMAGES = [
  { uuid: 'img-1', filename: 'test/img1.png', root_name: 'test', root_uuid: 'root-1', created_at: '2024-01-01T00:00:00' },
];
const MOCK_CHAINS = [
  { root_name: 'test', root_uuid: 'root-1', chain_length: 1, images: [{ uuid: 'img-1', created_at: '2024-01-01T00:00:00' }] },
];

async function mockApi(page) {
  await page.route('**/image-manager/api/**', async route => {
    const url = route.request().url();
    if (url.includes('/all-images')) return route.fulfill({ json: MOCK_IMAGES });
    if (url.includes('/chains')) return route.fulfill({ json: MOCK_CHAINS });
    if (url.includes('/folders')) return route.fulfill({ json: [] });
    if (url.includes('/clusters')) return route.fulfill({ status: 200, json: { groups: [] } });
    return route.fulfill({ json: {} });
  });
  // silence favicon
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
}

async function loadPage(page, storageState = {}) {
  await mockApi(page);
  await page.goto('/web/index.html');
  // Inject localStorage state before JS runs if needed — instead we clear it first
  await page.evaluate(state => {
    localStorage.clear();
    for (const [k, v] of Object.entries(state)) localStorage.setItem(k, v);
  }, storageState);
  await page.reload();
  // Wait for the content area to be populated (flat renders cards or empty message)
  await page.waitForFunction(() => {
    const c = document.getElementById('content');
    return c && c.innerHTML.trim().length > 0;
  }, { timeout: 5000 });
}

// ── Criterion 1: First visit (no localStorage) → flat view ──────────────────

test('first visit with no localStorage opens in flat view', async ({ page }) => {
  await mockApi(page);
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => document.getElementById('content')?.innerHTML.trim().length > 0, { timeout: 5000 });

  const flatBtn = page.locator('#flat-btn');
  await expect(flatBtn).toHaveClass(/active/);
  await expect(flatBtn).toHaveText('Flat');
  await expect(flatBtn.locator('svg.icon')).toHaveCount(1);
  // localStorage should be set to 'flat'
  const stored = await page.evaluate(() => localStorage.getItem('imageManager.viewMode'));
  expect(stored).toBe('flat');
});

// ── Criterion 2: Clicking Flat when already in flat does nothing ─────────────

test('clicking Flat button when already flat and no other mode active has no effect', async ({ page }) => {
  await loadPage(page, { 'imageManager.viewMode': 'flat' });

  const flatBtn = page.locator('#flat-btn');
  await expect(flatBtn).toHaveClass(/active/);

  // Click flat button
  await flatBtn.click();

  // Still active, still flat
  await expect(flatBtn).toHaveClass(/active/);
  await expect(flatBtn).toHaveText('Flat');
  await expect(flatBtn.locator('svg.icon')).toHaveCount(1);
  const stored = await page.evaluate(() => localStorage.getItem('imageManager.viewMode'));
  expect(stored).toBe('flat');
});

// ── Criterion 3: Exiting filmstrip returns to flat, not roots grid ───────────

test('exiting filmstrip mode shows flat view, not roots grid', async ({ page }) => {
  await loadPage(page, { 'imageManager.viewMode': 'filmstrip' });

  const filmstripBtn = page.locator('#filmstrip-btn');
  const flatBtn = page.locator('#flat-btn');
  await expect(filmstripBtn).toHaveClass(/active/);

  // Exit filmstrip by clicking its button
  await filmstripBtn.click();

  // Flat should be active
  await expect(flatBtn).toHaveClass(/active/);
  await expect(flatBtn).toHaveText('Flat');
  await expect(flatBtn.locator('svg.icon')).toHaveCount(1);
  await expect(filmstripBtn).not.toHaveClass(/active/);
  // localStorage should be 'flat', not 'grid'
  const stored = await page.evaluate(() => localStorage.getItem('imageManager.viewMode'));
  expect(stored).toBe('flat');
});

// ── Criterion 4: Exiting cluster returns to flat, not roots grid ─────────────

test('exiting cluster mode shows flat view, not roots grid', async ({ page }) => {
  await loadPage(page, { 'imageManager.viewMode': 'flat' });

  const flatBtn = page.locator('#flat-btn');
  const clusterBtn = page.locator('#cluster-btn');

  // Enter cluster mode (click cluster button)
  await clusterBtn.click();
  // Wait for cluster state — cluster btn should be active
  await expect(clusterBtn).toHaveClass(/active/, { timeout: 8000 });

  // Exit cluster by clicking again
  await clusterBtn.click();

  // Flat should be active
  await expect(flatBtn).toHaveClass(/active/);
  await expect(flatBtn).toHaveText('Flat');
  await expect(flatBtn.locator('svg.icon')).toHaveCount(1);
  await expect(clusterBtn).not.toHaveClass(/active/);
  const stored = await page.evaluate(() => localStorage.getItem('imageManager.viewMode'));
  expect(stored).toBe('flat');
});

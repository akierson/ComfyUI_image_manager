const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name));
}

const MOCK_CHAINS = [
  { root_name: 'test', root_uuid: 'root-1', chain_length: 1, images: [{ uuid: 'img-1', created_at: '2024-01-01T00:00:00' }] },
];

// created_at increases with i, and the flat grid defaults to date-desc sort,
// so img-(n-1) (newest) renders first/visible and img-0 (oldest) renders last/off-screen.
function makeImages(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const ss = String(i).padStart(2, '0');
    out.push({ uuid: `img-${i}`, filename: `test/img${i}.png`, root_name: 'test', root_uuid: 'root-1', created_at: `2024-01-01T00:${ss}:00` });
  }
  return out;
}

async function mockApi(page, images) {
  let fetchCount = 0;
  const pngBytes = fixture('sample.png');
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/**', async route => {
    const url = route.request().url();
    if (url.includes('/all-images')) return route.fulfill({ json: images });
    if (url.includes('/chains')) return route.fulfill({ json: MOCK_CHAINS });
    if (url.includes('/folders')) return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.route('**/image-manager/api/image/**', route => {
    fetchCount++;
    route.fulfill({ status: 200, contentType: 'image/png', body: pngBytes });
  });
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  return () => fetchCount;
}

async function loadFlatView(page, images) {
  const getFetchCount = await mockApi(page, images);
  await page.goto('/web/index.html');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('imageManager.viewMode', 'flat'); });
  await page.reload();
  await page.waitForFunction(() => document.getElementById('content')?.innerHTML.trim().length > 0, { timeout: 5000 });
  return getFetchCount;
}

test('an off-screen thumbnail in the flat grid does not fetch until scrolled near the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 });
  const images = makeImages(60);
  const getFetchCount = await loadFlatView(page, images);

  // Far off-screen card (oldest image, renders last in date-desc order) should not have a resolved src yet.
  const lastCard = page.locator('[data-im-uuid="img-0"]');
  await expect(lastCard).toHaveAttribute('data-im-uuid', 'img-0');
  await expect(lastCard).not.toHaveAttribute('src', /^blob:/);
  const countBeforeScroll = getFetchCount();

  await lastCard.scrollIntoViewIfNeeded();
  await expect(lastCard).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  expect(getFetchCount()).toBeGreaterThan(countBeforeScroll);
});

test('the same thumbnail uuid appearing in two views is only fetched once', async ({ page }) => {
  const images = makeImages(3);
  const getFetchCount = await loadFlatView(page, images);

  const firstCard = page.locator('[data-im-uuid="img-0"]');
  await expect(firstCard).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  const countAfterFlat = getFetchCount();
  expect(countAfterFlat).toBeGreaterThan(0);

  // Re-render the same view; the same uuid should be served from cache, not refetched.
  await page.evaluate(() => window.renderFlat());
  await page.waitForFunction(() => document.querySelector('[data-im-uuid="img-0"]')?.getAttribute('src')?.startsWith('blob:'), { timeout: 5000 });
  expect(getFetchCount()).toBe(countAfterFlat);
});

test('non-TIFF thumbnails are still lazy and unchanged visually', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 400 });
  const images = makeImages(60);
  await loadFlatView(page, images);

  const firstCard = page.locator('[data-im-uuid="img-59"]');
  await expect(firstCard).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  await expect(firstCard).not.toHaveClass(/im-decode-failed/);
});

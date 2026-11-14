const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name));
}

const MOCK_CHAINS = [
  { root_name: 'test', root_uuid: 'root-1', chain_length: 1, images: [{ uuid: 'img-tiff', created_at: '2024-01-01T00:00:00' }] },
];

async function mockApi(page, { tiffUuid, pngUuid, corruptUuid } = {}) {
  let imageFetchCount = 0;
  const images = [];
  if (pngUuid) images.push({ uuid: pngUuid, filename: 'test/img.png', root_name: 'test', root_uuid: 'root-1', created_at: '2024-01-01T00:00:00' });
  if (tiffUuid) images.push({ uuid: tiffUuid, filename: 'test/img.tiff', root_name: 'test', root_uuid: 'root-1', created_at: '2024-01-01T00:01:00' });
  if (corruptUuid) images.push({ uuid: corruptUuid, filename: 'test/bad.tiff', root_name: 'test', root_uuid: 'root-1', created_at: '2024-01-01T00:02:00' });

  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/**', async route => {
    const url = route.request().url();
    if (url.includes('/all-images')) return route.fulfill({ json: images });
    if (url.includes('/chains')) return route.fulfill({ json: MOCK_CHAINS });
    if (url.includes('/folders')) return route.fulfill({ json: [] });
    if (url.includes('/metadata/')) return route.fulfill({ json: {} });
    return route.fulfill({ json: {} });
  });
  await page.route('**/image-manager/api/image/**', route => {
    imageFetchCount++;
    const url = route.request().url();
    if (tiffUuid && url.endsWith(`/image/${tiffUuid}`)) {
      return route.fulfill({ status: 200, contentType: 'image/tiff', body: fixture('good.tiff') });
    }
    if (corruptUuid && url.endsWith(`/image/${corruptUuid}`)) {
      return route.fulfill({ status: 200, contentType: 'image/tiff', body: fixture('corrupt.tiff') });
    }
    return route.fulfill({ status: 200, contentType: 'image/png', body: fixture('sample.png') });
  });
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  return () => imageFetchCount;
}

async function loadApp(page, opts) {
  const getFetchCount = await mockApi(page, opts);
  await page.goto('/web/index.html');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('imageManager.viewMode', 'flat'); });
  await page.reload();
  await page.waitForFunction(() => document.getElementById('content')?.innerHTML.trim().length > 0, { timeout: 5000 });
  return getFetchCount;
}

test('opening the lightbox for a managed TIFF image displays the decoded image', async ({ page }) => {
  await loadApp(page, { tiffUuid: 'img-tiff' });

  await page.evaluate(() => window.openLightbox('img-tiff', 'img.tiff'));

  const lbImg = page.locator('#lightbox-img');
  await expect(lbImg).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  await expect(lbImg).not.toHaveClass(/im-decode-failed/);
});

test('opening the lightbox for a non-TIFF managed image is visually unchanged', async ({ page }) => {
  await loadApp(page, { pngUuid: 'img-png' });

  await page.evaluate(() => window.openLightbox('img-png', 'img.png'));

  const lbImg = page.locator('#lightbox-img');
  await expect(lbImg).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  await expect(lbImg).not.toHaveClass(/im-decode-failed/);
  await expect(lbImg).not.toHaveAttribute('title');
});

test('opening the lightbox for an undecodable TIFF shows the placeholder graphic with tooltip text', async ({ page }) => {
  await loadApp(page, { corruptUuid: 'img-corrupt' });

  await page.evaluate(() => window.openLightbox('img-corrupt', 'bad.tiff'));

  const lbImg = page.locator('#lightbox-img');
  await expect(lbImg).toHaveClass(/im-decode-failed/, { timeout: 5000 });
  await expect(lbImg).toHaveAttribute('title', 'Failed to decode image');
  await expect(lbImg).not.toHaveAttribute('src', /^blob:/);
});

test('re-opening the lightbox for the same TIFF uuid does not trigger a second fetch/decode', async ({ page }) => {
  const getFetchCount = await loadApp(page, { tiffUuid: 'img-tiff' });

  await page.evaluate(() => window.openLightbox('img-tiff', 'img.tiff'));
  await expect(page.locator('#lightbox-img')).toHaveAttribute('src', /^blob:/, { timeout: 5000 });
  const countAfterFirstOpen = getFetchCount();
  expect(countAfterFirstOpen).toBeGreaterThan(0);

  await page.evaluate(() => window.closeLightbox());
  await page.evaluate(() => window.openLightbox('img-tiff', 'img.tiff'));
  await expect(page.locator('#lightbox-img')).toHaveAttribute('src', /^blob:/, { timeout: 5000 });

  expect(getFetchCount()).toBe(countAfterFirstOpen);
});

const { test, expect } = require('@playwright/test');
const { captureLightboxMessages, waitForLightboxOpen } = require('./helpers/lightbox-bridge');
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
  await captureLightboxMessages(page);
  const getFetchCount = await mockApi(page, opts);
  await page.goto('/web/index.html');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('imageManager.viewMode', 'flat'); });
  await page.reload();
  await page.waitForFunction(() => document.getElementById('content')?.innerHTML.trim().length > 0, { timeout: 5000 });
  return getFetchCount;
}

// The Vue lightbox resolves its image through the page's window.resolveImageSrc (same pipeline as the grid).

test('opening the lightbox for a managed TIFF image posts the open request and decodes to a blob', async ({ page }) => {
  await loadApp(page, { tiffUuid: 'img-tiff' });

  await page.evaluate(() => window.openLightbox('img-tiff', 'img.tiff'));
  await waitForLightboxOpen(page, undefined);

  const src = await page.evaluate(() => window.resolveImageSrc('img-tiff'));
  expect(src).toMatch(/^blob:/);
});

test('a non-TIFF managed image resolves to a blob', async ({ page }) => {
  await loadApp(page, { pngUuid: 'img-png' });

  const src = await page.evaluate(() => window.resolveImageSrc('img-png'));
  expect(src).toMatch(/^blob:/);
});

test('an undecodable TIFF resolves to the decode-failed sentinel', async ({ page }) => {
  await loadApp(page, { corruptUuid: 'img-corrupt' });

  const failed = await page.evaluate(async () => (await window.resolveImageSrc('img-corrupt')) === window.TIFF_DECODE_FAILED);
  expect(failed).toBe(true);
});

test('re-resolving the same TIFF uuid does not trigger a second fetch/decode', async ({ page }) => {
  const getFetchCount = await loadApp(page, { tiffUuid: 'img-tiff' });

  await page.evaluate(() => window.resolveImageSrc('img-tiff'));
  const countAfterFirstOpen = getFetchCount();
  expect(countAfterFirstOpen).toBeGreaterThan(0);

  await page.evaluate(() => window.resolveImageSrc('img-tiff'));
  expect(getFetchCount()).toBe(countAfterFirstOpen);
});

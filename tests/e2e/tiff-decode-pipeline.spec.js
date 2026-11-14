const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name));
}

// tiff-pool.js spawns Worker('/image-manager/js/tiff-worker.js'); the plain http.server only serves /web/js.
test.beforeEach(async ({ page }) => {
  await page.route('**/image-manager/js/tiff-worker.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'tiff-worker.js'), 'utf8'),
  }));
});

test('utif.js is loadable via importScripts from a worker context', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');

  const hasUTIF = await page.evaluate(() => {
    return new Promise((resolve) => {
      const worker = new Worker('/web/js/tiff-worker.js');
      worker.onerror = () => resolve(false);
      worker.postMessage({ id: 'probe', buffer: new ArrayBuffer(0) });
      // tiff-worker.js only loads successfully (no onerror) if importScripts('/web/js/utif.js') succeeded.
      setTimeout(() => resolve(true), 200);
    });
  });

  expect(hasUTIF).toBe(true);
});

test('decodeTiff resolves a known-good TIFF to a webp Blob', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');
  const bytes = [...fixture('good.tiff')];

  const result = await page.evaluate(async (byteArray) => {
    const buffer = new Uint8Array(byteArray).buffer;
    const blob = await window.decodeTiff(buffer);
    return { type: blob.type, size: blob.size };
  }, bytes);

  expect(result.type).toBe('image/webp');
  expect(result.size).toBeGreaterThan(0);
});

test('decodeTiff rejects for a corrupt/truncated TIFF buffer', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');
  const bytes = [...fixture('corrupt.tiff')];

  const outcome = await page.evaluate(async (byteArray) => {
    const buffer = new Uint8Array(byteArray).buffer;
    try {
      await window.decodeTiff(buffer);
      return 'resolved';
    } catch (err) {
      return 'rejected';
    }
  }, bytes);

  expect(outcome).toBe('rejected');
});

test('decodeTiff only reflects the first IFD of a multi-page TIFF', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');
  const bytes = [...fixture('multipage.tiff')];

  const pixel = await page.evaluate(async (byteArray) => {
    const buffer = new Uint8Array(byteArray).buffer;
    const blob = await window.decodeTiff(buffer);
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }, bytes);

  // fixtures/multipage.tiff: page 1 is solid red, page 2 is solid blue.
  expect(pixel[0]).toBeGreaterThan(200); // R
  expect(pixel[2]).toBeLessThan(50);     // B
});

test('resolveImageSrc passes non-TIFF bytes through unchanged without invoking the worker pool', async ({ page }) => {
  const pngBytes = fixture('sample.png');
  await page.route('**/image-manager/api/image/png-uuid', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: pngBytes })
  );
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');

  const result = await page.evaluate(async () => {
    let workerInvoked = false;
    const originalWorker = window.Worker;
    window.Worker = function (...args) {
      workerInvoked = true;
      return new originalWorker(...args);
    };

    const src = await window.resolveImageSrc('png-uuid');
    const res = await fetch(src);
    const decodedBytes = [...new Uint8Array(await res.arrayBuffer())];
    return { src, workerInvoked, decodedBytes };
  });

  expect(result.src.startsWith('blob:')).toBe(true);
  expect(result.workerInvoked).toBe(false);
  expect(result.decodedBytes).toEqual([...pngBytes]);
});

test('resolveImageSrc only fetches/decodes once per uuid across repeated calls', async ({ page }) => {
  const pngBytes = fixture('sample.png');
  let fetchCount = 0;
  await page.route('**/image-manager/api/image/repeat-uuid', (route) => {
    fetchCount++;
    return route.fulfill({ status: 200, contentType: 'image/png', body: pngBytes });
  });
  await page.goto('/tests/e2e/fixtures/tiff-harness.html');

  const [src1, src2] = await page.evaluate(async () => {
    const a = await window.resolveImageSrc('repeat-uuid');
    const b = await window.resolveImageSrc('repeat-uuid');
    return [a, b];
  });

  expect(src1).toBe(src2);
  expect(fetchCount).toBe(1);
});

const { test, expect } = require('@playwright/test');

async function stub(page) {
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));
}

test('saved preset is applied to <html> on first render', async ({ page }) => {
  await stub(page);
  await page.addInitScript(() => localStorage.setItem('imageManager.themePreset', 'nord'));
  await page.goto('/web/index.html');
  expect(await page.evaluate(() => document.documentElement.dataset.themePreset)).toBe('nord');
});

test('with nothing saved the data-theme-preset attribute is absent', async ({ page }) => {
  await stub(page);
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-theme-preset'))).toBe(false);
});

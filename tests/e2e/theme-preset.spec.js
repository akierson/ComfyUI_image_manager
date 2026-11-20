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

test('picker: choosing a preset applies and saves it; Default clears both', async ({ page }) => {
  await stub(page);
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('#settings-btn');
  const sel = page.getByLabel('Theme preset');
  await expect(sel.locator('option')).toHaveCount(6);
  await sel.selectOption('dracula');
  expect(await page.evaluate(() => document.documentElement.dataset.themePreset)).toBe('dracula');
  expect(await page.evaluate(() => localStorage.getItem('imageManager.themePreset'))).toBe('dracula');
  await sel.selectOption('');
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-theme-preset'))).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('imageManager.themePreset'))).toBeNull();
});

test('picker: reflects the saved preset when the drawer opens', async ({ page }) => {
  await stub(page);
  await page.addInitScript(() => localStorage.setItem('imageManager.themePreset', 'monokai'));
  await page.goto('/web/index.html');
  await page.click('#settings-btn');
  await expect(page.getByLabel('Theme preset')).toHaveValue('monokai');
});

test('picker: works by keyboard', async ({ page }) => {
  await stub(page);
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('#settings-btn');
  await page.getByLabel('Theme preset').focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.documentElement.dataset.themePreset)).toBe('nord');
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.documentElement.dataset.themePreset)).toBe('midnight');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-theme-preset'))).toBe(false);
});

const { test, expect } = require('@playwright/test');

test('every boolean row checkbox shares the same x position', async ({ page }) => {
  await page.route('**/image-manager/api/**', route => route.fulfill({ json: [] }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
  await page.click('#settings-btn');
  await expect(page.locator('#settings-drawer')).toHaveClass(/open/);

  const xs = await page.locator('.settings-row-bool input[type=checkbox]')
    .evaluateAll(els => els.map(e => e.getBoundingClientRect().x));
  expect(xs.length).toBe(4);
  for (const x of xs) expect(Math.abs(x - xs[0])).toBeLessThanOrEqual(1);
});

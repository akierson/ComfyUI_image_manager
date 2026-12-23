const { test, expect } = require('@playwright/test');
const { openSettingsDrawer } = require('./helpers/settings-drawer');

test('every boolean row checkbox shares the same x position', async ({ page }) => {
  await openSettingsDrawer(page);

  const xs = await page.locator('.settings-row-bool input[type=checkbox]')
    .evaluateAll(els => els.map(e => e.getBoundingClientRect().x));
  expect(xs.length).toBe(4);
  for (const x of xs) expect(Math.abs(x - xs[0])).toBeLessThanOrEqual(1);
});

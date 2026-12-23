const { expect } = require('@playwright/test');

async function openSettingsDrawer(page, { theme = 'dark' } = {}) {
  await page.route('**/image-manager/api/**', route => route.fulfill({ json: [] }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  await page.click('#settings-btn');
  await expect(page.locator('#settings-drawer')).toHaveCSS('right', '0px');
}

module.exports = { openSettingsDrawer };

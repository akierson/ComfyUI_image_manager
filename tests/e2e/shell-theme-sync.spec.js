// Phase 2 of design-language-vue-shell-theme: the Vue lightbox follows the legacy theme picker.
const { test, expect } = require('@playwright/test');
const { execSync } = require('node:child_process');
const path = require('node:path');

test.beforeAll(() => {
  execSync('npm run build', { cwd: path.join(__dirname, '..', '..', 'frontend'), stdio: 'ignore' });
});

async function stub(page) {
  await page.route('**/image-manager/api/**', r => r.fulfill({ json: [] }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));
}

async function bg(locator) {
  return locator.evaluate(el => getComputedStyle(el).backgroundColor);
}

for (const light of [false, true]) {
  test(`Vue lightbox matches the legacy card colour after choosing a preset (${light ? 'light' : 'dark'})`, async ({ page }) => {
    await stub(page);
    await page.addInitScript((l) => localStorage.setItem('imageManager.lightTheme', String(l)), light);
    await page.goto('/image-manager');
    const frame = page.frameLocator('iframe.im-legacy');
    await frame.locator('#settings-btn').click();
    await frame.locator('#settings-theme-preset').selectOption('dracula');
    await expect(page.locator('html')).toHaveAttribute('data-theme-preset', 'dracula');

    const legacyCard = await frame.locator('#settings-drawer').evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'card';
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    });

    await page.frames()[1].evaluate(() => openLightbox('u1', 'n', 'r1'));
    const panel = page.locator('.im-lb-panel');
    await expect(panel).toBeVisible();
    expect(await bg(panel)).toBe(legacyCard);
  });
}

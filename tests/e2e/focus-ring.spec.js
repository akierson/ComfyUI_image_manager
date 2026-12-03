const { test, expect } = require('@playwright/test');

const IMAGE = {
  uuid: 'img-1', filename: 'test/img1.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: false,
};

async function setup(page, theme) {
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMAGE] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('#flat-btn', { state: 'attached', timeout: 5000 });
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
}

async function tabTo(page, selector) {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

const outlineWidth = (page) =>
  page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth);
  });

for (const selector of ['#actions-dropdown-btn', '#search-input', '.card']) {
  test(`tabbing to ${selector} shows an outline`, async ({ page }) => {
    await setup(page, 'dark');
    await page.waitForSelector('.card', { state: 'attached', timeout: 5000 });
    await tabTo(page, selector);
    expect(await outlineWidth(page)).toBeGreaterThan(0);
  });
}

for (const theme of ['dark', 'light']) {
  test(`${theme}: screenshot shows the ring on a toolbar button`, async ({ page }, testInfo) => {
    await setup(page, theme);
    await tabTo(page, '#actions-dropdown-btn');
    expect(await outlineWidth(page)).toBeGreaterThan(0);
    const box = await page.locator('#actions-dropdown-btn').boundingBox();
    const shot = await page.screenshot({
      path: testInfo.outputPath(`focus-ring-${theme}.png`),
      clip: { x: Math.max(box.x - 8, 0), y: Math.max(box.y - 8, 0), width: box.width + 16, height: box.height + 16 },
    });
    await testInfo.attach(`focus-ring-${theme}`, { body: shot, contentType: 'image/png' });
  });
}

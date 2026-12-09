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
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.card .card-body button', { timeout: 5000 });
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  // Force the minimum card width (grid minmax floor).
  await page.evaluate(() => {
    const card = document.querySelector('.card');
    const grid = card.parentElement;
    grid.style.gridTemplateColumns = 'repeat(auto-fill, 180px)';
  });
}

for (const theme of ['dark', 'light']) {
  test(`card buttons equal height, single line, aligned (${theme})`, async ({ page }, testInfo) => {
    await setup(page, theme);
    const card = page.locator('.card').first();
    const send = card.locator('.card-body button').nth(0);
    const lineage = card.locator('.card-body button').nth(1);

    const cardBox = await card.boundingBox();
    expect(Math.round(cardBox.width)).toBeLessThanOrEqual(180);

    const a = await send.boundingBox();
    const b = await lineage.boundingBox();
    expect(a.height).toBeCloseTo(b.height, 0);
    expect(a.y).toBeCloseTo(b.y, 0);

    // Single line box: content height does not exceed one line.
    for (const btn of [send, lineage]) {
      const lines = await btn.evaluate(el => {
        const cs = getComputedStyle(el);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        const inner = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        return Math.round(inner / lh);
      });
      expect(lines).toBe(1);
      const overflow = await btn.evaluate(el => el.scrollWidth > el.clientWidth);
      expect(overflow).toBe(false);
    }

    await testInfo.attach(`card-actions-${theme}`, {
      body: await card.screenshot(),
      contentType: 'image/png',
    });
  });
}

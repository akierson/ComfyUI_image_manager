const { test, expect } = require('@playwright/test');

const IMAGE = {
  uuid: 'img-1', filename: 'test/img1.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: false,
};

async function setup(page) {
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [IMAGE] }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/clusters**', route => route.fulfill({ status: 200, json: { groups: [] } }));
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card') !== null,
    { timeout: 5000 }
  );
}

for (const width of [1280, 900, 600]) {
  test(`go-top button does not overlap the open selection bar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await setup(page);
    await page.evaluate(() => {
      document.getElementById('go-top-btn').classList.add('visible');
      document.getElementById('selection-bar').classList.add('open');
    });
    const btn = await page.locator('#go-top-btn').boundingBox();
    const bar = await page.locator('#selection-bar').boundingBox();
    expect(btn).not.toBeNull();
    expect(bar).not.toBeNull();
    const overlap = btn.x < bar.x + bar.width && btn.x + btn.width > bar.x &&
                    btn.y < bar.y + bar.height && btn.y + btn.height > bar.y;
    expect(overlap).toBe(false);
  });
}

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

async function selectFirstCard(page) {
  await page.evaluate(() => {
    _selectedUUIDs.add('img-1');
    document.querySelector('.card').classList.add('card-selected');
  });
}

test('L with no selection toasts "Select a child image first"', async ({ page }) => {
  await setup(page);
  await page.keyboard.press('l');
  await expect(page.locator('#toast')).toContainText('Select a child image first');
});

test('L with a selection shows the parent prompt and no toast', async ({ page }) => {
  await setup(page);
  await selectFirstCard(page);
  await page.keyboard.press('l');
  await expect(page.locator('#pick-parent-message')).toBeVisible();
  await expect(page.locator('#pick-parent-message')).toHaveText('Now select the parent image — Esc to cancel');
  await expect(page.locator('#toast')).not.toContainText('Select a child image');
});

test('Esc cancels link mode and hides the message', async ({ page }) => {
  await setup(page);
  await selectFirstCard(page);
  await page.keyboard.press('l');
  await expect(page.locator('#pick-parent-message')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pick-parent-message')).toBeHidden();
});

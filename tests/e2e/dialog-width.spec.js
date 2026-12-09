const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const DIALOGS = [
  ['fork-dialog', '#fork-dialog-inner'],
  ['delete-folder-dialog', '#delete-folder-dialog-inner'],
  ['merge-folder-dialog', '#merge-folder-dialog-inner'],
  ['group-merge-dialog', '#group-merge-dialog-inner'],
  ['move-dialog-backdrop', '#move-dialog'],
  ['import-drawer', '#import-drawer'],
  ['confirm-dialog', '#confirm-dialog-inner'],
];

for (const [id, box] of DIALOGS) {
  test(`#${id} opens 400px wide`, async ({ page }) => {
    await mockStaticAndAuxRoutes(page);
    await page.route('**/image-manager/api/**', r => r.fulfill({ json: [] }));
    await page.goto('/web/index.html');
    await page.evaluate(i => document.getElementById(i).classList.add('open'), id);
    await expect(page.locator(box)).toBeVisible();
    expect(await page.locator(box).evaluate(el => el.offsetWidth)).toBe(400);
  });
}

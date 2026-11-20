const { test, expect } = require('@playwright/test');

test('page loads with zero console errors (script load order is valid)', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('**/image-manager/api/**', (route) => {
    const url = route.request().url();
    const body = /images|folders|tags|merge-notices/.test(url) ? '[]' : '{}';
    route.fulfill({ status: 200, contentType: 'application/json', body });
  });
  await page.goto('/web/index.html');
  await page.waitForTimeout(500);
  expect(errors.filter((e) => !/Failed to load resource|favicon/.test(e))).toEqual([]);
});

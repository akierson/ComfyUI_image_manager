const { test, expect } = require('@playwright/test');

// Adds one entry to the VIEWS table in main.js as served; nothing else changes.
const EXTRA_VIEW = "{ id: 'timeline', label: 'Timeline', toggle: () => { window.__timelineToggled = true; }, restore: () => {} },";

test('an entry added to the view table shows up in the view switcher', async ({ page }) => {
  await page.route('**/image-manager/api/**', route => {
    const url = route.request().url();
    if (url.includes('/all-images') || url.includes('/folders')) return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/app/js/main.js', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace('const VIEWS = [', `const VIEWS = [\n  ${EXTRA_VIEW}`);
    await route.fulfill({ response, body });
  });

  await page.goto('/web/index.html');

  const button = page.locator('.view-segment #timeline-btn');
  await expect(button).toBeVisible();
  await expect(button).toHaveText('Timeline');
  await expect(button).toHaveClass(/btn-secondary/);
  await button.click();
  expect(await page.evaluate(() => window.__timelineToggled)).toBe(true);
});

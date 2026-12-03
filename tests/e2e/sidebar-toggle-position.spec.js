const { test, expect } = require('@playwright/test');

async function setup(page) {
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/merge-notices**', route => route.fulfill({ json: [] }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  // Same viewport as sticky-layout.spec.js.
  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto('/web/index.html');
  await page.waitForSelector('#sidebar-collapse-btn', { timeout: 5000 });
}

test('expand button is not among the toolbar controls', async ({ page }) => {
  await setup(page);

  await expect(page.locator('#page-header #sidebar-expand-btn')).toHaveCount(1);
  await expect(page.locator('#toolbar-controls #sidebar-expand-btn')).toHaveCount(0);
});

test('expand button sits at the left edge of the header, left of the title', async ({ page }) => {
  await setup(page);
  await page.click('#sidebar-collapse-btn');

  const button = await page.locator('#sidebar-expand-btn').boundingBox();
  const title = await page.locator('#page-header h1').boundingBox();
  expect(button.x + button.width).toBeLessThanOrEqual(title.x);

  const contentLeft = await page.locator('#page-header').evaluate(
    el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft)
  );
  expect(button.x).toBeCloseTo(contentLeft, 0);
});

test('collapse then expand toggles the sidebar and expand button classes', async ({ page }) => {
  await setup(page);
  const sidebar = page.locator('#sidebar');
  const expand = page.locator('#sidebar-expand-btn');

  await page.click('#sidebar-collapse-btn');
  await expect(sidebar).toHaveClass(/\bcollapsed\b/);
  await expect(expand).toHaveClass(/\bvisible\b/);

  await expand.click();
  await expect(sidebar).not.toHaveClass(/\bcollapsed\b/);
  await expect(expand).not.toHaveClass(/\bvisible\b/);
  await expect(expand).toBeHidden();
});

test('showing the expand button does not shift the header vertically or overflow it', async ({ page }) => {
  await setup(page);
  const measure = () => page.evaluate(() => {
    const rect = sel => document.querySelector(sel).getBoundingClientRect();
    const header = document.getElementById('page-header');
    return {
      headerHeight: rect('#page-header').height,
      titleTop: rect('#page-header h1').top,
      titleRight: rect('#page-header h1').right,
      toolbarTop: rect('#toolbar-controls').top,
      toolbarLeft: rect('#toolbar-controls').left,
      toolbarRight: rect('#toolbar-controls').right,
      headerOverflow: header.scrollWidth - header.clientWidth,
      viewportWidth: window.innerWidth,
    };
  });

  const open = await measure();
  await page.click('#sidebar-collapse-btn');
  const collapsed = await measure();

  expect(collapsed.headerHeight).toBe(open.headerHeight);
  expect(collapsed.titleTop).toBe(open.titleTop);
  expect(collapsed.toolbarTop).toBe(open.toolbarTop);
  for (const state of [open, collapsed]) {
    expect(state.headerOverflow).toBeLessThanOrEqual(0);
    expect(state.titleRight).toBeLessThanOrEqual(state.toolbarLeft);
    expect(state.toolbarRight).toBeLessThanOrEqual(state.viewportWidth);
  }
});

test('collapse button is aligned to the left edge of the sidebar header', async ({ page }) => {
  await setup(page);

  const button = await page.locator('#sidebar-header #sidebar-collapse-btn').boundingBox();
  const contentLeft = await page.locator('#sidebar-header').evaluate(
    el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft)
  );
  expect(button.x).toBeCloseTo(contentLeft, 0);
});

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

// Generate many images so content overflows the viewport
const MANY_IMAGES = Array.from({ length: 60 }, (_, i) => ({
  uuid: `img-${i}`, filename: `folder/img${i}.png`, root_name: 'folder',
  root_uuid: `img-${i}`, created_at: `2024-01-01T0${String(i % 10).padStart(2, '0')}:00:00`,
  parent_uuid: null, generation: 0, orphan: false,
}));

async function setup(page) {
  await page.route('**/image-manager/js/tiff-pool.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'tiff-pool.js'), 'utf8'),
  }));
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: MANY_IMAGES }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/merge-notices**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
  }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));

  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto('/web/index.html');
  await page.waitForSelector('#flat-btn', { timeout: 5000 });
}

// ── Criterion: header stays visible when content is scrolled ────────────────

test('header does not scroll out of view when content scrolls', async ({ page }) => {
  await setup(page);

  // Scroll the content area to the bottom
  await page.evaluate(() => {
    const main = document.getElementById('main-area');
    if (main) main.scrollTop = 9999;
    else window.scrollTo(0, 9999);
  });

  // #page-header (or the header div) must still be fully visible at top of screen
  const headerVisible = await page.evaluate(() => {
    const header = document.getElementById('page-header');
    if (!header) return false;
    const rect = header.getBoundingClientRect();
    return rect.top >= 0 && rect.top < 10; // pinned near top
  });
  expect(headerVisible).toBe(true);
});

// ── Criterion: sidebar stays visible when content is scrolled ────────────────

test('sidebar does not scroll out of view when content scrolls', async ({ page }) => {
  await setup(page);

  await page.evaluate(() => {
    const main = document.getElementById('main-area');
    if (main) main.scrollTop = 9999;
    else window.scrollTo(0, 9999);
  });

  const sidebarTop = await page.evaluate(() => {
    const sidebar = document.getElementById('sidebar');
    return sidebar ? sidebar.getBoundingClientRect().top : -1;
  });
  // Sidebar should be in the viewport (not scrolled away)
  expect(sidebarTop).toBeGreaterThanOrEqual(0);
  expect(sidebarTop).toBeLessThan(page.viewportSize().height);
});

// ── Criterion: sidebar scrolls independently ────────────────────────────────

test('sidebar can scroll independently when it overflows', async ({ page }) => {
  await setup(page);

  const overflowY = await page.evaluate(() => {
    return window.getComputedStyle(document.getElementById('sidebar')).overflowY;
  });
  expect(overflowY).toBe('auto');
});

// ── Criterion: toolbar buttons remain accessible after scroll ────────────────

test('toolbar buttons remain accessible after scrolling', async ({ page }) => {
  await setup(page);

  await page.evaluate(() => {
    const main = document.getElementById('main-area');
    if (main) main.scrollTop = 9999;
    else window.scrollTo(0, 9999);
  });

  const flatBtn = page.locator('#flat-btn');
  await expect(flatBtn).toBeVisible();

  // Confirm it's clickable (not obscured) by clicking it
  await flatBtn.click();
});

// ── Criterion: merge-notices appears inside header, not in content area ──────

test('merge-notices is inside #page-header', async ({ page }) => {
  await setup(page);

  const inside = await page.evaluate(() => {
    const notices = document.getElementById('merge-notices');
    const header = document.getElementById('page-header');
    return header && header.contains(notices);
  });
  expect(inside).toBe(true);
});

// ── Criterion: settings drawer still renders correctly ──────────────────────

test('settings drawer opens and is visible after layout change', async ({ page }) => {
  await setup(page);

  await page.click('#settings-btn');
  const drawer = page.locator('#settings-drawer');
  await expect(drawer).toBeVisible();

  // Drawer must appear over the page (z-index), not clipped by overflow:hidden on body
  const rect = await drawer.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect.width).toBeGreaterThan(100);
});

// ── Criterion: light theme still looks correct with new layout ───────────────

test('light theme body background is light with new layout', async ({ page }) => {
  await setup(page);

  await page.evaluate(() => document.documentElement.dataset.theme = 'light');

  const bg = await page.evaluate(() =>
    window.getComputedStyle(document.getElementById('page-header') || document.body).backgroundColor
  );
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeGreaterThan(150);
  expect(g).toBeGreaterThan(150);
  expect(b).toBeGreaterThan(150);
});

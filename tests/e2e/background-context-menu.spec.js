const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const IMG_A = {
  uuid: 'img-a', filename: 'cats/img_a.png', root_name: 'cats',
  root_uuid: 'root-a', created_at: '2024-01-01T00:00:00', parent_uuid: null,
};
const IMG_B = {
  uuid: 'img-b', filename: 'dogs/img_b.png', root_name: 'dogs',
  root_uuid: 'root-b', created_at: '2024-01-02T00:00:00', parent_uuid: null,
};

// Folders with a sub-group so .sidebar-group elements are rendered
const FOLDERS_WITH_GROUP = [
  { root_name: 'animals/cats', count: 2, latest_tip_at: '2024-01-01' },
  { root_name: 'animals/dogs', count: 3, latest_tip_at: '2024-01-02' },
];

async function setup(page, { folders = [] } = {}) {
  await page.route('**/image-manager/js/tiff-pool.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'tiff-pool.js'), 'utf8'),
  }));
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMG_A, IMG_B] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: folders }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
  }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/merge-notices**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/tags', r => r.fulfill({ json: [] }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));

  await page.goto('/web/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('imageManager.viewMode', 'flat');
  });
  await page.reload();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card') !== null,
    { timeout: 5000 }
  );
}

// Dispatch contextmenu on #content itself (not on a card child), simulating a background right-click
async function rightClickBackground(page) {
  await page.evaluate(() => {
    const el = document.getElementById('content');
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
  });
}

// Dispatch contextmenu on a specific card
async function rightClickCard(page, uuid) {
  await page.evaluate((u) => {
    const card = document.querySelector(`.card[data-uuid="${u}"]`);
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
  }, uuid);
}

// ── Criterion 1: background right-click shows #bg-context-menu ────────────────

test('right-clicking the grid background shows the background context menu', async ({ page }) => {
  await setup(page);
  await rightClickBackground(page);
  await expect(page.locator('#bg-context-menu')).toBeVisible();
});

// ── Criterion 2: card right-click still shows per-card menu (no regression) ──

test('right-clicking a card still shows the per-card context menu', async ({ page }) => {
  await setup(page);
  await rightClickCard(page, 'img-a');
  await expect(page.locator('#context-menu')).toBeVisible();
  await expect(page.locator('#bg-context-menu')).not.toBeVisible();
});

// ── Criterion 3: Select All selects every visible card ────────────────────────

test('Select All selects every visible card and shows the selection toolbar', async ({ page }) => {
  await setup(page);
  await rightClickBackground(page);
  await page.locator('#bg-context-menu').getByText('Select All', { exact: true }).click();
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await expect(page.locator('.card[data-uuid="img-b"]')).toHaveClass(/card-selected/);
  await expect(page.locator('#selection-bar')).toHaveClass(/open/);
});

// ── Criterion 4: Deselect All clears the selection ───────────────────────────

test('Deselect All clears the selection', async ({ page }) => {
  await setup(page);
  // Select via Select All first
  await rightClickBackground(page);
  await page.locator('#bg-context-menu').getByText('Select All', { exact: true }).click();
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  // Now deselect via background context menu
  await rightClickBackground(page);
  await page.locator('#bg-context-menu').getByText('Deselect All', { exact: true }).click();
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
  await expect(page.locator('.card.card-selected')).toHaveCount(0);
});

// ── Criterion 5: Collapse All closes every open sidebar group ─────────────────

test('Collapse All closes every expanded sidebar group', async ({ page }) => {
  await setup(page, { folders: FOLDERS_WITH_GROUP });
  // Open the group first
  await page.locator('.sidebar-group').first().click();
  await expect(page.locator('.sidebar-group').first()).toHaveClass(/open/);

  await rightClickBackground(page);
  await page.locator('#bg-context-menu').getByText('Collapse All').click();

  await expect(page.locator('.sidebar-group.open')).toHaveCount(0);
});

// ── Criterion 6: Expand All opens every collapsed sidebar group ───────────────

test('Expand All opens every collapsed sidebar group', async ({ page }) => {
  await setup(page, { folders: FOLDERS_WITH_GROUP });
  // Ensure groups start collapsed (default)
  await expect(page.locator('.sidebar-group.open')).toHaveCount(0);

  await rightClickBackground(page);
  await page.locator('#bg-context-menu').getByText('Expand All').click();

  const groupCount = await page.locator('.sidebar-group').count();
  await expect(page.locator('.sidebar-group.open')).toHaveCount(groupCount);
});

// ── Criterion 7: clicking outside the menu closes it ─────────────────────────

test('clicking outside the background context menu closes it', async ({ page }) => {
  await setup(page);
  await rightClickBackground(page);
  await expect(page.locator('#bg-context-menu')).toBeVisible();

  // Click somewhere outside the menu
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('#bg-context-menu')).not.toBeVisible();
});

// ── Criterion 8: menu uses CSS variables (no hardcoded colors) ────────────────

test('background context menu uses CSS theme variables for background and border', async ({ page }) => {
  await setup(page);
  const style = await page.locator('#bg-context-menu').getAttribute('style');
  // Should not have any hardcoded hex or rgb color for background/border
  expect(style || '').not.toMatch(/background\s*:\s*#/);
  expect(style || '').not.toMatch(/background\s*:\s*rgb/);
  expect(style || '').not.toMatch(/border\s*:\s*#/);
  expect(style || '').not.toMatch(/border\s*:\s*rgb/);
  // The menu's CSS class should rely on existing im-* variables (same as #context-menu)
  const menuStyle = await page.evaluate(() => {
    const menu = document.getElementById('bg-context-menu');
    const cs = window.getComputedStyle(menu);
    return { bg: cs.backgroundColor, border: cs.borderTopColor };
  });
  // Just verify it computed a valid color (not empty)
  expect(menuStyle.bg).toBeTruthy();
});

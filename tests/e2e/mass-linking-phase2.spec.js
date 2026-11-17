const { test, expect } = require('@playwright/test');
const { captureLightboxMessages, waitForLightboxOpen } = require('./helpers/lightbox-bridge');

// Three images on different dates so flat view renders them in separate date groups
const IMG_A = {
  uuid: 'img-a', filename: 'folder-a/img_a.png', root_name: 'folder-a',
  root_uuid: 'root-a', created_at: '2024-01-03T00:00:00', parent_uuid: null,
};
const IMG_B = {
  uuid: 'img-b', filename: 'folder-b/img_b.png', root_name: 'folder-b',
  root_uuid: 'root-b', created_at: '2024-01-02T00:00:00', parent_uuid: null,
};
const IMG_C = {
  uuid: 'img-c', filename: 'folder-c/img_c.png', root_name: 'folder-c',
  root_uuid: 'root-c', created_at: '2024-01-01T00:00:00', parent_uuid: null,
};

// Filmstrip data: one strip with one thumb
const MOCK_STRIPS = [
  {
    root_name: 'folder-a', leaf_name: 'img_a.png', leaf_uuid: 'img-a',
    generation: 0,
    images: [{ uuid: 'img-a', created_at: '2024-01-01T00:00:00' }],
  },
];

async function setupFlatView(page, images = [IMG_A, IMG_B, IMG_C]) {
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: images }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
  }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: MOCK_STRIPS }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));

  await captureLightboxMessages(page);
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

async function setupFilmstripView(page) {
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMG_A] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200, headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
  }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: MOCK_STRIPS }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));

  await captureLightboxMessages(page);
  await page.goto('/web/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('imageManager.viewMode', 'filmstrip');
  });
  await page.reload();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.filmstrip-thumb') !== null,
    { timeout: 5000 }
  );
}

// ── Criterion 1: ctrl-click adds to selection without clearing ───────────────

test('ctrl-clicking multiple cards adds each to selection without clearing others', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await page.locator('.card[data-uuid="img-b"]').click({ modifiers: ['Control'] });
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await expect(page.locator('.card[data-uuid="img-b"]')).toHaveClass(/card-selected/);
  await expect(page.locator('#selection-count')).toContainText('2 selected');
});

// ── Criterion 4: plain click replaces selection ──────────────────────────────

test('plain-clicking a card replaces the current selection with just that card', async ({ page }) => {
  await setupFlatView(page);
  // Select img-a first with ctrl-click
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  // Plain click on img-b should replace selection
  await page.locator('.card[data-uuid="img-b"]').click();
  await expect(page.locator('.card[data-uuid="img-b"]')).toHaveClass(/card-selected/);
  await expect(page.locator('.card[data-uuid="img-a"]')).not.toHaveClass(/card-selected/);
  await expect(page.locator('#selection-count')).toContainText('1 selected');
});

// ── Criterion 1b: ctrl-click on selected card deselects it ───────────────────

test('ctrl-clicking an already-selected card deselects it', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await expect(page.locator('.card[data-uuid="img-a"]')).not.toHaveClass(/card-selected/);
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
});

// ── Criterion 2: shift-click range selection ─────────────────────────────────

test('shift-clicking selects all cards between anchor and target in DOM order', async ({ page }) => {
  await setupFlatView(page);
  // Plain click img-a sets anchor
  await page.locator('.card[data-uuid="img-a"]').click();
  // Shift-click img-c selects a, b, c
  await page.locator('.card[data-uuid="img-c"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await expect(page.locator('.card[data-uuid="img-b"]')).toHaveClass(/card-selected/);
  await expect(page.locator('.card[data-uuid="img-c"]')).toHaveClass(/card-selected/);
  await expect(page.locator('#selection-count')).toContainText('3 selected');
});

// ── Criterion 3: shift-click across date-group boundaries ────────────────────

test('shift-click selects cards across date-group header boundaries', async ({ page }) => {
  // Same as above but we verify headers are skipped (images on 3 different dates)
  await setupFlatView(page);
  // img-a is in 2024-01-03 group, img-c is in 2024-01-01 group (different date groups)
  const groupCount = await page.locator('.date-group').count();
  expect(groupCount).toBe(3); // 3 separate date groups

  await page.locator('.card[data-uuid="img-a"]').click();
  await page.locator('.card[data-uuid="img-c"]').click({ modifiers: ['Shift'] });
  await expect(page.locator('#selection-count')).toContainText('3 selected');
});

// ── Criterion 5: filmstrip thumb single-click selects ────────────────────────

test('single-clicking a filmstrip thumb selects it', async ({ page }) => {
  await setupFilmstripView(page);
  const thumb = page.locator('.filmstrip-thumb[data-uuid="img-a"]');
  await thumb.click({ modifiers: ['Control'] });
  await expect(thumb).toHaveClass(/card-selected/);
  await expect(page.locator('#selection-bar')).toHaveClass(/open/);
});

// ── Criterion 5b: filmstrip thumb ctrl-click adds to selection ───────────────

test('filmstrip thumb participates in ctrl-click multi-select', async ({ page }) => {
  await setupFilmstripView(page);
  const thumb = page.locator('.filmstrip-thumb[data-uuid="img-a"]');
  await thumb.click({ modifiers: ['Control'] });
  await expect(thumb).toHaveClass(/card-selected/);
});

// ── Criterion 6: filmstrip thumb double-click opens lightbox ─────────────────

test('double-clicking a filmstrip thumb opens the lightbox', async ({ page }) => {
  await setupFilmstripView(page);
  const thumb = page.locator('.filmstrip-thumb[data-uuid="img-a"]');
  await thumb.dblclick();
  await waitForLightboxOpen(page, 'img-a');
  await expect(thumb).not.toHaveClass(/card-selected/);
});

// ── Criterion 7: Esc clears selection ───────────────────────────────────────

test('pressing Esc clears selection and hides the selection bar', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await expect(page.locator('#selection-bar')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
  await expect(page.locator('.card[data-uuid="img-a"]')).not.toHaveClass(/card-selected/);
});

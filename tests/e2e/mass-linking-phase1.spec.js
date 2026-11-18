const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');
const { captureLightboxMessages, waitForLightboxOpen } = require('./helpers/lightbox-bridge');

const IMG_A = {
  uuid: 'img-a', filename: 'folder-a/img_a.png', root_name: 'folder-a',
  root_uuid: 'root-a', created_at: '2024-01-01T00:00:00', parent_uuid: null,
};
const IMG_B = {
  uuid: 'img-b', filename: 'folder-b/img_b.png', root_name: 'folder-b',
  root_uuid: 'root-b', created_at: '2024-01-02T00:00:00', parent_uuid: null,
};

const CLUSTER_SSE = `data: {"status":"done","clusters":{"0":[{"uuid":"img-a","filename":"folder-a/img_a.png","root_uuid":"root-a","parent_uuid":null,"generation":0,"orphan":false}]}}\n\n`;

async function setupFlatView(page) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMG_A, IMG_B] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: CLUSTER_SSE,
  }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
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

// ── Criterion 1: single-click selects / deselects ────────────────────────────

test('single-clicking a card in flat view selects it with a visible selection style', async ({ page }) => {
  await setupFlatView(page);
  const card = page.locator('.card[data-uuid="img-a"]');
  await card.click();
  await expect(card).toHaveClass(/card-selected/);
});

test('ctrl-clicking a selected card deselects it', async ({ page }) => {
  await setupFlatView(page);
  const card = page.locator('.card[data-uuid="img-a"]');
  await card.click({ modifiers: ['Control'] });
  await expect(card).toHaveClass(/card-selected/);
  await card.click({ modifiers: ['Control'] });
  await expect(card).not.toHaveClass(/card-selected/);
});

// ── Criterion 4: bar hidden when nothing selected ────────────────────────────

test('selection bar is hidden when no cards are selected', async ({ page }) => {
  await setupFlatView(page);
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
});

// ── Criterion 5: selection does not open the bar (only pick-parent phase does) ──

test('selecting a card marks it selected without opening the selection bar', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click();
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
});

test('ctrl-clicking two cards selects both', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click({ modifiers: ['Control'] });
  await page.locator('.card[data-uuid="img-b"]').click({ modifiers: ['Control'] });
  await expect(page.locator('.card.card-selected')).toHaveCount(2);
});

test('ctrl-clicking the last selected card leaves nothing selected', async ({ page }) => {
  await setupFlatView(page);
  const card = page.locator('.card[data-uuid="img-a"]');
  await card.click({ modifiers: ['Control'] });
  await expect(card).toHaveClass(/card-selected/);
  await card.click({ modifiers: ['Control'] });
  await expect(page.locator('.card.card-selected')).toHaveCount(0);
});

// ── Criterion 3: double-click opens lightbox without selecting ───────────────

test('double-clicking a card opens the lightbox without adding it to the selection', async ({ page }) => {
  await setupFlatView(page);
  const card = page.locator('.card[data-uuid="img-a"]');
  await card.dblclick();
  await waitForLightboxOpen(page, 'img-a');
  await expect(card).not.toHaveClass(/card-selected/);
  await expect(page.locator('#selection-bar')).not.toHaveClass(/open/);
});

// ── Criterion 6: view mode switch clears selection ───────────────────────────

test('switching to filmstrip view clears selection', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click();
  await expect(page.locator('.card.card-selected')).toHaveCount(1);

  await page.locator('#filmstrip-btn').click();
  await expect(page.locator('.card.card-selected')).toHaveCount(0);
});

test('switching to cluster view clears selection', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click();
  await expect(page.locator('.card.card-selected')).toHaveCount(1);

  await page.locator('#cluster-btn').click();
  await expect(page.locator('.card.card-selected')).toHaveCount(0, { timeout: 8000 });
});

// ── Criterion 2: cluster view selection ─────────────────────────────────────

test('single-clicking a card in cluster view selects it', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('#cluster-btn').click();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card[data-uuid]') !== null,
    { timeout: 8000 }
  );
  const card = page.locator('.card[data-uuid="img-a"]');
  await card.click();
  await expect(card).toHaveClass(/card-selected/);
});

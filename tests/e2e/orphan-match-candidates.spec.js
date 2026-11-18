const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const ORPHAN = {
  uuid: 'orphan-1', filename: 'folder-a/orphan.png', root_name: 'folder-a',
  root_uuid: 'orphan-1', created_at: '2024-01-02T00:00:00', parent_uuid: null,
  generation: 0, orphan: true,
};
const NON_ORPHAN = {
  uuid: 'chain-1', filename: 'folder-b/chain.png', root_name: 'folder-b',
  root_uuid: 'chain-1', created_at: '2024-01-03T00:00:00', parent_uuid: null,
  generation: 0, orphan: false,
};

const MATCH_SSE = `data: {"status":"done","matches":{"orphan-1":[{"uuid":"candidate-1","score":0.87}]}}\n\n`;

async function setupOrphanMode(page, { matchSse = MATCH_SSE } = {}) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [ORPHAN, NON_ORPHAN] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/orphan-matches**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: matchSse,
  }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/**', r => r.fulfill({ json: {} }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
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
  await page.locator('#diagnostics-dropdown-btn').click();
  await page.locator('#orphan-btn').click();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card') !== null,
    { timeout: 5000 }
  );
}

test('entering Orphan Mode renders the best candidate thumbnail on the orphan card', async ({ page }) => {
  await setupOrphanMode(page);
  const card = page.locator('.card[data-uuid="orphan-1"]');
  await expect(card.locator('[data-im-match-uuid="candidate-1"]')).toHaveCount(1);
});

test('an orphan with no qualifying candidate renders unchanged', async ({ page }) => {
  await setupOrphanMode(page, { matchSse: 'data: {"status":"done","matches":{}}\n\n' });
  const card = page.locator('.card[data-uuid="orphan-1"]');
  await expect(card.locator('.orphan-match-strip')).toHaveCount(0);
});

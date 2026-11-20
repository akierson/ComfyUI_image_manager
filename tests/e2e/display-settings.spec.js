const { test, expect } = require('@playwright/test');

const IMAGE = {
  uuid: 'img-1', filename: 'test/img1.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: false,
};
const IMAGE_CHILD = {
  uuid: 'img-2', filename: 'test/img2.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T01:00:00', parent_uuid: 'img-1', generation: 1, orphan: false,
};

async function setup(page, images = [IMAGE, IMAGE_CHILD]) {
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: images }));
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

// ── Criterion 1: Display section exists in settings drawer ────────────────────

test('settings drawer has a Display section below Clustering', async ({ page }) => {
  await setup(page);
  await page.click('#settings-btn');
  await expect(page.locator('#settings-drawer')).toHaveClass(/open/);

  const sections = page.locator('.settings-section-title');
  const titles = await sections.allTextContents();
  expect(titles).toContain('Display');

  // Display section must come after Clustering
  const clusterIdx = titles.indexOf('Clustering');
  const displayIdx = titles.indexOf('Display');
  expect(displayIdx).toBeGreaterThan(clusterIdx);
});

// ── Criterion 2+3: Hide gen badges toggle ─────────────────────────────────────

test('Hide gen badges: toggling on hides badges immediately', async ({ page }) => {
  await setup(page);

  // Badge visible by default
  await expect(page.locator(`.card[data-uuid="${IMAGE.uuid}"] .gen-badge`)).toBeVisible();

  await page.click('#settings-btn');
  await page.check('#settings-hide-gen-badges');

  await expect(page.locator(`.card[data-uuid="${IMAGE.uuid}"] .gen-badge`)).toBeHidden();
});

test('Hide gen badges: toggling off restores badges', async ({ page }) => {
  await setup(page);

  await page.click('#settings-btn');
  await page.check('#settings-hide-gen-badges');
  await expect(page.locator(`.card[data-uuid="${IMAGE.uuid}"] .gen-badge`)).toBeHidden();

  await page.uncheck('#settings-hide-gen-badges');
  await expect(page.locator(`.card[data-uuid="${IMAGE.uuid}"] .gen-badge`)).toBeVisible();
});

// ── Criterion 4+5: Hide chain coloring toggle ─────────────────────────────────

test('Hide chain coloring: toggling on gives all cards a neutral border', async ({ page }) => {
  await setup(page);

  // Non-orphan card has a colored border before toggle
  const card = page.locator(`.card[data-uuid="${IMAGE.uuid}"]`);
  const before = await card.evaluate(el => el.style.border);
  expect(before).toMatch(/3px solid/);

  await page.click('#settings-btn');
  await page.check('#settings-hide-chain-color');

  // After toggle: inline border is overridden by CSS with !important; computed border-color should be #444
  const borderColor = await card.evaluate(el => getComputedStyle(el).borderColor);
  // rgb(68,68,68) is #404040
  expect(borderColor).toBe('rgb(64, 64, 64)');
});

test('Hide chain coloring: toggling off restores chain-colored borders', async ({ page }) => {
  await setup(page);

  const card = page.locator(`.card[data-uuid="${IMAGE.uuid}"]`);
  const original = await card.evaluate(el => el.style.border);

  await page.click('#settings-btn');
  await page.check('#settings-hide-chain-color');
  await page.uncheck('#settings-hide-chain-color');

  const restored = await card.evaluate(el => el.style.border);
  expect(restored).toBe(original);
});

// ── Criterion 6+7: Light theme toggle ────────────────────────────────────────

test('Light theme: toggling on applies light background to body', async ({ page }) => {
  await setup(page);

  const bgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bgBefore).not.toBe('rgb(245, 245, 245)'); // not light yet

  await page.click('#settings-btn');
  await page.check('#settings-light-theme');

  const bgAfter = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bgAfter).toBe('rgb(245, 245, 245)'); // #f5f5f5
});

test('Light theme: toggling off restores dark background', async ({ page }) => {
  await setup(page);

  const bgOriginal = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  await page.click('#settings-btn');
  await page.check('#settings-light-theme');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  expect(await page.evaluate(() => localStorage.getItem('imageManager.lightTheme'))).toBe('true');
  await page.uncheck('#settings-light-theme');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('imageManager.lightTheme'))).toBe('false');

  const bgRestored = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bgRestored).toBe(bgOriginal);
});

// ── Criterion 8: Settings persist across page reloads ────────────────────────

test('all three display settings persist across page reload', async ({ page }) => {
  await setup(page);

  await page.click('#settings-btn');
  await page.check('#settings-hide-gen-badges');
  await page.check('#settings-hide-chain-color');
  await page.check('#settings-light-theme');

  // Reload — route mocks must be re-registered
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [IMAGE, IMAGE_CHILD] }));
  await page.reload();
  await page.waitForFunction(
    () => document.getElementById('content')?.querySelector('.card') !== null,
    { timeout: 5000 }
  );

  await expect(page.locator(`.card[data-uuid="${IMAGE.uuid}"] .gen-badge`)).toBeHidden();
  expect(await page.locator(`.card[data-uuid="${IMAGE.uuid}"]`).evaluate(el => getComputedStyle(el).borderColor)).toBe('rgb(224, 224, 224)');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(245, 245, 245)');
});

// ── Criterion 9: No flash — body classes applied before first render ──────────

test('page load applies body classes from localStorage before first render', async ({ page }) => {
  // Pre-seed localStorage via route interception before navigate
  await page.route('**/image-manager/api/all-images**', route => route.fulfill({ json: [IMAGE, IMAGE_CHILD] }));
  await page.route('**/image-manager/api/chains**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', route => route.fulfill({ json: [] }));
  await page.route('**/image-manager/api/clusters**', route => route.fulfill({ status: 200, json: { groups: [] } }));
  await page.route('**/image-manager/api/image/**', route => route.fulfill({ status: 204, body: '' }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));

  // Seed settings into localStorage BEFORE navigating (via storage init script)
  await page.addInitScript(() => {
    localStorage.setItem('imageManager.hideGenBadges', 'true');
    localStorage.setItem('imageManager.hideChainColor', 'true');
    localStorage.setItem('imageManager.lightTheme', 'true');
  });

  await page.goto('/web/index.html');

  // Body classes must be present before DOMContentLoaded completes
  const classes = await page.evaluate(() => document.body.className);
  expect(classes).toContain('hide-gen-badges');
  expect(classes).toContain('hide-chain-color');
  // Theme is set on <html> by an early <head> script
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
});

test('data-theme is dark by default and light at DOMContentLoaded when stored', async ({ page }) => {
  await page.route('**/image-manager/api/**', route => route.fulfill({ json: [] }));
  await page.route('**/favicon.svg', route => route.fulfill({ status: 204, body: '' }));
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.__themeAtDCL = document.documentElement.dataset.theme;
    });
  });
  await page.goto('/web/index.html');
  expect(await page.evaluate(() => window.__themeAtDCL)).toBe('dark');

  await page.evaluate(() => localStorage.setItem('imageManager.lightTheme', 'true'));
  await page.reload();
  expect(await page.evaluate(() => window.__themeAtDCL)).toBe('light');
});

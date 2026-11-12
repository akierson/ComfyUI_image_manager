const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ROOT = {
  uuid: 'img-1', filename: 'folder-a/img.png', root_name: 'folder-a',
  root_uuid: 'img-1', created_at: '2024-01-02T00:00:00', parent_uuid: null,
  generation: 0,
};

async function setupPage(page, { tags = [], allTags = [] } = {}) {
  await page.route('**/image-manager/js/tiff-pool.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'tiff-pool.js'), 'utf8'),
  }));
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [ROOT] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/merge-notices**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/img-1', r => r.fulfill({ json: { tags } }));
  await page.route('**/image-manager/api/tags', r => r.fulfill({
    json: allTags.map(t => ({ tag: t, count: 1 })),
  }));
  await page.route('**/image-manager/api/search**', r => r.fulfill({ json: [] }));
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

test('clicking a tag chip label in the lightbox runs a #tag search and closes the lightbox', async ({ page }) => {
  await setupPage(page, { tags: ['cat'], allTags: ['cat'] });
  await page.locator('.card[data-uuid="img-1"]').dblclick();
  await expect(page.locator('#lightbox')).toHaveClass(/open/);

  await page.locator('.lb-tag-label', { hasText: 'cat' }).click();

  await expect(page.locator('#lightbox')).not.toHaveClass(/open/);
  await expect(page.locator('#search-input')).toHaveValue('#cat');
});

test('typing inside a #token shows an autocomplete dropdown of matching tags', async ({ page }) => {
  await setupPage(page, { allTags: ['cat', 'caterpillar', 'dog'] });

  const input = page.locator('#search-input');
  await input.click();
  await input.type('#ca');

  const dropdown = page.locator('#tag-suggest-dropdown');
  await expect(dropdown).toHaveClass(/open/);
  const items = dropdown.locator('.tag-suggest-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('cat');
  await expect(items.nth(1)).toContainText('caterpillar');
});

test('arrow keys and Enter select a suggestion and close the dropdown', async ({ page }) => {
  await setupPage(page, { allTags: ['cat', 'caterpillar'] });

  const input = page.locator('#search-input');
  await input.click();
  await input.type('#ca');
  await expect(page.locator('#tag-suggest-dropdown')).toHaveClass(/open/);

  await input.press('ArrowDown');
  await input.press('ArrowDown');
  await input.press('Enter');

  await expect(input).toHaveValue('#caterpillar ');
  await expect(page.locator('#tag-suggest-dropdown')).not.toHaveClass(/open/);
});

test('Escape closes the dropdown without changing the input', async ({ page }) => {
  await setupPage(page, { allTags: ['cat'] });

  const input = page.locator('#search-input');
  await input.click();
  await input.type('#ca');
  await expect(page.locator('#tag-suggest-dropdown')).toHaveClass(/open/);

  await input.press('Escape');

  await expect(page.locator('#tag-suggest-dropdown')).not.toHaveClass(/open/);
  await expect(input).toHaveValue('#ca');
});

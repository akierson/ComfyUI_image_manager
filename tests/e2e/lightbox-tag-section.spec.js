const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ROOT = {
  uuid: 'img-1', filename: 'folder-a/img.png', root_name: 'folder-a',
  root_uuid: 'img-1', created_at: '2024-01-02T00:00:00', parent_uuid: null,
  generation: 0,
};

async function setupLightbox(page, { tags = [] } = {}) {
  await page.route('**/image-manager/js/tiff-pool.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'js', 'tiff-pool.js'), 'utf8'),
  }));
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [ROOT] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/image/**', r => r.fulfill({ status: 204, body: '' }));
  await page.route('**/image-manager/api/metadata/img-1', r => r.fulfill({ json: { tags } }));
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
  await page.locator('.card[data-uuid="img-1"]').dblclick();
  await expect(page.locator('#lightbox')).toHaveClass(/open/);
}

test('lightbox shows existing tag chips for the image', async ({ page }) => {
  await setupLightbox(page, { tags: ['cat', 'outdoor'] });
  const chips = page.locator('.lb-tag-chip');
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(0)).toContainText('cat');
  await expect(chips.nth(1)).toContainText('outdoor');
});

test('adding a tag via the input renders a new chip immediately', async ({ page }) => {
  await setupLightbox(page, { tags: ['cat'] });
  await page.route('**/image-manager/api/tags/img-1', r => {
    if (r.request().method() === 'PUT') {
      return r.fulfill({ json: { tags: ['cat', 'outdoor'] } });
    }
    return r.continue();
  });
  await page.locator('#lb-tag-input').fill('outdoor');
  await page.locator('#lb-tag-add-btn').click();
  const chips = page.locator('.lb-tag-chip');
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(1)).toContainText('outdoor');
});

test('removing a tag chip via the × button removes it immediately', async ({ page }) => {
  await setupLightbox(page, { tags: ['cat', 'outdoor'] });
  await page.route('**/image-manager/api/tags/img-1/cat', r => {
    if (r.request().method() === 'DELETE') {
      return r.fulfill({ json: { tags: ['outdoor'] } });
    }
    return r.continue();
  });
  await page.locator('.lb-tag-chip', { hasText: 'cat' }).locator('.lb-tag-remove').click();
  const chips = page.locator('.lb-tag-chip');
  await expect(chips).toHaveCount(1);
  await expect(chips.nth(0)).toContainText('outdoor');
});

const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

async function setupSidebar(page, folders) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/folders', r => r.fulfill({ json: folders }));
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
  }));
  await page.route('**/image-manager/api/leaf-strips**', r => r.fulfill({ json: [] }));
  await page.route('**/favicon.svg', r => r.fulfill({ status: 204, body: '' }));

  await page.goto('/web/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('.sidebar-root-name[data-root-name="folder_a"]')).toBeVisible();
}

test('renaming a folder to a colliding name shows a merge confirmation dialog with both counts', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'folder_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'folder_b', count: 5, latest_tip_at: '2024-01-02' },
  ]);
  await page.route('**/image-manager/api/folders/folder_a', r => {
    if (r.request().method() === 'PATCH') {
      return r.fulfill({ status: 409, body: "folder 'folder_b' already exists" });
    }
    return r.continue();
  });

  await page.locator(".sidebar-root-name[data-root-name=\"folder_a\"]").hover();
  await page.locator('.sidebar-root-name[data-root-name="folder_a"] button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('folder_b');
  await input.press('Enter');

  await expect(page.locator('#merge-folder-dialog')).toHaveClass(/open/);
  await expect(page.locator('#merge-folder-msg')).toContainText('3');
  await expect(page.locator('#merge-folder-msg')).toContainText('5');
});

test('accepting the merge dialog re-issues the PATCH with merge=true and updates the sidebar', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'folder_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'folder_b', count: 5, latest_tip_at: '2024-01-02' },
  ]);
  let mergeCalled = false;
  await page.route('**/image-manager/api/folders/folder_a*', r => {
    if (r.request().method() === 'PATCH') {
      const url = new URL(r.request().url());
      if (url.searchParams.get('merge') === 'true') {
        mergeCalled = true;
        return r.fulfill({ json: { renamed: 3, old_name: 'folder_a', new_name: 'folder_b' } });
      }
      return r.fulfill({ status: 409, body: "folder 'folder_b' already exists" });
    }
    return r.continue();
  });
  await page.route('**/image-manager/api/folders', r => r.fulfill({
    json: mergeCalled
      ? [{ root_name: 'folder_b', count: 8, latest_tip_at: '2024-01-02' }]
      : [
          { root_name: 'folder_a', count: 3, latest_tip_at: '2024-01-01' },
          { root_name: 'folder_b', count: 5, latest_tip_at: '2024-01-02' },
        ],
  }));

  await page.locator(".sidebar-root-name[data-root-name=\"folder_a\"]").hover();
  await page.locator('.sidebar-root-name[data-root-name="folder_a"] button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('folder_b');
  await input.press('Enter');
  await expect(page.locator('#merge-folder-dialog')).toHaveClass(/open/);

  await page.locator('#merge-folder-dialog button:has-text("Merge")').click();

  await expect(page.locator('#merge-folder-dialog')).not.toHaveClass(/open/);
  await expect(page.locator('.sidebar-root-name[data-root-name="folder_a"]')).toHaveCount(0);
  await expect(page.locator('.sidebar-root-name[data-root-name="folder_b"] .sidebar-count')).toHaveText('8');
});

test('declining the merge dialog leaves both folders untouched', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'folder_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'folder_b', count: 5, latest_tip_at: '2024-01-02' },
  ]);
  let patchCalled = false;
  await page.route('**/image-manager/api/folders/folder_a*', r => {
    if (r.request().method() === 'PATCH') {
      const url = new URL(r.request().url());
      if (url.searchParams.get('merge') === 'true') {
        patchCalled = true;
      }
      return r.fulfill({ status: 409, body: "folder 'folder_b' already exists" });
    }
    return r.continue();
  });

  await page.locator(".sidebar-root-name[data-root-name=\"folder_a\"]").hover();
  await page.locator('.sidebar-root-name[data-root-name="folder_a"] button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('folder_b');
  await input.press('Enter');
  await expect(page.locator('#merge-folder-dialog')).toHaveClass(/open/);

  await page.locator('#merge-folder-dialog button:has-text("Cancel")').click();

  await expect(page.locator('#merge-folder-dialog')).not.toHaveClass(/open/);
  expect(patchCalled).toBe(false);
  await expect(page.locator('.sidebar-root-name[data-root-name="folder_a"]')).toBeVisible();
  await expect(page.locator('.sidebar-root-name[data-root-name="folder_b"]')).toBeVisible();
});

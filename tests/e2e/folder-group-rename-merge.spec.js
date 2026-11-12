const { test, expect } = require('@playwright/test');

async function setupSidebar(page, folders) {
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
  await expect(page.locator('.sidebar-group[data-path="portraits"]')).toBeVisible();
}

test('group rename with zero collisions renames all leaves with no dialog', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'portraits/session_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'portraits/session_b', count: 5, latest_tip_at: '2024-01-02' },
  ]);
  const patched = [];
  await page.route('**/image-manager/api/folders/portraits*', r => {
    if (r.request().method() === 'PATCH') {
      patched.push(r.request().url());
      return r.fulfill({ json: { renamed: 1 } });
    }
    return r.continue();
  });
  await page.route('**/image-manager/api/folders', r => r.fulfill({
    json: [
      { root_name: 'characters/session_a', count: 3, latest_tip_at: '2024-01-01' },
      { root_name: 'characters/session_b', count: 5, latest_tip_at: '2024-01-02' },
    ],
  }));

  const groupRow = page.locator('.sidebar-group[data-path="portraits"]');
  await groupRow.hover();
  await groupRow.locator('button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('characters');
  await input.press('Enter');

  await expect(page.locator('.sidebar-group[data-path="characters"]')).toBeVisible();
  await expect(page.locator('#group-merge-dialog')).not.toHaveClass(/open/);
  expect(patched.length).toBe(2);
});

test('group rename with one colliding leaf shows a dialog listing the collision before any PATCH', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'portraits/session_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'portraits/session_b', count: 5, latest_tip_at: '2024-01-02' },
    { root_name: 'characters/session_a', count: 10, latest_tip_at: '2024-01-03' },
  ]);
  let patchCalled = false;
  await page.route('**/image-manager/api/folders/portraits*', r => {
    if (r.request().method() === 'PATCH') { patchCalled = true; }
    return r.continue();
  });

  const groupRow = page.locator('.sidebar-group[data-path="portraits"]');
  await groupRow.hover();
  await groupRow.locator('button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('characters');
  await input.press('Enter');

  await expect(page.locator('#group-merge-dialog')).toHaveClass(/open/);
  await expect(page.locator('#group-merge-list')).toContainText('characters/session_a');
  await expect(page.locator('#group-merge-list')).toContainText('10');
  await expect(page.locator('#group-merge-list')).toContainText('portraits/session_a');
  await expect(page.locator('#group-merge-list')).toContainText('3');
  expect(patchCalled).toBe(false);
});

test('accepting the group merge dialog merges only the colliding leaf and plain-renames the rest', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'portraits/session_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'portraits/session_b', count: 5, latest_tip_at: '2024-01-02' },
    { root_name: 'characters/session_a', count: 10, latest_tip_at: '2024-01-03' },
  ]);
  const patches = [];
  await page.route('**/image-manager/api/folders/portraits*', r => {
    if (r.request().method() === 'PATCH') {
      patches.push(r.request().url());
      return r.fulfill({ json: { renamed: 1 } });
    }
    return r.continue();
  });
  await page.route('**/image-manager/api/folders', r => r.fulfill({
    json: [
      { root_name: 'characters/session_a', count: 13, latest_tip_at: '2024-01-03' },
      { root_name: 'characters/session_b', count: 5, latest_tip_at: '2024-01-02' },
    ],
  }));

  const groupRow = page.locator('.sidebar-group[data-path="portraits"]');
  await groupRow.hover();
  await groupRow.locator('button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('characters');
  await input.press('Enter');
  await expect(page.locator('#group-merge-dialog')).toHaveClass(/open/);

  await page.locator('#group-merge-dialog button:has-text("Merge")').click();

  await expect(page.locator('#group-merge-dialog')).not.toHaveClass(/open/);
  await expect(page.locator('.sidebar-root-name[data-root-name="characters/session_a"] .sidebar-count')).toHaveText('13');
  const collidingPatch = patches.find(u => u.includes('portraits%2Fsession_a'));
  const plainPatch = patches.find(u => u.includes('portraits%2Fsession_b'));
  expect(collidingPatch).toContain('merge=true');
  expect(plainPatch).not.toContain('merge=true');
});

test('declining the group merge dialog issues no PATCH calls', async ({ page }) => {
  await setupSidebar(page, [
    { root_name: 'portraits/session_a', count: 3, latest_tip_at: '2024-01-01' },
    { root_name: 'portraits/session_b', count: 5, latest_tip_at: '2024-01-02' },
    { root_name: 'characters/session_a', count: 10, latest_tip_at: '2024-01-03' },
  ]);
  let patchCalled = false;
  await page.route('**/image-manager/api/folders/portraits*', r => {
    if (r.request().method() === 'PATCH') { patchCalled = true; }
    return r.continue();
  });

  const groupRow = page.locator('.sidebar-group[data-path="portraits"]');
  await groupRow.hover();
  await groupRow.locator('button[title="Rename"]').click();
  const input = page.locator('.sidebar-rename-input');
  await input.fill('characters');
  await input.press('Enter');
  await expect(page.locator('#group-merge-dialog')).toHaveClass(/open/);

  await page.locator('#group-merge-dialog button:has-text("Cancel")').click();

  await expect(page.locator('#group-merge-dialog')).not.toHaveClass(/open/);
  expect(patchCalled).toBe(false);
  await expect(page.locator('.sidebar-group[data-path="portraits"]')).toBeVisible();
});

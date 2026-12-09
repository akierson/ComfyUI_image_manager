const { test, expect } = require('@playwright/test');
const { mockStaticAndAuxRoutes } = require('./fixtures/page-mocks');

const IMG_A = {
  uuid: 'img-a', filename: 'folder-a/img_a.png', root_name: 'folder-a',
  root_uuid: 'root-a', created_at: '2024-01-01T00:00:00', parent_uuid: null,
};
const IMG_B = {
  uuid: 'img-b', filename: 'folder-b/img_b.png', root_name: 'folder-b',
  root_uuid: 'root-b', created_at: '2024-01-02T00:00:00', parent_uuid: null,
};

async function setupFlatView(page) {
  await mockStaticAndAuxRoutes(page);
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMG_A, IMG_B] }));
  await page.route('**/image-manager/api/chains**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/folders**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/cluster**', r => r.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: `data: {"status":"done","clusters":{}}\n\n`,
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
}

async function openContextMenu(page, uuid) {
  const box = await page.locator(`.card[data-uuid="${uuid}"]`).boundingBox();
  // Dispatch contextmenu event directly — Playwright headless right-click doesn't reliably fire it
  await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(page.locator('#context-menu')).toBeVisible();
}

// ── Criterion 1: context menu Delete shows confirmation dialog ────────────────

test('right-clicking a card and clicking Delete shows a confirmation dialog', async ({ page }) => {
  await setupFlatView(page);
  const card = page.locator('.card[data-uuid="img-a"]');
  const box = await card.boundingBox();
  // Dispatch contextmenu event directly — Playwright headless right-click doesn't reliably fire it
  await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(page.locator('#context-menu')).toBeVisible();

  await page.locator('#context-menu .ctx-item-danger').click();
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await expect(page.locator('#confirm-dialog-body')).toContainText('Delete 1 image?');
  await expect(page.locator('#confirm-dialog-cancel')).toBeFocused();
});

// ── Criterion 2: selected card context menu Delete shows confirmation dialog ───────────────

test('clicking Delete in the context menu of a selected card shows a confirmation dialog', async ({ page }) => {
  await setupFlatView(page);
  await page.locator('.card[data-uuid="img-a"]').click();
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  await openContextMenu(page, 'img-a');

  await page.locator('#context-menu .ctx-item-danger').click();
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await expect(page.locator('#confirm-dialog-body')).toContainText('Delete 1 image?');
});

// ── Criterion 3: confirming delete clears selection and shows toast ───────────

test('confirming delete clears selection and shows a toast with the count', async ({ page }) => {
  await setupFlatView(page);
  await page.route('**/image-manager/api/delete-images', r => r.fulfill({ json: { deleted: 1 } }));

  // Opening the context menu on an unselected card selects it
  await openContextMenu(page, 'img-a');
  await page.locator('#context-menu .ctx-item-danger').click();
  await page.locator('#confirm-dialog-ok').click();

  await expect(page.locator('.card[data-uuid="img-a"]')).not.toHaveClass(/card-selected/);
  await expect(page.locator('#toast')).toContainText('Deleted 1 image');
});

// ── Criterion 4: cancelling confirmation leaves selection intact ──────────────

test('cancelling the confirmation dialog leaves selection intact and makes no API call', async ({ page }) => {
  await setupFlatView(page);
  let deleteCalled = false;
  await page.route('**/image-manager/api/delete-images', r => { deleteCalled = true; r.fulfill({ json: { deleted: 0 } }); });

  // Opening the context menu on an unselected card selects it
  await openContextMenu(page, 'img-a');
  await page.locator('#context-menu .ctx-item-danger').click();
  await page.locator('#confirm-dialog-cancel').click();
  await expect(page.locator('#confirm-dialog')).toBeHidden();

  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  expect(deleteCalled).toBe(false);
});

// ── Escape cancels without clearing the selection ─────────────────────────────

test('Escape closes the confirmation dialog, keeps the selection and makes no API call', async ({ page }) => {
  await setupFlatView(page);
  let deleteCalled = false;
  await page.route('**/image-manager/api/delete-images', r => { deleteCalled = true; r.fulfill({ json: { deleted: 0 } }); });

  await openContextMenu(page, 'img-a');
  await page.locator('#context-menu .ctx-item-danger').click();
  await expect(page.locator('#confirm-dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.locator('#confirm-dialog')).toBeHidden();
  await expect(page.locator('.card[data-uuid="img-a"]')).toHaveClass(/card-selected/);
  expect(deleteCalled).toBe(false);
});

// ── Criterion 5: no dialog when nothing selected ──────────────────────────────

test('clicking _deleteSelected with nothing selected does nothing', async ({ page }) => {
  await setupFlatView(page);
  let dialogFired = false;
  page.on('dialog', () => { dialogFired = true; });

  // Directly invoke _deleteSelected with no selection
  await page.evaluate(() => window._deleteSelected && window._deleteSelected());
  // Small wait to confirm no dialog appeared
  await page.waitForTimeout(300);
  expect(dialogFired).toBe(false);
  await expect(page.locator('#confirm-dialog')).toBeHidden();
});

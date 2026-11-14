const { test, expect } = require('@playwright/test');

const IMAGE = {
  uuid: 'img-1', filename: 'test/img1.png', root_name: 'portrait', root_uuid: 'root-abc',
  created_at: '2024-01-01T00:00:00', parent_uuid: null, generation: 0, orphan: false,
};

async function setup(page) {
  await page.route('**/image-manager/api/all-images**', r => r.fulfill({ json: [IMAGE] }));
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
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('#flat-btn', { timeout: 5000 });
}

// ── Criterion: light theme toolbar buttons are light ─────────────────────────

test('light theme: toolbar buttons have light background', async ({ page }) => {
  await setup(page);

  // Enable light theme
  await page.evaluate(() => {
    document.body.classList.add('light-theme');
  });

  // Use #actions-dropdown-btn — a real .toolbar-btn with no active-state override
  const bg = await page.evaluate(() => {
    const btn = document.getElementById('actions-dropdown-btn');
    return window.getComputedStyle(btn).backgroundColor;
  });

  // In light theme, --im-btn-bg = #ddd = rgb(221, 221, 221)
  // Definitely should NOT be dark #444 = rgb(68, 68, 68)
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeGreaterThan(150);
  expect(g).toBeGreaterThan(150);
  expect(b).toBeGreaterThan(150);
});

// ── Criterion: light theme search input and sort dropdown are light ───────────

test('light theme: search input appears light', async ({ page }) => {
  await setup(page);

  await page.evaluate(() => {
    document.body.classList.add('light-theme');
  });

  const bg = await page.evaluate(() => {
    const input = document.getElementById('search-input');
    return window.getComputedStyle(input).backgroundColor;
  });

  // In light theme, --im-bg-input = #ffffff = rgb(255, 255, 255)
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeGreaterThan(150);
  expect(g).toBeGreaterThan(150);
  expect(b).toBeGreaterThan(150);
});

test('light theme: sort dropdown appears light when visible', async ({ page }) => {
  await setup(page);

  await page.evaluate(() => {
    document.body.classList.add('light-theme');
    // Make sort-select visible so styles apply and are readable
    const sel = document.getElementById('sort-select');
    sel.style.display = 'inline-block';
  });

  const bg = await page.evaluate(() => {
    const sel = document.getElementById('sort-select');
    return window.getComputedStyle(sel).backgroundColor;
  });

  // In light theme, --im-bg-input = #ffffff = rgb(255, 255, 255)
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeGreaterThan(150);
  expect(g).toBeGreaterThan(150);
  expect(b).toBeGreaterThan(150);
});

// ── Criterion: dark theme (default) toolbar buttons remain dark ───────────────

test('dark theme: toolbar buttons have dark background', async ({ page }) => {
  await setup(page);

  // No light-theme class — default dark theme; use #actions-dropdown-btn (a real .toolbar-btn)
  const bg = await page.evaluate(() => {
    const btn = document.getElementById('actions-dropdown-btn');
    return window.getComputedStyle(btn).backgroundColor;
  });

  // In dark theme, --im-btn-bg = #444 = rgb(68, 68, 68)
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeLessThan(100);
  expect(g).toBeLessThan(100);
  expect(b).toBeLessThan(100);
});

test('dark theme: search input has dark background', async ({ page }) => {
  await setup(page);

  const bg = await page.evaluate(() => {
    const input = document.getElementById('search-input');
    return window.getComputedStyle(input).backgroundColor;
  });

  // In dark theme, --im-bg-input = #2a2a2a = rgb(42, 42, 42)
  const [r, g, b] = bg.match(/\d+/g).map(Number);
  expect(r).toBeLessThan(100);
  expect(g).toBeLessThan(100);
  expect(b).toBeLessThan(100);
});

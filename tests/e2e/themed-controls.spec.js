const { test, expect } = require('@playwright/test');
const { openSettingsDrawer } = require('./helpers/settings-drawer');

test('selects and text inputs are 28px high', async ({ page }) => {
  await openSettingsDrawer(page);
  // The sort select is hidden until a view that sorts is active.
  await page.locator('#sort-select').evaluate(el => { el.style.display = ''; });

  for (const id of ['#settings-theme-preset', '#sort-select', '#search-input',
    '#import-drawer-path', '#move-folder-input', '#fork-folder-input']) {
    const height = await page.locator(id).evaluate(el => getComputedStyle(el).height);
    expect(height, id).toBe('28px');
  }
});

test('a new input with the im-control class is 28px high', async ({ page }) => {
  await openSettingsDrawer(page);
  const height = await page.evaluate(() => {
    const input = document.createElement('input');
    input.className = 'im-control';
    document.body.append(input);
    return getComputedStyle(input).height;
  });
  expect(height).toBe('28px');
});

// RGB of one pixel of a PNG, decoded by the browser.
function pixelAt(page, png, fx, fy) {
  return page.evaluate(async ({ data, fx, fy }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(Math.floor(img.width * fx), Math.floor(img.height * fy), 1, 1).data].slice(0, 3);
  }, { data: png.toString('base64'), fx, fy });
}

// RGB the browser paints for a token in the current theme.
function tokenRgb(page, token) {
  return page.evaluate(token => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, token);
}

for (const theme of ['dark', 'light']) {
  test(`${theme}: unfilled slider track is painted in the neutral border token`, async ({ page }, testInfo) => {
    await openSettingsDrawer(page, { theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await testInfo.attach(`settings-drawer-${theme}`, {
      body: await page.locator('#settings-drawer').screenshot(), contentType: 'image/png',
    });
    const expected = await tokenRgb(page, '--im-border');
    for (const id of ['#settings-k-scale', '#settings-match-threshold']) {
      // 80% along is right of the thumb at both sliders' default values.
      const actual = await pixelAt(page, await page.locator(id).screenshot(), 0.8, 0.5);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(actual[i] - expected[i]), `${id} ${actual} vs ${expected}`).toBeLessThanOrEqual(2);
      }
    }
  });
}

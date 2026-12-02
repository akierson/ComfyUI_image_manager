const { test, expect } = require('@playwright/test');
const { execFileSync } = require('child_process');
const path = require('path');

test.beforeAll(() => {
  execFileSync('npx', ['vite', 'build', '-c', 'vite.harness.config.ts'], {
    cwd: path.join(__dirname, '../../frontend'),
    stdio: 'inherit',
  });
});

function parse(c) {
  const m = c.match(/rgba?\(([^)]+)\)/);
  const [r, g, b, a = 1] = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  return { r, g, b, a };
}
function lum({ r, g, b }) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const theme of ['dark', 'light']) {
  test(`dialog and menu are legible in ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('imageManager.lightTheme', String(t === 'light')), theme);
    await page.goto('/dist/harness/harness.html');
    await page.waitForSelector('.p-dialog');
    await page.waitForSelector('.im-ctx');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    const dialog = await page.evaluate(() => {
      const d = getComputedStyle(document.querySelector('.p-dialog'));
      const t = getComputedStyle(document.querySelector('.p-dialog-title'));
      return { width: d.width, radius: d.borderTopLeftRadius, bg: d.backgroundColor, fg: d.color, title: t.fontSize, weight: t.fontWeight, titleFg: t.color };
    });
    expect(dialog.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(dialog.width).toBe('400px');
    expect(dialog.radius).toBe('8px');
    expect(dialog.title).toBe('16px');
    expect(Number(dialog.weight)).toBeGreaterThanOrEqual(600);
    expect(contrast(parse(dialog.fg), parse(dialog.bg))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(parse(dialog.titleFg), parse(dialog.bg))).toBeGreaterThanOrEqual(4.5);

    const menu = await page.evaluate(() => {
      const m = getComputedStyle(document.querySelector('.im-ctx'));
      const i = getComputedStyle(document.querySelector('.im-ctx-item:not(.im-ctx-danger):not(.im-ctx-disabled)'));
      const x = getComputedStyle(document.querySelector('.im-ctx-danger'));
      return { bg: m.backgroundColor, fg: i.color, danger: x.color };
    });
    expect(contrast(parse(menu.fg), parse(menu.bg))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(parse(menu.danger), parse(menu.bg))).toBeGreaterThanOrEqual(3);

    await page.screenshot({ path: `test-results/primevue-dialog-menu-${theme}.png` });
  });
}

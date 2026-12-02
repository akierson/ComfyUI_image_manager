// Settings drawer row consistency (fix-settings-drawer-control-consistency, Phase 1).
// Run: node --test tests/test_settings_drawer_rows.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const drawer = html.slice(html.indexOf('id="settings-drawer"'), html.indexOf('<!-- Import Drawer -->'));

describe('settings drawer rows', () => {
  it('no .settings-row carries an inline style attribute', () => {
    const rows = [...drawer.matchAll(/<div\s+class="settings-row[^"]*"([^>]*)>/g)];
    assert.ok(rows.length >= 6);
    for (const m of rows) assert.doesNotMatch(m[1], /\bstyle=/);
  });

  it('every boolean row uses the settings-row-bool class and no inline label style', () => {
    const boolInputs = [...drawer.matchAll(/<input type="checkbox"/g)].length;
    const boolRows = [...drawer.matchAll(/class="settings-row settings-row-bool"/g)].length;
    assert.equal(boolInputs, 4);
    assert.equal(boolRows, boolInputs);
    assert.doesNotMatch(drawer, /<label[^>]*style=/);
  });

  it('Light theme and Theme preset sit under the same Appearance heading', () => {
    const sections = drawer.split('settings-section-title').slice(1);
    const withLight = sections.filter(s => s.includes('id="settings-light-theme"'));
    assert.equal(withLight.length, 1);
    assert.match(withLight[0], /^">Appearance</);
    assert.ok(withLight[0].includes('id="settings-theme-preset"'));
  });
});

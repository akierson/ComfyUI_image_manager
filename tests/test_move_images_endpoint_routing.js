// Tests which endpoint the Move dialog calls per view.
// Run: node --test tests/test_move_images_endpoint_routing.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

function extract(name) {
  const m = html.match(new RegExp('(?:async )?function ' + name + '\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n    \\}'));
  assert.ok(m, name + ' not found');
  return m[0];
}

// Build the real _moveRequests() against a fake _cardData / _selectedUUIDs.
function build(cardData, selected) {
  const src = extract('_moveRequests');
  return new Function('_cardData', '_selectedUUIDs', src + '; return _moveRequests;')(cardData, new Set(selected));
}

describe('move dialog endpoint routing', () => {
  it('Flat/Cluster/Filmstrip selections post image UUIDs to move-images', () => {
    const cd = {
      a: { chainRoot: 'r', hasParent: true },
      b: { chainRoot: 'r', hasParent: true },
    };
    const reqs = build(cd, ['a', 'b'])('good');
    assert.deepEqual(reqs, [
      { url: '/image-manager/api/move-images', body: { uuids: ['a', 'b'], target_folder: 'good' } },
    ]);
  });

  it('Grid chain cards post chain roots to move-chains', () => {
    const cd = { r1: { chainRoot: 'r1', gridChain: true }, r2: { chainRoot: 'r2', gridChain: true } };
    const reqs = build(cd, ['r1', 'r2'])('good');
    assert.deepEqual(reqs, [
      { url: '/image-manager/api/move-chains', body: { root_uuids: ['r1', 'r2'], target_folder: 'good' } },
    ]);
  });

  it('confirmMove() uses _moveRequests and both endpoints appear in the source', () => {
    const fn = extract('confirmMove');
    assert.match(fn, /_moveRequests\(/);
    assert.match(extract('_moveRequests'), /move-images/);
    assert.match(extract('_moveRequests'), /move-chains/);
  });

  it('the Grid card builder flags gridChain', () => {
    assert.match(html, /chainRoot: img\.uuid, gridChain: true/);
  });
});

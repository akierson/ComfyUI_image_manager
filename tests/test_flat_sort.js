// Tests for _sortImages pure function.
// Run: node --test tests/test_flat_sort.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

// Inline the pure sort function (matches what will be in index.html).
function _sortImages(imgs, sort = 'date-desc', matchScores = {}) {
  const copy = [...imgs];
  switch (sort) {
    case 'date-asc':  copy.sort((a, b) => a.created_at.localeCompare(b.created_at)); break;
    case 'name-asc':  copy.sort((a, b) => a.filename.localeCompare(b.filename)); break;
    case 'name-desc': copy.sort((a, b) => b.filename.localeCompare(a.filename)); break;
    case 'gen-asc':
      copy.sort((a, b) => {
        if (a.orphan !== b.orphan) return a.orphan ? -1 : 1;
        return a.generation - b.generation;
      });
      break;
    case 'gen-desc':
      copy.sort((a, b) => {
        const aKey = a.orphan ? 0.5 : a.generation;
        const bKey = b.orphan ? 0.5 : b.generation;
        return bKey - aKey;
      });
      break;
    case 'best-match':
      copy.sort((a, b) => {
        const aScore = matchScores[a.uuid];
        const bScore = matchScores[b.uuid];
        if (aScore == null && bScore == null) return b.created_at.localeCompare(a.created_at);
        if (aScore == null) return 1;
        if (bScore == null) return -1;
        return bScore - aScore;
      });
      break;
    default:          copy.sort((a, b) => b.created_at.localeCompare(a.created_at)); break;
  }
  return copy;
}

const imgs = [
  { uuid: 'a', filename: 'cat.png',    created_at: '2026-06-01T10:00:00', generation: 0 },
  { uuid: 'b', filename: 'apple.png',  created_at: '2026-06-03T08:00:00', generation: 2 },
  { uuid: 'c', filename: 'zebra.png',  created_at: '2026-06-02T15:00:00', generation: 1 },
];

const imgsWithOrphan = [
  { uuid: 'a', filename: 'cat.png',    created_at: '2026-06-01T10:00:00', generation: 0, orphan: false },
  { uuid: 'b', filename: 'apple.png',  created_at: '2026-06-03T08:00:00', generation: 2, orphan: false },
  { uuid: 'c', filename: 'zebra.png',  created_at: '2026-06-02T15:00:00', generation: 1, orphan: false },
  { uuid: 'd', filename: 'orphan.png', created_at: '2026-06-04T10:00:00', generation: 0, orphan: true },
];

describe('_sortImages', () => {
  it('does not mutate the original array', () => {
    const original = [...imgs];
    _sortImages(imgs, 'name-asc');
    assert.deepEqual(imgs, original);
  });

  it('date-desc: newest first', () => {
    const result = _sortImages(imgs, 'date-desc');
    assert.equal(result[0].uuid, 'b');
    assert.equal(result[1].uuid, 'c');
    assert.equal(result[2].uuid, 'a');
  });

  it('date-asc: oldest first', () => {
    const result = _sortImages(imgs, 'date-asc');
    assert.equal(result[0].uuid, 'a');
    assert.equal(result[1].uuid, 'c');
    assert.equal(result[2].uuid, 'b');
  });

  it('name-asc: alphabetical by filename', () => {
    const result = _sortImages(imgs, 'name-asc');
    assert.deepEqual(result.map(i => i.filename), ['apple.png', 'cat.png', 'zebra.png']);
  });

  it('name-desc: reverse alphabetical', () => {
    const result = _sortImages(imgs, 'name-desc');
    assert.deepEqual(result.map(i => i.filename), ['zebra.png', 'cat.png', 'apple.png']);
  });

  it('gen-asc: generation 0 first', () => {
    const result = _sortImages(imgs, 'gen-asc');
    assert.deepEqual(result.map(i => i.generation), [0, 1, 2]);
  });

  it('gen-desc: deepest generation first', () => {
    const result = _sortImages(imgs, 'gen-desc');
    assert.deepEqual(result.map(i => i.generation), [2, 1, 0]);
  });

  it('defaults to date-desc when sort is unknown', () => {
    const result = _sortImages(imgs, 'bogus');
    assert.equal(result[0].uuid, 'b');
  });

  it('gen-asc: orphans appear before gen-0 chain images', () => {
    const result = _sortImages(imgsWithOrphan, 'gen-asc');
    assert.deepEqual(result.map(i => i.uuid), ['d', 'a', 'c', 'b']);
  });

  it('gen-desc: orphans appear just above gen-0 chain images', () => {
    const result = _sortImages(imgsWithOrphan, 'gen-desc');
    assert.deepEqual(result.map(i => i.uuid), ['b', 'c', 'd', 'a']);
  });

  it('best-match: highest score first', () => {
    const result = _sortImages(imgs, 'best-match', {a: 0.5, b: 0.9, c: 0.7});
    assert.deepEqual(result.map(i => i.uuid), ['b', 'c', 'a']);
  });

  it('best-match: unmatched orphans sort after all matched ones', () => {
    const result = _sortImages(imgs, 'best-match', {a: 0.5, c: 0.7});
    assert.deepEqual(result.map(i => i.uuid), ['c', 'a', 'b']);
  });

  it('best-match: unmatched orphans among themselves sort by created_at descending', () => {
    const result = _sortImages(imgs, 'best-match', {});
    assert.deepEqual(result.map(i => i.uuid), ['b', 'c', 'a']);
  });
});

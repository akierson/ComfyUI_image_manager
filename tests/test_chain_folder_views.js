// Tests the Grid / Filmstrip / tree rules for chains that span folders.
// Run: node --test tests/test_chain_folder_views.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = require('./page_source').readPageHtml();
const readStatic = (name) => fs.readFileSync(path.join(__dirname, '..', 'static', 'js', name), 'utf8');

function extract(name) {
  const m = html.match(new RegExp('(?:async )?function ' + name + '\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));
  assert.ok(m, name + ' not found');
  return m[0];
}

function load(names, params = [], args = []) {
  const src = names.map(extract).join('\n');
  return new Function(...params, src + '; return {' + names.join(',') + '};')(...args);
}

describe('Grid chain card "N of M here"', () => {
  const { _chainHereLabel } = load(['_folderFilterActive', '_chainHereLabel']);
  const filter = { rootName: 'good', rootPrefix: null };
  it('shows N of M under a folder filter', () => {
    assert.equal(_chainHereLabel({ folder_count: 3, chain_total: 9 }, filter), '3 of 9 here');
  });
  it('shows it under a prefix filter too', () => {
    assert.equal(_chainHereLabel({ folder_count: 1, chain_total: 2 }, { rootName: null, rootPrefix: 'a' }), '1 of 2 here');
  });
  it('is empty with no folder filter', () => {
    assert.equal(_chainHereLabel({ folder_count: 3, chain_total: 9 }, { rootName: null, rootPrefix: null }), '');
  });
  it('is wired into the Grid card', () => {
    assert.match(html, /_chainHereLabel\(img, _activeFilter\)/);
  });
});

describe('Filmstrip marks images in the folder', () => {
  const { _filmstripThumbClass } = load(['_folderFilterActive', '_filmstripThumbClass']);
  const filter = { rootName: 'good', rootPrefix: null };
  it('marks in-folder images under a filter', () => {
    assert.match(_filmstripThumbClass({ in_folder: true }, 1, filter), /in-folder/);
    assert.doesNotMatch(_filmstripThumbClass({ in_folder: false }, 1, filter), /in-folder/);
  });
  it('keeps the chain-tip class on the first image', () => {
    assert.match(_filmstripThumbClass({ in_folder: false }, 0, filter), /chain-tip/);
  });
  it('marks nothing with no folder filter', () => {
    assert.doesNotMatch(_filmstripThumbClass({ in_folder: true }, 1, { rootName: null, rootPrefix: null }), /in-folder/);
  });
});

describe('tree node folder cue', () => {
  const { _treeNodeOutsideFilter } = load(['_folderFilterActive', '_treeNodeOutsideFilter']);
  it('is never outside when no folder is active', () => {
    assert.equal(_treeNodeOutsideFilter({ root_name: 'x' }, { rootName: null, rootPrefix: null }), false);
  });
  it('is outside when the folder differs from the active folder', () => {
    assert.equal(_treeNodeOutsideFilter({ root_name: 'x' }, { rootName: 'good', rootPrefix: null }), true);
    assert.equal(_treeNodeOutsideFilter({ root_name: 'good' }, { rootName: 'good', rootPrefix: null }), false);
  });
  it('treats subfolders as inside a prefix filter', () => {
    const f = { rootName: null, rootPrefix: 'a' };
    assert.equal(_treeNodeOutsideFilter({ root_name: 'a/b' }, f), false);
    assert.equal(_treeNodeOutsideFilter({ root_name: 'a' }, f), false);
    assert.equal(_treeNodeOutsideFilter({ root_name: 'ab' }, f), true);
  });
  it('renderSVGTree draws a folder pill, a dashed outline and theme-variable colours', () => {
    const fn = extract('renderSVGTree');
    assert.match(fn, /_treeNodeOutsideFilter\(node, _activeFilter\)/);
    assert.match(fn, /tree-folder-pill/);
    assert.match(fn, /stroke-dasharray/);
    assert.match(html, /--im-pill-bg:/);
    assert.match(html, /:root\[data-theme="light"\] \{[\s\S]*--im-pill-bg:/);
  });
});

describe('folder filter helpers live in folder-filter.js', () => {
  const helpers = ['_makeFolderFilter', '_folderFilterActive', '_treeNodeOutsideFilter'];
  const defines = (src, name) => new RegExp('function ' + name + '\\(').test(src);

  it('folder-filter.js defines them and tree.js defines none', () => {
    const filterSrc = readStatic('folder-filter.js');
    const treeSrc = readStatic('tree.js');
    for (const name of helpers) {
      assert.ok(defines(filterSrc, name), name + ' missing from folder-filter.js');
      assert.ok(!defines(treeSrc, name), name + ' still in tree.js');
    }
  });
  it('the page loads folder-filter.js before tree.js and sidebar.js', () => {
    const srcs = [...html.matchAll(/<script\s+src="\/image-manager\/app\/js\/([^"]+)"/g)].map((m) => m[1]);
    const at = srcs.indexOf('folder-filter.js');
    assert.ok(at >= 0, 'folder-filter.js has no script tag');
    assert.ok(at < srcs.indexOf('tree.js'));
    assert.ok(at < srcs.indexOf('sidebar.js'));
    assert.ok(html.indexOf('function _makeFolderFilter(') < html.indexOf('function renderSVGTree('));
  });
});

describe('one folder cue helper', () => {
  const src = readStatic('folder-filter.js') + '\n' + readStatic('tree.js');
  const functions = src.split(/\n(?=(?:async )?function )/);
  const named = (re) => functions.filter((f) => re.test(f)).map((f) => f.match(/function (\w+)/)[1]);

  it('only _treeNodeOutsideFilter compares a folder name with the filter', () => {
    assert.deepEqual(named(/(===|!==|startsWith\()\s*filter\.root/), ['_treeNodeOutsideFilter']);
  });
  it('every caller computing the cue calls it', () => {
    assert.deepEqual(named(/(?<!function )_treeNodeOutsideFilter\(/), ['renderSVGTree']);
    assert.doesNotMatch(html, /_folderNameInFilter/);
  });
});

describe('folder selection is one named object', () => {
  const { _makeFolderFilter, _folderFilterActive } = load(['_makeFolderFilter', '_folderFilterActive']);
  const sidebar = readStatic('sidebar.js');

  it('carries the exact folder name and the folder prefix', () => {
    assert.deepEqual(_makeFolderFilter('a', null), { rootName: 'a', rootPrefix: null });
    assert.deepEqual(_makeFolderFilter(null, 'a'), { rootName: null, rootPrefix: 'a' });
    assert.equal(_folderFilterActive(_makeFolderFilter(null, null)), false);
  });
  it('is created only through the factory after startup', () => {
    assert.doesNotMatch(sidebar, /(?<!let )_activeFilter = \{/);
    assert.match(sidebar, /_activeFilter = _makeFolderFilter\(/);
  });
  it('is passed whole to the folder functions', () => {
    const src = readStatic('folder-filter.js') + readStatic('tree.js');
    for (const sig of ['_folderFilterActive(filter)', '_treeNodeOutsideFilter(node, filter)',
      '_chainHereLabel(img, filter)', '_filmstripThumbClass(img, index, filter)']) {
      assert.ok(src.includes('function ' + sig), sig);
    }
  });
});

describe('tree title', () => {
  it('uses the chain root image folder from the tree data, not the entry node', () => {
    const { _treeTitle } = load(['_treeTitle']);
    assert.equal(_treeTitle({ uuid: 'r', root_name: 'alpha', children: [] }, 'fallback'), 'alpha');
    assert.equal(_treeTitle({ uuid: 'r' }, 'fallback'), 'fallback');
    assert.match(extract('openTree'), /_treeTitle\(data/);
  });
});

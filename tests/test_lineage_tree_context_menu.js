// Tests for "Image context menu in the lineage tree view", Phase 1.
// Run: node --test tests/test_lineage_tree_context_menu.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

function extractFn(name) {
  const m = html.match(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(m, `function ${name} must be defined in web/index.html`);
  const i = html.indexOf('{', m.index);
  let depth = 0;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}' && --depth === 0) return html.slice(m.index, j + 1);
  }
  throw new Error('unbalanced ' + name);
}

// Load the shipped functions against stubbed globals.
function makeEnv(overrides = {}) {
  const calls = { fetch: [], toasts: [], openTree: [], shown: [] };
  const env = {
    treeNodeMap: {},
    ctxUuid: null,
    fetchResponse: { ok: true },
    onOpenTree: null,
    ...overrides,
  };
  const src = `
    const _currentTreeRootUuid = 'root';
    const _currentTreeRootName = 'rootname';
    const _currentTreeEntryUuid = null;
    const _treeNodeMap = env.treeNodeMap;
    const _ctxUuid = env.ctxUuid;
    const showToast = (m, e) => calls.toasts.push([m, e]);
    const fetch = async (url, opts) => { calls.fetch.push([url, opts]); return env.fetchResponse; };
    const loadSidebar = () => {};
    const _dispatchView = () => {};
    const _hideContextMenu = () => {};
    const openTree = async (r, n, e) => { calls.openTree.push([r, n, e]); if (env.onOpenTree) env.onOpenTree(r); };
    const _showTreeContextMenu = (x, y, u) => calls.shown.push([x, y, u]);
    ${['_treeContextMenuUuid', '_onTreeContextMenu', '_ctxUnlinkParent', '_refreshTreeAfterUnlink'].map(extractFn).join('\n')}
    return { _onTreeContextMenu, _ctxUnlinkParent };`;
  const fns = new Function('env', 'calls', src)(env, calls);
  return { fns, env, calls };
}

function evt(uuid) {
  const e = {
    target: { closest: sel => (sel === 'g.tree-node' && uuid ? { dataset: { uuid } } : null) },
    clientX: 12, clientY: 34, prevented: false,
  };
  e.preventDefault = () => { e.prevented = true; };
  return e;
}

const nodes = () => ({
  root: { uuid: 'root', parent_uuid: null, cross_chain: false, root_name: 'rootname', children: [] },
  kid: { uuid: 'kid', parent_uuid: 'root', cross_chain: false, root_name: 'rootname', children: [] },
  stub: { uuid: 'stub', parent_uuid: 'kid', cross_chain: true, root_name: 'other', children: [] },
});

describe('contextmenu handler on #tree-svg', () => {
  it('shows the tree menu at the cursor for a normal node', () => {
    const { fns, calls } = makeEnv({ treeNodeMap: nodes() });
    const e = evt('kid');
    fns._onTreeContextMenu(e);
    assert.equal(e.prevented, true);
    assert.deepEqual(calls.shown, [[12, 34, 'kid']]);
  });

  it('ignores cross-chain stub nodes', () => {
    const { fns, calls } = makeEnv({ treeNodeMap: nodes() });
    fns._onTreeContextMenu(evt('stub'));
    assert.equal(calls.shown.length, 0);
  });

  it('ignores empty SVG space', () => {
    const { fns, calls } = makeEnv({ treeNodeMap: nodes() });
    fns._onTreeContextMenu(evt(null));
    assert.equal(calls.shown.length, 0);
  });

  it('is registered on #tree-svg', () => {
    assert.match(html, /getElementById\('tree-svg'\)\.addEventListener\('contextmenu',\s*_onTreeContextMenu\)/);
  });
});

describe('tree menu item visibility', () => {
  it('marks grid-selection-only items and hides them in the tree', () => {
    ['_ctxLink', '_ctxMove', '_deleteSelected'].forEach(h =>
      assert.match(html, new RegExp(`class="ctx-item[^"]*ctx-grid-only[^"]*"[^>]*onclick="${h}\\(\\)"`)));
    assert.match(extractFn('_showTreeContextMenu'), /ctx-grid-only/);
  });

  it('disables Unlink parent when the node has no parent_uuid', () => {
    assert.match(extractFn('_showTreeContextMenu'), /ctx-unlink-item[\s\S]*?parent_uuid[\s\S]*?ctx-item-disabled/);
  });

  it('the grid menu restores grid-only items', () => {
    assert.match(extractFn('_showContextMenu'), /ctx-grid-only/);
  });
});

describe('unlink from the tree', () => {
  it('POSTs child_uuid for the clicked node and toasts', async () => {
    const { fns, calls } = makeEnv({ treeNodeMap: nodes(), ctxUuid: 'kid' });
    await fns._ctxUnlinkParent();
    assert.equal(calls.fetch[0][0], '/image-manager/api/unlink-parent');
    assert.equal(calls.fetch[0][1].method, 'POST');
    assert.deepEqual(JSON.parse(calls.fetch[0][1].body), { child_uuid: 'kid' });
    assert.deepEqual(calls.toasts[0], ['Unlinked', false]);
  });

  it('re-renders the tree for the current root', async () => {
    const { fns, calls } = makeEnv({ treeNodeMap: nodes(), ctxUuid: 'kid' });
    await fns._ctxUnlinkParent();
    assert.deepEqual(calls.openTree[0], ['root', 'rootname', null]);
    assert.equal(calls.openTree.length, 1);
  });

  it("reopens on the node's own chain when it left the displayed chain", async () => {
    const map = nodes();
    const { fns, calls } = makeEnv({
      treeNodeMap: map, ctxUuid: 'kid',
      onOpenTree: r => { if (r === 'root') delete map.kid; },
    });
    await fns._ctxUnlinkParent();
    assert.deepEqual(calls.openTree[1], ['kid', 'rootname', 'kid']);
  });

  it('does not reopen the tree when the request fails', async () => {
    const { fns, calls } = makeEnv({
      treeNodeMap: nodes(), ctxUuid: 'kid',
      fetchResponse: { ok: false, headers: { get: () => 'text/plain' }, text: async () => 'nope' },
    });
    await fns._ctxUnlinkParent();
    assert.equal(calls.openTree.length, 0);
    assert.deepEqual(calls.toasts[0], ['nope', true]);
  });
});

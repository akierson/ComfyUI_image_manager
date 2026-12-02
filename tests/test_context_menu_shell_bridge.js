// Tests for "Mount the Vue ContextMenu in the shell", Phase 1, legacy side.
// Run: node --test tests/test_context_menu_shell_bridge.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const html = require('./page_source').readPageHtml();

function extractFn(name) {
  const m = html.match(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(m, `function ${name} must be defined`);
  const i = html.indexOf('{', m.index);
  let depth = 0;
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}' && --depth === 0) return html.slice(m.index, j + 1);
  }
  throw new Error('unbalanced ' + name);
}

const ACTIONS = {
  open: '_ctxOpen', reveal: '_ctxReveal', link: '_ctxLink', 'send-to-comfy': '_ctxSendToComfy', fork: '_ctxFork',
  unfork: '_ctxUnfork', move: '_ctxMove', 'unlink-parent': '_ctxUnlinkParent',
  delete: '_deleteSelected', 'copy-uuid': '_ctxCopyUUID',
};

function makeEnv({ inShell = true, light = false, cardData = {}, treeNodeMap = {} } = {}) {
  const calls = { posted: [], styles: [], called: [] };
  const menuEl = {
    style: {}, offsetWidth: 100, offsetHeight: 100,
    querySelectorAll: () => [], classList: { toggle: () => {} },
  };
  const parent = { postMessage: (m, o) => calls.posted.push([m, o]) };
  const win = { innerWidth: 1000, innerHeight: 800, location: { origin: 'http://x' } };
  win.parent = inShell ? parent : win;
  const handlerStubs = Object.values(ACTIONS)
    .map(n => `const ${n} = (...a) => { calls.called.push([${JSON.stringify(n)}, _ctxUuid, ...a]); };`).join('\n');
  const src = `
    let _ctxUuid = null;
    const window = win;
    const _cardData = env.cardData;
    const _treeNodeMap = env.treeNodeMap;
    const document = {
      documentElement: { dataset: { theme: env.light ? 'light' : 'dark' } },
      getElementById: () => menuEl,
    };
    ${handlerStubs}
    ${html.match(/const _SHELL_MSG = .*;/)[0]}
    ${['_setCtxUuid', '_postToShell', '_inShell', '_postContextMenu', '_showContextMenu', '_showTreeContextMenu', '_hideContextMenu', 'imCtxAction'].map(extractFn).join('\n')}
    return { _showContextMenu, _showTreeContextMenu, _hideContextMenu, imCtxAction, getUuid: () => _ctxUuid };`;
  const env = { light, cardData, treeNodeMap };
  const fns = new Function('env', 'calls', 'win', 'menuEl', src)(env, calls, win, menuEl);
  return { fns, calls, menuEl };
}

describe('legacy -> shell context menu message', () => {
  it('grid right-click posts im:context-menu with gridOnly true and leaves #context-menu hidden', () => {
    const { fns, calls, menuEl } = makeEnv({
      light: true, cardData: { u1: { hasParent: true, is_forked_root: false } },
    });
    fns._showContextMenu(12, 34, 'u1');
    assert.equal(calls.posted.length, 1);
    assert.deepEqual(calls.posted[0][0], {
      type: 'im:context-menu', uuid: 'u1', x: 12, y: 34,
      gridOnly: true, isForkedRoot: false, hasParent: true, light: true,
    });
    assert.equal(calls.posted[0][1], 'http://x');
    assert.notEqual(menuEl.style.display, 'block');
  });

  it('tree right-click posts gridOnly false with state from the tree node', () => {
    const { fns, calls, menuEl } = makeEnv({ treeNodeMap: { k: { parent_uuid: 'r' } } });
    fns._showTreeContextMenu(5, 6, 'k');
    assert.equal(calls.posted.length, 1);
    assert.deepEqual(calls.posted[0][0], {
      type: 'im:context-menu', uuid: 'k', x: 5, y: 6,
      gridOnly: false, isForkedRoot: true, hasParent: true, light: false,
    });
    assert.notEqual(menuEl.style.display, 'block');
  });

  it('tree node without a parent posts hasParent false', () => {
    const { fns, calls } = makeEnv({ treeNodeMap: { r: { parent_uuid: null } } });
    fns._showTreeContextMenu(1, 2, 'r');
    assert.equal(calls.posted[0][0].hasParent, false);
  });

  it('outside the shell the legacy menu opens and nothing is posted', () => {
    const { fns, calls, menuEl } = makeEnv({ inShell: false, cardData: { u1: {} } });
    fns._showContextMenu(12, 34, 'u1');
    assert.equal(calls.posted.length, 0);
    assert.equal(menuEl.style.display, 'block');
  });

  it('hiding the menu inside the shell posts im:context-menu-close', () => {
    const { fns, calls } = makeEnv();
    fns._hideContextMenu();
    assert.deepEqual(calls.posted[0][0], { type: 'im:context-menu-close' });
  });
});

describe('shell mode and context uuid (source)', () => {
  for (const name of ['_showContextMenu', '_showTreeContextMenu', '_hideContextMenu']) {
    it(`${name} calls _inShell() exactly once`, () => {
      assert.equal(extractFn(name).match(/_inShell\(\)/g)?.length, 1);
    });
  }

  it('_ctxUuid is assigned in exactly one place in context-menu.js', () => {
    const file = require('node:path').join(__dirname, '..', 'static', 'js', 'context-menu.js');
    const src = require('node:fs').readFileSync(file, 'utf8');
    assert.equal(src.match(/\b_ctxUuid\s*=(?!=)/g)?.length, 1);
  });
});

describe('window.imCtxAction', () => {
  for (const [action, handler] of Object.entries(ACTIONS)) {
    it(`${action} sets _ctxUuid and calls ${handler}`, () => {
      const { fns, calls } = makeEnv();
      fns.imCtxAction(action, 'abc');
      assert.deepEqual(calls.called, [[handler, 'abc']]);
    });
  }

  it('ignores unknown actions', () => {
    const { fns, calls } = makeEnv();
    fns.imCtxAction('nope', 'abc');
    assert.equal(calls.called.length, 0);
  });

  it('is exposed on window', () => {
    assert.match(html, /window\.imCtxAction\s*=\s*imCtxAction/);
  });
});

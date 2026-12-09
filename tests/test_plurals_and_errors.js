// Design-language copy sweep, Phase 2: real plurals and one-line errors.
// Run: node --test tests/test_plurals_and_errors.js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const JS_DIR = path.join(ROOT, 'static', 'js');
const jsFiles = fs.readdirSync(JS_DIR).filter(f => f.endsWith('.js'));

// Source of a top-level function: from its declaration to the closing brace at column 0.
function fnSource(file, name) {
  const m = read('static', 'js', file).match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^\\}`, 'm'));
  assert.ok(m, `${name} not found in ${file}`);
  return m[0];
}

function context(globals, ...fns) {
  const ctx = vm.createContext(globals);
  for (const [file, name] of [['core.js', 'plural'], ...fns]) vm.runInContext(fnSource(file, name), ctx);
  return ctx;
}

describe('plural helper', () => {
  const { plural } = context({});

  it('uses the singular for one', () => {
    assert.equal(plural(1, 'image'), '1 image');
  });

  it('uses the plural otherwise', () => {
    assert.equal(plural(3, 'image'), '3 images');
    assert.equal(plural(0, 'image'), '0 images');
  });
});

describe('shipped strings', () => {
  it('never contain "(s)"', () => {
    // A lowercase word directly followed by "(s)"; camelCase and method calls are code.
    const offenders = [['web', 'index.html'], ...jsFiles.map(f => ['static', 'js', f])]
      .flatMap(p => [...read(...p).matchAll(/(?<![.\w])[a-z]+\(s\)/g)].map(m => `${p.at(-1)}: ${m[0]}`));
    assert.deepEqual(offenders, []);
  });
});

describe('counts use the helper', () => {
  async function mergeNotice(count) {
    const container = {};
    const ctx = context({
      fetch: async () => ({ json: async () => [{ id: 'n1', merged_count: count, root_name: 'cats' }] }),
      document: { getElementById: () => container },
      escHtml: s => s,
      icon: () => '',
    }, ['browse.js', 'loadMergeNotices']);
    await ctx.loadMergeNotices();
    return container.innerHTML;
  }

  async function linkToast(linked, failed) {
    const toasts = [];
    const ctx = context({
      _selectedUUIDs: new Set(['a']),
      fetch: async () => ({
        json: async () => ({ results: Array(linked).fill({}), errors: Array(failed).fill({}) }),
      }),
      showToast: msg => toasts.push(msg),
      cancelPickParentPhase: () => {},
      clearSelection: () => {},
      _dispatchView: () => {},
      loadSidebar: () => {},
    }, ['cards.js', '_doSetParentsBatch']);
    await ctx._doSetParentsBatch('p');
    return toasts[0];
  }

  async function deleteConfirm(count) {
    const prompts = [];
    const ctx = context({
      _selectedUUIDs: new Set(Array.from({ length: count }, (_, i) => `u${i}`)),
      _hideContextMenu: () => {},
      confirmDialog: async ({ body }) => { prompts.push(body); return false; },
    }, ['context-menu.js', '_deleteSelected']);
    await ctx._deleteSelected();
    return prompts[0];
  }

  it('merge notice', async () => {
    assert.match(await mergeNotice(1), /<span>1 image auto-merged /);
    assert.match(await mergeNotice(3), /<span>3 images auto-merged /);
  });

  it('link toast', async () => {
    assert.equal(await linkToast(1, 0), 'Linked 1 image');
    assert.equal(await linkToast(3, 0), 'Linked 3 images');
    assert.match(await linkToast(3, 1), /^Could not link 1 image \(linked 3\)\./);
  });

  it('delete confirm', async () => {
    assert.equal(await deleteConfirm(1), 'Delete 1 image? This cannot be undone.');
    assert.equal(await deleteConfirm(3), 'Delete 3 images? This cannot be undone.');
  });

  it('no hand-rolled plural is left in the delete confirm', () => {
    assert.match(fnSource('context-menu.js', '_deleteSelected'), /body: `Delete \$\{plural\(uuids\.length, 'image'\)\}\?/);
  });
});

// Argument text of every call to the named toast function, skipping the declaration.
function toastCalls(src, name) {
  return [...src.matchAll(new RegExp(`(?<!function )\\b${name}\\(`, 'g'))].map(m => {
    const start = m.index + m[0].length;
    let depth = 1, i = start;
    for (; depth > 0 && i < src.length; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')') depth--;
    }
    return src.slice(start, i - 1);
  });
}

describe('error toasts', () => {
  // Both functions style a truthy second argument as an error; 'success' call sites are not errors.
  // _showTreeToast takes a third argument (the undo callback) after the flag.
  const ERROR_ARGS = {
    showToast: /^([\s\S]*),\s*(?:true|'error'|'warn')$/,
    _showTreeToast: /^([\s\S]*),\s*true,\s*\w+$/,
  };
  const errorsFrom = name => jsFiles.flatMap(f => toastCalls(read('static', 'js', f), name)
    .map(args => args.match(ERROR_ARGS[name]))
    .filter(Boolean)
    .map(m => ({ file: f, message: m[1] })));
  const errors = Object.keys(ERROR_ARGS).flatMap(errorsFrom);

  it('finds the call sites', () => {
    assert.ok(errorsFrom('showToast').length >= 10, 'showToast error calls not found');
    assert.ok(errorsFrom('_showTreeToast').length >= 3, '_showTreeToast error calls not found');
  });

  it('are one literal line: what failed, then what to do', () => {
    // A single string or template literal (no server text, fallback or concatenation),
    // shaped "<Could not … | No … | Nothing …>. <Next step>".
    const shape = /^(['`])(?:Could not|No|Nothing) (?:(?!\1|\\n)[^.\n])+\. [A-Z](?:(?!\1|\\n)[^\n])+\1$/;
    const bad = errors.filter(e => !shape.test(e.message.replace(/\$\{[^}]*\}/g, 'X')));
    assert.deepEqual(bad.map(e => `${e.file}: ${e.message}`), []);
  });
});


const SVG_NS = 'http://www.w3.org/2000/svg';
const NODE_W = 90, NODE_H = 84, H_GAP = 20, V_GAP = 100;

window._treePanX = 0;
window._treePanY = 0;
window._treeScale = 1;
window._treeCollapsed = new Set();
let _treeCurrentData = null;
let _treeNodeMap = {};
let _portDrag = null;
let _treeUndoFn = null;
let _treeConfirmYes = null;
let _treeConfirmNo = null;
window._treeUndoCalls = 0;

function _attachPointerDrag(el, { onStart, onMove, onEnd }) {
  el.addEventListener('pointerdown', e => {
    if (onStart(e) === false) return;
    el.setPointerCapture(e.pointerId);

    const move = ev => onMove(ev);
    const end = ev => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      onEnd(ev);
    };

    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });
}

function _applyTreeTransform() {
  const vp = document.getElementById('tree-viewport');
  if (vp) vp.setAttribute('transform', `translate(${window._treePanX},${window._treePanY}) scale(${window._treeScale})`);
}

function _resetTreeView() {
  window._treePanX = 0;
  window._treePanY = 0;
  window._treeScale = 1;
  _applyTreeTransform();
}

function _initTreePanZoom(svg) {
  if (svg._panZoomInit) return;
  svg._panZoomInit = true;
  let lastX = 0, lastY = 0;

  _attachPointerDrag(svg, {
    onStart: e => {
      if (e.target !== svg && e.target.id !== 'tree-viewport') return false;
      lastX = e.clientX;
      lastY = e.clientY;
      e.preventDefault();
    },
    onMove: e => {
      window._treePanX += e.clientX - lastX;
      window._treePanY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      _applyTreeTransform();
    },
    onEnd: () => {}
  });

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const newScale = Math.min(4.0, Math.max(0.2, window._treeScale * factor));
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    window._treePanX = mx - (mx - window._treePanX) * (newScale / window._treeScale);
    window._treePanY = my - (my - window._treePanY) * (newScale / window._treeScale);
    window._treeScale = newScale;
    _applyTreeTransform();
  }, { passive: false });
}

function countDescendants(node) {
  return (node.children || []).reduce((sum, c) => sum + 1 + countDescendants(c), 0);
}

function layoutTree(root) {
  const nodes = [];
  const edges = [];

  function computeSubtreeWidth(node) {
    if (window._treeCollapsed.has(node.uuid)) {
      node._subtreeWidth = NODE_W;
      return NODE_W;
    }
    const children = node.children || [];
    if (children.length === 0) return NODE_W;
    const childWidths = children.map(computeSubtreeWidth);
    const total = childWidths.reduce((a, b) => a + b, 0) + H_GAP * (children.length - 1);
    node._subtreeWidth = Math.max(NODE_W, total);
    return node._subtreeWidth;
  }

  function place(node, x, y) {
    nodes.push({ node, x, y });
    if (window._treeCollapsed.has(node.uuid)) return;
    const children = node.children || [];
    if (children.length === 0) return;
    const totalWidth = children.map(c => c._subtreeWidth || NODE_W).reduce((a, b) => a + b, 0) + H_GAP * (children.length - 1);
    let cx = x - totalWidth / 2;
    for (const child of children) {
      const cw = child._subtreeWidth || NODE_W;
      const childX = cx + cw / 2;
      const childY = y + V_GAP;
      edges.push({ x1: x, y1: y + NODE_H / 2, x2: childX, y2: childY - NODE_H / 2 });
      place(child, childX, childY);
      cx += cw + H_GAP;
    }
  }

  computeSubtreeWidth(root);
  const rootWidth = root._subtreeWidth || NODE_W;
  place(root, rootWidth / 2, NODE_H / 2 + 10);
  return { nodes, edges };
}

// The one record of the selected folder (a root_name, used as a stage bucket):
// an exact folder name or a folder prefix.
function _makeFolderFilter(rootName, rootPrefix) {
  return { rootName, rootPrefix };
}

// True when a folder (exact or prefix) filter is active.
function _folderFilterActive(filter) {
  return Boolean(filter.rootName || filter.rootPrefix);
}

// The folder cue: true when a folder filter is active and the node's folder is
// not in it. An exact name wins over a prefix.
function _treeNodeOutsideFilter(node, filter) {
  if (!_folderFilterActive(filter)) return false;
  const folderName = node.root_name || '';
  if (filter.rootName) return folderName !== filter.rootName;
  return folderName !== filter.rootPrefix && !folderName.startsWith(filter.rootPrefix + '/');
}

function _treeTitle(data, fallback) {
  return (data && data.root_name) || fallback;
}

function _chainHereLabel(img, filter) {
  if (!_folderFilterActive(filter)) return '';
  if (img.folder_count == null || img.chain_total == null) return '';
  return `${img.folder_count} of ${img.chain_total} here`;
}

function _filmstripThumbClass(img, index, filter) {
  let cls = 'filmstrip-thumb';
  if (index === 0) cls += ' chain-tip';
  if (_folderFilterActive(filter) && img.in_folder) cls += ' in-folder';
  return cls;
}

function renderSVGTree(data, entryUuid) {
  _treeCurrentData = data;
  _treeNodeMap = {};
  _buildTreeNodeMap(data);
  const _cs = getComputedStyle(document.body);
  const _clr = (v) => _cs.getPropertyValue(v).trim();
  const svg = document.getElementById('tree-svg');
  while (svg.firstChild) svg.removeChild(svg.firstChild);

  svg.removeAttribute('viewBox');
  svg.style.width = '100%';
  svg.style.cursor = 'grab';

  const vp = document.createElementNS(SVG_NS, 'g');
  vp.setAttribute('id', 'tree-viewport');
  svg.appendChild(vp);
  _applyTreeTransform();

  const { nodes, edges } = layoutTree(data);

  const edgesByParent = new Map();
  for (const { x1, y1, x2, y2 } of edges) {
    const key = `${x1},${y1}`;
    if (!edgesByParent.has(key)) edgesByParent.set(key, []);
    edgesByParent.get(key).push({ cx: x2, cy: y2 });
  }
  for (const [key, children] of edgesByParent) {
    const [px, py] = key.split(',').map(Number);
    const cy = children[0].cy;
    const midY = (py + cy) / 2;
    const cxs = children.map(c => c.cx);
    const minCX = Math.min(...cxs);
    const maxCX = Math.max(...cxs);
    const addLine = (x1, y1, x2, y2) => {
      const ln = document.createElementNS(SVG_NS, 'line');
      ln.setAttribute('x1', x1); ln.setAttribute('y1', y1);
      ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
      ln.setAttribute('stroke', _clr('--im-border')); ln.setAttribute('stroke-width', '1.5');
      vp.appendChild(ln);
    };
    addLine(px, py, px, midY);
    if (children.length > 1) addLine(minCX, midY, maxCX, midY);
    for (const { cx } of children) addLine(cx, midY, cx, cy);
  }

  for (const { node, x, y } of nodes) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'tree-node');
    g.setAttribute('transform', `translate(${x - NODE_W / 2}, ${y - NODE_H / 2})`);
    g.dataset.uuid = node.uuid;

    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('width', NODE_W); rect.setAttribute('height', NODE_H);
    rect.setAttribute('rx', '4'); rect.setAttribute('fill', _clr('--im-bg-elevated'));
    rect.setAttribute('stroke', node.cross_chain ? _clr('--im-mode-cluster') : _clr('--im-border'));
    rect.setAttribute('stroke-width', '1.5');
    if (node.cross_chain) rect.setAttribute('stroke-dasharray', '4');
        if (_treeNodeOutsideFilter(node, _activeFilter)) {
          rect.setAttribute('stroke', _clr('--im-text-muted'));
          rect.setAttribute('stroke-dasharray', '4');
        }
    if (node.uuid === entryUuid) {
      rect.setAttribute('stroke', _clr('--im-text'));
      rect.setAttribute('stroke-width', '2.5');
    }
    g.appendChild(rect);

    const img = document.createElementNS(SVG_NS, 'image');
    img.dataset.imUuid = node.uuid;
    img.setAttribute('x', (NODE_W - 64) / 2); img.setAttribute('y', '4');
    img.setAttribute('width', '64'); img.setAttribute('height', '64');
    img.style.cursor = 'pointer';
    g.appendChild(img);
    observeLazyImage(img);

    const fname = (node.filename || '').split('/').pop().replace(/\.[^.]+$/, '');
    const nameText = document.createElementNS(SVG_NS, 'text');
    nameText.setAttribute('x', NODE_W / 2); nameText.setAttribute('y', NODE_H - 7);
    nameText.setAttribute('text-anchor', 'middle');
    nameText.setAttribute('class', 'tree-node-name');
    nameText.setAttribute('fill', _clr('--im-text-muted'));
    const maxLen = 10;
    nameText.textContent = fname.length > maxLen ? fname.slice(0, maxLen) + '…' : fname;
    g.appendChild(nameText);

        const pillLabel = (node.root_name || '').length > 11 ? node.root_name.slice(0, 10) + '…' : (node.root_name || '');
        if (pillLabel) {
          const pillW = Math.min(NODE_W - 8, pillLabel.length * 5.6 + 8);
          const pill = document.createElementNS(SVG_NS, 'rect');
          pill.setAttribute('class', 'tree-folder-pill');
          pill.setAttribute('x', 4); pill.setAttribute('y', 4);
          pill.setAttribute('width', pillW); pill.setAttribute('height', 13); pill.setAttribute('rx', 6);
          pill.setAttribute('fill', _clr('--im-pill-bg'));
          g.appendChild(pill);
          const pillText = document.createElementNS(SVG_NS, 'text');
          pillText.setAttribute('class', 'tree-folder-pill-text');
          pillText.setAttribute('x', 8); pillText.setAttribute('y', 14);
          pillText.setAttribute('fill', _clr('--im-pill-text'));
          pillText.textContent = pillLabel;
          g.appendChild(pillText);
        }

    const hasChildren = (node.children || []).length > 0;
    if (node.cross_chain) {
      g.style.opacity = '0.55';
      g.style.cursor = 'pointer';
      g.onclick = () => openTree(node.uuid, node.root_name, node.uuid);
    } else {
      img.onclick = (e) => { e._imgClick = true; openLightbox(node.uuid, node.filename); };
      const titleEl = document.createElementNS(SVG_NS, 'title');
      titleEl.textContent = node.filename;
      g.appendChild(titleEl);
    }

    if (hasChildren && !node.cross_chain) {
      g.style.cursor = 'pointer';
      g.onclick = (e) => {
        if (e._imgClick) return;
        if (window._treeCollapsed.has(node.uuid)) {
          window._treeCollapsed.delete(node.uuid);
        } else {
          window._treeCollapsed.add(node.uuid);
        }
        renderSVGTree(_treeCurrentData, _currentTreeEntryUuid);
      };
    }

    if (window._treeCollapsed.has(node.uuid)) {
      const hiddenCount = countDescendants(node);
      const badge = document.createElementNS(SVG_NS, 'text');
      badge.setAttribute('class', 'collapse-badge');
      badge.setAttribute('x', NODE_W - 4);
      badge.setAttribute('y', 14);
      badge.setAttribute('text-anchor', 'end');
      badge.setAttribute('fill', _clr('--im-danger'));
      badge.setAttribute('font-weight', 'bold');
      badge.textContent = `+${hiddenCount}`;
      g.appendChild(badge);
    }

    // Parent port: non-root, non-cross-chain nodes (top-center)
    if (!node.cross_chain && node.generation > 0) {
      const pp = document.createElementNS(SVG_NS, 'circle');
      pp.setAttribute('class', 'port-parent');
      pp.setAttribute('cx', NODE_W / 2);
      pp.setAttribute('cy', 0);
      pp.setAttribute('r', 6);
      g.appendChild(pp);
      _attachPortDrag(pp, 'parent', node.uuid, node.parent_uuid, node.children);
    }

    // Child port: non-cross-chain nodes that have same-chain children (bottom-center)
    const sameChainKids = (node.children || []).filter(c => !c.cross_chain);
    if (!node.cross_chain && sameChainKids.length > 0) {
      const cp = document.createElementNS(SVG_NS, 'circle');
      cp.setAttribute('class', 'port-child');
      cp.setAttribute('cx', NODE_W / 2);
      cp.setAttribute('cy', NODE_H);
      cp.setAttribute('r', 6);
      g.appendChild(cp);
      _attachPortDrag(cp, 'child', node.uuid, node.parent_uuid, node.children);
    }

    vp.appendChild(g);
  }

  // Ghost edge for cross-chain root (forked chain whose root has a cross-chain parent)
  if (data.parent_uuid && nodes.length > 0) {
    const rootPos = nodes[0];
    const GHOST_H = 70;
    const rx = rootPos.x;
    const ry = rootPos.y - NODE_H / 2;

    const gradId = 'ghostEdgeGrad_' + data.uuid;
    const defs = document.createElementNS(SVG_NS, 'defs');
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', gradId);
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('x1', rx); grad.setAttribute('y1', ry - GHOST_H);
    grad.setAttribute('x2', rx); grad.setAttribute('y2', ry);
    const s1 = document.createElementNS(SVG_NS, 'stop');
    s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', _clr('--im-text-muted')); s1.setAttribute('stop-opacity', '0');
    const s2 = document.createElementNS(SVG_NS, 'stop');
    s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', _clr('--im-text-muted')); s2.setAttribute('stop-opacity', '0.6');
    grad.appendChild(s1); grad.appendChild(s2);
    defs.appendChild(grad);
    vp.appendChild(defs);

    const ghost = document.createElementNS(SVG_NS, 'line');
    ghost.setAttribute('class', 'ghost-edge');
    ghost.setAttribute('x1', rx); ghost.setAttribute('y1', ry);
    ghost.setAttribute('x2', rx); ghost.setAttribute('y2', ry - GHOST_H);
    ghost.setAttribute('stroke', `url(#${gradId})`);
    ghost.setAttribute('stroke-width', '2');
    ghost.setAttribute('stroke-dasharray', '5,3');
    ghost.setAttribute('pointer-events', 'none');
    vp.appendChild(ghost);

    const thumb = document.createElementNS(SVG_NS, 'image');
    thumb.dataset.imUuid = data.parent_uuid;
    thumb.setAttribute('x', rx - 20); thumb.setAttribute('y', ry - GHOST_H - 40);
    thumb.setAttribute('width', '40'); thumb.setAttribute('height', '40');
    thumb.style.opacity = '0.5';
    thumb.style.cursor = 'pointer';
    thumb.addEventListener('mouseover', () => { thumb.style.opacity = '0.9'; });
    thumb.addEventListener('mouseout', () => { thumb.style.opacity = '0.5'; });
    thumb.addEventListener('click', async () => {
      let rootUuid = data.parent_root_uuid;
      let rootName = data.parent_root_name;
      if (!rootUuid) {
        const meta = await fetch(`/image-manager/api/metadata/${data.parent_uuid}`).then(r => r.json());
        rootUuid = meta.root_uuid;
        rootName = meta.root_name;
      }
      openTree(rootUuid, rootName, data.parent_uuid);
    });
    vp.appendChild(thumb);
    observeLazyImage(thumb);
  }

  _initTreePanZoom(svg);
}

let _currentTreeRootUuid = null, _currentTreeRootName = null, _currentTreeEntryUuid = null;

async function openTree(rootUuid, rootName, entryUuid) {
  _currentTreeRootUuid = rootUuid;
  _currentTreeRootName = rootName;
  _currentTreeEntryUuid = entryUuid || null;
  window._treeCollapsed = new Set();
  _resetTreeView();
  document.getElementById('tree-title').textContent = rootName;
  const svg = document.getElementById('tree-svg');
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  document.getElementById('tree-overlay').style.display = 'flex';
  const data = await fetch(`/image-manager/api/tree/${rootUuid}`).then(r => r.json());
  document.getElementById('tree-title').textContent = _treeTitle(data, rootName);
  renderSVGTree(data, _currentTreeEntryUuid);
}

function closeTree() {
  document.getElementById('tree-overlay').style.display = 'none';
  _currentTreeRootUuid = null;
  _currentTreeRootName = null;
  _currentTreeEntryUuid = null;
}

// ── Tree port drag helpers ────────────────────────────────────────────────

function _clientToViewport(svg, clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  return {
    x: (clientX - rect.left - window._treePanX) / window._treeScale,
    y: (clientY - rect.top - window._treePanY) / window._treeScale
  };
}

function _buildTreeNodeMap(node) {
  _treeNodeMap[node.uuid] = node;
  for (const child of (node.children || [])) _buildTreeNodeMap(child);
}

function _treeDescendantSet(nodeUuid) {
  const result = new Set([nodeUuid]);
  const queue = [nodeUuid];
  while (queue.length) {
    const cur = queue.shift();
    const node = _treeNodeMap[cur];
    if (node) {
      for (const child of (node.children || [])) {
        if (!child.cross_chain && !result.has(child.uuid)) {
          result.add(child.uuid);
          queue.push(child.uuid);
        }
      }
    }
  }
  return result;
}

function _cancelDragVisuals() {
  const de = document.getElementById('drag-edge');
  if (de) de.remove();
  document.querySelectorAll('g.tree-node').forEach(g => g.classList.remove('drag-invalid', 'drag-valid'));
}

function _showTreeToast(msg, isError, undoFn) {
  const toast = document.getElementById('tree-toast');
  document.getElementById('tree-toast-msg').textContent = msg;
  const undoBtn = document.getElementById('tree-toast-undo');
  undoBtn.style.display = undoFn ? '' : 'none';
  _treeUndoFn = undoFn || null;
  toast.className = isError ? 'error' : '';
  toast.style.display = 'flex';
  clearTimeout(window._treeToastTimer);
  window._treeToastTimer = setTimeout(() => {
    toast.style.display = 'none';
    _treeUndoFn = null;
  }, 5000);
}

async function _commitParentDrop(childUuid, parentUuid, origParentUuid) {
  try {
    const resp = await fetch('/image-manager/api/set-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ child_uuid: childUuid, parent_uuid: parentUuid })
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      _showTreeToast(`reassign error: ${err.error || resp.statusText}`, true, null);
      return;
    }
    const data = await fetch(`/image-manager/api/tree/${_currentTreeRootUuid}`).then(r => r.json());
    renderSVGTree(data, _currentTreeEntryUuid);
    const undoFn = async () => {
      window._treeUndoCalls = (window._treeUndoCalls || 0) + 1;
      document.getElementById('tree-toast').style.display = 'none';
      await fetch('/image-manager/api/set-parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ child_uuid: childUuid, parent_uuid: origParentUuid })
      });
      const d2 = await fetch(`/image-manager/api/tree/${_currentTreeRootUuid}`).then(r => r.json());
      renderSVGTree(d2, _currentTreeEntryUuid);
    };
    _showTreeToast('Parent reassigned', false, undoFn);
  } catch (err) {
    _showTreeToast(`error: ${err.message}`, true, null);
  }
}

function _confirmChildDrop(childUuids, targetUuid) {
  const confirm = document.getElementById('tree-reparent-confirm');
  document.getElementById('tree-reparent-msg').textContent =
    `Move ${childUuids.length} child image${childUuids.length !== 1 ? 's' : ''} to this parent?`;
  confirm.style.display = 'flex';
  _treeConfirmYes = async () => {
    confirm.style.display = 'none';
    try {
      await fetch('/image-manager/api/set-parents-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pairs: childUuids.map(c => ({ child_uuid: c, parent_uuid: targetUuid })) })
      });
      const data = await fetch(`/image-manager/api/tree/${_currentTreeRootUuid}`).then(r => r.json());
      renderSVGTree(data, _currentTreeEntryUuid);
      _showTreeToast(`Moved ${childUuids.length} child${childUuids.length !== 1 ? 'ren' : ''}`, false, null);
    } catch (err) {
      _showTreeToast(`error: ${err.message}`, true, null);
    }
  };
  _treeConfirmNo = () => { confirm.style.display = 'none'; };
}

function _updatePortDragHighlights(hoverUuid) {
  if (!_portDrag) return;
  document.querySelectorAll('g.tree-node').forEach(g => {
    g.classList.remove('drag-invalid', 'drag-valid');
    if (_portDrag.invalidSet.has(g.dataset.uuid)) {
      g.classList.add('drag-invalid');
    } else if (g.dataset.uuid === hoverUuid) {
      g.classList.add('drag-valid');
    }
  });
}

function _treeNodeFromPoint(clientX, clientY) {
  const els = document.elementsFromPoint(clientX, clientY);
  for (const el of els) {
    const g = el.closest && el.closest('g.tree-node');
    if (g) return g;
  }
  return null;
}

function _attachPortDrag(circle, portType, nodeUuid, nodeParentUuid, nodeChildren) {
  let line;

  _attachPointerDrag(circle, {
    onStart: e => {
      e.stopPropagation();
      e.preventDefault();

      const svg = document.getElementById('tree-svg');
      const vp = document.getElementById('tree-viewport');
      const sp = _clientToViewport(svg, e.clientX, e.clientY);

      line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('id', 'drag-edge');
      line.setAttribute('stroke', getComputedStyle(document.body).getPropertyValue('--im-text').trim());
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-dasharray', '6,3');
      line.setAttribute('pointer-events', 'none');
      line.setAttribute('x1', sp.x); line.setAttribute('y1', sp.y);
      line.setAttribute('x2', sp.x); line.setAttribute('y2', sp.y);
      vp.appendChild(line);

      const invalidSet = portType === 'parent'
        ? _treeDescendantSet(nodeUuid)
        : new Set([nodeUuid]);

      _portDrag = {
        portType, nodeUuid, origParentUuid: nodeParentUuid, invalidSet,
        childUuids: (nodeChildren || []).filter(c => !c.cross_chain).map(c => c.uuid),
        dragEdge: line
      };

      _updatePortDragHighlights(null);
    },
    onMove: ev => {
      const svg = document.getElementById('tree-svg');
      const sp2 = _clientToViewport(svg, ev.clientX, ev.clientY);
      line.setAttribute('x2', sp2.x); line.setAttribute('y2', sp2.y);
      const nodeG = _treeNodeFromPoint(ev.clientX, ev.clientY);
      _updatePortDragHighlights(nodeG ? nodeG.dataset.uuid : null);
    },
    onEnd: ev => {
      const nodeG = _treeNodeFromPoint(ev.clientX, ev.clientY);
      const targetUuid = nodeG ? nodeG.dataset.uuid : null;
      const drag = _portDrag;
      _portDrag = null;
      _cancelDragVisuals();

      if (targetUuid && drag && !drag.invalidSet.has(targetUuid)) {
        if (drag.portType === 'parent') {
          _commitParentDrop(drag.nodeUuid, targetUuid, drag.origParentUuid);
        } else {
          _confirmChildDrop(drag.childUuids, targetUuid);
        }
      }
    }
  });
}

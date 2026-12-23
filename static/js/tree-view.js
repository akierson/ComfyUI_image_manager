const TREE_MIN_SCALE = 0.2, TREE_MAX_SCALE = 4.0;
const TREE_IDENTITY_VIEW = Object.freeze({ scale: 1, panX: 0, panY: 0 });

window._treePanX = 0;
window._treePanY = 0;
window._treeScale = 1;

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

function _clampTreeScale(scale) {
  return Math.min(TREE_MAX_SCALE, Math.max(TREE_MIN_SCALE, scale));
}

// Scale and pan that centre `bbox` (viewport coordinates) in a width x height
// container, leaving `margin` px on every side where the scale limits allow.
function _computeTreeFit(bbox, width, height, margin) {
  if (!width || !height || !bbox.width || !bbox.height) return TREE_IDENTITY_VIEW;
  const scale = _clampTreeScale(Math.min((width - 2 * margin) / bbox.width, (height - 2 * margin) / bbox.height));
  return {
    scale,
    panX: (width - bbox.width * scale) / 2 - bbox.x * scale,
    panY: (height - bbox.height * scale) / 2 - bbox.y * scale
  };
}

function _zoomTreeAbout(view, newScale, mx, my) {
  const ratio = newScale / view.scale;
  return {
    scale: newScale,
    panX: mx - (mx - view.panX) * ratio,
    panY: my - (my - view.panY) * ratio
  };
}

function _setTreeView({ scale, panX, panY }) {
  window._treeScale = scale;
  window._treePanX = panX;
  window._treePanY = panY;
  _applyTreeTransform();
}

function _fitTreeToContainer(svg) {
  const vp = document.getElementById('tree-viewport');
  if (!vp) return;
  const { width, height } = svg.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(document.body).getPropertyValue('--im-space-4')) || 0;
  _setTreeView(_computeTreeFit(vp.getBBox(), width, height, margin));
}

function _resetTreeView() {
  _fitTreeToContainer(document.getElementById('tree-svg'));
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
    const newScale = _clampTreeScale(window._treeScale * factor);
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const view = { scale: window._treeScale, panX: window._treePanX, panY: window._treePanY };
    _setTreeView(_zoomTreeAbout(view, newScale, mx, my));
  }, { passive: false });
}

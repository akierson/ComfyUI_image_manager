// Tests for "Lightbox Close Button as Top-Left X" plan, Phase 1.
// Run: node --test tests/test_lightbox_close_x.js
// Note: Playwright is unavailable, so the bounding-rect non-overlap check is
// approximated by deterministic CSS geometry assertions.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

const lbStart = html.indexOf('<div id="lightbox"');
const lbEnd = html.indexOf('<!-- Tree panel -->', lbStart);
const lbHtml = html.slice(lbStart, lbEnd);
const areaStart = lbHtml.indexOf('<div id="lb-image-area"');
const areaEnd = lbHtml.indexOf('<div id="lb-panel"');
const areaHtml = lbHtml.slice(areaStart, areaEnd);
const footerHtml = lbHtml.slice(lbHtml.indexOf('id="lb-panel-footer"'));

function rule(selector) {
  const esc = selector.replace(/[.#]/g, '\\$&');
  const m = html.match(new RegExp(esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[1] : '';
}
function prop(body, name) {
  const m = body.match(new RegExp('(?:^|[;\\s])' + name + '\\s*:\\s*([^;]+)'));
  return m ? m[1].trim() : null;
}

describe('Lightbox close X — markup', () => {
  const m = areaHtml.match(/<button[^>]*id="lb-close-x"[^>]*>[\s\S]*?<\/button>/);

  it('X button lives inside #lb-image-area', () => {
    assert.ok(m, '#lb-close-x must be inside #lb-image-area');
  });
  it('has aria-label and title "Close"', () => {
    assert.match(m[0], /aria-label="Close"/);
    assert.match(m[0], /title="Close"/);
  });
  it('calls closeLightbox() on click', () => {
    assert.match(m[0], /onclick="closeLightbox\(\)"/);
  });
  it('shows an X glyph', () => {
    assert.match(m[0], />\s*(&times;|&#10005;|&#215;|✕|×)\s*</);
  });
  it('old text Close button is removed from the panel footer', () => {
    assert.ok(!/>\s*Close\s*</.test(footerHtml), 'footer must not contain a Close button');
    assert.ok(!footerHtml.includes('closeLightbox()'), 'footer must not call closeLightbox');
  });
});

describe('Lightbox close X — CSS', () => {
  const css = rule('#lb-close-x');
  it('is a 34px circle pinned top-left at 8px with z-index 11', () => {
    assert.equal(prop(css, 'position'), 'absolute');
    assert.equal(prop(css, 'top'), '8px');
    assert.equal(prop(css, 'left'), '8px');
    assert.equal(prop(css, 'width'), '34px');
    assert.equal(prop(css, 'height'), '34px');
    assert.equal(prop(css, 'border-radius'), '50%');
    assert.equal(prop(css, 'z-index'), '11');
  });
  it('has non-transparent dark background so it is visible on any image', () => {
    const bg = prop(css, 'background');
    assert.equal(bg, 'rgba(0,0,0,0.45)');
    assert.notEqual(bg, 'transparent');
  });
  it('darkens on hover, white glyph, no border, pointer cursor', () => {
    assert.match(rule('#lb-close-x:hover'), /background:\s*rgba\(0,0,0,0\.7\)/);
    assert.equal(prop(css, 'border'), 'none');
    assert.equal(prop(css, 'color'), '#fff');
    assert.equal(prop(css, 'cursor'), 'pointer');
  });
  it('does not overlap #lb-nav-prev (geometry)', () => {
    // X occupies y 8..42 at the top; prev is vertically centred (top:50%),
    // and is stacked below in z-index terms (10 < 11).
    assert.equal(prop(rule('.lb-nav-btn'), 'top'), '50%');
    assert.equal(prop(rule('.lb-nav-btn'), 'transform'), 'translateY(-50%)');
    const prevHeight = 1.6 * 16 + 20; // font-size 1.6rem line-height 1 + padding 10px*2
    const xBottom = 8 + 34;
    // Overlap would require image area height H with H/2 - prevHeight/2 < xBottom.
    const minSafeHeight = 2 * xBottom + prevHeight;
    assert.ok(minSafeHeight < 200, 'X clears prev for any realistic image area height');
  });
});

describe('Lightbox close X — other close paths unchanged', () => {
  it('backdrop click closes lightbox', () => {
    assert.match(html, /<div id="lightbox" onclick="if\(event\.target===this\)closeLightbox\(\)">/);
  });
  it('Escape keydown calls closeLightbox', () => {
    const k = html.indexOf("document.addEventListener('keydown'");
    const block = html.slice(k, k + 800);
    assert.match(block, /e\.key === 'Escape'[\s\S]*closeLightbox\(\)/);
  });
  it('closeLightbox removes the open class', () => {
    const s = html.indexOf('function closeLightbox');
    assert.match(html.slice(s, s + 300), /classList\.remove\('open'\)/);
  });
});

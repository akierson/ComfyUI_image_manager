// Vendored lucide icons (https://lucide.dev, ISC licence): one way to draw an icon in the plain-DOM UI.
// icon(name, {size}) returns an inline SVG string: 24x24 viewBox, stroke 2, currentColor, 16px by default.
(function () {
  var PATHS = {
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    'pencil': '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'settings': '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
    'folder': '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    'download': '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    'stethoscope': '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>'
  };

  // Frozen name map: callers use ICON_NAMES.check instead of a bare string.
  var ICON_NAMES = Object.freeze(Object.keys(PATHS).reduce(function (acc, key) {
    acc[key.replace(/-(\w)/g, function (_, c) { return c.toUpperCase(); })] = key;
    return acc;
  }, {}));

  function icon(name, opts) {
    if (!Object.prototype.hasOwnProperty.call(PATHS, name)) {
      throw new Error('Unknown icon "' + name + '". Known icons: ' + Object.keys(PATHS).join(', '));
    }
    var size = (opts && opts.size) || 16;
    return '<svg class="icon" xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
      ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + '</svg>';
  }

  // The size of an icon that sits beside text.
  var ICON_SIZE_SM = 14;

  // View-button state is carried by aria-pressed; the label is the same in both states and is
  // rewritten only to fill a new button or replace a progress text.
  function setViewLabel(btn, label, active) {
    if (btn.textContent !== label) btn.textContent = label;
    btn.setAttribute('aria-pressed', String(active));
  }

  // Dropdown trigger markup: a main icon followed by a small trailing chevron.
  function dropdownIcons(name, trailing) {
    var chevron = trailing || ICON_NAMES.chevronDown;
    return '<span data-icon="' + name + '">' + icon(name) + '</span> <span data-icon="' + chevron +
      '" data-icon-size="' + ICON_SIZE_SM + '">' + icon(chevron, { size: ICON_SIZE_SM }) + '</span>';
  }

  // Icon-only button markup for string templates: the label becomes the tooltip and accessible name.
  function iconButton(label, iconName, onclick) {
    return '<button title="' + label + '" aria-label="' + label + '" onclick="' + onclick + '">' +
      icon(iconName, { size: ICON_SIZE_SM }) + '</button>';
  }

  // Fill every [data-icon="name"] element (optional data-icon-size) with its svg; for static markup in index.html.
  // A [data-icon-pair="name [trailing]"] placeholder is replaced by dropdownIcons(name, trailing).
  function hydrateIcons(root) {
    var pairs = (root || document).querySelectorAll('[data-icon-pair]');
    for (var p = 0; p < pairs.length; p++) {
      var names = pairs[p].dataset.iconPair;
      if (names) pairs[p].outerHTML = dropdownIcons.apply(null, names.split(' '));
    }
    var els = (root || document).querySelectorAll('[data-icon]');
    for (var i = 0; i < els.length; i++) {
      var d = els[i].dataset;
      els[i].innerHTML = icon(d.icon, d.iconSize ? { size: Number(d.iconSize) } : undefined);
    }
  }

  if (typeof window !== 'undefined') {
    window.icon = icon;
    window.ICON_NAMES = ICON_NAMES;
    window.ICON_SIZE_SM = ICON_SIZE_SM;
    window.setViewLabel = setViewLabel;
    window.dropdownIcons = dropdownIcons;
    window.iconButton = iconButton;
    if (typeof document !== 'undefined') hydrateIcons(document);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { icon: icon, hydrateIcons: hydrateIcons, setViewLabel: setViewLabel, dropdownIcons: dropdownIcons, ICON_SIZE_SM: ICON_SIZE_SM, iconButton: iconButton, ICON_NAMES: ICON_NAMES };
})();

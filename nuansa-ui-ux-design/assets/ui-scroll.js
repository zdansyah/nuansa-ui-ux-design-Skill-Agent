/*!
 * ui-scroll.js — tidy edges for horizontal scrollers (filter chips, tabs, category rows).
 *
 *  - Sets data-overflow="start end" on the scroller so CSS fades only the side that hides
 *    content (see the .chips rules in references/components.md / starter/nuansa.css).
 *  - Keeps the selected item fully in view: on load, when aria-selected / aria-pressed /
 *    aria-checked / aria-current / .active changes, and when an item gets keyboard focus.
 *    Respects scroll-padding-inline, so the item lands outside the fade.
 *
 * Works on .chips, .tabs, .seg and any [data-scroller]. Auto-initializes on load;
 * call UIScroll.init(el) for scrollers added later. No dependencies, no layout changes.
 */
(function (global) {
  'use strict';

  var SCROLLERS = '.chips, .tabs, .seg, [data-scroller]';
  var SELECTED = '[aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"]), .active, .is-active';
  var reduce = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };

  function update(s) {
    var max = s.scrollWidth - s.clientWidth;
    var x = Math.abs(s.scrollLeft); // RTL scrolls with negative values
    var parts = [];
    if (max > 1 && x > 1) parts.push('start');
    if (max > 1 && x < max - 1) parts.push('end');
    var v = parts.join(' ');
    if (s.getAttribute('data-overflow') !== v) s.setAttribute('data-overflow', v);
  }

  function reveal(s, item, smooth) {
    if (!item || item === s || !s.contains(item) || s.scrollWidth <= s.clientWidth + 1) return;
    var cs = getComputedStyle(s);
    var padL = parseFloat(cs.scrollPaddingLeft) || 0;
    var padR = parseFloat(cs.scrollPaddingRight) || 0;
    var sr = s.getBoundingClientRect();
    var r = item.getBoundingClientRect();
    var dx = 0;
    if (r.left < sr.left + padL) dx = r.left - sr.left - padL;
    else if (r.right > sr.right - padR) dx = r.right - sr.right + padR;
    if (Math.abs(dx) > 1) s.scrollBy({ left: dx, behavior: smooth && !reduce.matches ? 'smooth' : 'auto' });
  }

  function itemOf(s, node) {
    while (node && node.parentElement !== s) node = node.parentElement;
    return node;
  }

  function init(s) {
    if (!s || s.__uiScroll) return;
    s.__uiScroll = true;
    var raf = 0;
    var revealed = false;
    var first = function () {
      if (revealed || !s.clientWidth) return;
      revealed = true;
      reveal(s, s.querySelector(SELECTED), false);
    };
    s.addEventListener('scroll', function () {
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(s); });
    }, { passive: true });
    s.addEventListener('focusin', function (e) { reveal(s, itemOf(s, e.target), true); });
    if (global.ResizeObserver) new ResizeObserver(function () { first(); update(s); }).observe(s);
    if (global.MutationObserver) {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (muts[i].type === 'attributes' && t !== s && t.matches && t.matches(SELECTED)) { reveal(s, itemOf(s, t), true); break; }
        }
        update(s);
      }).observe(s, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current', 'class'] });
    }
    first();
    update(s);
  }

  function initAll(root) {
    var list = (root || document).querySelectorAll(SCROLLERS);
    for (var i = 0; i < list.length; i++) init(list[i]);
  }

  global.UIScroll = { init: init, initAll: initAll, reveal: function (s, item) { reveal(s, item, true); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initAll(); });
  else initAll();
})(window);

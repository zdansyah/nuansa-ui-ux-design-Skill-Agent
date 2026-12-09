#!/usr/bin/env node
/**
 * device_check.js — check pages on emulated phones and tablets (touch, pixel ratio, mobile
 * browser, portrait and landscape), for the problems a resized desktop window never shows.
 * Complements responsive_check.js (layout + design at 4 widths); see
 * references/tablet-layout.md and references/mobile-app.md.
 *
 * Usage:
 *   node device_check.js --url http://localhost:8000 --paths / /pesanan /pengaturan
 *   node device_check.js --url http://localhost:8000 --paths-file REDESIGN-CHECKLIST.md --devices tablets
 *   node device_check.js --url http://localhost:8000 --paths /pesanan/42 --standalone
 *
 * Options:
 *   --url <base>         Base URL (http(s):// or file://). Required.
 *   --paths <p...>       Paths joined to the base URL (default: just the base URL).
 *   --paths-file <file>  One path per line, or the "--paths …" line of REDESIGN-CHECKLIST.md.
 *   --devices <set>      default | quick | phones | tablets | all | comma-separated names
 *                        (see --list). default = 2 phones, phone landscape, small tablet,
 *                        iPad mini + iPad Air in both orientations, iPad Pro landscape.
 *   --list               Print the device names and exit.
 *   --storage <file>     Playwright storageState JSON (logged-in session from login_state.js).
 *   --out <dir>          Screenshots + report.json (default: ui-devices).
 *   --wait <ms>          Extra wait after load (default: 400).
 *   --full-page          Full-page screenshots (default: the screen only, as the user sees it).
 *   --standalone         Pretend to be the installed app (display-mode: standalone is reported
 *                        as matching to scripts): sub-pages must have their own back button.
 *   --no-keyboard        Skip the on-screen keyboard simulation.
 *   --no-rotate          Skip the "rotate keeps typed input" check.
 *
 * Per page and device it reports (issues fail; "info" lines are advice):
 *   - horizontal page overflow on the device
 *   - viewport meta missing, or zoom disabled (maximum-scale=1 / user-scalable=no)
 *   - touch targets under 32px (info: 32–43px, aim for 44px); inline text links are exempt
 *   - inputs under 16px text on iPhone (Safari zooms the page on focus; info on iPad)
 *   - fixed/sticky bars taking more than 25% of a short (landscape phone) screen or 33% of any screen
 *   - the end of the page hidden behind a fixed bottom bar (missing bottom padding)
 *   - two navigations visible at once (bottom nav + rail/sidebar)
 *   - tablets (≥ 600px wide): paragraphs with lines over ~90 characters, form fields wider
 *     than 720px, three or more cards stacked in one column wider than 720px (use a grid or two
 *     panes), buttons wider than 560px, sheets/dialogs wider than 720px
 *   - actions that only appear on hover (no way to reach them on touch)
 *   - "rotate your device" messages (orientation lock)
 *   - viewport-fit=cover without any env(safe-area-inset-*) (content under the notch)
 *   - on-screen keyboard (phones): the focused field hidden or covered by a fixed bar
 *   - rotation (phone/tablet pairs): typed text in a field lost after rotating
 *   - --standalone: no back button on a sub-page
 *   - info: 100vh used for full-height layouts (use 100dvh), native dialogs, page errors
 * Opt out per element with [data-no-device-check].
 * Exit code 1 when any issue is found.
 */
const fs = require('fs');
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  console.error('Playwright not found. Install with `npm i -D playwright && npx playwright install chromium`.');
  process.exit(2);
}

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  // iPadOS Safari reports a Mac user agent; touch + mobile viewport still apply.
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  androidTab: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
};

// CSS px. pair = the same device in the other orientation (used by the rotation check).
const DEVICES = {
  'android-small':     { w: 360,  h: 780,  dpr: 3,     ua: 'android',    kind: 'phone' },
  'iphone-15':         { w: 393,  h: 852,  dpr: 3,     ua: 'iphone',     kind: 'phone', pair: 'iphone-15-land' },
  'pixel-8':           { w: 412,  h: 915,  dpr: 2.625, ua: 'android',    kind: 'phone' },
  'iphone-15-land':    { w: 852,  h: 393,  dpr: 3,     ua: 'iphone',     kind: 'phone', landscape: true },
  'tablet-small':      { w: 600,  h: 960,  dpr: 2,     ua: 'androidTab', kind: 'tablet' },            // small tablet, split view, foldable
  'galaxy-tab-s9':     { w: 640,  h: 1024, dpr: 2.5,   ua: 'androidTab', kind: 'tablet' },
  'ipad-mini':         { w: 768,  h: 1024, dpr: 2,     ua: 'ipad',       kind: 'tablet', pair: 'ipad-mini-land' },
  'ipad-mini-land':    { w: 1024, h: 768,  dpr: 2,     ua: 'ipad',       kind: 'tablet', landscape: true },
  'ipad-air':          { w: 820,  h: 1180, dpr: 2,     ua: 'ipad',       kind: 'tablet', pair: 'ipad-air-land' },
  'ipad-air-land':     { w: 1180, h: 820,  dpr: 2,     ua: 'ipad',       kind: 'tablet', landscape: true },
  'ipad-pro-13':       { w: 1024, h: 1366, dpr: 2,     ua: 'ipad',       kind: 'tablet' },
  'ipad-pro-13-land':  { w: 1366, h: 1024, dpr: 2,     ua: 'ipad',       kind: 'tablet', landscape: true },
};
const SETS = {
  default: ['android-small', 'iphone-15', 'iphone-15-land', 'tablet-small', 'ipad-mini', 'ipad-mini-land', 'ipad-air', 'ipad-air-land', 'ipad-pro-13-land'],
  quick: ['iphone-15', 'iphone-15-land', 'ipad-air', 'ipad-air-land'],
  phones: ['android-small', 'iphone-15', 'pixel-8', 'iphone-15-land'],
  tablets: ['tablet-small', 'galaxy-tab-s9', 'ipad-mini', 'ipad-mini-land', 'ipad-air', 'ipad-air-land', 'ipad-pro-13', 'ipad-pro-13-land'],
  all: Object.keys(DEVICES),
};

function parseArgs(argv) {
  const a = { paths: [], devices: 'default', out: 'ui-devices', wait: 400, fullPage: false, keyboard: true, rotate: true, standalone: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--paths-file') {
      const txt = fs.readFileSync(next(), 'utf8');
      const m = txt.match(/--paths ([^`\n]+)/);
      (m ? m[1].trim().split(/\s+/) : txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))).forEach((p) => a.paths.push(p));
    }
    else if (k === '--devices') a.devices = next();
    else if (k === '--list') a.list = true;
    else if (k === '--storage') a.storage = next();
    else if (k === '--out') a.out = next();
    else if (k === '--wait') a.wait = Number(next());
    else if (k === '--full-page') a.fullPage = true;
    else if (k === '--standalone') a.standalone = true;
    else if (k === '--no-keyboard') a.keyboard = false;
    else if (k === '--no-rotate') a.rotate = false;
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

function resolveDevices(spec) {
  const names = SETS[spec] || spec.split(',').map((s) => s.trim()).filter(Boolean);
  const bad = names.filter((n) => !DEVICES[n]);
  if (bad.length) { console.error(`Unknown device(s): ${bad.join(', ')}. Use --list.`); process.exit(2); }
  return names;
}

function joinUrl(base, p) {
  if (!p) return base;
  if (/^[a-z]+:\/\//i.test(p)) return p;
  return base.replace(/\/+$/, '') + '/' + p.replace(/^\/+/, '');
}
const slug = (u) => u.replace(/^[a-z]+:\/\//i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80) || 'page';

// Injected before any page script: pretend to be the installed app.
function standaloneInit() {
  const orig = window.matchMedia.bind(window);
  window.matchMedia = (q) => {
    if (/display-mode\s*:\s*standalone/.test(q)) {
      const m = orig('(min-width: 0px)');
      return Object.assign(Object.create(Object.getPrototypeOf(m)), { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } });
    }
    return orig(q);
  };
  try { Object.defineProperty(navigator, 'standalone', { get: () => true }); } catch (e) { /* ignore */ }
  document.addEventListener('DOMContentLoaded', () => document.documentElement.classList.add('is-standalone'));
}

/* ------------------------------------------------------------------ */
/* In-page analysis (runs in the browser)                              */
/* ------------------------------------------------------------------ */
function analyze(opt) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = { info: [] };
  const skip = (el) => !!el.closest('[data-no-device-check]');
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const describe = (el) => {
    let d = el.tagName.toLowerCase();
    if (el.id) d += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) d += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    const t = (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return t ? `${d} "${t}"` : d;
  };

  // Viewport meta
  const vm = document.querySelector('meta[name="viewport"]');
  const vmc = vm ? (vm.getAttribute('content') || '').toLowerCase() : '';
  out.viewport = { present: !!vm, content: vmc,
    zoomDisabled: /user-scalable\s*=\s*(no|0)/.test(vmc) || /maximum-scale\s*=\s*(1(\.0+)?|0?\.\d+)\b/.test(vmc),
    cover: /viewport-fit\s*=\s*cover/.test(vmc) };

  // Overflow
  // Compared with the device width: on a mobile browser a too-wide page makes the layout
  // viewport (innerWidth) grow and the page zoom out, so innerWidth alone hides the overflow.
  const devW = opt.deviceWidth || vw;
  const docW = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0, vw);
  out.overflow = docW > devW + 1 ? docW - devW : 0;
  out.zoomedOut = vw > devW + 1;
  if (out.overflow) {
    out.overflowing = [];
    for (const el of document.querySelectorAll('body *')) {
      if (out.overflowing.length >= 3) break;
      const r = el.getBoundingClientRect();
      if (r.right > devW + 1 && r.width > 0 && visible(el) && !el.closest('[data-no-device-check]')) {
        let p = el.parentElement, inScroller = false;
        while (p && p !== document.body) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') { inScroller = true; break; } p = p.parentElement; }
        if (!inScroller) out.overflowing.push(describe(el));
      }
    }
  }

  // Touch targets
  const interactive = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=link], [role=menuitem], [role=switch], [role=checkbox], summary')]
    .filter((el) => visible(el) && !skip(el));
  out.small = []; out.smallSoft = 0;
  for (const el of interactive) {
    // Inline text links inside running text are exempt (WCAG 2.5.8 exception).
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && /^(P|LI|SPAN|TD|DD|SMALL|LABEL)$/.test(el.parentElement.tagName) && (el.parentElement.innerText || '').trim().length > (el.innerText || '').trim().length + 15) continue;
    // Checkbox/radio: the label is the target.
    if (el.tagName === 'INPUT' && /checkbox|radio/.test(el.type) && (el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)))) continue;
    const r = el.getBoundingClientRect();
    const m = Math.min(r.width, r.height);
    if (m < 32) out.small.push(`${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    else if (m < 44) out.smallSoft++;
  }

  // iOS input zoom
  out.smallInputs = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=submit]):not([type=button]), select, textarea')) {
    if (!visible(el) || skip(el)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 16) out.smallInputs.push(`${describe(el)} ${fs}px`);
  }

  // Fixed / sticky bars
  const bars = [];
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (!visible(el) || skip(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.5 || r.height > vh * 0.9) continue;           // side rails, overlays
    if (r.bottom <= 0 || r.top >= vh) continue;
    if (el.closest('dialog, [role=dialog], [aria-modal=true]')) continue;
    // Only the outermost bar counts.
    if (bars.some((b) => b.el.contains(el))) continue;
    for (let i = bars.length - 1; i >= 0; i--) if (el.contains(bars[i].el)) bars.splice(i, 1);
    const atTop = r.top <= vh * 0.3, atBottom = r.bottom >= vh * 0.7;
    if (!atTop && !atBottom) continue;
    bars.push({ el, top: r.top, bottom: r.bottom, h: Math.min(r.bottom, vh) - Math.max(r.top, 0), atBottom: atBottom && !atTop, fixed: s.position === 'fixed', d: describe(el) });
  }
  const barH = bars.reduce((a, b) => a + b.h, 0);
  out.bars = { share: Math.round((barH / vh) * 100), list: bars.map((b) => `${b.d} ${Math.round(b.h)}px`) };

  // End of page hidden behind a fixed bottom bar
  const bottomBar = bars.filter((b) => b.atBottom && b.fixed).sort((a, b) => a.top - b.top)[0];
  out.hiddenEnd = null;
  if (bottomBar) {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const barTop = bottomBar.el.getBoundingClientRect().top;
    let lastBottom = 0, lastEl = null;
    for (const el of document.querySelectorAll('body *')) {
      if (bottomBar.el.contains(el) || el.contains(bottomBar.el)) continue;
      if (el.children.length && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA|IMG|P|LI|H[1-6]|TD|LABEL)$/.test(el.tagName)) continue;
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || el.closest('dialog, [role=dialog], [hidden]')) continue;
      let p = el.parentElement, inFixed = false;
      while (p && p !== document.body) { const ps = getComputedStyle(p).position; if (ps === 'fixed' || ps === 'sticky') { inFixed = true; break; } p = p.parentElement; }
      if (inFixed || !visible(el) || !(el.innerText || el.value || el.tagName === 'IMG')) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > lastBottom) { lastBottom = r.bottom; lastEl = el; }
    }
    if (lastEl && lastBottom > barTop + 4) out.hiddenEnd = `${describe(lastEl)} ends ${Math.round(lastBottom - barTop)}px under ${bottomBar.d}`;
    window.scrollTo(0, 0);
  }

  // Two navigations at once
  const navLike = (el) => el.querySelectorAll('a[href], button').length >= 3;
  let bottomNav = null, sideNav = null;
  for (const el of document.querySelectorAll('nav, [role=navigation], aside, .bottom-nav, .nav-rail, .sidebar')) {
    if (!visible(el) || !navLike(el) || skip(el)) continue;
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if ((s.position === 'fixed' || s.position === 'sticky') && r.bottom >= vh - 4 && r.height < 140 && r.width > vw * 0.5) bottomNav = bottomNav || el;
    if (r.left <= 4 && r.height >= vh * 0.6 && r.width < vw * 0.4 && r.width >= 56) sideNav = sideNav || el;
  }
  out.twoNavs = bottomNav && sideNav && !bottomNav.contains(sideNav) && !sideNav.contains(bottomNav) ? `${describe(bottomNav)} + ${describe(sideNav)}` : null;

  // Tablet stretch checks
  out.longLines = []; out.wideFields = []; out.stretched = []; out.wideButtons = []; out.wideSheets = [];
  if (vw >= 600) {
    for (const el of document.querySelectorAll('p, li, dd, blockquote')) {
      if (!visible(el) || skip(el) || el.closest('table, pre, code, nav')) continue;
      const text = (el.innerText || '').trim();
      if (text.length < 160) continue;
      const fsz = parseFloat(getComputedStyle(el).fontSize) || 16;
      const chars = Math.round(el.getBoundingClientRect().width / (fsz * 0.5));
      if (chars > 90) out.longLines.push({ d: describe(el), chars });
    }
    for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea')) {
      if (!visible(el) || skip(el) || el.closest('table, [role=search], .search, header')) continue;
      const w = el.getBoundingClientRect().width;
      if (w > 720) out.wideFields.push(`${describe(el)} ${Math.round(w)}px`);
    }
    const isCard = (el) => {
      const s = getComputedStyle(el);
      const bg = s.backgroundColor, hasBg = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
      return (parseFloat(s.borderRadius) > 0 && (hasBg || s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0));
    };
    const seen = new Set();
    for (const parent of document.querySelectorAll('body *')) {
      if (seen.has(parent) || skip(parent)) continue;
      const pw = parent.getBoundingClientRect().width;
      if (pw <= 720) continue;
      const kids = [...parent.children].filter((k) => !k.matches('input, select, textarea, button, a, label, img, svg, video, canvas, hr, h1, h2, h3, h4, h5, h6, p') && visible(k) && isCard(k) && k.getBoundingClientRect().height < 420);
      if (kids.length < 3) continue;
      const wide = kids.filter((k) => k.getBoundingClientRect().width > 720);
      if (wide.length < 3) continue;
      const lefts = new Set(wide.map((k) => Math.round(k.getBoundingClientRect().left)));
      if (lefts.size !== 1) continue;                                      // side-by-side = a grid already
      seen.add(parent);
      out.stretched.push(`${wide.length} cards ${Math.round(wide[0].getBoundingClientRect().width)}px wide in one column (${describe(parent)})`);
      if (out.stretched.length >= 3) break;
    }
    for (const el of document.querySelectorAll('button, .btn, [role=button], a.button, input[type=submit]')) {
      if (!visible(el) || skip(el)) continue;
      const w = el.getBoundingClientRect().width;
      if (w > 560) out.wideButtons.push(`${describe(el)} ${Math.round(w)}px`);
    }
    for (const el of document.querySelectorAll('dialog[open], [role=dialog], [aria-modal=true], .bottom-sheet, .sheet')) {
      if (!visible(el) || skip(el)) continue;
      const w = el.getBoundingClientRect().width;
      if (w > 720) out.wideSheets.push(`${describe(el)} ${Math.round(w)}px`);
    }
  }

  // Hover-only actions (rules that reveal something on :hover, active on this device)
  out.hoverOnly = [];
  out.vh100 = 0;
  let safeEnv = false;
  const mediaOk = (rule) => { let p = rule.parentRule; while (p) { if (p.media && !matchMedia(p.media.mediaText).matches) return false; p = p.parentRule; } return true; };
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && rule.cssRules.length && !(rule instanceof CSSStyleRule)) { walk(rule.cssRules); continue; }
      if (!(rule instanceof CSSStyleRule)) continue;
      const css = rule.style.cssText;
      if (/safe-area-inset/.test(css)) safeEnv = true;
      if (/(^|[^-])(min-)?height\s*:\s*100vh/.test(css)) out.vh100++;
      if (!/:hover/.test(rule.selectorText) || !mediaOk(rule)) continue;
      const reveals = /opacity\s*:\s*1|visibility\s*:\s*visible|display\s*:\s*(block|flex|inline|grid|inline-flex|inline-block)/.test(css);
      if (!reveals) continue;
      for (const sel of rule.selectorText.split(',')) {
        if (!/:hover\s+\S|:hover\s*>/.test(sel)) continue;                 // ".row:hover .actions": something else appears
        let base; try { base = sel.replace(/:hover/g, ''); document.querySelector(base); } catch (e) { continue; }
        for (const el of [...document.querySelectorAll(base)].slice(0, 20)) {
          if (skip(el)) continue;
          const s = getComputedStyle(el);
          const hidden = Number(s.opacity) === 0 || s.visibility === 'hidden' || s.display === 'none';
          const hasAction = el.matches('a, button, [role=button]') || el.querySelector('a, button, [role=button]');
          if (hidden && hasAction) { out.hoverOnly.push(`${describe(el)} (CSS "${sel.trim().slice(0, 60)}")`); break; }
        }
        if (out.hoverOnly.length >= 3) break;
      }
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch (e) { /* cross-origin */ } }
  for (const el of document.querySelectorAll('[style]')) if (/safe-area-inset/.test(el.getAttribute('style'))) safeEnv = true;
  out.safeArea = { cover: out.viewport.cover, usesEnv: safeEnv };

  // Orientation lock message
  const bodyText = (document.body ? document.body.innerText : '').slice(0, 20000);
  const rot = bodyText.match(/(rotate your (device|phone|screen)|putar (perangkat|hp|layar|ponsel)|use (portrait|landscape) mode|gunakan mode (potret|lanskap))/i);
  out.rotateMsg = rot ? rot[0] : null;

  // Back affordance (standalone check)
  if (opt.standalone) {
    const backRe = /back|kembali|balik|←|‹|chevron-left|arrow-left|arrow_back/i;
    out.hasBack = [...document.querySelectorAll('a[href], button, [role=button]')].some((el) => {
      if (!visible(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.top > 160) return false;
      const sig = [el.getAttribute('aria-label'), el.getAttribute('title'), el.innerText, el.className && String(el.className), el.getAttribute('onclick'), el.getAttribute('data-action'), el.innerHTML.slice(0, 300)].join(' ');
      return backRe.test(sig);
    });
  }
  return out;
}

// Keyboard simulation: the viewport shrinks to ~55% (like an on-screen keyboard); each
// focused field must be on screen and not covered by a fixed bar.
async function keyboardCheck(page, dev) {
  const fields = await page.$$('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=range]):not([type=file]), textarea');
  const problems = [];
  const kbH = Math.round(dev.h * 0.55);
  let n = 0;
  for (const f of fields) {
    if (n >= 3) break;
    if (!(await f.isVisible().catch(() => false))) continue;
    n++;
    await page.setViewportSize({ width: dev.w, height: kbH });
    await f.focus().catch(() => {});
    await f.evaluate((el) => el.scrollIntoView({ block: 'nearest' })).catch(() => {});
    await page.waitForTimeout(120);
    const res = await f.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute('aria-label') || el.name || el.id || el.placeholder || el.type || 'field').slice(0, 30);
      if (r.bottom <= 0 || r.top >= innerHeight) return `field "${name}" is off screen with the keyboard open`;
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 40)));
      const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(x, y);
      if (hit && hit !== el && !el.contains(hit) && !(hit.tagName === 'LABEL' && hit.control === el)) {
        let p = hit, fixed = false;
        while (p && p !== document.body) { const s = getComputedStyle(p).position; if (s === 'fixed' || s === 'sticky') { fixed = true; break; } p = p.parentElement; }
        if (fixed) return `field "${name}" is covered by a fixed bar (${hit.tagName.toLowerCase()}${hit.className && typeof hit.className === 'string' ? '.' + hit.className.trim().split(/\s+/)[0] : ''}) with the keyboard open`;
      }
      return null;
    }).catch(() => null);
    if (res) problems.push(res);
    await f.evaluate((el) => el.blur()).catch(() => {});
  }
  await page.setViewportSize({ width: dev.w, height: dev.h });
  return problems;
}

// Rotation: type into the first plain text field, rotate, check the text is still there.
async function rotateCheck(page, dev, other) {
  const field = await page.$('input[type=text]:not([readonly]):not([disabled]), input:not([type]):not([readonly]):not([disabled]), input[type=search]:not([readonly]), textarea:not([readonly]):not([disabled])');
  if (!field || !(await field.isVisible().catch(() => false))) return null;
  const marker = 'uji-rotasi';
  await field.fill(marker).catch(() => {});
  await page.setViewportSize({ width: other.w, height: other.h });
  await page.waitForTimeout(400);
  const still = await page.evaluate((m) => [...document.querySelectorAll('input, textarea')].some((el) => el.value === m), marker).catch(() => true);
  await page.setViewportSize({ width: dev.w, height: dev.h });
  await field.fill('').catch(() => {});
  return still ? null : 'typed text was lost after rotating the device (the page re-rendered or reloaded on resize)';
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.url && !args.list)) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.help ? 0 : 2);
  }
  if (args.list) {
    for (const [n, d] of Object.entries(DEVICES)) console.log(`${n.padEnd(18)} ${String(d.w).padStart(4)}×${String(d.h).padEnd(5)} ${d.kind}${d.landscape ? ' (landscape)' : ''}`);
    console.log(`\nSets: ${Object.entries(SETS).map(([k, v]) => `${k} (${v.length})`).join(', ')}`);
    return;
  }
  const names = resolveDevices(args.devices);
  const urls = (args.paths.length ? args.paths : ['']).map((p) => joinUrl(args.url, p));
  fs.mkdirSync(args.out, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  let issues = 0;

  for (const url of urls) {
    const isRoot = (() => { try { return /^\/?(index\.html?)?$/.test(new URL(url).pathname); } catch (e) { return true; } })();
    for (const name of names) {
      const dev = DEVICES[name];
          const context = await browser.newContext({
        viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, isMobile: true, hasTouch: true,
        userAgent: UA[dev.ua], bypassCSP: true, ...(args.storage ? { storageState: args.storage } : {}),
      });
      if (args.standalone) await context.addInitScript(standaloneInit);
      const page = await context.newPage();
      const dialogs = [], errors = [];
      page.on('dialog', (d) => { dialogs.push(`${d.type()}: ${d.message().slice(0, 60)}`); d.dismiss().catch(() => {}); });
      page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 120)));
      // Never send writes while checking.
      await page.route('**/*', (r) => (['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.request().method()) ? r.abort() : r.continue()));
      let status = null;
      try {
        const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
        status = resp ? resp.status() : null;
      } catch (e) {
        try { await page.goto(url, { waitUntil: 'load', timeout: 30000 }); } catch (e2) { errors.push('navigation failed: ' + e2.message.slice(0, 80)); }
      }
      await page.waitForTimeout(args.wait);
      let r;
      try { r = await page.evaluate(analyze, { standalone: args.standalone, deviceWidth: dev.w }); } catch (e) { r = { info: [], error: e.message }; }
      const shot = path.join(args.out, `${slug(url)}-${name}.png`);
      await page.screenshot({ path: shot, fullPage: args.fullPage }).catch(() => {});

      const list = [], info = [];
      if (r.error) list.push(`could not analyze the page: ${r.error.slice(0, 100)}`);
      else {
        if (!r.viewport.present) list.push('no <meta name="viewport"> — phones render a zoomed-out desktop page');
        if (r.viewport.zoomDisabled) list.push(`zoom is disabled (${r.viewport.content}) — never disable pinch-zoom (WCAG 1.4.4)`);
        if (r.overflow) list.push(`page is ${r.overflow}px wider than the screen (${r.zoomedOut ? 'the browser zooms the whole page out' : 'it scrolls sideways'})${r.overflowing && r.overflowing.length ? ` — ${r.overflowing.join(', ')}` : ''}`);
        if (r.small.length) list.push(`${r.small.length} touch target(s) under 32px: ${r.small.slice(0, 4).join('; ')} — make them ≥ 44px (padding or min-height)`);
        if (r.smallSoft) info.push(`${r.smallSoft} touch target(s) 32–43px — aim for 44px on touch screens`);
        if (dev.ua === 'iphone' && r.smallInputs.length) list.push(`${r.smallInputs.length} input(s) under 16px text: ${r.smallInputs.slice(0, 3).join('; ')} — Safari zooms the page on focus; use 16px on touch screens`);
        if (dev.ua === 'ipad' && r.smallInputs.length) info.push(`${r.smallInputs.length} input(s) under 16px text (${r.smallInputs[0]}) — fine for iPad Safari, but the same CSS zooms on iPhones; keep 16px where (hover: none)`);
        const limit = dev.h < 500 ? 25 : 33;
        if (r.bars.share > limit) list.push(`fixed/sticky bars take ${r.bars.share}% of the screen height (max ${limit}%${dev.h < 500 ? ' on a short landscape screen' : ''}): ${r.bars.list.join(', ')} — shrink the app bar, hide the bottom bar on scroll, don't stack sticky bars`);
        if (r.hiddenEnd) list.push(`end of the page hidden behind the bottom bar: ${r.hiddenEnd} — add bottom padding equal to the bar height (+ safe area)`);
        if (r.twoNavs) list.push(`two navigations visible at once: ${r.twoNavs} — show one per size class (tablet-layout.md → Navigation)`);
        if (r.longLines.length) list.push(`${r.longLines.length} paragraph(s) with lines of ~${Math.max(...r.longLines.map((x) => x.chars))} characters (e.g. ${r.longLines[0].d}) — limit reading text to ~70ch (.measure)`);
        if (r.wideFields.length) list.push(`${r.wideFields.length} form field(s) wider than 720px: ${r.wideFields.slice(0, 3).join('; ')} — forms max 560–640px (.form-width)`);
        if (r.stretched.length) list.push(`stretched single column: ${r.stretched.join('; ')} — use a grid (.feed) or two panes (.list-detail) on tablets`);
        if (r.wideButtons.length) list.push(`${r.wideButtons.length} button(s) wider than 560px: ${r.wideButtons.slice(0, 3).join('; ')} — full-width buttons only on phones`);
        if (r.wideSheets.length) list.push(`sheet/dialog wider than 720px: ${r.wideSheets.join('; ')} — cap at 640px or use a centered dialog / side sheet`);
        if (r.hoverOnly.length) list.push(`action(s) only visible on hover, unreachable on touch: ${r.hoverOnly.join('; ')} — show them where (hover: none) or put them in a menu`);
        if (r.rotateMsg) list.push(`orientation message "${r.rotateMsg}" — don't lock orientation (WCAG 1.3.4); adapt the layout instead`);
        if (r.safeArea.cover && !r.safeArea.usesEnv) list.push('viewport-fit=cover without env(safe-area-inset-*) — content and bars go under the notch / home indicator');
        if (args.standalone && !isRoot && r.hasBack === false) list.push('no back button near the top — the installed app has no browser back; add one to the app bar');
        if (r.vh100) info.push(`${r.vh100} CSS rule(s) use 100vh — use 100dvh so the mobile address bar doesn't cut the bottom off`);
      }
      if (args.keyboard && dev.kind === 'phone' && !dev.landscape && !r.error) list.push(...(await keyboardCheck(page, dev)));
      if (args.rotate && dev.pair && names.includes(dev.pair) && !r.error) {
        const rot = await rotateCheck(page, dev, DEVICES[dev.pair]);
        if (rot) list.push(rot);
      }
      if (dialogs.length) info.push(`native dialog(s) on load: ${dialogs.join('; ')}`);
      if (errors.length) info.push(`page error(s): ${errors.slice(0, 2).join('; ')}`);
      if (status && status >= 400) info.push(`HTTP ${status}`);

      issues += list.length;
      report.push({ url, device: name, size: `${dev.w}x${dev.h}`, status, screenshot: shot, issues: list, info, raw: r });
      console.log(`${list.length ? '✗' : '✓'} ${url} @ ${name} (${dev.w}×${dev.h})`);
      list.forEach((l) => console.log('    ' + l));
      info.forEach((l) => console.log('    (info) ' + l));
      await context.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(args.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n${issues ? issues + ' issue(s) found' : 'No issues found'} — device screenshots + report.json in ${path.resolve(args.out)}`);
  process.exit(issues ? 1 : 0);
})();

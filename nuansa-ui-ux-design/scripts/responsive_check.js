#!/usr/bin/env node
/**
 * responsive_check.js — screenshot pages at several widths and detect layout breakage.
 *
 * Usage:
 *   node responsive_check.js --url http://localhost:8000 --paths / /login /admin/users
 *   node responsive_check.js --url file:///abs/path/index.html
 *   node responsive_check.js --url http://localhost:3000 --paths /admin --widths 360,768,1280 --out ./ui-check
 *
 * Options:
 *   --url <base>         Base URL (http(s):// or file://). Required.
 *   --paths <p...>       Paths joined to the base URL (default: just the base URL).
 *   --paths-file <file>  Read paths from a file: one per line, or the "--paths …" line of the
 *                        REDESIGN-CHECKLIST.md written by find_pages.py (checks every route).
 *   --widths <list>      Comma-separated viewport widths (default: 375,768,1024,1280,1440: phone,
 *                        tablet portrait, tablet landscape / small laptop, laptop, desktop).
 *                        An entry may be WxH for its own height, e.g. 844x390 (phone on its side).
 *   --matrix             Widths 320,360,390,768,1024,1366,1920 plus 844x390: the wider sweep.
 *   --dark               Check the dark theme (screenshots end in -dark): emulates the system setting,
 *                        then tries data-theme / data-bs-theme / class "dark". A page that stays
 *                        light is an issue, never a silent pass. Contrast needs axe-core.
 *   --height <px>        Viewport height (default: 900).
 *   --out <dir>          Output dir for screenshots + report.json (default: ./responsive-report).
 *   --wait <ms>          Extra wait after load, for animations/data (default: 500).
 *   --cookie <k=v>       Cookie to set (repeatable), e.g. to stay logged in.
 *   --storage <file>     Playwright storageState JSON (logged-in session).
 *   --no-full-page       Viewport-only screenshots.
 *   --no-text            Report the text budget as info only (for content-heavy pages).
 *   --no-design          Report the design-discipline checks as info only.
 *   --no-a11y            Skip the axe-core accessibility audit.
 *   --no-perf            Skip performance metrics.
 *   --slow               Throttle CPU/network for the performance pass.
 *   --stress             Add a stress-test pass per width (long text, big numbers).
 *
 * Detects, per page and width:
 *   - horizontal page overflow (document wider than viewport) and the elements causing it
 *   - overlapping interactive elements (buttons/links/inputs covering each other)
 *   - clipped text (overflow hidden without ellipsis)
 *   - touch targets smaller than 32px on widths <= 480
 *   - forced desktop layout on widths <= 1023: sentences squeezed into narrow columns, text under
 *     12px on phones, a sidebar still beside the content on a phone (re-arrange, don't shrink)
 *   - card text over 15 words (descriptions in cards/tiles are 1–2 lines; part of the text budget)
 *   - first screen: page title below the fold, main action not visible without scrolling (≥ 1024px);
 *     reports the three most prominent elements ("seen first") and the share of quiet space
 *     measured on the screenshot (< 35% with real content = crowded)
 *   - icons: more than one icon set (or emoji as UI icons), > 3 icon sizes, > 2 stroke widths
 *   - button system: > 3 button heights or > 2 corner styles on a page, and across pages (site-wide
 *     summary at the end when 2+ pages are checked: login vs dashboard vs settings must match)
 *   - cramped controls: a button/chip label closer than ~25% of the control height to its edge, or
 *     wrapping to two lines; side-by-side controls with different heights
 *   - design discipline: > 2 font families (mono for code/numbers exempt), > 8 font sizes, > 4 weights,
 *     padding/margin/gap values off the 4px scale, strong accent color over ~25% of the first
 *     screen or > 2 competing accent hues (60-30-10), > 2 different filled/primary buttons in the
 *     first screen, headings that don't step down in size or an h1 barely bigger than body text.
 *     Opt out per element with [data-no-design-check]; --no-design reports them as info only.
 *   - horizontal scrollers (chips, tabs, categories): selected item cut off or hidden, first item
 *     touching the screen edge, no scroll-snap and no edge fade, focus rings clipped by the scroll box
 *   - near-miss alignment on widths >= 1024 (edges 2–6px off a shared alignment line)
 *   - text budget: words in the first viewport (> 80 on phones = too wordy; aim ≤ 60), paragraphs over
 *     30 words, buttons over 3 words, headings over 10 words. Long-form content inside
 *     <article>, [data-long-text], .prose, tables or code is exempt. Disable with --no-text.
 *   - accessibility (WCAG 2.2 A/AA via axe-core, at the smallest and largest width): contrast, missing labels/alt,
 *     heading order, ARIA misuse, focusable hidden elements… Needs `npm i -D axe-core`
 *     (looked up from the project, the script folder, or global modules); skipped with a
 *     hint if missing. Disable with --no-a11y.
 *   - performance (once per page, at the first width): LCP, CLS, total blocking time,
 *     page weight by type, oversized/unsized/eager offscreen images, web fonts.
 *     Add --slow to emulate a mid-range phone on 4G (4× CPU, ~1.6 Mbps). Disable with --no-perf.
 *   - number formatting: malformed digit grouping ("45,6370"-style groups, "637,73.83", "05k") is an
 *     issue; English/Indonesian grouping mismatched with <html lang> and big unformatted numbers
 *     are info. Mark exceptions with data-no-number-check.
 *   - stress test (--stress): doubles every text, inserts long unbroken words and huge
 *     numbers, fills inputs, then re-checks overflow/overlap/clipping and saves *-stress.png.
 *     Real content is longer than mock content; this finds what breaks.
 *   - native alert/confirm/prompt dialogs fired during load (auto-dismissed)
 *   - uncaught page errors and console.error (failed resource loads are info)
 *   - junk text on screen ("null", "undefined", "NaN", "[object Object]", "Invalid Date") and
 *     broken images. Mark exceptions with data-no-junk-check.
 *   - overflow hidden on html/body that only hides elements sticking out of the screen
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

// "375" → 375 (uses --height); "844x390" → { w: 844, h: 390 }.
function parseSizes(list) {
  return list.split(',').map((v) => {
    const [w, h] = v.trim().split('x').map(Number);
    return h ? { w, h } : w;
  }).filter(Boolean);
}

function parseArgs(argv) {
  const a = { paths: [], widths: [375, 768, 1024, 1280, 1440], height: 900, out: 'responsive-report', wait: 500, cookies: [], fullPage: true, text: true, design: true, a11y: true, perf: true, slow: false, stress: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--paths-file') {
      const f = next();
      const txt = fs.readFileSync(f, 'utf8');
      // A plain list (one path per line) or a REDESIGN-CHECKLIST.md: take its "--paths …" line.
      const m = txt.match(/--paths ([^`\n]+)/);
      (m ? m[1].trim().split(/\s+/) : txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))).forEach((p) => a.paths.push(p));
    }
    else if (k === '--widths') a.widths = parseSizes(next());
    else if (k === '--matrix') a.widths = parseSizes('320,360,390,768,1024,1366,1920,844x390');
    else if (k === '--dark') a.dark = true;
    else if (k === '--height') a.height = Number(next());
    else if (k === '--out') a.out = next();
    else if (k === '--wait') a.wait = Number(next());
    else if (k === '--cookie') a.cookies.push(next());
    else if (k === '--storage') a.storage = next();
    else if (k === '--no-full-page') a.fullPage = false;
    else if (k === '--no-text') a.text = false;
    else if (k === '--no-design') a.design = false;
    else if (k === '--no-a11y') a.a11y = false;
    else if (k === '--no-perf') a.perf = false;
    else if (k === '--slow') a.slow = true;
    else if (k === '--stress') a.stress = true;
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

function findAxe() {
  const bases = [process.cwd(), __dirname, path.join(__dirname, '..'), ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)];
  for (const b of bases) {
    try { return require.resolve('axe-core/axe.min.js', { paths: [b] }); } catch (e) { /* try next */ }
  }
  return null;
}

// Installed before navigation so buffered metrics are captured from the first paint.
function perfInit() {
  window.__perf = { lcp: 0, cls: 0, tbt: 0, longTasks: 0 };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = Math.max(window.__perf.lcp, e.renderTime || e.loadTime || e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__perf.longTasks++; window.__perf.tbt += Math.max(0, e.duration - 50); } }).observe({ type: 'longtask', buffered: true });
  } catch (e) { /* older engines */ }
}

function collectPerf() {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource');
  const byType = {};
  let total = nav.transferSize || 0;
  for (const r of res) {
    const t = r.initiatorType === 'link' && /\.css(\?|$)/.test(r.name) ? 'css' : r.initiatorType === 'img' || /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(r.name) ? 'img' : /\.(woff2?|ttf|otf)(\?|$)/i.test(r.name) ? 'font' : r.initiatorType === 'script' ? 'js' : 'other';
    byType[t] = (byType[t] || 0) + (r.transferSize || r.encodedBodySize || 0);
    total += r.transferSize || r.encodedBodySize || 0;
  }
  const vh = window.innerHeight;
  const imgs = [...document.images].filter((i) => i.complete && i.naturalWidth > 0);
  const oversized = [], unsized = [], eagerOffscreen = [];
  for (const i of imgs) {
    const r = i.getBoundingClientRect();
    const src = (i.currentSrc || i.src).split('/').pop().slice(0, 50);
    if (r.width > 0 && i.naturalWidth > r.width * devicePixelRatio * 2 && i.naturalWidth > 400) oversized.push(`${src} (${i.naturalWidth}px shown at ${Math.round(r.width)}px)`);
    if (!i.getAttribute('width') && !i.getAttribute('height') && !getComputedStyle(i).aspectRatio.includes('/') && getComputedStyle(i).height === 'auto') unsized.push(src);
    if (r.top > vh * 1.5 && i.loading !== 'lazy') eagerOffscreen.push(src);
  }
  const fonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/["']/g, '')} ${f.weight}`))];
  return {
    ttfb: Math.round(nav.responseStart || 0), domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0),
    lcp: Math.round(window.__perf ? window.__perf.lcp : 0), cls: Number((window.__perf ? window.__perf.cls : 0).toFixed(3)), tbt: Math.round(window.__perf ? window.__perf.tbt : 0),
    requests: res.length + 1, totalKB: Math.round(total / 1024), byTypeKB: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, Math.round(v / 1024)])),
    oversizedImages: oversized.slice(0, 10), unsizedImages: unsized.slice(0, 10), eagerOffscreenImages: eagerOffscreen.slice(0, 10), webFonts: fonts,
  };
}

// Replace content with realistic worst cases: longer labels, unbroken tokens, huge numbers.
function stressify() {
  const LONG = 'Pengembangan_Infrastruktur_Digital@perusahaan-contoh-panjang.co.id';
  // Real user data: no spaces at all, emoji, Japanese, quotes and URL-like symbols.
  // Only where user data goes (names, titles, cells), not in chips, deltas, labels or buttons.
  const NASTY = ['A'.repeat(200), '📦🎉👨‍👩‍👧‍👦 Paket 🇮🇩', '東京都渋谷区の非常に長い商品名テストデータ', `"Kaos" 'Polos' <b> # % & ? 0`];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let t = walker.nextNode(); t; t = walker.nextNode()) nodes.push(t);
  let n = 0, u = 0;
  for (const t of nodes) {
    const p = t.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|TITLE)$/.test(p.tagName) || !t.textContent.trim()) continue;
    if (p.closest('svg')) continue; // chart/icon labels are generated by formatters, not user content
    if (++n > 800) break;
    const s = t.textContent;
    if (/\d/.test(s) && /^[\s\d.,:%+\-\/Rp$€£¥kKmMjtJT]*$/.test(s)) { t.textContent = s.replace(/\d[\d.,]*/g, '9.999.999.999'); continue; }
    const words = s.trim().split(/\s+/).length;
    t.textContent = words <= 4 ? `${s} ${s.trim()}${n % 4 === 0 ? ' ' + LONG : ''}` : `${s} ${s.trim()}`;
    const userData = /[a-z]{3}/i.test(s) && p.closest('h1, h2, h3, h4, td, li, dd, figcaption, [class*="name"], [class*="title"]')
      && !p.closest('button, a, label, nav, th, code, [role=tab], [class*="btn"], [class*="badge"], [class*="chip"], [class*="tag"], [class*="delta"]');
    if (userData && (words > 4 || n % 4)) t.textContent += ' ' + NASTY[u++ % NASTY.length];
  }
  document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=number]):not([type=date]), textarea').forEach((i) => { try { i.value = `${LONG} ${LONG}`; } catch (e) { /* ignore */ } });
  return n;
}

// Runs inside the page: is most of the first screen a dark surface? With force, switch on the
// usual theme hooks first. Returns true/false.
async function darkSurface(force) {
  if (force) {
    for (const e of [document.documentElement, document.body]) {
      for (const a of ['data-theme', 'data-bs-theme', 'data-mode']) e.setAttribute(a, 'dark');
      e.classList.remove('light'); e.classList.add('dark');
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const lum = [];
  for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) {
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, 1, 1);
    const layers = [];
    for (let e = document.elementFromPoint(innerWidth * i / 6, innerHeight * j / 6); e; e = e.parentElement) layers.unshift(getComputedStyle(e).backgroundColor);
    if (getComputedStyle(document.documentElement).colorScheme === 'dark') { cx.fillStyle = '#121212'; cx.fillRect(0, 0, 1, 1); }
    layers.unshift(getComputedStyle(document.body).backgroundColor); // body paints the whole canvas
    for (const c of layers) { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); }
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    lum.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }
  return lum.sort((a, b) => a - b)[12] < 110;
}

// Runs inside the page: decode a PNG screenshot on a canvas and return the % of quiet blocks.
async function measureQuiet(b64) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const B = 16;
  const rows = [];
  for (let by = 0; by + B <= h; by += B) {
    const row = [];
    rows.push(row);
    for (let bx = 0; bx + B <= w; bx += B) {
      let edge = 0, sum = 0, sq = 0, n = 0;
      for (let y = by; y < by + B; y++) {
        for (let x = bx; x < bx + B; x++) {
          const v = g[y * w + x];
          sum += v; sq += v * v; n++;
          if (x + 1 < w) edge += Math.abs(g[y * w + x + 1] - v);
          if (y + 1 < h) edge += Math.abs(g[(y + 1) * w + x] - v);
        }
      }
      const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
      row.push(edge / n < 3 && sd < 5);
    }
  }
  // Ignore the empty tail below the last content row (short pages aren't "airy" because they end early).
  let last = rows.length - 1;
  while (last > 0 && rows[last].every(Boolean)) last--;
  let quiet = 0, total = 0;
  for (let r = 0; r <= Math.min(rows.length - 1, last + 1); r++) for (const q of rows[r]) { total++; if (q) quiet++; }
  return total ? Math.round((quiet / total) * 100) : null;
}

function slug(s) {
  return (s.replace(/^[a-z]+:\/\/[^/]*/i, '').split('/').filter(Boolean).slice(-2).join('-').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home').slice(0, 60);
}

// Runs inside the page.
function inspect() {
  const vw = document.documentElement.clientWidth;
  const out = { overflowPx: 0, overflowing: [], overlaps: [], clipped: [], smallTargets: [] };
  const describe = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    if (el.classList && el.classList.length) s += '.' + [...el.classList].slice(0, 3).join('.');
    const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return t ? `${s} "${t}"` : s;
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
    }
    return false;
  };

  out.overflowPx = Math.max(0, document.documentElement.scrollWidth - vw);

  // Elements sticking out of the viewport horizontally (outermost only).
  const all = [...document.body.querySelectorAll('*')];
  const offenders = new Set();
  for (const el of all) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !clippedByAncestor(el)) {
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed' && (r.left >= vw || r.right <= 0)) continue; // off-canvas drawers
      offenders.add(el);
    }
  }
  for (const el of offenders) {
    let p = el.parentElement, nested = false;
    while (p) { if (offenders.has(p)) { nested = true; break; } p = p.parentElement; }
    if (!nested) {
      const r = el.getBoundingClientRect();
      out.overflowing.push({ el: describe(el), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) });
    }
  }

  // overflow hidden on the page itself hides the scrollbar, not the problem: content stays cut off.
  const pageClips = [document.documentElement, document.body].some((e) => /hidden|clip/.test(getComputedStyle(e).overflowX));
  out.maskedOverflow = pageClips && !out.overflowPx ? out.overflowing.filter((o) => o.left < vw && o.right > vw + 1).map((o) => o.el).slice(0, 5) : [];

  // Text that means a value was missing, and images that failed to load.
  const junk = /(^|[\s:(>·|-])(undefined|NaN|null|Invalid Date)(?=$|[\s,.;:)%<·|-])|\[object \w+\]/;
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  out.junkText = [];
  for (let t = texts.nextNode(); t && out.junkText.length < 8; t = texts.nextNode()) {
    const p = t.parentElement;
    if (!p || p.closest('script, style, noscript, template, code, pre, textarea, [data-no-junk-check]') || !junk.test(t.textContent) || !visible(p)) continue;
    out.junkText.push({ el: describe(p), text: t.textContent.trim().slice(0, 60) });
  }
  out.brokenImages = [...document.images]
    .filter((i) => i.getAttribute('src') && i.complete && !i.naturalWidth && i.getBoundingClientRect().width > 0 && !i.closest('[data-no-junk-check]'))
    .slice(0, 8).map((i) => (i.getAttribute('src') || '').slice(0, 80));

  // Overlapping interactive elements.
  const interactive = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=menuitem]')]
    .filter(visible).slice(0, 400);
  const rects = interactive.map((el) => el.getBoundingClientRect());
  for (let i = 0; i < interactive.length; i++) {
    for (let j = i + 1; j < interactive.length; j++) {
      const a = interactive[i], b = interactive[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = rects[i], rb = rects[j];
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2 && w * h > 16) {
        // Ignore if one is fully hidden behind the other by design (e.g. visually-hidden input under a styled label).
        const topEl = document.elementFromPoint(Math.max(ra.left, rb.left) + w / 2, Math.max(ra.top, rb.top) + h / 2);
        if (topEl && (topEl === a || topEl === b || a.contains(topEl) || b.contains(topEl))) {
          out.overlaps.push({ a: describe(a), b: describe(b), area: Math.round(w * h) });
        }
      }
    }
  }

  // Clipped text (overflow hidden, no ellipsis, content wider/taller than box).
  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasText) continue;
    const hidesX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
    const hidesY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    const clipX = hidesX && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis';
    const clipY = hidesY && el.scrollHeight > el.clientHeight + 2 && !cs.webkitLineClamp?.match(/^\d/);
    const box = el.getBoundingClientRect();
    if ((clipX || clipY) && !(box.width <= 64 && box.height <= 64)) out.clipped.push({ el: describe(el), axis: clipX ? 'x' : 'y' }); // ≤64px boxes = avatars/initials/icons, clipping is intended
  }

  // Small touch targets on phones (inline links inside text are exempt).
  if (vw <= 480) {
    for (const el of interactive) {
      if (el.tagName === 'A' && el.closest('p, li, td, span') && getComputedStyle(el).display === 'inline') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 32 || r.height < 32) out.smallTargets.push({ el: describe(el), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }

  // Control polish: buttons/chips that look like boxes (border, fill or gradient).
  const isTransparent = (c) => c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
  const looksLikeBox = (cs) => (parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== 'none' && !isTransparent(cs.borderLeftColor))
    || !isTransparent(cs.backgroundColor) || cs.backgroundImage !== 'none';
  const boxed = interactive.filter((el) => {
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline' || !looksLikeBox(cs)) return false;
    const r = el.getBoundingClientRect();
    if (r.height > 64 || r.width < 24) return false; // cards-as-links, big tiles
    return !el.querySelector('p, h1, h2, h3, h4, h5, h6, ul, ol, table');
  });

  // 1) Cramped labels: text/icon nearly touching the edge, spilling out, or wrapping to two lines.
  out.cramped = [];
  for (const el of boxed) {
    const box = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const parts = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.nodeType === 3) {
        if (!n.textContent.trim() || !n.parentElement || !visible(n.parentElement)) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        parts.push(...[...rg.getClientRects()].filter((q) => q.width > 0 && q.height > 0).map((q) => ({ q, text: true })));
      } else if (/^(svg|img|i)$/i.test(n.tagName) && visible(n)) {
        parts.push({ q: n.getBoundingClientRect(), text: false });
      }
    }
    if (!parts.some((p) => p.text)) continue; // icon-only buttons are judged by size, not inset
    const left = Math.min(...parts.map((p) => p.q.left)), right = Math.max(...parts.map((p) => p.q.right));
    const inset = Math.round(Math.min(left - box.left - parseFloat(cs.borderLeftWidth), box.right - right - parseFloat(cs.borderRightWidth)));
    const need = Math.max(8, Math.round(box.height * 0.25)); // ~10px on a 40px button; pills look worse when tight
    const textRects = parts.filter((p) => p.text).map((p) => p.q);
    const lines = new Set(textRects.map((q) => Math.round(q.top / 4))).size;
    const wrapped = lines > 1 && Math.max(...textRects.map((q) => q.bottom)) - Math.min(...textRects.map((q) => q.top)) > textRects[0].height * 1.5;
    if (inset < need || wrapped) out.cramped.push({ el: describe(el), inset, need, wrapped });
  }

  // 2) Controls side by side with different heights (e.g. an outline "Keranjang" next to a taller "Beli").
  out.unevenRows = [];
  const byParent = new Map();
  for (const el of boxed) {
    const p = el.parentElement;
    if (!p || !p.closest || p.closest('table')) continue;
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(el);
  }
  for (const [p, els] of byParent) {
    if (els.length < 2) continue;
    const rs = els.map((el) => el.getBoundingClientRect());
    for (let i = 0; i < els.length; i++) {
      for (let j = i + 1; j < els.length; j++) {
        const a = rs[i], b = rs[j];
        const sameRow = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.5;
        if (sameRow && Math.abs(a.height - b.height) > 2) {
          out.unevenRows.push({ a: describe(els[i]), b: describe(els[j]), ha: Math.round(a.height), hb: Math.round(b.height), parent: describe(p) });
          i = els.length; break; // one report per row
        }
      }
    }
  }

  // 3) Horizontal scrollers (chip/tab/category rows): selected item cut off, items touching the screen
  //    edge, hard cut edges without snap or fade, and focus rings clipped by the scroll box.
  out.scrollers = [];
  const SELECTED = '[aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"]), .active, .is-active, .selected';
  for (const s of all) {
    const cs = getComputedStyle(s);
    if (!(cs.overflowX === 'auto' || cs.overflowX === 'scroll') || !visible(s)) continue;
    if (s.scrollWidth <= s.clientWidth + 2 || s.getBoundingClientRect().height > 140 || s.querySelector('table')) continue;
    const items = [...s.children].filter(visible);
    if (items.length < 3) continue;
    const sr = s.getBoundingClientRect();
    const name = describe(s).replace(/ ".*$/, '');
    const problems = [];
    const sel = s.querySelector(SELECTED);
    if (sel) {
      const r = sel.getBoundingClientRect();
      if (r.left < sr.left - 1 || r.right > sr.right + 1) problems.push(`selected item ${describe(sel)} is ${r.left >= sr.right || r.right <= sr.left ? 'hidden' : 'cut off'} — scroll it into view on load and on change`);
    }
    const first = items[0].getBoundingClientRect();
    if (s.scrollLeft < 1 && sr.left <= 1 && first.left - sr.left < 8) problems.push('first item touches the screen edge — give the row padding-inline equal to the page gutter');
    const masked = (el) => { const c = el && getComputedStyle(el); return !!c && ((c.maskImage && c.maskImage !== 'none') || (c.webkitMaskImage && c.webkitMaskImage !== 'none')); };
    if ((!cs.scrollSnapType || cs.scrollSnapType === 'none') && !masked(s) && !masked(s.parentElement)) problems.push('no scroll-snap and no edge fade — items stop half-cut with a hard edge after scrolling');
    const padY = Math.min(parseFloat(cs.paddingTop), parseFloat(cs.paddingBottom));
    const flushY = items.some((it) => { const r = it.getBoundingClientRect(); return r.top - sr.top - parseFloat(cs.borderTopWidth) < 2 || sr.bottom - r.bottom - parseFloat(cs.borderBottomWidth) < 2; });
    if (padY < 2 && flushY) problems.push('items sit flush with the scroll box — focus rings/shadows get clipped; add padding-block: 4px (with margin-block: -4px)');
    if (problems.length) out.scrollers.push({ el: name, problems });
  }
  // 4) Design discipline: font families, font sizes, weights, spacing scale, color proportions
  //    (60-30-10), competing primary buttons and heading order. Opt out per element with
  //    [data-no-design-check] (e.g. an embedded third-party widget or a deliberate art piece).
  const skipDesign = (el) => el.closest('[data-no-design-check], svg, pre, code, kbd, samp, [aria-hidden="true"]');
  const textEls = all.filter((el) => {
    if (skipDesign(el) || !visible(el)) return false;
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)) return true;
    return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  });
  const fam = (cs) => cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  const isIconFont = (f) => /awesome|icon|material symbols|glyph|feather|remix/.test(f);
  const isMono = (f) => /mono|courier|consolas|menlo|monaco/.test(f);
  const families = new Map(), sizes = new Map(), weights = new Map();
  for (const el of textEls) {
    const cs = getComputedStyle(el);
    const f = fam(cs);
    if (!isIconFont(f)) { if (!families.has(f)) families.set(f, { n: 0, el: describe(el) }); families.get(f).n++; }
    const px = Math.round(parseFloat(cs.fontSize));
    if (px >= 8) sizes.set(px, (sizes.get(px) || 0) + 1);
    const w = Math.round(Number(cs.fontWeight) / 100) * 100 || 400;
    weights.set(w, (weights.get(w) || 0) + 1);
  }
  const textFamilies = [...families.entries()].filter(([f]) => !isMono(f));
  out.design = {
    families: [...families.entries()].map(([f, v]) => ({ family: f, uses: v.n, el: v.el })).sort((a, b) => b.uses - a.uses),
    sizes: [...sizes.entries()].sort((a, b) => a[0] - b[0]).map(([px, n]) => ({ px, n })),
    weights: [...weights.keys()].sort((a, b) => a - b),
    issues: [],
  };
  if (textFamilies.length > 2) {
    out.design.issues.push(`${textFamilies.length} font families (${textFamilies.map(([f, v]) => `${f}×${v.n}`).join(', ')}) — use at most 2 (headings + body), plus a mono only for code/numbers; check buttons/inputs inherit the font (font: inherit)`);
  }
  if (sizes.size > 8) out.design.issues.push(`${sizes.size} different font sizes (${[...sizes.keys()].sort((a, b) => a - b).join(', ')}px) — keep to one type scale of ~6–8 steps`);
  if (weights.size > 4) out.design.issues.push(`${weights.size} font weights (${out.design.weights.join(', ')}) — 2–3 weights are enough (regular, medium/semibold, bold)`);

  // Spacing off the scale (padding, vertical margins, gaps): steps of 4px, with 2px half-steps
  // allowed below 16px (6, 10, 14 for small badges/pills, like Tailwind's .5 steps). Inline
  // elements are exempt; margins are skipped on flex/grid children (`margin-top: auto` pushes
  // report their used value) and horizontal margins are skipped everywhere (often `auto`).
  const offScale = new Map();
  for (const el of all) {
    if (skipDesign(el) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline') continue;
    const pd = el.parentElement ? getComputedStyle(el.parentElement).display : '';
    const props = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'];
    if (!/flex|grid/.test(pd)) props.push('marginTop', 'marginBottom');
    for (const p of props) {
      const v = Math.abs(parseFloat(cs[p]));
      if (!v || v < 6 || Number.isNaN(v)) continue;
      const unit = v < 16 ? 2 : 4;
      if (Math.abs(v - Math.round(v / unit) * unit) <= 0.5) continue;
      const key = Math.round(v * 10) / 10;
      if (!offScale.has(key)) offScale.set(key, { n: 0, el: describe(el), prop: p });
      offScale.get(key).n++;
    }
  }
  out.design.offScale = [...offScale.entries()].map(([v, o]) => ({ px: v, uses: o.n, prop: o.prop, el: o.el })).sort((a, b) => b.uses - a.uses);
  if (out.design.offScale.length) {
    const list = out.design.offScale.slice(0, 6).map((o) => `${o.px}px×${o.uses} (e.g. ${o.prop} on ${o.el})`).join('; ');
    out.design.issues.push(`${out.design.offScale.length} spacing value(s) off the scale: ${list} — use the spacing tokens (4, 8, 12, 16, 20, 24, 32…; 6/10/14 only inside small badges/pills)`);
  }

  // Color proportions in the first screen, sampled from painted backgrounds (images ignored).
  const parseRgb = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const hsl = ({ r, g, b }) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  };
  const paintOf = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e.tagName === 'IMG' || e.tagName === 'VIDEO' || e.tagName === 'CANVAS' || e.tagName === 'PICTURE') return null;
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        if (/url\(/.test(cs.backgroundImage)) return null;
        const c = parseRgb(cs.backgroundImage);
        if (c && c.a > 0.5) return c;
      }
      const c = parseRgb(cs.backgroundColor);
      if (c && c.a > 0.5) return c;
    }
    return parseRgb(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  };
  const vh = Math.min(window.innerHeight, document.documentElement.scrollHeight);
  const step = 12;
  let samples = 0, neutral = 0, tint = 0, accent = 0;
  const hues = new Map();
  for (let y = step / 2; y < vh; y += step) {
    for (let x = step / 2; x < vw; x += step) {
      const el = document.elementFromPoint(x, y);
      if (!el || el.closest('[data-no-design-check]')) continue;
      const c = paintOf(el);
      if (!c) continue;
      samples++;
      const { h, s, l } = hsl(c);
      if (s < 0.15 || l > 0.96 || l < 0.1) neutral++;
      else if (l > 0.82 || s < 0.3) tint++;
      else {
        accent++;
        const bucket = Math.round(h / 30) % 12;
        hues.set(bucket, (hues.get(bucket) || 0) + 1);
      }
    }
  }
  if (samples) {
    const pct = (n) => Math.round((n / samples) * 100);
    out.design.colors = { neutral: pct(neutral), tint: pct(tint), accent: pct(accent), accentHues: [...hues.entries()].filter(([, n]) => n / samples >= 0.02).map(([b]) => b * 30) };
    if (pct(accent) > 25) out.design.issues.push(`strong accent color covers ${pct(accent)}% of the first screen (60-30-10: aim ~10%, max ~25%) — keep the accent for the primary action, status and one highlight; use neutrals/tints for large areas`);
    if (out.design.colors.accentHues.length > 2) out.design.issues.push(`${out.design.colors.accentHues.length} competing accent hues in the first screen (around ${out.design.colors.accentHues.join('°, ')}°) — one brand accent (+ one secondary at most); status colors stay small`);
  }

  // Competing primary buttons in the first screen: filled, non-neutral (or ink) buttons with
  // different labels. Repeated labels in a list ("Beli" on every card) count once; selected
  // chips/tabs don't count.
  const primaries = new Set();
  for (const el of boxed) {
    const r = el.getBoundingClientRect();
    if (r.top > window.innerHeight || r.bottom <= 0 || r.height < 30 || el.matches('[role=tab], [role=radio], [aria-selected], [aria-pressed], [aria-current], [aria-checked], .chip, .active, .is-active') || el.closest('nav, [role=tablist], [role=radiogroup], [role=navigation], table')) continue;
    const label = (el.innerText || '').trim().toLowerCase();
    if (!label) continue; // icon-only buttons are secondary by nature
    const cs = getComputedStyle(el);
    const c = parseRgb(cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor);
    if (!c || c.a < 0.9) continue;
    const me = hsl(c), around = hsl(paintOf(el.parentElement) || { r: 255, g: 255, b: 255 });
    // "Filled" = stands out from what's around it: a saturated accent, or a big lightness jump
    // (ink button on a light page, light button on a dark one).
    const accentFill = me.s >= 0.3 && me.l > 0.15 && me.l < 0.85 && (around.s < 0.3 || Math.abs(me.h - around.h) > 20);
    const inkFill = Math.abs(me.l - around.l) > 0.45;
    if (accentFill || inkFill) primaries.add(label);
  }
  out.design.primaries = [...primaries];
  {
    const all2 = [];
    for (const el of boxed) {
      const label = (el.innerText || '').trim().toLowerCase();
      const rr = el.getBoundingClientRect();
      if (!label || rr.bottom <= 0 || rr.right <= 0 || el.matches('[role=tab], [aria-selected], [aria-pressed], .chip, .skip-link, [href="#main"], [href="#content"]') || el.closest('nav, [role=tablist], table, footer, dialog, [role=dialog]')) continue;
      const cs = getComputedStyle(el);
      const c = parseRgb(cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor);
      if (!c || c.a < 0.9) continue;
      const me = hsl(c), around = hsl(paintOf(el.parentElement) || { r: 255, g: 255, b: 255 });
      if ((me.s >= 0.3 && me.l > 0.15 && me.l < 0.85 && (around.s < 0.3 || Math.abs(me.h - around.h) > 20)) || Math.abs(me.l - around.l) > 0.45) all2.push(label);
    }
    out.design.primariesAll = all2;
  }
  if (primaries.size > 2) out.design.issues.push(`${primaries.size} different filled/primary buttons in the first screen (${[...primaries].slice(0, 5).map((t) => `"${t}"`).join(', ')}) — one primary action per view; make the rest secondary/ghost`);

  // Button system: text buttons (not chips/tabs/icon-only) should come in ≤ 3 heights and ≤ 2
  // corner styles. More means each page/section styled its own buttons. Also collected for the
  // site-wide comparison at the end of the run (login vs dashboard vs settings…).
  const looks = [];
  const btnEls = [...boxed, ...document.querySelectorAll('input[type=submit], input[type=button]')].filter((el) => visible(el) && !skipDesign(el));
  for (const el of new Set(btnEls)) {
    if (el.matches('[role=tab], [role=radio], [role=switch], [role=option], [role=menuitem], [aria-selected], .chip, .tab, .nav-link, .page-link') || el.closest('[role=tablist], [role=radiogroup], .seg, .chips, nav, .pagination')) continue;
    const label = (el.value || el.innerText || '').trim();
    if (!label) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (r.height < 24 || r.height > 64) continue;
    const h = Math.round(r.height / 2) * 2;
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    const radius = rad >= r.height / 2 - 1 ? 'pill' : rad <= 1 ? 'square' : `${Math.round(rad)}px`;
    looks.push({ h, radius, fs: Math.round(parseFloat(cs.fontSize)), label: label.slice(0, 24) });
  }
  out.design.buttons = looks;
  const hSet = [...new Set(looks.map((l) => l.h))].sort((x, y) => x - y);
  const rSet = [...new Set(looks.map((l) => l.radius))];
  if (hSet.length > 3) out.design.issues.push(`buttons come in ${hSet.length} heights (${hSet.map((h) => `${h}px "${looks.find((l) => l.h === h).label}"`).join(', ')}) — use the control-height tokens: sm / default (/ lg)`);
  if (rSet.length > 2) out.design.issues.push(`buttons use ${rSet.length} corner styles (${rSet.map((x) => `${x} "${looks.find((l) => l.radius === x).label}"`).join(', ')}) — one radius for all buttons (pill or one --radius-control)`);

  // Icons: one set, ≤ 3 sizes, ≤ 2 stroke widths, no emoji as UI icons (components.md → Icons).
  const iconLibOf = (el) => {
    const cls = (el.getAttribute('class') || '') + ' ';
    if (el.tagName.toLowerCase() === 'svg') {
      if (/\blucide\b/.test(cls)) return 'lucide';
      if (/icon-tabler|tabler-icon/.test(cls)) return 'tabler';
      if (/\bfeather\b/.test(cls)) return 'feather';
      if (/\bsvg-inline--fa\b|\bfa-/.test(cls)) return 'font-awesome';
      if (/\bph\b|phosphor/.test(cls)) return 'phosphor';
      if (/\bbi\b|\bbi-/.test(cls)) return 'bootstrap-icons';
      return null; // untagged inline SVG: can't tell its set
    }
    const ff = getComputedStyle(el).fontFamily.toLowerCase();
    if (/\bfa[srlbd]?\b|\bfa-/.test(cls) || /awesome/.test(ff)) return 'font-awesome';
    if (/\bbi\b|\bbi-/.test(cls) || /bootstrap-icons/.test(ff)) return 'bootstrap-icons';
    if (/\bbx[sl]?\b|\bbx-/.test(cls) || /boxicons/.test(ff)) return 'boxicons';
    if (/\bri-/.test(cls) || /remixicon/.test(ff)) return 'remixicon';
    if (/\bti\b|\bti-/.test(cls) || /tabler/.test(ff)) return 'tabler';
    if (/\bph\b|\bph-/.test(cls) || /phosphor/.test(ff)) return 'phosphor';
    if (/material-(icons|symbols)/.test(cls) || /material (icons|symbols)/.test(ff)) return 'material';
    if (/\bla[sbr]?\b|\bla-/.test(cls) || /line awesome/.test(ff)) return 'line-awesome';
    if (/\bion-|ionicons/.test(cls) || el.tagName.toLowerCase() === 'ion-icon') return 'ionicons';
    return null;
  };
  const iconEls = [...document.querySelectorAll('svg, i, span[class*="icon"], span[class*="material"], span[class*="bi-"], span[class*="fa-"], ion-icon')].filter((el) => {
    if (el.closest('[data-no-design-check], .chart, [class*="chart"], figure, [class*="logo"], [class*="brand"]') || !visible(el)) return false;
    if (el.tagName.toLowerCase() === 'svg' && (el.parentElement && el.parentElement.closest('svg'))) return false;
    const r = el.getBoundingClientRect();
    return r.width <= 40 && r.height <= 40 && r.width >= 8;
  });
  const libs = new Map(), iconSizes = new Map(), strokes = new Map();
  for (const el of iconEls) {
    const lib = iconLibOf(el);
    if (lib) libs.set(lib, (libs.get(lib) || 0) + 1);
    const isSvg = el.tagName.toLowerCase() === 'svg';
    if (!isSvg && !lib) continue; // a random <i>/<span> that isn't an icon
    const sz = Math.round(isSvg ? el.getBoundingClientRect().width : parseFloat(getComputedStyle(el).fontSize));
    iconSizes.set(sz, (iconSizes.get(sz) || 0) + 1);
    if (isSvg) {
      const shape = el.querySelector('path, line, polyline, circle, rect, use') || el;
      const cs = getComputedStyle(shape);
      if (cs.stroke && cs.stroke !== 'none' && (cs.fill === 'none' || getComputedStyle(el).fill === 'none')) {
        const sw = Math.round(parseFloat(cs.strokeWidth) * 4) / 4;
        if (sw) strokes.set(sw, (strokes.get(sw) || 0) + 1);
      }
    }
  }
  const emoji = [...document.querySelectorAll('button, a, [role=button], nav li, th, .badge, [class*="status"]')].filter((el) => visible(el) && !el.closest('[data-no-design-check]') && /\p{Extended_Pictographic}/u.test(el.innerText || '')).slice(0, 5);
  if (emoji.length) libs.set('emoji', emoji.length);
  out.design.icons = { libs: Object.fromEntries(libs), sizes: [...iconSizes.keys()].sort((x, y) => x - y), strokes: [...strokes.keys()].sort((x, y) => x - y) };
  if (libs.size > 1) out.design.issues.push(`icons from ${libs.size} sources (${[...libs.entries()].map(([k, n]) => `${k}×${n}`).join(', ')})${emoji.length ? ` — emoji in "${(emoji[0].innerText || '').trim().slice(0, 20)}"` : ''} — use one icon set everywhere`);
  else if (emoji.length && iconEls.length) out.design.issues.push(`emoji used as UI icons (e.g. "${(emoji[0].innerText || '').trim().slice(0, 20)}") next to real icons — use the icon set`);
  if (iconSizes.size > 3) out.design.issues.push(`icons in ${iconSizes.size} sizes (${out.design.icons.sizes.join(', ')}px) — use 16 / 20 / 24 (--icon-sm/md/lg)`);
  if (strokes.size > 2) out.design.issues.push(`outline icons with ${strokes.size} stroke widths (${out.design.icons.strokes.join(', ')}) — one stroke width (1.5–2) everywhere`);

  // First screen (hierarchy): what users see before scrolling. The page title and the main
  // action should be there; the three most prominent elements are reported so the order can
  // be judged ("judul → angka utama → tombol utama", not "banner → banner → teks").
  const vhNow = window.innerHeight;
  const inFirst = (r) => r.bottom > 0 && r.top < vhNow && r.right > 0 && r.left < vw;
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const contrastOf = (a, b2) => { const x = lum(a), y = lum(b2); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const cands = [];
  for (const el of document.querySelectorAll('h1, h2, h3, p, span, strong, b, div, a, button, img, svg, video, [role=img]')) {
    if (!visible(el) || el.closest('[data-no-design-check], nav, header nav, [aria-hidden="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (!inFirst(r)) continue;
    const tag = el.tagName.toLowerCase();
    let weight = 0, label = '';
    if (/^(img|svg|video)$/.test(tag) || el.getAttribute('role') === 'img') {
      const area = Math.min(r.width, vw) * Math.min(r.height, vhNow);
      if (area < vw * vhNow * 0.06 || (tag === 'svg' && el.closest('button, a'))) continue;
      weight = area / 900; // a big picture competes with a heading
      label = tag === 'img' ? `image${el.alt ? ` "${el.alt.slice(0, 24)}"` : ''}` : tag;
    } else {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
      if (!own || own.length < 2) continue;
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize), fw = Number(cs.fontWeight) || 400;
      const fg = parseRgb(cs.color) || { r: 0, g: 0, b: 0 };
      const bg = paintOf(el) || { r: 255, g: 255, b: 255 };
      weight = fs * fs * (fw >= 600 ? 1.35 : fw >= 500 ? 1.15 : 1) * Math.min(contrastOf(fg, bg), 12) / 12;
      const fillC = parseRgb(cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor);
      if (/^(button|a)$/.test(tag) && fillC && fillC.a > 0.9 && contrastOf(fillC, paintOf(el.parentElement) || bg) > 2) weight *= 1.8; // filled buttons pop
      label = `${tag} "${own.replace(/\s+/g, ' ').slice(0, 30)}"`;
    }
    cands.push({ weight, label, el });
  }
  cands.sort((x, y) => y.weight - x.weight);
  const top = [];
  for (const c of cands) { if (top.some((t) => t.el.contains(c.el) || c.el.contains(t.el))) continue; top.push(c); if (top.length === 3) break; }
  out.design.firstScreen = top.map((t) => t.label);
  const h1el = [...document.querySelectorAll('h1')].find((h) => visible(h) && !skipDesign(h));
  if (h1el && h1el.getBoundingClientRect().top >= vhNow) out.design.issues.push(`the page title (h1 "${h1el.innerText.trim().slice(0, 30)}") is below the first screen — users should see where they are without scrolling`);
  if (vw >= 1024 && out.design.primariesAll && out.design.primariesAll.length && !primaries.size) out.design.issues.push(`the main action ("${out.design.primariesAll[0]}") is not visible without scrolling — move it into the page header or hero`);

  // Heading hierarchy: sizes must step down h1 ≥ h2 ≥ h3, and h1 must stand out from body text.
  const hs = [...document.querySelectorAll('h1, h2, h3')].filter((h) => visible(h) && !skipDesign(h));
  const sizeOf = (el) => parseFloat(getComputedStyle(el).fontSize);
  const bodyPx = parseFloat(getComputedStyle(document.body).fontSize) || 16;
  const maxBy = (tag) => Math.max(0, ...hs.filter((h) => h.tagName === tag).map(sizeOf));
  const h1 = maxBy('H1'), h2 = maxBy('H2'), h3 = maxBy('H3');
  if (h1 && h2 && h2 > h1 + 0.5) out.design.issues.push(`an h2 (${h2}px) is larger than the h1 (${h1}px) — headings must step down in size`);
  if (h2 && h3 && h3 > h2 + 0.5) out.design.issues.push(`an h3 (${h3}px) is larger than the h2 (${h2}px) — headings must step down in size`);
  if (h1 && h1 < bodyPx * 1.25) out.design.issues.push(`the h1 (${h1}px) barely differs from body text (${bodyPx}px) — make the page title clearly larger (≥ 1.5× body) or bolder`);

  out.cramped = out.cramped.slice(0, 20);
  out.unevenRows = out.unevenRows.slice(0, 12);
  out.scrollers = out.scrollers.slice(0, 10);
  // Near-miss alignment (desktop widths): edges 1–6px away from a shared alignment line look like mistakes.
  out.misaligned = [];
  if (vw >= 1024) {
    const cands = [...document.querySelectorAll('h1, h2, h3, h4, p, img, video, button, a, input, select, textarea, li, article, section > div, [class*="card"]')]
      .filter((el) => {
        if (!visible(el)) return false;
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed' || cs.position === 'absolute') return false;
        if (/^(H\d|P|LI)$/.test(el.tagName) && (cs.textAlign === 'center' || cs.textAlign === 'right')) return false;
        if (el.tagName === 'A' && cs.display === 'inline') return false;
        const r = el.getBoundingClientRect();
        return r.width >= 40 && r.width < vw - 2 && r.top < document.documentElement.scrollHeight;
      }).slice(0, 1500);
    // Designers align boxes with boxes (cards, buttons, media, inputs) and text with text.
    // A card edge vs. text inside another card is a coincidence, so the two kinds are compared separately.
    const isBox = (el) => {
      if (/^(IMG|VIDEO|INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)) return true;
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
      return bg || parseFloat(cs.borderLeftWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none';
    };
    const boxes = cands.filter(isBox);
    const texts = cands.filter((el) => !isBox(el));
    const check = (edgeOf, label, list) => {
      const lines = new Map();
      for (const el of list) {
        const x = Math.round(edgeOf(el.getBoundingClientRect()));
        if (!lines.has(x)) lines.set(x, []);
        lines.get(x).push(el);
      }
      for (const [x, els] of lines) {
        for (const [y, ref] of lines) {
          const d = Math.abs(x - y);
          // 1px differences are usually borders/subpixel rounding, so start at 2px.
          // Only elements that read as one column: some element of the line must be vertically near (≤ 300px).
          const r0 = els[0].getBoundingClientRect();
          const near = ref.some((o) => { const r = o.getBoundingClientRect(); return Math.max(0, r.top - r0.bottom, r0.top - r.bottom) <= 300; });
          if (d >= 2 && d <= 6 && ref.length >= 3 && ref.length > els.length && near) {
            out.misaligned.push({ edge: label, x, line: y, off: d, lineCount: ref.length, el: describe(els[0]), count: els.length });
            break;
          }
        }
      }
    };
    check((r) => r.left, 'left', boxes);
    check((r) => r.left, 'left', texts);
    check((r) => r.right, 'right', boxes); // right edges of text follow its length, so boxes only
    out.alignmentLines = [...new Set(cands.map((el) => Math.round(el.getBoundingClientRect().left)))].length;
  }
  out.misaligned = out.misaligned.sort((a, b) => b.lineCount - a.lineCount).slice(0, 15);
  out.overlaps = out.overlaps.slice(0, 30);
  out.clipped = out.clipped.slice(0, 30);
  out.smallTargets = out.smallTargets.slice(0, 30);
  // Forced desktop layout on phones and tablets (responsive.md): the desktop grid kept and
  // squeezed instead of re-arranged. Signs: sentences in very narrow columns, type shrunk
  // below 12px to make things fit, a desktop sidebar still taking a column on a phone.
  out.squeezed = [];
  if (vw <= 1023) {
    const narrow = vw <= 480 ? 150 : 200;
    for (const el of document.querySelectorAll('p, li, dd, blockquote')) {
      if (!visible(el) || el.closest('table, nav, pre, code, [data-no-design-check]')) continue;
      if (el.querySelector('p, li')) continue; // judge the innermost block
      const words = ((el.innerText || '').match(/[\p{L}\p{N}]+/gu) || []).length;
      const w = Math.round(el.getBoundingClientRect().width);
      if (words >= 10 && w < narrow) out.squeezed.push({ el: describe(el), why: `${words} words squeezed into a ${w}px column — re-arrange (1 column on phones, 2 on tablets) instead of shrinking the desktop grid` });
    }
    if (vw <= 480) {
      const tiny = new Set();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const p = n.parentElement;
        if (!p || !n.textContent.trim() || tiny.has(p) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SUP|SUB)$/.test(p.tagName)) continue;
        if (p.closest('[aria-hidden="true"], [data-no-design-check]') || !visible(p)) continue;
        if ((n.textContent.match(/[\p{L}\p{N}]+/gu) || []).length < 3) continue; // counts, badges, units
        if (parseFloat(getComputedStyle(p).fontSize) < 12) tiny.add(p);
      }
      if (tiny.size >= 3) out.squeezed.push({ el: describe([...tiny][0]), why: `${tiny.size} text runs below 12px on a phone — shrinking type to make the desktop layout fit; keep body ≥ 14px (inputs 16px) and re-arrange instead` });
      // A sidebar still sitting beside the content on a phone (should be a drawer or bottom nav).
      for (const el of document.querySelectorAll('aside, nav, [class*="sidebar"], [class*="side-nav"]')) {
        if (!visible(el) || /fixed|absolute/.test(getComputedStyle(el).position)) continue;
        const r = el.getBoundingClientRect();
        if (r.left > 1 || r.width < vw * 0.2 || r.width > vw * 0.65 || r.height < window.innerHeight * 0.6) continue;
        const y = Math.max(r.top, 0) + 80, x = r.right + (vw - r.right) / 2;
        const beside = document.elementFromPoint(x, y);
        if (beside && !el.contains(beside) && beside !== document.body && beside !== document.documentElement) {
          out.squeezed.push({ el: describe(el), why: `sidebar takes ${Math.round(r.width)}px of a ${vw}px phone screen beside the content — turn it into an off-canvas drawer or bottom navigation below 1024px` });
          break;
        }
      }
    }
  }
  out.squeezed = out.squeezed.slice(0, 12);
  // Text budget — clean UIs move information into structure (numbers, chips, icons), not sentences.
  const exempt = (el) => el.closest('article, [data-long-text], .prose, pre, code, table, [aria-hidden="true"], noscript');
  const wordsOf = (str) => ((str || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%-]*/gu) || []).length;
  const text = { firstViewportWords: 0, longParagraphs: [], longButtons: [], longHeadings: [] };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || !n.textContent.trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName) || exempt(p)) continue;
    const cs = getComputedStyle(p);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= vw) continue;
    text.firstViewportWords += wordsOf(n.textContent);
  }
  for (const el of document.querySelectorAll('p, li, dd, blockquote, figcaption, label, small, div, span')) {
    if (!visible(el) || exempt(el)) continue;
    // Containers (div/span) count only their own text, so wrappers aren't flagged for their children.
    const own = /^(DIV|SPAN)$/.test(el.tagName) ? [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ') : el.innerText;
    const w = wordsOf(own);
    if (w > 30 && !el.querySelector('p, li')) text.longParagraphs.push({ el: describe(el), words: w });
  }
  // Card text diet: a description inside a card/tile/panel is 1–2 lines, ≤ 15 words. Longer
  // copy belongs on a detail page or behind "Lihat detail"; numbers/badges replace sentences.
  text.longCardText = [];
  const isCard = (c) => {
    if (!c || c === document.body || c === document.documentElement) return false;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect();
    if (r.width > vw * 0.9 && vw > 480) return false; // full-width bands are sections, not cards
    const boxed = (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') || cs.boxShadow !== 'none'
      || (parseRgb(cs.backgroundColor) && parseRgb(cs.backgroundColor).a > 0.5 && cs.backgroundColor !== getComputedStyle(c.parentElement || document.body).backgroundColor);
    return boxed && parseFloat(cs.paddingTop) >= 8 && parseFloat(cs.paddingLeft) >= 8 && r.height > 60;
  };
  const cardOf = (el) => { for (let e = el.parentElement, d = 0; e && d < 6; e = e.parentElement, d++) if (isCard(e)) return e; return null; };
  const seenCard = new Set();
  for (const el of document.querySelectorAll('p, small, dd, figcaption, span, div')) {
    if (!visible(el) || exempt(el) || el.closest('form, [role=dialog], dialog, nav, footer, header, label, [data-no-text-check]')) continue;
    const own = /^(DIV|SPAN)$/.test(el.tagName) ? [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ') : el.innerText;
    const w = wordsOf(own);
    if (w <= 15 || w > 30 || el.querySelector('p, li')) continue; // > 30 is already a long paragraph
    const card = cardOf(el);
    if (!card || seenCard.has(card)) continue;
    seenCard.add(card);
    text.longCardText.push({ el: describe(el), words: w, card: describe(card).replace(/ ".*$/, '') });
  }
  text.longCardText = text.longCardText.slice(0, 12);
  for (const el of document.querySelectorAll('button, [role=button], a.btn, a[class*="button"], input[type=submit], input[type=button]')) {
    if (!visible(el) || exempt(el)) continue;
    const label = (el.value || el.innerText || '').trim().replace(/\s+/g, ' ');
    // Count words without digits: values like "1 – 30 Nov 2026" or "Rp68,8 jt" aren't wordy labels.
    const wordy = (label.match(/[\p{L}][\p{L}'’-]*/gu) || []).filter((w) => !/\d/.test(w)).length;
    const letters = label.replace(/[\d\s.,:%+\-–\/]/g, '').length;
    if (wordy > 3 || letters > 24) text.longButtons.push({ el: describe(el), words: wordy });
  }
  for (const el of document.querySelectorAll('h1, h2, h3')) {
    if (!visible(el) || exempt(el)) continue;
    const w = wordsOf(el.innerText);
    if (w > 10) text.longHeadings.push({ el: describe(el), words: w });
  }
  text.longParagraphs = text.longParagraphs.slice(0, 15);
  text.longButtons = text.longButtons.slice(0, 15);
  text.longHeadings = text.longHeadings.slice(0, 10);
  // Calibrated on well-made sites (≈55–65 words in the first phone screen); dated, wordy screens run 120+.
  text.viewportBudget = vw <= 480 ? 80 : null;
  out.text = text;

  // Number formatting: malformed grouping is always a bug; locale mismatches and unformatted
  // big numbers are reported as info. Skips code, inputs, dates, versions and IP addresses.
  const lang = (document.documentElement.lang || '').toLowerCase();
  const numbers = { malformed: [], info: [] };
  const seenNum = new Set();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|KBD|SAMP)$/.test(p.tagName) || p.closest('code, pre, [data-no-number-check]')) continue;
    const str = n.textContent;
    for (const m of str.matchAll(/(^|[^\w.,#/:-])(v?)(\d[\d.,]*\d|\d)(k|rb|jt|m|%)?(?=$|[^\w.,])/gi)) {
      const tok = m[3], pre = m[2], suffix = m[4] || '';
      if (pre || seenNum.has(tok + suffix)) continue;
      seenNum.add(tok + suffix);
      const where = describe(p);
      if (/^0\d+$/.test(tok) && suffix && /k|rb|jt|m/i.test(suffix)) { numbers.malformed.push({ text: tok + suffix, where, why: 'leading zero in an abbreviated number' }); continue; }
      if (/^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(tok) || /^\d{1,3}(\.\d{1,3}){3}$/.test(tok)) continue; // dates, IPs
      if (!suffix && /^([01]\d|2[0-3])[.:][0-5]\d$/.test(tok) && /pukul|jam|buka|tutup|wib|wita|wit|\d[.:]\d\d\s*(–|-|s\.?d\.?)/i.test(str)) continue; // times: "Buka 08.00–22.00", "pukul 19.30 WIB"
      const seps = tok.replace(/\d/g, '');
      if (!seps) {
        if (tok.length >= 5 && tok.length <= 9 && !/^0/.test(tok)) numbers.info.push({ text: tok, where, why: 'no thousands separator (12.485 / 12,485)' });
        continue;
      }
      const groups = tok.split(/[.,]/);
      const kinds = [...new Set(seps)];
      let ok;
      const thousandsSep = lang.startsWith('id') ? '.' : lang.startsWith('en') ? ',' : null;
      if (kinds.length === 1 && seps.length === 1 && seps === thousandsSep && groups[1].length !== 3) {
        numbers.malformed.push({ text: tok + suffix, where, why: `"${seps}" is the thousands separator on a ${lang} page, so it must be followed by 3 digits` });
        continue;
      }
      if (kinds.length === 1) {
        ok = seps.length === 1 || groups.slice(1).every((g) => g.length === 3) && groups[0].length <= 3;
        if (ok && seps.length === 1 && groups[1].length === 3 && groups[0].length <= 3) {
          if (lang.startsWith('id') && seps === ',') numbers.info.push({ text: tok, where, why: 'English-style grouping on an Indonesian page (use 12.485)' });
          if (lang.startsWith('en') && seps === '.') numbers.info.push({ text: tok, where, why: 'Indonesian-style grouping on an English page (use 12,485)' });
        }
      } else {
        const last = seps[seps.length - 1];
        const thousands = seps.slice(0, -1);
        ok = kinds.length === 2 && !thousands.includes(last) && groups[0].length <= 3 && groups.slice(1, -1).every((g) => g.length === 3);
      }
      if (!ok) numbers.malformed.push({ text: tok + suffix, where, why: 'digit grouping is malformed' });
    }
  }
  numbers.malformed = numbers.malformed.slice(0, 10);
  numbers.info = numbers.info.slice(0, 6);
  out.numbers = numbers;
  return out;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.url ? 0 : 2);
  }
  fs.mkdirSync(args.out, { recursive: true });
  const targets = args.paths.length ? args.paths.map((p) => new URL(p, args.url.endsWith('/') ? args.url : args.url + '/').href) : [args.url];

  const browser = await chromium.launch();
  // bypassCSP lets the axe-core audit script run on sites with a strict Content-Security-Policy (testing only).
  const context = await browser.newContext({ bypassCSP: true, ...(args.dark ? { colorScheme: 'dark' } : {}), ...(args.storage ? { storageState: args.storage } : {}) });
  if (args.cookies.length) {
    const u = new URL(targets[0]);
    if (u.protocol.startsWith('http')) {
      await context.addCookies(args.cookies.map((c) => { const [name, ...v] = c.split('='); return { name, value: v.join('='), domain: u.hostname, path: '/' }; }));
    }
  }

  const report = [];
  let issues = 0;
  const site = {}; // width → button heights/radii → pages, for the cross-page consistency check
  const axePath = args.a11y ? findAxe() : null;
  if (args.a11y && !axePath) console.log('(a11y skipped: install axe-core with `npm i -D axe-core` to enable the WCAG audit)\n');
  for (const url of targets) {
    for (const [wi, size] of args.widths.entries()) {
      const firstWidth = wi === 0;
      const width = size.w || size, height = size.h || args.height;
      const tag2 = `${size.h ? `${width}x${height}` : width}${args.dark ? '-dark' : ''}`;
      const page = await context.newPage();
      await page.setViewportSize({ width, height });
      const doPerf = args.perf && firstWidth;
      if (doPerf) {
        await page.addInitScript(perfInit);
        if (args.slow) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await cdp.send('Network.enable');
          await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
        }
      }
      const dialogs = [], errors = [], failedLoads = [];
      let measuring = false; // messages caused by our own injected scripts don't count
      page.on('console', (m) => {
        if (m.type() !== 'error' || measuring) return;
        const text = m.text().replace(/\s+/g, ' ').slice(0, 160);
        if (/^Failed to load resource/.test(text)) failedLoads.push(`${text} ${(m.location() || {}).url || ''}`.trim());
        else errors.push('console.error: ' + text);
      });
      page.on('dialog', (d) => { dialogs.push(`${d.type()}: ${d.message()}`); d.dismiss().catch(() => {}); });
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      let status = null;
      try {
        const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
        status = resp ? resp.status() : null;
        // A protected page that bounced to the login form wasn't actually checked.
        const finalUrl = page.url();
        if (finalUrl !== url && /log-?in|sign-?in|masuk|auth/i.test(new URL(finalUrl).pathname) && !/log-?in|sign-?in|masuk|auth/i.test(new URL(url).pathname)) {
          errors.push(`redirected to ${new URL(finalUrl).pathname} — this page needs a logged-in session: create one with login_state.js and pass --storage`);
        }
      } catch (e) {
        errors.push('navigation: ' + e.message.split('\n')[0]);
      }
      await page.waitForTimeout(args.wait);
      let themeNote = '';
      if (args.dark) {
        try {
          if (!(await page.evaluate(darkSurface, false))) {
            if (await page.evaluate(darkSurface, true)) themeNote = 'dark theme switched on with data-theme / class "dark" (it does not follow the system setting)';
            else errors.push('dark theme did not turn on: the page is still light, so dark mode was NOT checked — switch it on by hand, or drop --dark if there is no dark theme');
          }
        } catch (e) { errors.push('dark: ' + e.message.split('\n')[0]); }
      }
      let result = { overflowPx: 0, overflowing: [], overlaps: [], clipped: [], smallTargets: [] };
      try { result = await page.evaluate(inspect); } catch (e) { errors.push('inspect: ' + e.message); }
      // Whitespace as the eye sees it: share of quiet 16×16 blocks (no edges, flat color) in the
      // first screen, measured on a screenshot — same idea as analyze_references.py.
      try {
        const shotBuf = await page.screenshot({ fullPage: false });
        const quiet = await page.evaluate(measureQuiet, shotBuf.toString('base64'));
        if (result.design && quiet != null) {
          result.design.whitespace = quiet;
          const wordsOnPage = result.text ? result.text.firstViewportWords : 0;
          if (quiet < 35 && wordsOnPage > 25) result.design.issues.push(`crowded first screen: only ${quiet}% quiet space (aim ≥ 40%) — fewer elements per screen, shorter text, bigger gaps between groups, fewer borders/colors`);
        }
      } catch (e) { /* screenshot-less environments: skip */ }
      measuring = true;
      const shot = path.join(args.out, `${slug(url)}-${tag2}.png`);
      await page.screenshot({ path: shot, fullPage: args.fullPage }).catch(() => {});
      // Performance (first width only).
      let perf = null, perfIssues = [];
      if (doPerf) {
        try {
          await page.waitForTimeout(300);
          perf = await page.evaluate(collectPerf);
          if (perf.lcp > 2500) perfIssues.push(`LCP ${perf.lcp}ms (budget 2500ms) — optimize the hero image/font, preload it, reduce render-blocking CSS/JS`);
          if (perf.cls > 0.1) perfIssues.push(`CLS ${perf.cls} (budget 0.1) — give images/embeds width+height or aspect-ratio, reserve space for late content`);
          if (perf.tbt > 300) perfIssues.push(`blocking time ${perf.tbt}ms (budget 300ms) — split/defer JavaScript`);
          if (perf.oversizedImages.length) perfIssues.push(`${perf.oversizedImages.length} oversized image(s), e.g. ${perf.oversizedImages[0]} — serve responsive sizes (srcset) in WebP/AVIF`);
          if (perf.unsizedImages.length) perfIssues.push(`${perf.unsizedImages.length} image(s) without width/height (layout shift risk), e.g. ${perf.unsizedImages[0]}`);
          if (perf.eagerOffscreenImages.length) perfIssues.push(`${perf.eagerOffscreenImages.length} offscreen image(s) not lazy-loaded — add loading="lazy"`);
          if (perf.webFonts.length > 6) perfIssues.push(`${perf.webFonts.length} web font files/weights loaded — keep to ≤ 4`);
        } catch (e) { errors.push('perf: ' + e.message); }
      }

      // Accessibility at the smallest and the largest width: layouts hide/show different
      // things (e.g. a sidebar that is off-canvas on phones but visible on desktop).
      let a11y = null;
      if (axePath && (firstWidth || wi === args.widths.length - 1)) {
        try {
          await page.addScriptTag({ path: axePath });
          a11y = await page.evaluate(async () => {
            const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] });
            return r.violations.map((v) => ({
              id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, helpUrl: v.helpUrl,
              wcag: v.tags.some((t) => /^wcag\d/.test(t)), example: v.nodes[0] ? v.nodes[0].target.join(' ').slice(0, 90) : '',
            }));
          });
        } catch (e) { errors.push('a11y: ' + e.message.split('\n')[0]); }
      }
      const a11yIssues = (a11y || []).filter((v) => v.wcag);

      // Stress pass.
      let stress = null;
      if (args.stress) {
        try {
          await page.evaluate(stressify);
          await page.waitForTimeout(250);
          const sr = await page.evaluate(inspect);
          const sshot = path.join(args.out, `${slug(url)}-${tag2}-stress.png`);
          await page.screenshot({ path: sshot, fullPage: args.fullPage }).catch(() => {});
          stress = { screenshot: sshot, overflowPx: sr.overflowPx, overflowing: sr.overflowing.slice(0, 8), overlaps: sr.overlaps.slice(0, 8), clipped: sr.clipped.slice(0, 8) };
        } catch (e) { errors.push('stress: ' + e.message.split('\n')[0]); }
      }
      const stressCount = stress ? (stress.overflowPx > 0 ? 1 : 0) + stress.overlaps.length + stress.clipped.length : 0;

      const entry = { url, width, height, status, screenshot: shot, ...result, perf, perfIssues, a11y, stress, nativeDialogs: dialogs, pageErrors: errors, failedLoads };
      const junkCount = (result.junkText || []).length + (result.brokenImages || []).length + ((result.maskedOverflow || []).length ? 1 : 0);
      const t = result.text || { longParagraphs: [], longButtons: [], longHeadings: [] };
      const overBudget = t.viewportBudget && t.firstViewportWords > t.viewportBudget;
      const textIssues = args.text ? (overBudget ? 1 : 0) + t.longParagraphs.length + t.longButtons.length + t.longHeadings.length + (t.longCardText || []).length : 0;
      const polishCount = (result.cramped || []).length + (result.squeezed || []).length + (result.unevenRows || []).length + (result.scrollers || []).reduce((n, o) => n + o.problems.length, 0)
        + (args.design && result.design ? result.design.issues.length : 0);
      const count = (result.overflowPx > 0 ? 1 : 0) + result.overlaps.length + result.clipped.length + result.smallTargets.length + (result.misaligned || []).length + polishCount + textIssues + (result.numbers ? result.numbers.malformed.length : 0) + perfIssues.length + a11yIssues.length + stressCount + dialogs.length + errors.length + junkCount;
      entry.issueCount = count;
      issues += count;
      report.push(entry);
      if (result.design && result.design.buttons) {
        const key = String(width);
        site[key] = site[key] || { heights: new Map(), radii: new Map() };
        for (const l of result.design.buttons) {
          if (!site[key].heights.has(l.h)) site[key].heights.set(l.h, new Set());
          site[key].heights.get(l.h).add(slug(url));
          if (!site[key].radii.has(l.radius)) site[key].radii.set(l.radius, new Set());
          site[key].radii.get(l.radius).add(slug(url));
        }
      }
      await page.close();

      const flag = count ? '✗' : '✓';
      console.log(`${flag} ${url} @ ${size.h ? `${width}x${height}` : `${width}px`}${args.dark ? ' dark' : ''}${status && status >= 400 ? ` (HTTP ${status})` : ''}`);
      if (result.overflowPx > 0) {
        console.log(`    horizontal overflow: +${result.overflowPx}px`);
        result.overflowing.slice(0, 8).forEach((o) => console.log(`      ↳ ${o.el}  [left ${o.left}, right ${o.right}]`));
      }
      if ((result.maskedOverflow || []).length) console.log(`    overflow hidden on the page is hiding cut-off content: ${result.maskedOverflow.join(', ')} — fix the element, then remove overflow-x: hidden`);
      (result.junkText || []).forEach((o) => console.log(`    junk text "${o.text}" in ${o.el} — show a fallback ("—", 0, "Tanpa nama") when the value is missing`));
      (result.brokenImages || []).forEach((src) => console.log(`    broken image: ${src} — fix the path or show a same-ratio fallback`));
      result.overlaps.slice(0, 8).forEach((o) => console.log(`    overlap: ${o.a}  ⟷  ${o.b}  (${o.area}px²)`));
      result.clipped.slice(0, 8).forEach((o) => console.log(`    clipped text (${o.axis}): ${o.el}`));
      result.smallTargets.slice(0, 8).forEach((o) => console.log(`    small touch target ${o.w}×${o.h}: ${o.el}`));
      (result.squeezed || []).slice(0, 8).forEach((o) => console.log(`    forced desktop layout: ${o.el} — ${o.why}`));
      (result.cramped || []).slice(0, 8).forEach((o) => console.log(`    cramped control: ${o.el} — ${o.wrapped ? 'label wraps to 2 lines' : `label is ${o.inset}px from the edge (needs ≥ ${o.need}px)`}; shorten it, give the button room, or switch to an icon button with aria-label`));
      (result.unevenRows || []).slice(0, 6).forEach((o) => console.log(`    uneven buttons in a row: ${o.a} is ${o.ha}px tall, ${o.b} is ${o.hb}px — use one control height`));
      (result.scrollers || []).slice(0, 6).forEach((o) => o.problems.forEach((m) => console.log(`    scroller ${o.el}: ${m}`)));
      if (result.design) {
        const d = result.design, dtag = args.design ? '' : '(info) ';
        d.issues.forEach((m) => console.log(`    ${dtag}design: ${m}`));
        const c = d.colors ? ` · colors in first screen: ${d.colors.neutral}% neutral / ${d.colors.tint}% tint / ${d.colors.accent}% accent` : '';
        console.log(`    (info) type: ${d.families.filter((f) => !/awesome|icon/.test(f.family)).map((f) => f.family).join(' + ') || '—'} · ${d.sizes.length} sizes · weights ${d.weights.join('/')}${c}`);
        if (d.firstScreen && d.firstScreen.length) console.log(`    (info) seen first: ${d.firstScreen.map((t, i) => `${i + 1}) ${t}`).join('  ')}${d.whitespace != null ? ` · empty space ${d.whitespace}%` : ''}`);
      }
      (result.misaligned || []).slice(0, 8).forEach((o) => console.log(`    near-miss ${o.edge} edge: ${o.el} at x=${o.x} is ${o.off}px off the x=${o.line} line shared by ${o.lineCount} elements`));
      if (result.alignmentLines) console.log(`    (info) distinct left edges: ${result.alignmentLines} — fewer = tidier`);
      const tag = args.text ? '' : '(info) ';
      if (overBudget) console.log(`    ${tag}too much text: ${t.firstViewportWords} words in the first screen (budget ${t.viewportBudget}) — turn sentences into numbers/chips/icons`);
      else if (t.firstViewportWords) console.log(`    (info) words in first screen: ${t.firstViewportWords}`);
      t.longParagraphs.slice(0, 6).forEach((o) => console.log(`    ${tag}long paragraph (${o.words} words, budget 30): ${o.el}`));
      t.longButtons.slice(0, 6).forEach((o) => console.log(`    ${tag}long button label (${o.words} words, budget 3): ${o.el}`));
      t.longHeadings.slice(0, 6).forEach((o) => console.log(`    ${tag}long heading (${o.words} words, budget 10): ${o.el}`));
      (t.longCardText || []).slice(0, 6).forEach((o) => console.log(`    ${tag}long card text (${o.words} words, budget 15 / 2 lines) in ${o.card}: ${o.el} — cut to one line, or show numbers/badges and move details to a detail page`));
      if (result.numbers) {
        result.numbers.malformed.forEach((o) => console.log(`    number format: "${o.text}" — ${o.why} (${o.where}); format with Intl.NumberFormat`));
        result.numbers.info.slice(0, 4).forEach((o) => console.log(`    (info) number "${o.text}": ${o.why} — ${o.where}`));
      }
      if (perf) console.log(`    (perf) LCP ${perf.lcp}ms · CLS ${perf.cls} · TBT ${perf.tbt}ms · ${perf.totalKB}KB in ${perf.requests} requests ${JSON.stringify(perf.byTypeKB)}${args.slow ? ' [throttled]' : ''}`);
      perfIssues.forEach((m) => console.log(`    perf: ${m}`));
      if (a11y) {
        a11yIssues.slice(0, 12).forEach((v) => console.log(`    a11y [${v.impact}] ${v.id}: ${v.help} — ${v.nodes} element(s), e.g. ${v.example}`));
        const bp = a11y.filter((v) => !v.wcag);
        if (bp.length) console.log(`    (info) a11y best practices: ${bp.map((v) => v.id).join(', ')}`);
        if (!a11y.length) console.log('    a11y: no WCAG violations detected (still test keyboard + screen reader manually)');
      }
      if (stress) {
        if (stress.overflowPx > 0) { console.log(`    stress: horizontal overflow +${stress.overflowPx}px with long content`); stress.overflowing.slice(0, 4).forEach((o) => console.log(`      ↳ ${o.el}`)); }
        stress.overlaps.slice(0, 4).forEach((o) => console.log(`    stress overlap: ${o.a} ⟷ ${o.b}`));
        stress.clipped.slice(0, 4).forEach((o) => console.log(`    stress clipped (${o.axis}): ${o.el} — wrap, truncate with ellipsis + title, or allow growth`));
        if (!stressCount) console.log('    stress: layout holds with long text and big numbers');
      }
      dialogs.forEach((d) => console.log(`    native dialog fired → ${d}`));
      errors.forEach((e) => console.log(`    page error: ${e}`));
      if (themeNote) console.log(`    (info) ${themeNote}`);
      failedLoads.slice(0, 4).forEach((e) => console.log(`    (info) ${e}`));
    }
  }
  await browser.close();
  // Cross-page consistency: the same component must look the same on every page (login,
  // dashboard, settings…). Only meaningful with 2+ pages.
  if (targets.length > 1) {
    const list = (m) => [...m.entries()].sort((x, y) => String(x[0]).localeCompare(String(y[0]), undefined, { numeric: true }))
      .map(([v, pages]) => `${typeof v === 'number' ? v + 'px' : v} (${[...pages].slice(0, 4).join(', ')}${pages.size > 4 ? ` +${pages.size - 4}` : ''})`).join('; ');
    let siteIssues = 0;
    for (const [w, d] of Object.entries(site)) {
      if (d.heights.size > 3) { siteIssues++; console.log(`✗ site @ ${w}px: buttons use ${d.heights.size} heights across pages — ${list(d.heights)} — one Button component with sm/default/lg`); }
      if (d.radii.size > 2) { siteIssues++; console.log(`✗ site @ ${w}px: buttons use ${d.radii.size} corner styles across pages — ${list(d.radii)} — one radius for every page`); }
    }
    if (!siteIssues && Object.keys(site).length) console.log('✓ site: buttons share the same heights and corners on every page');
    if (args.design) issues += siteIssues;
  }
  fs.writeFileSync(path.join(args.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n${issues ? issues + ' issue(s) found' : 'No issues found'} — screenshots + report.json in ${path.resolve(args.out)}`);
  process.exit(issues ? 1 : 0);
})();

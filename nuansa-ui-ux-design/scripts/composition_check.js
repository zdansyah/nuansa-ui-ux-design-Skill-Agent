#!/usr/bin/env node
/**
 * composition_check.js — is the spacing between groups balanced? (references/composition.md)
 * On-scale spacing values can still compose badly: 8px between every row, then a 70px
 * hole, then a bar squeezed against the navigation. This checks the distances between
 * neighbors, the bottom stack (bars, FAB, bottom nav) and the edges, on phones (three
 * heights, so leftover space that depends on the phone shows up), a tablet and desktop.
 *
 * Usage:
 *   node composition_check.js --url http://localhost:8000 --paths / /kasir /pesanan
 *   node composition_check.js --url http://localhost:8000 --paths-file REDESIGN-CHECKLIST.md --storage .auth/state.json
 *   node composition_check.js --url file:///abs/path/index.html --sizes 360x740,412x915
 *
 * Options:
 *   --url <base>         Base URL (http(s):// or file://). Required.
 *   --paths <p...>       Paths joined to the base URL (default: just the base URL).
 *   --paths-file <file>  One path per line, or the "--paths …" line of REDESIGN-CHECKLIST.md.
 *   --sizes <list>       WxH list (default: 360x740,393x852,412x915,820x1180,1280x800).
 *                        Widths under 1024 are emulated as touch devices.
 *   --storage <file>     Playwright storageState JSON (logged-in session).
 *   --out <dir>          Annotated screenshots + report.json (default: ui-composition).
 *   --wait <ms>          Extra wait after load (default: 400).
 *
 * Per page and size it reports (issues fail; info is advice):
 *   - dead gap: a gap between neighbors ≥ 48px and ≥ 2.5× the other gaps in that group, when
 *     the next block doesn't start a new section (heading, <section>, <footer>…)
 *   - empty band above the bottom stack: on a screen that doesn't scroll, the last content
 *     ends far above the fixed bars (≥ 48px and ≥ 3× the content rhythm); reported with how it
 *     grows across phone heights ("leftover space not assigned")
 *   - bottom stack: items overlapping (e.g. a FAB covering the cart bar), items closer than
 *     8px, uneven gaps (content→stack vs inside the stack, measured from a raised button's top)
 *   - touching: two rounded surfaces (cards, bars, buttons, inputs) less than 4px apart,
 *     in rows, columns and 2D grids (KPI tiles, card grids)
 *   - uneven siblings: items of one group with clearly different gaps (8, 8, 20, 8)
 *   - near-miss edges on phones/tablets: a surface 1–6px off the gutter the other surfaces share
 * Annotated screenshots mark each finding (red band with its size).
 * Opt out per element with [data-no-composition-check].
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

function parseArgs(argv) {
  const a = { paths: [], sizes: '360x740,393x852,412x915,820x1180,1280x800', out: 'ui-composition', wait: 400 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--paths-file') {
      const txt = fs.readFileSync(next(), 'utf8');
      const m = txt.match(/--paths ([^`\n]+)/);
      (m ? m[1].trim().split(/\s+/) : txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))).forEach((p) => a.paths.push(p));
    }
    else if (k === '--sizes') a.sizes = next();
    else if (k === '--storage') a.storage = next();
    else if (k === '--out') a.out = next();
    else if (k === '--wait') a.wait = Number(next());
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

function joinUrl(base, p) {
  if (!p) return base;
  if (/^[a-z]+:\/\//i.test(p)) return p;
  return base.replace(/\/+$/, '') + '/' + p.replace(/^\/+/, '');
}
const slug = (u) => u.replace(/^[a-z]+:\/\//i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80) || 'page';

/* ------------------------------------------------------------------ */
/* In-page analysis                                                     */
/* ------------------------------------------------------------------ */
function analyze() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = { deadGaps: [], touching: [], uneven: [], stack: { items: [], overlaps: [], tight: [], uneven: null }, band: null, edges: [], rhythm: null, marks: [] };
  const skip = (el) => !!el.closest('[data-no-composition-check]');
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => {
    const s = cs(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const describe = (el) => {
    let d = el.tagName.toLowerCase();
    if (el.id) d += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) d += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    const t = (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return t ? `${d} "${t}"` : d;
  };
  const isFloating = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = cs(p).position;
      if (pos === 'fixed' || pos === 'sticky') return p;
    }
    return null;
  };
  const inOverlay = (el) => !!el.closest('dialog, [role=dialog], [aria-modal=true], [role=alert], [role=status], .toast, [class*="toast"]');
  const bg = (s) => s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent';
  const isSurface = (el) => {
    const s = cs(el);
    // A visible surface: own background, shadow or border (a transparent button is not one).
    const seen = (w, c) => parseFloat(w) > 0 && c && !/rgba\([^)]*,\s*0\)|transparent/.test(c);
    return bg(s) || s.boxShadow !== 'none' || seen(s.borderTopWidth, s.borderTopColor) || seen(s.borderLeftWidth, s.borderLeftColor) || /^(IMG|VIDEO)$/.test(el.tagName);
  };
  const allRounded = (el) => {
    const s = cs(el);
    return ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].every((k) => parseFloat(s[k]) >= 4);
  };
  const sectionStart = (el) => {
    if (el.matches('section, header, footer, article, nav, aside, main, hr, [role=region], [role=contentinfo], h1, h2, h3, h4')) return true;
    // A block whose first visible content is a heading starts a section too.
    let n = el;
    for (let depth = 0; depth < 3 && n; depth++) {
      const first = [...n.children].find((c) => visible(c));
      if (!first) break;
      if (/^H[1-4]$/.test(first.tagName) || first.matches('[role=heading]')) return true;
      n = first;
    }
    return false;
  };
  const mark = (x, y, w, h, label) => out.marks.push({ x: Math.round(x), y: Math.round(y + window.scrollY), w: Math.round(w), h: Math.round(h), label });

  // 1. Groups: containers whose visible in-flow children stack vertically or horizontally.
  const allGaps = [];
  for (const parent of document.querySelectorAll('body, body *')) {
    if (skip(parent) || !visible(parent) || inOverlay(parent)) continue;
    const ps = cs(parent);
    if (/^(inline|contents)$/.test(ps.display) || /^(P|SPAN|A|BUTTON|LABEL|svg|SVG|TABLE|THEAD|TBODY|TFOOT|TR|SELECT|PICTURE)$/.test(parent.tagName)) continue;
    const kids = [...parent.children].filter((k) => {
      if (!visible(k) || skip(k)) return false;
      const p = cs(k).position;
      if (p === 'fixed' || p === 'absolute' || p === 'sticky') return false;
      return !/^(SCRIPT|STYLE|TEMPLATE|BR)$/.test(k.tagName) && !(cs(k).display === 'inline' && !k.children.length);
    });
    if (kids.length < 2) continue;
    const rects = kids.map((k) => k.getBoundingClientRect());
    const vertical = rects.every((r, i) => i === 0 || r.top >= rects[i - 1].bottom - 1);
    const horizontal = !vertical && rects.every((r, i) => i === 0 || (r.left >= rects[i - 1].right - 1 && r.top < rects[i - 1].bottom && r.bottom > rects[i - 1].top));
    const segmented = parent.matches('[role=tablist], [role=radiogroup], [role=group], [role=toolbar], .btn-group, .segmented') || (bg(ps) && kids.every((k) => k.matches('button, a, [role=tab], label, input')));
    if (!vertical && !horizontal) {
      // 2D grids and wrapping rows (KPI tiles, card grids): any two surfaces that share a row or
      // a column and sit less than 4px apart are touching.
      if (segmented || kids.length > 120) continue;
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = rects[i], b = rects[j];
          const sameRow = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 8;
          const sameCol = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 8;
          const g = sameRow ? Math.max(a.left, b.left) - Math.min(a.right, b.right) : sameCol ? Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom) : null;
          if (g === null || !(g < 4 && g > -1) || out.touching.length >= 4) continue;
          if (!(isSurface(kids[i]) && isSurface(kids[j]) && allRounded(kids[i]) && allRounded(kids[j]))) continue;
          out.touching.push(`${describe(kids[i])} and ${describe(kids[j])} ${Math.max(0, Math.round(g))}px apart`);
          sameRow ? mark(Math.min(a.right, b.right) - 2, Math.max(a.top, b.top), 4, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), `${Math.max(0, Math.round(g))}px`)
                  : mark(Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - 2, Math.min(a.right, b.right) - Math.max(a.left, b.left), 4, `${Math.max(0, Math.round(g))}px`);
        }
      }
      continue;
    }
    const gaps = rects.slice(1).map((r, i) => (vertical ? r.top - rects[i].bottom : r.left - rects[i].right));

    // Touching rounded surfaces (both axes). Segmented controls and button groups touch on purpose.
    for (let i = 0; i < gaps.length && !segmented; i++) {
      if (gaps[i] < 4 && gaps[i] > -1 && isSurface(kids[i]) && isSurface(kids[i + 1]) && allRounded(kids[i]) && allRounded(kids[i + 1])) {
        if (out.touching.length < 4) {
          out.touching.push(`${describe(kids[i])} and ${describe(kids[i + 1])} ${Math.max(0, Math.round(gaps[i]))}px apart`);
          const a = rects[i], b = rects[i + 1];
          vertical ? mark(Math.min(a.left, b.left), a.bottom - 2, Math.max(a.width, b.width), 4, `${Math.max(0, Math.round(gaps[i]))}px`) : mark(a.right - 2, Math.min(a.top, b.top), 4, Math.max(a.height, b.height), `${Math.max(0, Math.round(gaps[i]))}px`);
        }
      }
    }
    if (!vertical) continue;
    gaps.forEach((g) => { if (g >= 0 && g <= 64) allGaps.push(g); });
    if (kids.length < 3) {
      // Two children: still a dead gap if the gap dwarfs the gaps inside both children's groups — handled by the band check.
      continue;
    }
    // Equal-height cards in a row pin their actions to the bottom on purpose: the gap there
    // is alignment with the taller neighbor, not a hole (components.md → Action pair).
    const gp = parent.parentElement;
    const prct = parent.getBoundingClientRect();
    const stretchedInRow = gp && [...gp.children].some((sib) => {
      if (sib === parent || !visible(sib)) return false;
      const r = sib.getBoundingClientRect();
      return Math.abs(r.top - prct.top) < 2 && Math.abs(r.height - prct.height) < 2 && Math.abs(r.left - prct.left) > 2;
    });
    // Dead gap: one gap ≥ 48 and ≥ 2.5× the median of the others, not a section start.
    for (let i = 0; i < gaps.length && !stretchedInRow; i++) {
      const others = gaps.filter((_, j) => j !== i).filter((g) => g >= 0).sort((a, b) => a - b);
      if (!others.length) continue;
      const med = others[Math.floor(others.length / 2)];
      const g = gaps[i];
      if (g >= 48 && g >= 2.5 * Math.max(med, 4) && med <= 32 && !sectionStart(kids[i + 1]) && !kids[i].matches('header, nav, [role=banner]')) {
        if (out.deadGaps.length < 4) {
          out.deadGaps.push(`${Math.round(g)}px between ${describe(kids[i])} and ${describe(kids[i + 1])} while the group's other gaps are ~${Math.round(med)}px`);
          mark(rects[i].left, rects[i].bottom, Math.max(rects[i].width, rects[i + 1].width), g, `${Math.round(g)}px`);
        }
      }
    }
    // Uneven siblings: ≥ 4 items of the same kind (same tag + class: cards, rows, fields) with
    // different gaps. Different kinds may differ on purpose (a group break).
    const kind = (k) => k.tagName + '.' + (typeof k.className === 'string' ? k.className.trim().split(/\s+/).sort().join('.') : '');
    if (kids.length >= 4 && kids.every((k) => kind(k) === kind(kids[0])) && !kids.some((k, i) => i > 0 && sectionStart(k))) {
      const pos = gaps.filter((g) => g >= 0);
      const mn = Math.min(...pos), mx = Math.max(...pos);
      if (pos.length === gaps.length && mx - mn > 6 && mx < 48 && out.uneven.length < 3) {
        out.uneven.push(`${describe(parent)}: ${kids.length} items of the same kind with gaps ${gaps.map((g) => Math.round(g)).join(' / ')}px — one gap per group (gap on the parent)`);
      }
    }
  }
  allGaps.sort((a, b) => a - b);
  out.rhythm = allGaps.length ? allGaps[Math.floor(allGaps.length / 2)] : null;

  // 2. Bottom stack: fixed/sticky things anchored to the bottom of the screen.
  const roots = [];
  for (const el of document.querySelectorAll('body *')) {
    if (skip(el) || inOverlay(el)) continue;
    const s = cs(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < vh * 0.6 || r.top > vh || r.height > vh * 0.45) continue;
    if (s.position === 'sticky' && r.bottom < vh - 2) continue;          // sticky element not stuck to the bottom
    if (roots.some((x) => x.contains(el))) continue;
    for (let i = roots.length - 1; i >= 0; i--) if (el.contains(roots[i])) roots.splice(i, 1);
    roots.push(el);
  }
  const isRound = (el, r) => parseFloat(cs(el).borderTopLeftRadius) >= Math.min(r.width, r.height) * 0.4 && r.width < 96;
  // Items: a wrapper stack (.bottom-stack holding a cart bar and a nav) is split into its
  // children; parts positioned out of their bar (a raised round button) become items too.
  const stack = [];
  for (const root of roots) {
    const rr = root.getBoundingClientRect();
    const kids = [...root.children].filter((k) => visible(k) && !skip(k) && !/^(absolute|fixed)$/.test(cs(k).position) && k.getBoundingClientRect().height >= 24);
    // Split only a column wrapper (children stacked top to bottom, each most of the width), never a bar's own row content.
    const kr = kids.map((k) => k.getBoundingClientRect());
    const column = kids.length >= 2 && kr.every((r, i) => r.width >= rr.width * 0.5 && (i === 0 || r.top >= kr[i - 1].bottom - 1));
    const base = column ? kids : [root];
    for (const el of base) stack.push({ el, r: el.getBoundingClientRect(), round: isRound(el, el.getBoundingClientRect()), host: null });
    for (const d of root.querySelectorAll('*')) {
      if (!/^(absolute|fixed)$/.test(cs(d).position) || !visible(d) || skip(d)) continue;
      const dr = d.getBoundingClientRect();
      if (dr.width < 24 || dr.height < 24) continue;
      const host = stack.find((it) => it.el !== d && it.el.contains(d));
      const hr = host ? host.r : rr;
      if (dr.top < hr.top - 2 || dr.bottom > hr.bottom + 2 || dr.left < hr.left - 2 || dr.right > hr.right + 2) {
        stack.push({ el: d, r: dr, round: isRound(d, dr), host: host ? host.el : root, raised: true });
      }
    }
  }
  // Raised round buttons inside a stack item count as part of its top edge.
  const effTop = (item) => {
    let t = item.r.top;
    for (const c of item.el.querySelectorAll('a, button')) {
      if (!visible(c) || /^(absolute|fixed)$/.test(cs(c).position)) continue;
      const cr = c.getBoundingClientRect(); if (cr.height > 0) t = Math.min(t, cr.top);
    }
    return t;
  };
  // A round button raised out of the bar that holds it (or sitting on a bottom nav) is a notch, not a collision.
  const notch = (small, big) => small.round && small.r.top < big.r.top && small.r.bottom <= big.r.bottom + 2 && small.r.left >= big.r.left - 1 && small.r.right <= big.r.right + 1 &&
    (small.host === big.el || big.el.contains(small.el) || big.r.bottom >= vh - 48);
  stack.sort((a, b) => a.r.top - b.r.top);
  out.stack.items = stack.map((x) => describe(x.el));
  for (let i = 0; i < stack.length; i++) for (let j = i + 1; j < stack.length; j++) {
    const a = stack[i], b = stack[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (ix > 4 && iy > 4) {
      const small = a.r.width * a.r.height < b.r.width * b.r.height ? a : b, big = small === a ? b : a;
      if (!notch(small, big)) {
        out.stack.overlaps.push(`${describe(small.el)} overlaps ${describe(big.el)} by ${Math.round(iy)}px`);
        mark(Math.max(a.r.left, b.r.left), Math.max(a.r.top, b.r.top), ix, iy, 'overlap');
      }
    }
  }
  // Floating items covering content, on screens that don't scroll (on scrolling pages content passes under bars on purpose).
  const scrolls = document.documentElement.scrollHeight > vh + 4;
  if (!scrolls) {
    for (const it of stack) {
      for (const el of document.querySelectorAll('button, a[href], input, select, textarea, h1, h2, h3, p, label, img')) {
        if (!visible(el) || isFloating(el) || skip(el) || inOverlay(el) || it.el.contains(el)) continue;
        const r = el.getBoundingClientRect();
        const ix = Math.min(it.r.right, r.right) - Math.max(it.r.left, r.left), iy = Math.min(it.r.bottom, r.bottom) - Math.max(it.r.top, r.top);
        if (ix > 4 && iy > 4 && out.stack.overlaps.length < 6) {
          out.stack.overlaps.push(`${describe(it.el)} covers ${describe(el)} by ${Math.round(iy)}px`);
          mark(Math.max(it.r.left, r.left), Math.max(it.r.top, r.top), ix, iy, 'covers');
          break;
        }
      }
    }
  }
  // Vertical chain: items that share horizontal space, top to bottom; a raised button merges into the bar it notches.
  const chain = [];
  for (const it of stack) {
    const prev = chain[chain.length - 1];
    if (prev) {
      const ix = Math.min(prev.r.right, it.r.right) - Math.max(prev.r.left, it.r.left);
      const iy = Math.min(prev.r.bottom, it.r.bottom) - Math.max(prev.r.top, it.r.top);
      if (ix > 4 && iy > 4) { // overlapping (notch): keep the higher top, the lower bottom
        prev.top = Math.min(prev.top, effTop(it)); prev.r = { top: Math.min(prev.r.top, it.r.top), bottom: Math.max(prev.r.bottom, it.r.bottom), left: Math.min(prev.r.left, it.r.left), right: Math.max(prev.r.right, it.r.right) };
        prev.name += ' + ' + describe(it.el);
        continue;
      }
    }
    chain.push({ r: { top: it.r.top, bottom: it.r.bottom, left: it.r.left, right: it.r.right }, top: effTop(it), name: describe(it.el) });
  }
  const stackGaps = [];
  for (let i = 1; i < chain.length; i++) {
    const g = chain[i].top - chain[i - 1].r.bottom;
    stackGaps.push({ g, a: chain[i - 1].name, b: chain[i].name, y: chain[i - 1].r.bottom, x: Math.max(chain[i - 1].r.left, chain[i].r.left), w: Math.min(chain[i - 1].r.right, chain[i].r.right) - Math.max(chain[i - 1].r.left, chain[i].r.left) });
    if (g >= 0 && g < 8) {
      out.stack.tight.push(`${chain[i - 1].name} → ${chain[i].name}: ${Math.round(g)}px (min 8, aim 12)`);
      mark(stackGaps[stackGaps.length - 1].x, chain[i - 1].r.bottom, stackGaps[stackGaps.length - 1].w, Math.max(g, 3), `${Math.round(g)}px`);
    }
  }

  // 3. Band between the last content and the stack (only when the screen doesn't scroll).
  const stackTop = chain.length ? chain[0].top : null;
  if (stackTop !== null && !scrolls) {
    let last = null, lastBottom = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (skip(el) || inOverlay(el) || isFloating(el) || !visible(el)) continue;
      if (el.children.length && ![...el.children].every((c) => !visible(c))) {
        if (!isSurface(el)) continue;                                    // descend to leaves, but count surfaces as one block
      }
      const r = el.getBoundingClientRect();
      if (r.bottom <= stackTop + 1 && r.bottom > lastBottom) { lastBottom = r.bottom; last = el; }
    }
    if (last) {
      const band = stackTop - lastBottom;
      out.band = { px: Math.round(band), last: describe(last), stackTop: Math.round(stackTop), first: chain[0].name };
      out.bandRect = { x: chain[0].r.left, y: lastBottom, w: chain[0].r.right - chain[0].r.left, h: band };
    }
  }
  if (chain.length) {
    const inner = stackGaps.filter((x) => x.g >= 0).map((x) => x.g);
    const parts = [];
    if (out.band) parts.push(`content → stack ${out.band.px}px`);
    stackGaps.forEach((x) => parts.push(`${x.a.split(' "')[0]} → ${x.b.split(' "')[0]} ${Math.round(x.g)}px`));
    out.stack.gapsDesc = parts.join(', ');
    // Uneven: content → stack (when it isn't already a dead band) and the gaps inside the stack.
    const all = (out.band && out.band.px >= 8 && out.band.px < 48 ? [out.band.px] : []).concat(inner);
    if (all.length >= 2) {
      const mn = Math.min(...all), mx = Math.max(...all);
      if (mx - mn > 8 && mx >= 1.75 * Math.max(mn, 4)) out.stack.uneven = out.stack.gapsDesc;
    }
  }

  // 4. Near-miss edges (phones/tablets): surfaces ≥ 60% wide vs the most common gutter.
  if (vw < 1024) {
    const surf = [];
    for (const el of document.querySelectorAll('body *')) {
      if (skip(el) || inOverlay(el) || !visible(el) || !isSurface(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < vw * 0.6 || r.width > vw - 1 || r.top > vh || r.bottom < 0) continue;
      if (r.left <= 0.5 && r.right >= vw - 0.5) continue;                  // full bleed
      if (surf.some((x) => x.el.contains(el) && Math.abs(x.r.left - r.left) < 0.5 && Math.abs(x.r.right - r.right) < 0.5)) continue;
      surf.push({ el, r });
    }
    const count = (vals) => { const m = new Map(); vals.forEach((v) => m.set(v, (m.get(v) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const L = count(surf.map((x) => Math.round(x.r.left))), R = count(surf.map((x) => Math.round(vw - x.r.right)));
    if (L.length && L[0][1] >= 2) {
      const gl = L[0][0], gr = R.length ? R[0][0] : gl;
      for (const x of surf) {
        const dl = Math.round(x.r.left) - gl, dr = Math.round(vw - x.r.right) - gr;
        const off = (d) => Math.abs(d) >= 1 && Math.abs(d) <= 6;
        if ((off(dl) || off(dr)) && out.edges.length < 4) {
          out.edges.push(`${describe(x.el)} edges at ${Math.round(x.r.left)} / ${Math.round(vw - x.r.right)}px, the other surfaces use ${gl} / ${gr}px`);
          mark(x.r.left, x.r.top, x.r.width, Math.min(x.r.height, 6), `${dl >= 0 ? '+' : ''}${dl}px`);
        }
      }
    }
  }
  return out;
}

function annotate(marks) {
  for (const m of marks) {
    const d = document.createElement('div');
    d.setAttribute('data-composition-mark', '');
    d.style.cssText = `position:absolute;left:${m.x}px;top:${m.y}px;width:${Math.max(m.w, 4)}px;height:${Math.max(m.h, 4)}px;background:rgba(229,57,53,.22);outline:2px solid #e53935;z-index:2147483647;pointer-events:none;font:600 12px/1 system-ui,sans-serif;color:#fff`;
    const t = document.createElement('span');
    t.textContent = m.label;
    t.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#e53935;padding:3px 6px;border-radius:9999px;white-space:nowrap';
    d.appendChild(t);
    document.body.appendChild(d);
  }
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.help ? 0 : 2);
  }
  const sizes = args.sizes.split(',').map((s) => s.trim().split('x').map(Number)).filter(([w, h]) => w && h);
  const urls = (args.paths.length ? args.paths : ['']).map((p) => joinUrl(args.url, p));
  fs.mkdirSync(args.out, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  let issues = 0;

  for (const url of urls) {
    const bands = []; // phone heights → band size, to see whether leftover space is assigned
    for (const [w, h] of sizes) {
      const touch = w < 1024;
      const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 2, bypassCSP: true, ...(args.storage ? { storageState: args.storage } : {}) });
      const page = await context.newPage();
      page.on('dialog', (d) => d.dismiss().catch(() => {}));
      await page.route('**/*', (r) => (['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.request().method()) ? r.abort() : r.continue()));
      try { await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }); } catch (e) { try { await page.goto(url, { waitUntil: 'load', timeout: 30000 }); } catch (e2) { /* reported below */ } }
      await page.waitForTimeout(args.wait);
      let r;
      try { r = await page.evaluate(analyze); } catch (e) { r = { error: e.message }; }
      const list = [], info = [];
      if (r.error) list.push(`could not analyze: ${r.error.slice(0, 100)}`);
      else {
        r.deadGaps.forEach((g) => list.push(`dead gap: ${g} — close it to the group's rhythm or make it a real section (heading + section spacing)`));
        if (r.band) {
          const rhythm = r.rhythm || 12;
          if (r.band.px >= 48 && r.band.px >= 3 * rhythm) {
            list.push(`empty band of ${r.band.px}px between ${r.band.last} and the bottom stack (${r.band.first}) while the content rhythm is ~${Math.round(rhythm)}px — give the leftover to one element (flex: 1 list/display, bigger keys) and keep the last group 12–16px above the stack (composition.md → Leftover space)`);
            r.marks.push({ x: Math.round(r.bandRect.x), y: Math.round(r.bandRect.y), w: Math.round(r.bandRect.w), h: Math.round(r.bandRect.h), label: `${r.band.px}px` });
          }
          if (touch && w < 640) bands.push({ h, px: r.band.px });
        }
        r.stack.overlaps.forEach((o) => list.push(`bottom stack: ${o} — nothing in the stack may cover another item`));
        r.stack.tight.forEach((t) => list.push(`bottom stack too tight: ${t}`));
        if (r.stack.uneven) list.push(`bottom stack gaps are uneven (${r.stack.uneven}) — use one gap (12px) between the content and every stack item; measure from a raised button's top`);
        r.touching.forEach((t) => list.push(`touching: ${t} — leave at least 8px (usually 12–16px) between rounded surfaces`));
        r.uneven.forEach((u) => list.push(`uneven siblings: ${u}`));
        r.edges.forEach((e) => list.push(`near-miss edge: ${e} — put every surface on the same gutter`));
        if (r.rhythm !== null) info.push(`content rhythm ~${Math.round(r.rhythm)}px${r.stack.gapsDesc ? ` · ${r.stack.gapsDesc}` : ''}`);
      }
      const shot = path.join(args.out, `${slug(url)}-${w}x${h}.png`);
      if (list.length && r.marks && r.marks.length) await page.evaluate(annotate, r.marks).catch(() => {});
      await page.screenshot({ path: shot, fullPage: false }).catch(() => {});
      issues += list.length;
      report.push({ url, size: `${w}x${h}`, screenshot: shot, issues: list, info, raw: r.error ? r : { ...r, marks: undefined } });
      console.log(`${list.length ? '✗' : '✓'} ${url} @ ${w}×${h}`);
      list.forEach((l) => console.log('    ' + l));
      info.forEach((l) => console.log('    (info) ' + l));
      await context.close();
    }
    if (bands.length >= 2) {
      bands.sort((a, b) => a.h - b.h);
      const grow = bands[bands.length - 1].px - bands[0].px, dh = bands[bands.length - 1].h - bands[0].h;
      if (grow > 16 && grow >= dh * 0.5 && bands[bands.length - 1].px >= 32) {
        const msg = `leftover space not assigned: the band above the bottom stack grows with the phone height (${bands.map((b) => `${b.px}px at ${b.h}`).join(', ')}) — let one element absorb it (app-screen__grow) so the gaps stay the same on every phone`;
        issues++;
        report.push({ url, size: 'phones', issues: [msg], info: [] });
        console.log(`✗ ${url} @ phone heights\n    ${msg}`);
      }
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(args.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n${issues ? issues + ' issue(s) found' : 'No issues found'} — annotated screenshots + report.json in ${path.resolve(args.out)}`);
  process.exit(issues ? 1 : 0);
})();

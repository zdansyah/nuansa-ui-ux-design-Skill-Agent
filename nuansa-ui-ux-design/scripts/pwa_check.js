#!/usr/bin/env node
/**
 * pwa_check.js — is the site a proper installable web app? (references/pwa.md)
 * Checks the manifest, icons, head tags on every page, the service worker, what happens
 * offline, and whether install / update / offline states are handled in the design system.
 *
 * Usage:
 *   node pwa_check.js --url http://localhost:8000
 *   node pwa_check.js --url http://localhost:8000 --paths / /pesanan /profil --root public
 *   node pwa_check.js --url https://example.com --light        # manifest + icons + head only
 *
 * Options:
 *   --url <base>         Base URL (http(s)://; localhost counts as secure). Required.
 *   --paths <p...>       Pages whose <head> must carry the PWA tags (default: the base URL).
 *                        The first one is used for the service-worker and offline checks.
 *   --paths-file <file>  One path per line, or the "--paths …" line of REDESIGN-CHECKLIST.md.
 *   --root <dir>         Also scan static .html files in this folder for missing manifest /
 *                        theme-color tags (pages you didn't list).
 *   --light              Light PWA (company profile, landing, blog): only manifest, icons and
 *                        head tags are required; service worker, offline and install are info.
 *   --storage <file>     Playwright storageState JSON (logged-in session).
 *   --out <dir>          report.json + offline screenshot (default: ui-pwa).
 *
 * Reports (issues fail; info is advice):
 *   - not served over HTTPS (except localhost); file:// can't run a service worker
 *   - per page: no <link rel="manifest">, no <meta name="theme-color">, no apple-touch-icon,
 *     no viewport meta, zoom disabled
 *   - manifest: invalid JSON; missing name / short_name (> 12 chars is cut under the icon) /
 *     start_url / display (standalone) / background_color / theme_color; start_url outside
 *     scope; orientation locked; icons missing 192 and 512 "any" and a 512 "maskable"; icon
 *     files that fail to load or whose real size differs from "sizes"
 *   - maskable icon: transparent edges, or the logo reaching outside the safe zone (Android
 *     crops it to a circle); apple-touch-icon with transparency (iOS fills it black)
 *   - service worker: not registered, not controlling the page after a reload, scope not
 *     covering start_url
 *   - offline: reloading the page offline gives a browser error instead of the cached page
 *     or an offline page; an unvisited page offline gives a browser error (no offline fallback)
 *   - no custom install entry (beforeinstallprompt not handled), no update prompt (new
 *     service worker never noticed), no offline indicator (info)
 *   - info: id, lang, screenshots (narrow + wide) for the rich install sheet, shortcuts > 4,
 *     theme-color meta different from the manifest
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
  const a = { paths: [], out: 'ui-pwa', light: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--paths-file') {
      const txt = fs.readFileSync(next(), 'utf8');
      const m = txt.match(/--paths ([^`\n]+)/);
      (m ? m[1].trim().split(/\s+/) : txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))).forEach((p) => a.paths.push(p));
    }
    else if (k === '--root') a.root = next();
    else if (k === '--light') a.light = true;
    else if (k === '--storage') a.storage = next();
    else if (k === '--out') a.out = next();
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

function joinUrl(base, p) {
  if (!p) return base;
  if (/^[a-z]+:\/\//i.test(p)) return p;
  return base.replace(/\/+$/, '') + '/' + p.replace(/^\/+/, '');
}

// Installed before page scripts: record which PWA events the app listens to.
function listenerSpy() {
  const seen = (window.__pwaSpy = { install: false, offline: false, update: false, installedEvt: false });
  const wrap = (proto, map) => {
    if (!proto || !proto.addEventListener) return;
    const orig = proto.addEventListener;
    proto.addEventListener = function (type, ...rest) {
      if (map[type]) seen[map[type]] = true;
      return orig.call(this, type, ...rest);
    };
  };
  wrap(window, { beforeinstallprompt: 'install', offline: 'offline', online: 'offline', appinstalled: 'installedEvt' });
  if (window.ServiceWorkerRegistration) wrap(ServiceWorkerRegistration.prototype, { updatefound: 'update' });
  if (window.ServiceWorker) wrap(ServiceWorker.prototype, { statechange: 'update' });
  for (const [prop, key] of [['onbeforeinstallprompt', 'install'], ['onoffline', 'offline'], ['ononline', 'offline']]) {
    try {
      let v = null;
      Object.defineProperty(window, prop, { configurable: true, get: () => v, set: (f) => { v = f; if (f) seen[key] = true; } });
    } catch (e) { /* ignore */ }
  }
}

function headInfo() {
  const q = (s) => document.querySelector(s);
  const vm = q('meta[name="viewport"]');
  const vmc = vm ? (vm.getAttribute('content') || '').toLowerCase() : '';
  const tc = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => ({ content: m.getAttribute('content'), media: m.getAttribute('media') }));
  const ati = q('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]');
  return {
    manifest: q('link[rel="manifest"]') ? q('link[rel="manifest"]').href : null,
    themeColor: tc,
    appleTouchIcon: ati ? ati.href : null,
    viewport: vm ? vmc : null,
    zoomDisabled: /user-scalable\s*=\s*(no|0)/.test(vmc) || /maximum-scale\s*=\s*(1(\.0+)?|0?\.\d+)\b/.test(vmc),
    installEls: document.querySelectorAll('[data-pwa-install]').length,
  };
}

// Runs in the page: decode an icon and measure it.
async function iconInfo({ src, maskable }) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const loaded = await new Promise((res) => { img.onload = () => res(true); img.onerror = () => res(false); img.src = src; });
  if (!loaded) return { ok: false };
  const out = { ok: true, w: img.naturalWidth, h: img.naturalHeight };
  const N = 128;
  const c = document.createElement('canvas');
  c.width = N; c.height = N;
  const ctx = c.getContext('2d');
  try {
    ctx.drawImage(img, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    const px = (x, y) => { const i = (y * N + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
    // Transparency anywhere on the border
    let transparentEdge = 0, edgeCount = 0, anyTransparent = 0;
    for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) { edgeCount++; if (px(x, y)[3] < 250) transparentEdge++; }
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { anyTransparent++; }
    out.transparentEdge = Math.round((transparentEdge / edgeCount) * 100);
    out.transparent = Math.round((anyTransparent / (N * N)) * 100);
    if (maskable) {
      // Background = the median-ish color of the four corners; count non-background pixels
      // outside the safe-zone circle (radius 40% of the size).
      const corners = [px(1, 1), px(N - 2, 1), px(1, N - 2), px(N - 2, N - 2)];
      const bg = [0, 1, 2, 3].map((k) => Math.round(corners.reduce((s, p) => s + p[k], 0) / 4));
      let outside = 0, outsideDiff = 0;
      const r = N * 0.4, cx = (N - 1) / 2, cy = (N - 1) / 2;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (Math.hypot(x - cx, y - cy) <= r) continue;
        outside++;
        const p = px(x, y);
        if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 60 || Math.abs(p[3] - bg[3]) > 60) outsideDiff++;
      }
      out.outsideSafe = Math.round((outsideDiff / outside) * 1000) / 10;
    }
  } catch (e) { out.canvasError = String(e.message || e); }
  return out;
}

function sizesOf(icon) {
  return String(icon.sizes || '').toLowerCase().split(/\s+/).filter(Boolean).map((s) => (s === 'any' ? { any: true } : { w: +s.split('x')[0], h: +s.split('x')[1] }));
}
const purposes = (icon) => String(icon.purpose || 'any').toLowerCase().split(/\s+/);

function staticPages(root) {
  const out = [];
  const skip = /^(node_modules|vendor|\.git|dist|build|\.next|\.nuxt|coverage)$/;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!skip.test(e.name)) walk(path.join(dir, e.name)); continue; }
      if (!/\.html?$/i.test(e.name)) continue;
      const f = path.join(dir, e.name);
      const txt = fs.readFileSync(f, 'utf8');
      if (!/<head[\s>]/i.test(txt)) continue;          // partials/fragments
      if (/offline\.html?$/i.test(e.name)) continue;   // the offline page needs no manifest
      out.push({ file: path.relative(root, f), manifest: /rel=["']?manifest/i.test(txt), theme: /name=["']?theme-color/i.test(txt) });
    }
  })(root);
  return out;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.help ? 0 : 2);
  }
  fs.mkdirSync(args.out, { recursive: true });
  const issues = [], info = [];
  const must = (msg) => (args.light ? info : issues).push(msg);  // required for a full PWA only
  const urls = (args.paths.length ? args.paths : ['']).map((p) => joinUrl(args.url, p));
  const isOfflinePage = (u) => /\/offline(\.html?)?$/i.test(new URL(u).pathname);
  const mainUrl = urls.find((u) => !isOfflinePage(u)) || urls[0];   // used for the worker and offline checks
  const first = new URL(mainUrl);

  // A. Secure origin
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(first.hostname);
  let swPossible = true;
  if (first.protocol === 'file:') { issues.push('served from file:// — service workers and install only work over http(s); start a local server'); swPossible = false; }
  else if (first.protocol === 'http:' && !local) { issues.push(`not HTTPS (${first.origin}) — installing and service workers need HTTPS`); swPossible = false; }

  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'allow', ...(args.storage ? { storageState: args.storage } : {}) });
  await context.addInitScript(listenerSpy);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 120)));

  // B. Head tags on every page
  let head0 = null;
  for (const url of urls) {
    if (isOfflinePage(url)) continue;   // the offline page is served by the worker, it needs no tags
    try { await page.goto(url, { waitUntil: 'load', timeout: 30000 }); } catch (e) { issues.push(`${url}: could not load (${e.message.slice(0, 60)})`); continue; }
    const h = await page.evaluate(headInfo);
    if (!head0) head0 = { ...h, url };
    const where = urls.length > 1 ? `${new URL(url).pathname}: ` : '';
    if (!h.manifest) issues.push(`${where}no <link rel="manifest"> — every page needs it, or the app can't be installed from that page`);
    if (!h.themeColor.length) issues.push(`${where}no <meta name="theme-color"> — the browser/status bar stays default grey`);
    if (!h.appleTouchIcon) must(`${where}no <link rel="apple-touch-icon"> (180px, no transparency) — iOS uses a screenshot as the icon`);
    if (h.viewport === null) issues.push(`${where}no <meta name="viewport">`);
    else if (h.zoomDisabled) issues.push(`${where}zoom disabled in the viewport meta — never disable pinch-zoom`);
  }
  if (args.root) {
    const pages = staticPages(path.resolve(args.root));
    const noMan = pages.filter((p) => !p.manifest), noTheme = pages.filter((p) => !p.theme);
    if (noMan.length) issues.push(`${noMan.length} of ${pages.length} HTML file(s) without the manifest link: ${noMan.slice(0, 6).map((p) => p.file).join(', ')}${noMan.length > 6 ? ' …' : ''}`);
    if (noTheme.length) issues.push(`${noTheme.length} of ${pages.length} HTML file(s) without theme-color: ${noTheme.slice(0, 6).map((p) => p.file).join(', ')}${noTheme.length > 6 ? ' …' : ''}`);
  }

  // C. Manifest
  let manifest = null, manifestUrl = head0 && head0.manifest;
  if (manifestUrl) {
    try {
      const res = await context.request.get(manifestUrl);
      if (!res.ok()) issues.push(`manifest ${manifestUrl} returns HTTP ${res.status()}`);
      else {
        const txt = await res.text();
        try { manifest = JSON.parse(txt); } catch (e) { issues.push(`manifest is not valid JSON (${e.message.slice(0, 60)})`); }
      }
    } catch (e) { issues.push(`manifest could not be fetched: ${e.message.slice(0, 80)}`); }
  }
  const iconResults = [];
  if (manifest) {
    const m = manifest;
    const resolve = (u) => new URL(u, manifestUrl).href;
    if (!m.name) issues.push('manifest: no "name" (full app name shown in the install sheet and splash screen)');
    if (!m.short_name && (m.name || '').length > 12) issues.push(`manifest: no "short_name" and "name" is ${m.name.length} characters — the label under the icon gets cut; add a short_name ≤ 12`);
    if (m.short_name && m.short_name.length > 12) issues.push(`manifest: "short_name" "${m.short_name}" is ${m.short_name.length} characters — ≤ 12 or it's cut under the icon`);
    if (!m.start_url) issues.push('manifest: no "start_url"');
    if (!m.display || m.display === 'browser') issues.push(`manifest: "display" is ${m.display ? '"browser"' : 'missing'} — use "standalone" so it opens like an app`);
    if (m.orientation && !/^(any|natural)$/.test(m.orientation)) issues.push(`manifest: "orientation": "${m.orientation}" locks the screen — remove it (tablets, split view, WCAG 1.3.4)`);
    if (!m.background_color) issues.push('manifest: no "background_color" (splash screen background; use the page background)');
    if (!m.theme_color) issues.push('manifest: no "theme_color" (title/status bar color; match the app bar)');
    if (m.start_url) {
      const start = resolve(m.start_url), scope = resolve(m.scope || './');
      if (!start.startsWith(scope)) issues.push(`manifest: start_url ${m.start_url} is outside scope ${m.scope || '(manifest folder)'}`);
      if (new URL(start).origin !== first.origin) issues.push('manifest: start_url is on another origin');
    }
    if (!m.id) info.push('manifest: no "id" — set it once (e.g. "/") and never change it, or a later change makes it a different app');
    if (!m.lang) info.push('manifest: no "lang" (e.g. "id")');
    const shots = Array.isArray(m.screenshots) ? m.screenshots : [];
    if (!shots.some((s) => s.form_factor === 'narrow') || !shots.some((s) => s.form_factor === 'wide')) info.push('manifest: add screenshots with form_factor "narrow" (phone) and "wide" (tablet/desktop) for the rich install sheet on Android');
    if (Array.isArray(m.shortcuts) && m.shortcuts.length > 4) info.push(`manifest: ${m.shortcuts.length} shortcuts — most launchers show 4; keep the top tasks`);
    const metaTc = head0.themeColor.find((t) => !t.media || /light/.test(t.media || ''));
    if (m.theme_color && metaTc && metaTc.content && metaTc.content.toLowerCase() !== String(m.theme_color).toLowerCase()) info.push(`theme-color meta (${metaTc.content}) differs from manifest theme_color (${m.theme_color}) — the installed app and the browser tab get different bars`);

    const icons = Array.isArray(m.icons) ? m.icons : [];
    const has = (px, purpose) => icons.some((ic) => purposes(ic).includes(purpose) && sizesOf(ic).some((s) => s.any || (s.w >= px && s.h >= px)));
    if (!icons.length) issues.push('manifest: no "icons"');
    else {
      if (!has(192, 'any')) issues.push('manifest: no 192×192 icon (purpose "any")');
      if (!has(512, 'any')) issues.push('manifest: no 512×512 icon (purpose "any") — used for the splash screen');
      if (!has(512, 'maskable') && !has(192, 'maskable')) issues.push('manifest: no "maskable" icon — Android shows the logo small inside a white circle; add a 512 maskable icon (full-bleed background)');
    }
    for (const ic of icons.slice(0, 12)) {
      if (!ic.src) continue;
      const src = resolve(ic.src);
      const isMask = purposes(ic).includes('maskable');
      const r = await page.evaluate(iconInfo, { src, maskable: isMask }).catch((e) => ({ ok: false, err: e.message }));
      iconResults.push({ src: ic.src, sizes: ic.sizes, purpose: ic.purpose || 'any', ...r });
      if (!r.ok) { issues.push(`icon ${ic.src} could not be loaded`); continue; }
      const declared = sizesOf(ic).filter((s) => !s.any);
      if (declared.length && !declared.some((s) => s.w === r.w && s.h === r.h)) issues.push(`icon ${ic.src} is ${r.w}×${r.h} but declared as "${ic.sizes}"`);
      if (r.w !== r.h) issues.push(`icon ${ic.src} is not square (${r.w}×${r.h})`);
      if (isMask && r.transparentEdge > 5) issues.push(`maskable icon ${ic.src} has transparent edges (${r.transparentEdge}% of the border) — fill the whole square with the background color`);
      if (isMask && r.outsideSafe > 2) issues.push(`maskable icon ${ic.src}: the logo reaches outside the safe zone (${r.outsideSafe}% of the area outside the center circle isn't background) — Android crops it; keep the logo within the middle ~60%`);
    }
  }
  if (head0 && head0.appleTouchIcon) {
    const r = await page.evaluate(iconInfo, { src: head0.appleTouchIcon, maskable: false }).catch(() => ({ ok: false }));
    iconResults.push({ src: head0.appleTouchIcon, purpose: 'apple-touch-icon', ...r });
    if (!r.ok) issues.push(`apple-touch-icon ${head0.appleTouchIcon} could not be loaded`);
    else {
      if (r.transparent > 1) must(`apple-touch-icon has transparency (${r.transparent}% of pixels) — iOS fills it black; use a solid background`);
      if (r.w < 180) info.push(`apple-touch-icon is ${r.w}px — use 180×180`);
    }
  }

  // D. Service worker
  let controlled = false, reg = null;
  if (swPossible) {
    try { await page.goto(mainUrl, { waitUntil: 'load', timeout: 30000 }); } catch (e) { /* reported above */ }
    reg = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const r = await Promise.race([navigator.serviceWorker.ready.then((x) => ({ scope: x.scope, script: (x.active || x.waiting || x.installing || {}).scriptURL })), new Promise((res) => setTimeout(() => res(null), 10000))]);
      return { supported: true, reg: r };
    }).catch(() => null);
    if (!reg || !reg.reg) must('no service worker registered — no offline support and Android may not offer install; register /sw.js (assets/pwa/sw.js)');
    else {
      await page.reload({ waitUntil: 'load' }).catch(() => {});
      await page.waitForTimeout(500);
      controlled = await page.evaluate(() => !!navigator.serviceWorker.controller).catch(() => false);
      if (!controlled) must('service worker is registered but does not control the page after a reload — check its scope and clients.claim()');
      if (manifest && manifest.start_url) {
        const start = new URL(manifest.start_url, manifestUrl).href;
        if (!start.startsWith(reg.reg.scope)) must(`service worker scope ${reg.reg.scope} doesn't cover start_url ${start} — serve the worker from the site root`);
      }
    }
  }

  // E. Offline
  let offline = null;
  if (controlled) {
    offline = {};
    await context.setOffline(true);
    const probe = async (url, label) => {
      let ok = true;
      try { await page.goto(url, { waitUntil: 'load', timeout: 15000 }); } catch (e) { ok = false; }
      const state = await page.evaluate(() => ({ href: location.href, text: (document.body ? document.body.innerText : '').trim().slice(0, 200) })).catch(() => ({ href: 'chrome-error://', text: '' }));
      const broken = !ok || /^chrome-error:/.test(state.href) || !state.text;
      offline[label] = { ok: !broken, text: state.text.slice(0, 80) };
      return broken;
    };
    if (await probe(mainUrl, 'reload')) must('offline: reloading the page shows the browser\'s error page — cache visited pages (network first → cache) and add an offline page');
    else await page.screenshot({ path: path.join(args.out, 'offline-reload.png') }).catch(() => {});
    const unvisited = new URL('/__nuansa_offline_probe__', first.origin).href;
    if (await probe(unvisited, 'unvisited')) must('offline: an unvisited page shows the browser\'s error page — serve offline.html as the fallback for navigations');
    else await page.screenshot({ path: path.join(args.out, 'offline-fallback.png') }).catch(() => {});
    await context.setOffline(false);
  }

  // F–H. Install, update, offline indicator (listeners recorded by the spy)
  try { await page.goto(mainUrl, { waitUntil: 'load', timeout: 30000 }); await page.waitForTimeout(800); } catch (e) { /* ignore */ }
  const spy = await page.evaluate(() => window.__pwaSpy || {}).catch(() => ({}));
  if (!spy.install) must('no custom install entry (beforeinstallprompt is not handled) — the browser decides when to show its own banner; add a "Pasang aplikasi" button (assets/pwa/pwa.js, data-pwa-install)');
  if (swPossible && reg && reg.reg && !spy.update) must('no update prompt: a new service worker is never noticed (no "updatefound" listener) — users keep the old version; show "Versi baru tersedia · Muat ulang" (pwa.js)');
  if (!spy.offline) info.push('no offline indicator (no online/offline listener) — show "Kamu sedang offline" so users know why actions fail (pwa.js does this)');
  if (errors.length) info.push(`page error(s): ${errors.slice(0, 2).join('; ')}`);

  await browser.close();

  const report = { url: mainUrl, pages: urls, light: args.light, manifestUrl, manifest, icons: iconResults, serviceWorker: reg, controlled, offline, listeners: spy, issues, info };
  fs.writeFileSync(path.join(args.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`${issues.length ? '✗' : '✓'} PWA ${args.light ? '(light) ' : ''}${mainUrl}${urls.length > 1 ? ` + ${urls.length - 1} page(s)` : ''}`);
  issues.forEach((l) => console.log('    ' + l));
  info.forEach((l) => console.log('    (info) ' + l));
  if (manifest) console.log(`    (info) manifest: ${manifest.short_name || manifest.name || '?'} · display ${manifest.display || '-'} · ${Array.isArray(manifest.icons) ? manifest.icons.length : 0} icon(s) · service worker ${controlled ? 'controls the page' : reg && reg.reg ? 'registered' : 'none'}${offline ? ` · offline reload ${offline.reload && offline.reload.ok ? 'OK' : 'broken'}, fallback ${offline.unvisited && offline.unvisited.ok ? 'OK' : 'broken'}` : ''}`);
  console.log(`\n${issues.length ? issues.length + ' issue(s) found' : 'No issues found'} — report.json in ${path.resolve(args.out)}`);
  process.exit(issues.length ? 1 : 0);
})();

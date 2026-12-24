#!/usr/bin/env node
/**
 * state_check.js — check the states a static screenshot never shows: what happens when a
 * form is submitted empty, a modal opens, the data is empty, the API fails or is slow, and
 * whether every button reacts to hover and keyboard focus. Pages are usually only checked
 * when all data is present and everything succeeds; real users meet the other states.
 *
 * Usage:
 *   node state_check.js --url http://localhost:8000 --paths / /login /admin/produk
 *   node state_check.js --url http://localhost:8000 --paths-file REDESIGN-CHECKLIST.md --storage .auth/state.json
 *
 * Options:
 *   --url <base>         Base URL (http(s):// or file://). Required.
 *   --paths <p...>       Paths to check (default: the base URL).
 *   --paths-file <file>  One path per line, or the "--paths …" line of REDESIGN-CHECKLIST.md.
 *   --storage <file>     Logged-in session from login_state.js.
 *   --out <dir>          Screenshots + report.json (default: ui-states).
 *   --max-modals <n>     Modal triggers to open per page (default 6).
 *
 * Safe by design: every non-GET request (POST/PUT/PATCH/DELETE) is blocked, native
 * alert/confirm/prompt are auto-dismissed and reported, forms are never really submitted
 * (validation is triggered with checkValidity() and a synthetic submit event), and only
 * triggers that open dialogs or menus are clicked.
 *
 * Per page it reports:
 *   - interaction feedback: buttons/links with no visible hover change; controls with no
 *     visible keyboard focus indicator (WCAG 2.4.7)
 *   - vague labels: "Klik di sini", "Submit", "OK", "Proses"… and many identical links
 *     ("Selengkapnya" ×6) without an accessible name that tells them apart
 *   - forms: submitted empty, does each invalid field show an inline message (aria-invalid +
 *     visible text)? native alert used for validation? forms without any client validation
 *   - modals: opens, fits a 375px screen (or scrolls inside), has a name, moves focus inside,
 *     closes with Esc, returns focus to the trigger; screenshot of each modal
 *   - modals under stress: main button reachable at 375x780, 320x568 and 844x390 (phone on
 *     its side), also with a 200-character title; does Back close the dialog? (info)
 *   - closing and reopening: the page keeps its scroll position, the dialog starts at its top
 *   - menus and dropdowns at 375px: inside the screen, first and last item reachable (not cut off
 *     by a parent), closed by Esc and by a tap outside; screenshot of each
 *   - data states (pages that load JSON with fetch/XHR): empty data → empty state shown?
 *     API error or lost connection → message and a retry button? 403 → says "no access"?
 *     slow API → loading indicator shown? 1 item and 2,000 items → no crash, no freeze, not
 *     everything rendered at once? (screenshots; APIs that already page are not inflated)
 *     Server-rendered pages are listed so their empty/error states are checked by hand.
 *   - feedback system: is there a toast/notification mechanism for action results?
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
  const a = { paths: [], out: 'ui-states', maxModals: 6 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], next = () => argv[++i];
    if (k === '--url') a.url = next();
    else if (k === '--paths') { while (argv[i + 1] && !argv[i + 1].startsWith('--')) a.paths.push(next()); }
    else if (k === '--paths-file') {
      const txt = fs.readFileSync(next(), 'utf8');
      const m = txt.match(/--paths ([^`\n]+)/);
      (m ? m[1].trim().split(/\s+/) : txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))).forEach((p) => a.paths.push(p));
    }
    else if (k === '--storage') a.storage = next();
    else if (k === '--out') a.out = next();
    else if (k === '--max-modals') a.maxModals = Number(next());
    else if (k === '--help' || k === '-h') a.help = true;
  }
  return a;
}

const TRIGGERS = '[data-bs-toggle=modal], [data-toggle=modal], [aria-haspopup=dialog], [data-modal-target], [data-modal], [data-dialog-open], [onclick*="odal"], [onclick*="ialog"], [onclick*="showModal"], [aria-controls]';
const MENU_TRIGGERS = '[aria-haspopup=menu], [aria-haspopup=true], [aria-haspopup=listbox], [data-bs-toggle=dropdown], [data-toggle=dropdown]';

const slug = (u) => (u.replace(/^[a-z]+:\/\/[^/]*/i, '').split('/').filter(Boolean).slice(-2).join('-').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home').slice(0, 60);

// ---------- in-page helpers (serialized into the page) ----------

function pageHelpers() {
  window.__sc = {
    visible(el) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    },
    describe(el) {
      let s = el.tagName.toLowerCase();
      if (el.id) s += '#' + el.id;
      if (el.classList && el.classList.length) s += '.' + [...el.classList].slice(0, 2).join('.');
      const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      return t ? `${s} "${t}"` : s;
    },
    look(el) {
      const cs = getComputedStyle(el);
      return [cs.backgroundColor, cs.backgroundImage, cs.color, cs.borderTopColor, cs.boxShadow, cs.transform, cs.opacity, cs.textDecorationLine, cs.outlineStyle + cs.outlineWidth + cs.outlineColor, cs.filter].join('|');
    },
    async formTest(form) {
      form.scrollIntoView({ block: 'center' });
      const fields = [...form.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]), textarea, select')].filter((f) => __sc.visible(f));
      const saved = fields.map((f) => f.value);
      fields.forEach((f) => { if (f.tagName !== 'SELECT') f.value = ''; });
      const constrained = fields.filter((f) => f.required || f.pattern || f.minLength > 0 || ['email', 'url', 'number', 'tel'].includes(f.type));
      form.checkValidity(); // fires "invalid" events, never submits
      await new Promise((res) => setTimeout(res, 250));
      const ev = new Event('submit', { bubbles: true, cancelable: true }); // synthetic: runs handlers, browsers don't submit on it
      form.dispatchEvent(ev);
      await new Promise((res) => setTimeout(res, 350));
      const invalid = fields.filter((f) => !f.validity.valid || f.getAttribute('aria-invalid') === 'true');
      const hasMsg = (f) => {
        const ids = (f.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        for (const id of ids) { const m = document.getElementById(id); if (m && __sc.visible(m) && m.innerText.trim()) return true; }
        const box = f.closest('.field, .form-group, .mb-3, .form-field, label, div') || f.parentElement;
        return !![...box.querySelectorAll('[role=alert], .error, .invalid-feedback, .field__error, .text-danger, .help-block, [class*="error"]')].find((m) => __sc.visible(m) && m.innerText.trim());
      };
      const silent = invalid.filter((f) => !hasMsg(f)).map((f) => f.name || f.id || f.type);
      fields.forEach((f, i) => { if (f.tagName !== 'SELECT') f.value = saved[i]; });
      return { fields: fields.length, constrained: constrained.length, invalid: invalid.length, silent, label: __sc.describe(form) };
    },
    openDialog() {
      return [...document.querySelectorAll('dialog, [role=dialog], [aria-modal=true], .modal')].find((el) => __sc.visible(el) && !window.__scVisibleBefore.has(el));
    },
    // Can a finger reach the dialog's main button? Only containers the user can really scroll
    // are scrolled (scrollIntoView would also move overflow:hidden boxes).
    mainButton(d) {
      const btns = [...d.querySelectorAll('button, input[type=submit], [role=button]')].filter((b) => __sc.visible(b));
      return [...d.querySelectorAll('[class*="primary"]:is(button, a, input)')].find((b) => __sc.visible(b)) || btns.find((b) => b.type === 'submit' && !/batal|cancel|tutup|close|^✕|^×/i.test((b.innerText || b.value || b.getAttribute('aria-label') || '').trim())) || null;
    },
    reachable(b) {
      const scrolled = [];
      for (let p = b.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (!/auto|scroll/.test(cs.overflowY) || p.scrollHeight <= p.clientHeight + 1) continue;
        const r = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
        scrolled.push([p, p.scrollTop]);
        if (r.bottom > Math.min(pr.bottom, innerHeight)) p.scrollTop += r.bottom - Math.min(pr.bottom, innerHeight);
        else if (r.top < Math.max(pr.top, 0)) p.scrollTop -= Math.max(pr.top, 0) - r.top;
      }
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const ok = r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= document.documentElement.clientWidth + 1 && !!hit && (b === hit || b.contains(hit));
      scrolled.forEach(([p, top]) => { p.scrollTop = top; });
      return ok;
    },
    menuTriggers(sel) {
      // links to a real page would navigate away
      return [...document.querySelectorAll(sel)].filter((el) => __sc.visible(el) && !el.disabled && !el.matches('input, select, a[href]:not([href^="#"])'));
    },
    // The menu that appeared since __scMenusBefore was recorded.
    openMenu(trigger) {
      const own = trigger && document.getElementById(trigger.getAttribute('aria-controls') || '');
      if (own && __sc.visible(own)) return own;
      const now = __sc.menus().filter((el) => !window.__scMenusBefore.has(el));
      return now.find((el) => el.matches('[role=menu], [role=listbox]')) || now[0] || null;
    },
    menus() {
      return [...document.querySelectorAll('[role=menu], [role=listbox], [class*="menu"], [class*="dropdown"], [class*="popover"]')].filter(__sc.visible);
    },
    // Reachable by scrolling the menu, or the page when the menu scrolls along with it.
    menuItemReachable(menu, item) {
      if (__sc.reachable(item)) return true;
      if ([document.documentElement, document.body].some((e) => /hidden|clip/.test(getComputedStyle(e).overflowY))) return false;
      const y = window.scrollY, r = item.getBoundingClientRect();
      window.scrollTo({ top: y + r.top - innerHeight / 2, behavior: 'instant' });
      const ok = !__sc.visible(menu) || __sc.reachable(item); // some menus close on scroll: not our finding
      window.scrollTo({ top: y, behavior: 'instant' });
      return ok;
    },
    controls() {
      const els = [...document.querySelectorAll('button, a[href], [role=button], input[type=submit], input[type=button], [role=tab], summary')]
        .filter((el) => __sc.visible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('[aria-hidden="true"], [data-no-state-check]'));
      return els.filter((el) => {
        // inline text links inside paragraphs are judged by underline, skip them
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li')) return false;
        const r = el.getBoundingClientRect();
        if (r.bottom <= 0 || r.right <= 0 || el.matches('.skip-link, [href="#main"], [href="#content"]')) return false; // hidden until focused
        // the current/selected item already looks "on"; logos rarely need hover
        if (el.matches('[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], .active, .is-active') || el.closest('.brand, [class*="logo"]')) return false;
        return true;
      }).slice(0, 40);
    },
  };
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*?/, '').replace(/^ \* ?/gm, ''));
    process.exit(args.help ? 0 : 2);
  }
  fs.mkdirSync(args.out, { recursive: true });
  const targets = args.paths.length ? args.paths.map((p) => new URL(p, args.url.endsWith('/') ? args.url : args.url + '/').href) : [args.url];
  const browser = await chromium.launch();
  const report = [];
  let totalIssues = 0;

  const newPage = async (width, height, routeFn) => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(args.storage ? { storageState: args.storage } : {}) });
    const page = await ctx.newPage();
    const dialogs = [];
    page.on('dialog', async (d) => { dialogs.push(`${d.type()}("${d.message().slice(0, 60)}")`); await d.dismiss().catch(() => {}); });
    await page.route('**/*', async (route) => {
      const req = route.request();
      if (req.method() !== 'GET' && req.method() !== 'HEAD' && req.method() !== 'OPTIONS') return route.abort();
      if (routeFn) return routeFn(route);
      return route.continue();
    });
    await page.addInitScript(pageHelpers);
    return { ctx, page, dialogs };
  };

  for (const url of targets) {
    const issues = [], info = [], shots = [];
    const name = slug(url);
    // ---- 1. load at desktop, record JSON data requests
    const { ctx, page, dialogs } = await newPage(1280, 900);
    const dataReqs = new Set();
    page.on('response', (res) => {
      const rt = res.request().resourceType();
      if ((rt === 'fetch' || rt === 'xhr') && res.request().method() === 'GET' && /json/.test(res.headers()['content-type'] || '')) dataReqs.add(res.url());
    });
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    } catch (e) {
      try { await page.goto(url, { waitUntil: 'load', timeout: 30000 }); } catch (e2) { issues.push(`could not load: ${e2.message.split('\n')[0]}`); }
    }
    await page.waitForTimeout(300);
    if (page.url() !== url && /log-?in|sign-?in|masuk|auth/i.test(new URL(page.url()).pathname) && !/log-?in|sign-?in|masuk|auth/i.test(new URL(url).pathname)) {
      issues.push(`redirected to ${new URL(page.url()).pathname} — needs a logged-in session (login_state.js → --storage)`);
    }

    // ---- 2. interaction feedback: hover + keyboard focus
    try {
      const n = await page.evaluate(() => { window.__scList = __sc.controls(); return window.__scList.length; });
      const noHover = [], noFocus = [];
      for (let i = 0; i < n; i++) {
        const before = await page.evaluate((i) => { const el = window.__scList[i]; el.scrollIntoView({ block: 'center' }); return __sc.look(el); }, i);
        const box = await page.evaluate((i) => { const r = window.__scList[i].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, i);
        if (box.w < 2) continue;
        await page.mouse.move(box.x, box.y);
        await page.waitForTimeout(220); // let transitions finish
        const hovered = await page.evaluate((i) => __sc.look(window.__scList[i]), i);
        const cursor = await page.evaluate((i) => getComputedStyle(window.__scList[i]).cursor, i);
        await page.mouse.move(1, 1);
        if (hovered === before) noHover.push(await page.evaluate((i) => __sc.describe(window.__scList[i]), i) + (cursor === 'pointer' ? '' : ' (no pointer cursor either)'));
      }
      await page.keyboard.press('Tab'); // keyboard modality, so :focus-visible applies
      for (let i = 0; i < n; i++) {
        const res = await page.evaluate(async (i) => {
          const el = window.__scList[i];
          el.blur();
          const before = __sc.look(el);
          el.focus({ preventScroll: false });
          await new Promise((r) => setTimeout(r, 160));
          const focused = document.activeElement === el;
          const after = __sc.look(el);
          el.blur();
          return { focused, changed: after !== before, d: __sc.describe(el) };
        }, i);
        if (res.focused && !res.changed) noFocus.push(res.d);
      }
      if (noHover.length) issues.push(`${noHover.length} control(s) don't react to hover: ${noHover.slice(0, 5).join(', ')}${noHover.length > 5 ? ' …' : ''} — give every button/link a hover state (background, border or underline)`);
      if (noFocus.length) issues.push(`${noFocus.length} control(s) show no keyboard focus: ${noFocus.slice(0, 5).join(', ')}${noFocus.length > 5 ? ' …' : ''} — add a :focus-visible ring (WCAG 2.4.7)`);
    } catch (e) { info.push('interaction check skipped: ' + e.message.split('\n')[0]); }

    // ---- 2b. clickable things that aren't buttons/links can't be reached by keyboard
    try {
      const fake = await page.evaluate(() => [...document.querySelectorAll('[onclick], [data-action], [x-on\\:click], [\\@click]')]
        .filter((el) => __sc.visible(el) && !el.matches('a[href], button, input, select, textarea, summary, [tabindex], label') && !el.closest('a[href], button'))
        .slice(0, 8).map(__sc.describe));
      if (fake.length) issues.push(`${fake.length} clickable element(s) aren't buttons or links (no keyboard, no screen reader): ${fake.slice(0, 4).join(', ')} — use <button> (or role=tab/button + tabindex=0 + key handlers)`);
    } catch (e) { /* ignore */ }

    // ---- 3. vague labels
    try {
      const vague = await page.evaluate(() => {
        const VAGUE = /^(klik( di)? ?sini|di ?sini|click here|here|submit|ok|oke|go|proses|process|tekan|klik)$/i;
        const out = { vague: [], repeated: [] };
        const counts = new Map();
        for (const el of document.querySelectorAll('button, a[href], [role=button], input[type=submit], input[type=button]')) {
          if (!__sc.visible(el)) continue;
          const text = (el.value || el.innerText || '').trim().replace(/\s+/g, ' ');
          const name = (el.getAttribute('aria-label') || '').trim();
          if (text && VAGUE.test(text) && !name) out.vague.push(__sc.describe(el));
          if (el.tagName === 'A' && text && !name) {
            const k = text.toLowerCase();
            if (!counts.has(k)) counts.set(k, new Set());
            counts.get(k).add(el.getAttribute('href'));
          }
        }
        for (const [k, hrefs] of counts) if (hrefs.size >= 4 && /selengkapnya|lihat|detail|more|read|baca/i.test(k)) out.repeated.push(`"${k}" ×${hrefs.size}`);
        return out;
      });
      if (vague.vague.length) issues.push(`unclear button/link labels: ${vague.vague.slice(0, 5).join(', ')} — say what happens ("Simpan produk", "Kirim pesanan")`);
      if (vague.repeated.length) info.push(`same link text to different pages: ${vague.repeated.join(', ')} — fine in cards with a clear title, otherwise add aria-label ("Lihat detail Kaos Polos")`);
    } catch (e) { /* ignore */ }

    // ---- 4. forms submitted empty (never really submitted)
    try {
      const formCount = await page.evaluate(() => [...document.forms].filter((f) => __sc.visible(f) && f.querySelector('input:not([type=hidden]), textarea, select')).length);
      for (let fi = 0; fi < Math.min(formCount, 4); fi++) {
        const before = dialogs.length;
        const r = await page.evaluate(async (fi) => {
          const form = [...document.forms].filter((f) => __sc.visible(f) && f.querySelector('input:not([type=hidden]), textarea, select'))[fi];
          return __sc.formTest(form);
        }, fi);
        await page.waitForTimeout(100);
        const shot = path.join(args.out, `${name}-form${fi + 1}-empty.png`);
        await page.screenshot({ path: shot }).catch(() => {});
        shots.push(shot);
        if (dialogs.length > before) issues.push(`form ${fi + 1} (${r.label}) validates with a native ${dialogs.slice(before).join(', ')} — show inline errors next to the fields`);
        if (r.constrained === 0 && r.invalid === 0) info.push(`form ${fi + 1} (${r.label}) has no client-side validation — check that server errors appear inline next to the fields`);
        else if (r.silent.length) issues.push(`form ${fi + 1} (${r.label}) submitted empty: ${r.silent.length} invalid field(s) without a visible message (${r.silent.slice(0, 5).join(', ')}) — show an inline error under each field`);
      }
    } catch (e) { info.push('form check skipped: ' + e.message.split('\n')[0]); }

    // ---- 5. feedback system present?
    try {
      const fb = await page.evaluate(() => {
        const hasActions = !!document.querySelector('form, button:not([type=button]), [data-confirm], [onclick]');
        const hasToast = !!(window.UI && window.UI.toast) || !!document.querySelector('[data-sonner-toaster], .toast, .toast-container, .Toastify, .notistack-SnackbarContainer, [class*="toast"], [class*="snackbar"], [class*="notif"], [role=status], [aria-live]');
        return { hasActions, hasToast };
      });
      if (fb.hasActions && !fb.hasToast) info.push('no toast/notification mechanism found — saving, deleting and sending need visible feedback (UI.toast or the UI library\'s toast)');
    } catch (e) { /* ignore */ }
    await ctx.close();

    // ---- 6. modals at 375px (where they break)
    try {
      const m = await newPage(375, 780);
      await m.page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => m.page.goto(url, { waitUntil: 'load' }));
      const triggerCount = await m.page.evaluate(() => {
        const dialogSel = 'dialog, [role=dialog], [aria-modal=true], .modal';
        const t = [...document.querySelectorAll('[data-bs-toggle=modal], [data-toggle=modal], [aria-haspopup=dialog], [data-modal-target], [data-modal], [data-dialog-open], [onclick*="odal"], [onclick*="ialog"], [onclick*="showModal"], [aria-controls]')]
          .filter((el) => __sc.visible(el) && (!el.getAttribute('aria-controls') || (document.getElementById(el.getAttribute('aria-controls')) || document.body).matches(dialogSel)));
        window.__scTriggers = t;
        return t.length;
      });
      const seen = new Set();
      for (let ti = 0; ti < Math.min(triggerCount, args.maxModals); ti++) {
        if (ti > 0) {
          await m.page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
          await m.page.evaluate(() => {
            window.__scTriggers = [...document.querySelectorAll('[data-bs-toggle=modal], [data-toggle=modal], [aria-haspopup=dialog], [data-modal-target], [data-modal], [data-dialog-open], [onclick*="odal"], [onclick*="ialog"], [onclick*="showModal"], [aria-controls]')]
              .filter((el) => __sc.visible(el) && (!el.getAttribute('aria-controls') || (document.getElementById(el.getAttribute('aria-controls')) || document.body).matches('dialog, [role=dialog], [aria-modal=true], .modal')));
          });
        }
        const label = await m.page.evaluate((ti) => {
          const el = window.__scTriggers[ti];
          if (!el) return null;
          window.__scVisibleBefore = new Set([...document.querySelectorAll('dialog, [role=dialog], [aria-modal=true], .modal, [class*="modal"], [class*="drawer"], [class*="sheet"], [id*="modal" i], [id*="dialog" i]')].filter(__sc.visible));
          el.scrollIntoView({ block: 'center' });
          return __sc.describe(el);
        }, ti);
        if (!label || seen.has(label)) continue;
        seen.add(label);
        await m.page.evaluate((ti) => { window.__scTriggers[ti].focus(); window.__scY = window.scrollY; window.__scTriggers[ti].click(); }, ti); // focus first, as a real tap or Enter does
        await m.page.waitForTimeout(450);
        const st = await m.page.evaluate((ti) => {
          const cands = [...document.querySelectorAll('dialog, [role=dialog], [aria-modal=true], .modal, [class*="modal"], [class*="drawer"], [class*="sheet"], [id*="modal" i], [id*="dialog" i]')]
            .filter((el) => __sc.visible(el) && !window.__scVisibleBefore.has(el));
          // innermost box = the dialog panel (not the backdrop)
          let d = cands.find((el) => el.matches('dialog, [role=dialog], [aria-modal=true]')) || cands[0];
          if (!d) return { opened: false };
          const panel = d.querySelector('.modal-dialog, .modal-content, [class*="panel"], [class*="content"]') || d;
          const r = panel.getBoundingClientRect();
          const vw = document.documentElement.clientWidth, vh = window.innerHeight;
          const scrolls = panel.scrollHeight > panel.clientHeight + 2 || d.scrollHeight > d.clientHeight + 2;
          const named = !!(d.getAttribute('aria-label') || d.getAttribute('aria-labelledby') || d.querySelector('h1, h2, h3, h4, legend, .modal-title'));
          return { opened: true, hasForm: !!d.querySelector('form'), d: __sc.describe(d), overflowX: r.left < -1 || r.right > vw + 1, tooTall: r.height > vh + 2 && !scrolls, named, focusInside: d.contains(document.activeElement) };
        }, ti);
        if (!st.opened) { info.push(`trigger ${label} didn't open a visible dialog (it may open a page or a menu)`); continue; }
        const shot = path.join(args.out, `${name}-modal${ti + 1}-375.png`);
        await m.page.screenshot({ path: shot }).catch(() => {});
        shots.push(shot);
        const probs = [];
        if (st.overflowX) probs.push('wider than a 375px screen');
        if (st.tooTall) probs.push('taller than the screen without scrolling inside');
        if (!st.named) probs.push('no title/accessible name');
        if (!st.focusInside) probs.push('focus stays behind it (move focus into the dialog)');
        await m.page.keyboard.press('Escape');
        await m.page.waitForTimeout(400);
        const after = await m.page.evaluate((ti) => {
          const still = [...document.querySelectorAll('dialog, [role=dialog], [aria-modal=true], .modal, [class*="modal"], [class*="drawer"], [class*="sheet"], [id*="modal" i], [id*="dialog" i]')].filter((el) => __sc.visible(el) && !window.__scVisibleBefore.has(el));
          return { closed: still.length === 0, focusBack: document.activeElement === window.__scTriggers[ti], jump: Math.round(window.scrollY - window.__scY) };
        }, ti);
        if (!after.closed) probs.push("doesn't close with Esc");
        else if (Math.abs(after.jump) > 4) probs.push(`the page behind jumps ${after.jump}px after closing (restore the scroll position when the scroll lock ends)`);
        if (st.hasForm) {
          // re-open and submit its form empty (never really submitted)
          const before = m.dialogs.length;
          if (!after.closed) await m.page.keyboard.press('Escape').catch(() => {});
          await m.page.evaluate((ti) => window.__scTriggers[ti].click(), ti).catch(() => {});
          await m.page.waitForTimeout(400);
          const fr = await m.page.evaluate(async () => {
            const forms = [...document.forms].filter((f) => __sc.visible(f) && f.closest('dialog, [role=dialog], [aria-modal=true], .modal, [class*="modal"], [id*="modal" i], [id*="dialog" i]'));
            return forms.length ? __sc.formTest(forms[0]) : null;
          }).catch(() => null);
          if (fr) {
            if (m.dialogs.length > before) probs.push(`its form validates with a native ${m.dialogs.slice(before).join(', ')}`);
            else if (fr.constrained === 0 && fr.invalid === 0) probs.push('its form has no validation (empty submit gives no feedback)');
            else if (fr.silent.length) probs.push(`its form shows no message for ${fr.silent.length} empty field(s)`);
          }
        }
        else if (!after.focusBack) probs.push('focus not returned to the button that opened it');
        // A fresh copy of the dialog on a small phone, a phone on its side, and with a very long title.
        await m.page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
        const here = m.page.url().split('#')[0];
        const reopened = await m.page.evaluate(({ label, sel }) => {
          window.__scVisibleBefore = new Set([...document.querySelectorAll('dialog, [role=dialog], [aria-modal=true], .modal')].filter(__sc.visible));
          const el = [...document.querySelectorAll(sel)].find((e) => __sc.visible(e) && __sc.describe(e) === label);
          if (el) el.click();
          return !!el;
        }, { label, sel: TRIGGERS }).catch(() => false);
        if (reopened) {
          for (const [w, h] of [[375, 780], [320, 568], [844, 390]]) {
            await m.page.setViewportSize({ width: w, height: h });
            await m.page.waitForTimeout(300);
            const r = await m.page.evaluate(() => {
              const d = __sc.openDialog(), b = d && __sc.mainButton(d);
              if (!b) return null;
              const before = __sc.reachable(b), wide = d.scrollWidth - d.clientWidth;
              // Swap only the heading's own text, so icons and buttons beside it stay in place.
              const head = [...d.querySelectorAll('h1, h2, h3, h4, legend, [class*="title"]')].find((e) => __sc.visible(e) && !e.contains(b));
              const text = head && [...head.childNodes].find((c) => c.nodeType === 3 && c.nodeValue.trim());
              let after = true;
              if (text) {
                const old = text.nodeValue;
                text.nodeValue = 'Laporan_penjualan_' + 'x'.repeat(180) + ' (salinan akhir).pdf';
                after = __sc.reachable(b) && d.scrollWidth - d.clientWidth <= Math.max(2, wide);
                text.nodeValue = old;
              }
              return { before, after, b: __sc.describe(b) };
            }).catch(() => null);
            if (!r) continue;
            if (!r.before) probs.push(`main button ${r.b} can't be reached at ${w}x${h} (keep header and footer fixed, scroll only the body)`);
            else if (!r.after) probs.push(`a 200-character title pushes the dialog apart at ${w}x${h} (clamp the title to 1–3 lines, overflow-wrap: anywhere)`);
          }
          // Still at 844x390, where most dialogs scroll: scroll down, close, open again.
          const scrolled = await m.page.evaluate(() => {
            const d = __sc.openDialog();
            const box = d && [d, ...d.querySelectorAll('*')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 20 && !e.matches('textarea'));
            if (!box) return false;
            window.__scBox = box; box.scrollTop = box.scrollHeight;
            return true;
          }).catch(() => false);
          if (scrolled) {
            await m.page.keyboard.press('Escape');
            await m.page.waitForTimeout(400);
            const top = await m.page.evaluate(async ({ label, sel }) => {
              if (__sc.openDialog()) return 0; // Esc didn't close it: reported above
              const el = [...document.querySelectorAll(sel)].find((e) => __sc.visible(e) && __sc.describe(e) === label);
              if (el) el.click();
              await new Promise((r) => setTimeout(r, 400));
              return window.__scBox.isConnected && __sc.visible(window.__scBox) ? Math.round(window.__scBox.scrollTop) : 0;
            }, { label, sel: TRIGGERS }).catch(() => 0);
            if (top > 4) probs.push('reopens scrolled down where it was left, so its top is hidden (set scrollTop = 0 when it opens)');
          }
          await m.page.setViewportSize({ width: 375, height: 780 });
          await m.page.waitForTimeout(200);
          const open = await m.page.evaluate(() => { const d = __sc.openDialog(); return d ? (d.matches('dialog:modal') ? 'native' : 'custom') : ''; }).catch(() => '');
          if (ti === 0 && open) { // once per page: Back should close the dialog, not leave the page
            await m.page.goBack({ timeout: 5000 }).catch(() => {});
            await m.page.waitForTimeout(300);
            if (m.page.url().split('#')[0] !== here) info.push(`Back leaves the page while the dialog from ${label} is open — ${open === 'native' ? 'Chrome on Android closes a native <dialog> with Back by itself, but iPhone swipe-back and desktop Back do not' : 'close the top layer first'} (history.pushState on open, close on popstate)`);
          }
        }
        if (probs.length) issues.push(`modal from ${label}: ${probs.join('; ')}`);
      }
      if (triggerCount > args.maxModals) info.push(`${triggerCount} dialog triggers — checked the first ${args.maxModals} (--max-modals)`);
      await m.ctx.close();
    } catch (e) { info.push('modal check skipped: ' + e.message.split('\n')[0]); }

    // ---- 6b. menus and dropdowns at 375px
    try {
      const m = await newPage(375, 780);
      const load = () => m.page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => m.page.goto(url, { waitUntil: 'load' }));
      const click = (label) => m.page.evaluate(({ sel, label }) => {
        const el = __sc.menuTriggers(sel).find((e) => __sc.describe(e) === label);
        if (!el) return false;
        window.__scMenu = el; window.__scMenusBefore = new Set(__sc.menus());
        el.scrollIntoView({ block: 'center' }); el.focus(); el.click();
        return true;
      }, { sel: MENU_TRIGGERS, label });
      const isOpen = () => m.page.evaluate(() => !!__sc.openMenu(window.__scMenu));
      await load();
      const labels = [...new Set(await m.page.evaluate((sel) => __sc.menuTriggers(sel).map(__sc.describe), MENU_TRIGGERS))];
      for (const [mi, label] of labels.slice(0, args.maxModals).entries()) {
        if (mi) await load();
        if (!(await click(label))) continue;
        await m.page.waitForTimeout(350);
        const r = await m.page.evaluate(() => {
          const menu = __sc.openMenu(window.__scMenu);
          if (!menu) return null;
          const b = menu.getBoundingClientRect(), vw = document.documentElement.clientWidth;
          const items = [...menu.querySelectorAll('a[href], button, [role^=menuitem], [role=option], input')].filter(__sc.visible);
          const ends = items.length ? [...new Set([items[0], items[items.length - 1]])] : [];
          return { side: b.left < -1 ? Math.round(-b.left) : b.right > vw + 1 ? Math.round(b.right - vw) : 0, lost: ends.filter((i) => !__sc.menuItemReachable(menu, i)).map(__sc.describe) };
        });
        if (!r) { info.push(`menu trigger ${label} didn't open a visible menu — open it by hand`); continue; }
        const shot = path.join(args.out, `${name}-menu${mi + 1}-375.png`);
        await m.page.screenshot({ path: shot }).catch(() => {});
        shots.push(shot);
        const probs = [];
        if (r.side) probs.push(`runs ${r.side}px off a 375px screen (align or flip it to the screen edge)`);
        else if (r.lost.length) probs.push(`item ${r.lost.join(', ')} can't be reached (cut off by a parent's overflow, covered, or below the screen: give the menu a max-height with scroll)`);
        await m.page.keyboard.press('Escape');
        await m.page.waitForTimeout(300);
        if (await isOpen()) probs.push("doesn't close with Esc");
        else { await click(label); await m.page.waitForTimeout(350); }
        const spot = await m.page.evaluate(() => {
          const menu = __sc.openMenu(window.__scMenu);
          if (!menu) return null;
          for (let y = innerHeight - 8; y > 0; y -= 24) for (let x = 8; x < innerWidth; x += 24) {
            const e = document.elementFromPoint(x, y);
            if (e && !menu.contains(e) && !window.__scMenu.contains(e) && !e.closest('a, button, input, select, textarea, label, summary, [role], [onclick], [tabindex]')) return { x, y };
          }
          return null;
        });
        if (spot) {
          await m.page.mouse.click(spot.x, spot.y);
          await m.page.waitForTimeout(300);
          if (await isOpen()) probs.push("doesn't close when tapping outside");
        }
        if (probs.length) issues.push(`menu from ${label}: ${probs.join('; ')}`);
      }
      if (labels.length > args.maxModals) info.push(`${labels.length} menu triggers — checked the first ${args.maxModals} (--max-modals)`);
      await m.ctx.close();
    } catch (e) { info.push('menu check skipped: ' + e.message.split('\n')[0]); }

    // ---- 7. data states: empty / error / slow (pages that load JSON)
    if (dataReqs.size) {
      const isData = (req) => (req.resourceType() === 'fetch' || req.resourceType() === 'xhr') && req.method() === 'GET';
      const emptyJson = (v) => Array.isArray(v) ? [] : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, emptyJson(x)])) : v;
      const variants = [
        ['empty', async (route) => {
          if (!isData(route.request())) return route.continue();
          try { const res = await route.fetch(); const j = await res.json(); return route.fulfill({ response: res, json: emptyJson(j) }); } catch (e) { return route.continue(); }
        }, /belum ada|tidak ada|kosong|no data|no results|nothing|empty|tidak ditemukan|data masih kosong|mulai dengan/i, '[class*="empty"], [data-empty], [class*="no-data"]',
        'with empty data the page shows no empty state — add a message and the first action ("Belum ada pesanan. Buat pesanan pertama")'],
        ['error', async (route) => {
          if (!isData(route.request())) return route.continue();
          return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Server error' }) });
        }, /gagal|error|kesalahan|coba lagi|failed|retry|something went wrong|tidak dapat|terjadi masalah/i, '[role=alert], [class*="error"], [class*="alert"]',
        'when the API fails the page shows no error — show a short message and a "Coba lagi" button'],
        ['offline', async (route) => {
          if (!isData(route.request())) return route.continue();
          return route.abort('internetdisconnected');
        }, /offline|koneksi|internet|jaringan|gagal|coba lagi|failed|retry|tidak dapat|connection|network/i, '[role=alert], [class*="offline"], [class*="error"]',
        'with the connection lost the page shows nothing — say it is offline and offer "Coba lagi"'],
        ['forbidden', async (route) => {
          if (!isData(route.request())) return route.continue();
          return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Forbidden' }) });
        }, /izin|akses|berhak|forbidden|permission|not allowed|unauthori[sz]ed|403|masuk|login|gagal|error|kesalahan/i, '[role=alert], [class*="error"], [class*="forbidden"]',
        'when the server answers 403 the page shows nothing — say there is no access and who to ask'],
        ['slow', async (route) => {
          if (!isData(route.request())) return route.continue();
          await new Promise((r) => setTimeout(r, 2500));
          return route.continue().catch(() => {});
        }, /memuat|loading|tunggu|sedang/i, '[aria-busy=true], [class*="skeleton"], [class*="spinner"], [class*="loading"], [role=progressbar], [class*="shimmer"]',
        'while data loads the page shows nothing — add a skeleton/loading state that matches the final layout'],
      ];
      // Words like "Masuk" or "Hak akses" in the menu are not a message: for offline and 403 only
      // text that the normal page doesn't have counts.
      const base = await newPage(1280, 900);
      let normal = [];
      try {
        await base.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await base.page.waitForTimeout(1500);
        normal = await base.page.evaluate(() => document.body.innerText.split('\n').map((l) => l.trim()).filter(Boolean));
      } catch (e) { /* fall back to matching all text */ }
      await base.ctx.close();
      // One item and 2,000 items: the longest list in each response is cut or repeated.
      let paged = false;
      const resize = (n) => async (route) => {
        if (!isData(route.request())) return route.continue();
        try {
          const res = await route.fetch(), j = await res.json();
          let best = null; // { set, list }
          (function walk(v, set) {
            if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object' && (!best || v.length > best.list.length)) best = { list: v, set }; }
            else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], (x) => { v[k] = x; });
          })(j, null);
          if (!best) return route.fulfill({ response: res });
          if (n > 1 && (/[?&](page|per_page|limit|offset|cursor|take|size|skip)=/i.test(route.request().url()) || [j, j.meta, j.links, j.pagination, j.data].some((o) => o && !Array.isArray(o) && Object.keys(o).some((k) => /^(next|next_?page(_?url)?|next_?cursor|last_?page|total_?pages|has_?more|has_?next_?page)$/i.test(k))))) {
            paged = true;
            return route.fulfill({ response: res });
          }
          const list = n === 1 ? best.list.slice(0, 1) : Array.from({ length: n }, (_, i) => {
            const it = { ...best.list[i % best.list.length] };
            if ('id' in it && i >= best.list.length) it.id = typeof it.id === 'number' ? 1e6 + i : `${it.id}-${i}`;
            return it;
          });
          const out = best.set ? (best.set(list), j) : list;
          return route.fulfill({ response: res, json: out });
        } catch (e) { return route.continue().catch(() => {}); }
      };
      const sizes = {};
      for (const [kind, n] of [['normal', 0], ['single', 1], ['many', 2000]]) {
        const v = await newPage(1280, 900, n ? resize(n) : null);
        const errs = [];
        v.page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 100)));
        await v.page.addInitScript(() => {
          window.__scBlock = 0;
          try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__scBlock = Math.max(window.__scBlock, e.duration); })).observe({ type: 'longtask', buffered: true }); } catch (e) { /* ignore */ }
        });
        try {
          await v.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await v.page.waitForTimeout(1500);
          sizes[kind] = { errs, ...(await v.page.evaluate(() => ({ block: Math.round(window.__scBlock), screens: Math.round(document.documentElement.scrollHeight / innerHeight) }))) };
          if (n && !(kind === 'many' && paged)) {
            const shot = path.join(args.out, `${name}-${kind}.png`);
            await v.page.screenshot({ path: shot }).catch(() => {});
            shots.push(shot);
          }
        } catch (e) { info.push(`${kind} items skipped: ${e.message.split('\n')[0]}`); }
        await v.ctx.close();
      }
      const usual = sizes.normal || { errs: [], block: 0, screens: 1 };
      for (const kind of ['single', 'many']) {
        const z = sizes[kind];
        if (!z) continue;
        const what = kind === 'single' ? '1 item' : '2,000 items';
        const fresh = z.errs.filter((e) => !usual.errs.includes(e));
        if (fresh.length) issues.push(`${kind} state: the page breaks with ${what}: ${fresh[0]}`);
        if (kind === 'many' && !paged) {
          if (z.block > 1000 && z.block > usual.block * 3) issues.push(`many state: the page freezes for ${(z.block / 1000).toFixed(1)}s with 2,000 items — page or virtualize the list`);
          if (z.screens > 30 && z.screens > usual.screens * 3) issues.push(`many state: all 2,000 items are rendered at once (${z.screens} screens of scrolling) — add pagination, "Muat lagi" or a virtualized list, and show the total`);
        }
      }
      if (paged) info.push('the API already pages its data: 2,000 items not simulated');
      for (const [kind, fn, textRe, sel, msg] of variants) {
        const v = await newPage(1280, 900, fn);
        try {
          await v.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await v.page.waitForTimeout(kind === 'slow' ? 700 : 1500);
          const found = await v.page.evaluate(({ src, sel, normal }) => {
            const re = new RegExp(src, 'i');
            if (normal) return document.body.innerText.split('\n').some((l) => l.trim() && !normal.includes(l.trim()) && re.test(l));
            const byText = [...document.querySelectorAll('body *')].some((el) => __sc.visible(el) && el.children.length === 0 && re.test(el.textContent || ''));
            const bySel = [...document.querySelectorAll(sel)].some(__sc.visible);
            return byText || bySel;
          }, { src: textRe.source, sel, normal: kind === 'offline' || kind === 'forbidden' ? normal : null });
          const shot = path.join(args.out, `${name}-${kind}.png`);
          await v.page.screenshot({ path: shot }).catch(() => {});
          shots.push(shot);
          if (!found) issues.push(`${kind} state: ${msg}`);
          else if (kind === 'error' || kind === 'offline') {
            const retry = await v.page.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button]')].some((el) => __sc.visible(el) && /coba|ulangi|muat ulang|segarkan|retry|try again|reload|refresh/i.test(`${el.innerText} ${el.getAttribute('aria-label') || ''}`)));
            if (!retry) issues.push(`${kind} state: the message has no way to try again — add a "Coba lagi" button`);
          }
          else if (kind === 'forbidden') {
            const says = await v.page.evaluate((normal) => document.body.innerText.split('\n').some((l) => !normal.includes(l.trim()) && /izin|akses|berhak|forbidden|permission|not allowed|unauthori[sz]ed|403/i.test(l)), normal);
            if (!says) info.push('403 shows a generic error: say "no access" and who to ask, "Coba lagi" won\'t help there');
          }
        } catch (e) { info.push(`${kind} state skipped: ${e.message.split('\n')[0]}`); }
        await v.ctx.close();
      }
    } else {
      info.push('no JSON data requests seen (server-rendered or static): check empty, error and loading states by hand — e.g. an empty database, a wrong id, a slow network');
    }

    const nativeAtLoad = dialogs.filter((d) => d);
    if (nativeAtLoad.length && !issues.some((i) => i.includes('native'))) issues.push(`native dialog(s) fired: ${nativeAtLoad.slice(0, 3).join(', ')}`);
    totalIssues += issues.length;
    report.push({ url, issues, info, screenshots: shots });
    console.log(`${issues.length ? '✗' : '✓'} ${url}`);
    issues.forEach((i) => console.log(`    ${i}`));
    info.forEach((i) => console.log(`    (info) ${i}`));
  }
  await browser.close();
  fs.writeFileSync(path.join(args.out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n${totalIssues ? totalIssues + ' issue(s) found' : 'No issues found'} — state screenshots + report.json in ${path.resolve(args.out)}`);
  process.exit(totalIssues ? 1 : 0);
})();

/*!
 * pwa.js — the PWA states in the design system, not in browser popups (references/pwa.md).
 * Pair with pwa.css. No dependencies; uses UI.toast from ui-feedback.js when present.
 *
 *   <script src="/pwa/pwa.js" data-sw="/sw.js" defer></script>
 *
 * What it does:
 *   - registers the service worker (data-sw; omit it or data-sw="" to skip)
 *   - offline banner "Kamu sedang offline" + "Kembali online" toast
 *   - update banner "Versi baru tersedia · Muat ulang" (reloads only on the user's tap)
 *   - install: shows [data-pwa-install] elements only when installing is possible; on
 *     iOS/iPadOS Safari the same button opens a short "Tambah ke Layar Utama" sheet
 *   - [data-pwa-install-card] with [data-pwa-dismiss]: hidden for 30 days after "Nanti"
 *   - html.is-standalone when opened as the installed app; html.is-offline while offline
 *
 *   PWA.canInstall()   → true when the install button can do something
 *   PWA.install()      → opens the browser install sheet (or the iOS steps)
 *   PWA.clearCache()   → call on logout on shared devices (drops cached pages + API data)
 *
 * All text is inserted with textContent.
 */
(function (global) {
  'use strict';

  var script = document.currentScript;
  var swUrl = script && script.hasAttribute('data-sw') ? script.getAttribute('data-sw') : '/sw.js';
  var isId = /^id\b/i.test(document.documentElement.getAttribute('lang') || navigator.language || '');
  var T = isId ? {
    offline: 'Kamu sedang offline', offlineHint: 'Perubahan dikirim saat koneksi kembali.', online: 'Kembali online',
    update: 'Versi baru tersedia', reload: 'Muat ulang', later: 'Nanti', close: 'Tutup',
    iosTitle: 'Pasang di layar utama', iosStep1: 'Ketuk ikon Bagikan', iosStep2: 'Pilih "Tambah ke Layar Utama"', iosStep3: 'Ketuk "Tambah"', ok: 'Mengerti',
    installed: 'Aplikasi terpasang'
  } : {
    offline: 'You are offline', offlineHint: 'Changes are sent when you are back online.', online: 'Back online',
    update: 'A new version is available', reload: 'Reload', later: 'Later', close: 'Close',
    iosTitle: 'Install on your home screen', iosStep1: 'Tap the Share icon', iosStep2: 'Choose "Add to Home Screen"', iosStep3: 'Tap "Add"', ok: 'Got it',
    installed: 'App installed'
  };

  var DISMISS_KEY = 'pwa-install-dismissed';
  var DISMISS_DAYS = 30;
  var deferredPrompt = null;
  var root = document.documentElement;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function toast(msg, type) {
    if (global.UI && typeof global.UI.toast === 'function') global.UI.toast(msg, { type: type || 'info' });
  }
  function isStandalone() {
    return (global.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  function isIosSafari() {
    var ua = navigator.userAgent;
    var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  }
  function dismissedRecently() {
    try { var t = Number(localStorage.getItem(DISMISS_KEY) || 0); return t && (Date.now() - t) < DISMISS_DAYS * 864e5; } catch (e) { return false; }
  }

  /* ---------- Banner (offline / update) ---------- */
  var banners = {};
  function banner(key, text, opts) {
    hideBanner(key);
    var b = el('div', 'pwa-banner pwa-banner--' + key);
    b.setAttribute('role', 'status');
    var body = el('div', 'pwa-banner__body');
    body.appendChild(el('p', 'pwa-banner__title', text));
    if (opts && opts.hint) body.appendChild(el('p', 'pwa-banner__hint', opts.hint));
    b.appendChild(body);
    if (opts && opts.action) {
      var a = el('button', 'pwa-banner__action', opts.action.label);
      a.type = 'button';
      a.addEventListener('click', opts.action.onClick);
      b.appendChild(a);
    }
    if (opts && opts.dismissible) {
      var c = el('button', 'pwa-banner__close', '×');
      c.type = 'button';
      c.setAttribute('aria-label', T.close);
      c.addEventListener('click', function () { hideBanner(key); });
      b.appendChild(c);
    }
    document.body.appendChild(b);
    banners[key] = b;
    return b;
  }
  function hideBanner(key) { if (banners[key]) { banners[key].remove(); delete banners[key]; } }

  /* ---------- Offline ---------- */
  function setOffline(off, announce) {
    root.classList.toggle('is-offline', off);
    if (off) banner('offline', T.offline, { hint: T.offlineHint });
    else { hideBanner('offline'); if (announce) toast(T.online, 'success'); }
  }
  global.addEventListener('offline', function () { setOffline(true); });
  global.addEventListener('online', function () { setOffline(false, true); });

  /* ---------- Service worker + updates ---------- */
  function showUpdate(worker) {
    banner('update', T.update, {
      dismissible: true,
      action: { label: T.reload, onClick: function () { worker.postMessage({ type: 'SKIP_WAITING' }); } }
    });
  }
  function registerSW() {
    if (!swUrl || !('serviceWorker' in navigator)) return;
    var hadController = !!navigator.serviceWorker.controller;
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloading) { hadController = true; return; } // first install: no reload
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register(swUrl).then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(nw);
        });
      });
      // Check for a new version when the app comes back to the foreground.
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
    }).catch(function () { /* no SW: the site still works online */ });
  }

  /* ---------- Install ---------- */
  function installEls() { return document.querySelectorAll('[data-pwa-install]'); }
  function cards() { return document.querySelectorAll('[data-pwa-install-card]'); }
  function canInstall() { return !isStandalone() && (!!deferredPrompt || isIosSafari()); }
  function refreshInstallUI() {
    var can = canInstall();
    installEls().forEach(function (n) { if (!n.closest('[data-pwa-install-card]')) n.hidden = !can; });
    cards().forEach(function (c) { c.hidden = !can || dismissedRecently(); });
  }

  var iosSheet = null;
  function openIosSheet() {
    if (iosSheet) return;
    var lastFocus = document.activeElement;
    var backdrop = el('div', 'pwa-sheet-backdrop');
    var sheet = el('div', 'pwa-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'pwa-sheet-title');
    var title = el('h2', 'pwa-sheet__title', T.iosTitle);
    title.id = 'pwa-sheet-title';
    sheet.appendChild(title);
    var ol = el('ol', 'pwa-sheet__steps');
    [T.iosStep1, T.iosStep2, T.iosStep3].forEach(function (s) { ol.appendChild(el('li', null, s)); });
    sheet.appendChild(ol);
    var ok = el('button', 'pwa-sheet__ok', T.ok);
    ok.type = 'button';
    sheet.appendChild(ok);
    function close() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove(); sheet.remove(); iosSheet = null;
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    ok.addEventListener('click', close);
    backdrop.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);
    iosSheet = sheet;
    ok.focus();
  }

  function install() {
    if (deferredPrompt) {
      var p = deferredPrompt;
      deferredPrompt = null;
      p.prompt();
      return p.userChoice.then(function (r) { refreshInstallUI(); return r && r.outcome === 'accepted'; });
    }
    if (isIosSafari() && !isStandalone()) { openIosSheet(); return Promise.resolve(false); }
    return Promise.resolve(false);
  }

  global.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();                 // no browser mini-infobar; our button decides when
    deferredPrompt = e;
    refreshInstallUI();
  });
  global.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    refreshInstallUI();
    toast(T.installed, 'success');
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-pwa-install], [data-pwa-dismiss]');
    if (!t) return;
    if (t.hasAttribute('data-pwa-install')) { e.preventDefault(); install(); }
    else {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (err) { /* private mode */ }
      var card = t.closest('[data-pwa-install-card]');
      if (card) card.hidden = true;
    }
  });

  function clearCache() {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
  }

  function init() {
    root.classList.toggle('is-standalone', isStandalone());
    if (navigator.onLine === false) setOffline(true);
    refreshInstallUI();
    registerSW();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  global.PWA = { canInstall: canInstall, install: install, clearCache: clearCache, isStandalone: isStandalone };
})(window);

# Installable Web App (PWA)

A PWA is a website that installs to the home screen, opens full screen without the browser
bar, starts fast and still shows something useful offline. It is also the base for
wrapping the site as an Android APK later (TWA/Capacitor). Done badly, it's a blank white
screen offline, a cropped icon, a browser popup on the first visit and an update nobody gets.

Same rules as the rest of the skill: no native browser UI where the design system can do
better, every state designed (offline, updating, installing), nothing that breaks existing
features. Templates: `assets/pwa/`. Checked by `scripts/pwa_check.js`.

## Contents
- When to make it a PWA
- Minimum checklist
- Manifest
- Icons and splash screen
- Theme color and status bar
- Standalone mode: what changes without the browser
- Service worker: caching per type of request
- Updates: never a stale app
- Offline experience
- Install experience
- Permissions (notifications, location, camera)
- Per stack
- Verify

---

## When to make it a PWA

| Make it installable | Light version only (manifest + icons + theme color) |
|---|---|
| apps people return to: admin/POS, booking, ordering, attendance, courses, internal tools, field-work forms | company profile, landing page, blog, one-time forms |

Even the light version gives a proper home-screen icon and a colored browser bar. Ask
before adding a service worker to an existing app: it changes how pages load and update.

## Minimum checklist

- [ ] HTTPS (localhost is fine for development).
- [ ] `<link rel="manifest">` on **every** page, manifest with the fields below.
- [ ] Icons 192 + 512 (`any`) and 512 `maskable`; `apple-touch-icon` 180px.
- [ ] `<meta name="theme-color">` (light + dark), `viewport-fit=cover`, zoom not disabled.
- [ ] Service worker at the site root, registered on every page.
- [ ] Offline fallback page designed with the design system.
- [ ] Update prompt in the design system (no silent stale versions, no forced reload).
- [ ] Custom install button/card (no popup on the first visit); iOS instructions.
- [ ] Every sub-screen has a back button in the app bar (standalone has no browser back).

## Manifest

`assets/pwa/manifest.webmanifest` is the template:

```json
{
  "id": "/",
  "name": "Kasir Toko Nuansa",
  "short_name": "Kasir",
  "description": "Catat penjualan dan stok, juga saat offline.",
  "lang": "id",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#f2f3f5",
  "theme_color": "#ffffff",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "/screenshots/phone.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Daftar transaksi" },
    { "src": "/screenshots/tablet.png", "sizes": "1920x1200", "type": "image/png", "form_factor": "wide", "label": "Kasir di tablet" }
  ],
  "shortcuts": [
    { "name": "Transaksi baru", "url": "/transaksi/baru?source=shortcut", "icons": [{ "src": "/icons/shortcut-add.png", "sizes": "96x96" }] }
  ]
}
```

- `short_name` ≤ 12 characters (it's the label under the icon). `name` is the full name.
- `id` stays the same forever; changing it makes a different app.
- `display: standalone`. Don't set `orientation` (tablets and split view need both; WCAG 1.3.4).
- `background_color` = the page background (`--color-bg`) so there's no white flash
  between splash and app. `theme_color` = the app bar's color (see below).
- `screenshots` (one `narrow`, one `wide`) make Android show a rich install sheet. Real
  screens of the redesigned app, not mockups with marketing text.
- `shortcuts`: at most 4, the top tasks from the UX brief.

Head of every page:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111214" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="Kasir">
<meta name="mobile-web-app-capable" content="yes">
```

## Icons and splash screen

One icon design, exported several times:

| File | Size | Rules |
|---|---|---|
| `icon-192.png`, `icon-512.png` (`any`) | 192, 512 | logo on transparent or brand background |
| `icon-maskable-512.png` (`maskable`) | 512 | **full-bleed solid background**, logo inside the center safe zone (a circle of 80% diameter; keep the logo within the middle ~60%). Android crops it to circle/squircle/square. |
| `apple-touch-icon.png` | 180 | no transparency (iOS fills it black), ~10% padding |
| `favicon.svg` (+ `favicon.ico` 32) | — | simplified mark that reads at 16px |

- No words in the icon (unreadable at 48px) unless the brand is a 1–3 letter wordmark.
- Use the brand color from the tokens; check the maskable icon cropped as a circle
  (`pwa_check.js` reports whether the edges are a solid background).
- Android builds the splash from `background_color` + the 512 icon + `name`. Nothing to
  design except making sure those three look right together.

## Theme color and status bar

- `theme_color` matches the **top of the app** (app bar surface), not automatically the
  accent: a white app bar → white theme color; an accent-colored app bar → accent.
- Provide light and dark values with `media`; when the app has a runtime theme switch,
  update the meta tag with JS too (`theme.js` users: set it in the same place the theme is applied).
- In standalone mode the status bar sits above the app: keep `env(safe-area-inset-top)`
  padding on the app bar (`mobile-app.md` → Viewport & safe areas).

## Standalone mode: what changes without the browser

- **No back button, no URL bar, no reload.** Every screen below the top level has a back
  button in the app bar; destructive or long flows can't depend on the browser's back.
- **Sharing**: a "Bagikan" button using `navigator.share()` (fallback: copy link + toast).
- **External links** (payment pages, maps, WhatsApp) open in the browser/app:
  `target="_blank" rel="noopener"`.
- **Pull-to-refresh** doesn't exist in standalone on iOS; lists that change need a refresh
  action or auto-refresh on focus (`visibilitychange`).
- Style for standalone when it helps: `@media (display-mode: standalone) { … }` or the
  `html.is-standalone` class set by `assets/pwa/pwa.js` (e.g. hide "Pasang aplikasi").

## Service worker: caching per type of request

`assets/pwa/sw.js` implements this table. Edit the config at the top, not the logic.

| Request | Strategy | Why |
|---|---|---|
| Page navigations (HTML) | **network first**, 4s timeout → cached copy → `offline.html` | always fresh when online, never a browser error page |
| Versioned static assets (CSS, JS, fonts) | **cache first** (precached at install) | instant start |
| Images | **stale-while-revalidate**, capped at 60 entries | fast, but not an endless cache |
| API `GET` (JSON) | **network first** → cached copy marked as old data | lists still show offline, with "Data terakhir: 10.42" |
| `POST/PUT/PATCH/DELETE` | **never cached**; offline → block with a message or queue | no lost or duplicated writes |
| Login, logout, payment, admin-only exports | **network only** (`NEVER_CACHE` list) | no personal data in a cache |

- Register the service worker from the root (`/sw.js`) so its scope covers every page.
- Bump `VERSION` on every deploy that changes the precache list; old caches are deleted on activate.
- Logged-in apps on shared devices: clear caches on logout (`PWA.clearCache()` in `pwa.js`
  sends `CLEAR_CACHES` to the service worker).
- Don't precache everything: the shell (offline page, CSS, JS, logo, fonts) only.

## Updates: never a stale app

When a new version is waiting, `pwa.js` shows a small design-system banner:
**"Versi baru tersedia · Muat ulang"**. The reload happens only on the user's tap, never
while they type. No `alert()`, no automatic reload loop.

## Offline experience

Covered in `states-and-edge-cases.md` → Offline; for a PWA specifically:

- **Offline banner** (`pwa.js`): "Kamu sedang offline" at the top or bottom, not covering
  the bottom nav; "Kembali online" toast when the connection returns.
- **Offline page** (`assets/pwa/offline.html`): icon, one line, a "Coba lagi" button, and
  links to pages that are available offline. Self-contained (inline CSS, no external fonts)
  because nothing else may be loaded.
- **Actions that need the network** are disabled with the reason ("Butuh koneksi"), or
  queued and shown as "Menunggu koneksi" with a count, then confirmed with a toast when sent.
- **Old data says it's old**: "Data terakhir diperbarui 10.42".

## Install experience

- **Never a popup on the first visit.** `pwa.js` stops the browser's mini-infobar and
  shows elements marked `data-pwa-install` only when installation is possible.
- Place the install action where it's natural: a "Pasang aplikasi" item in the profile/
  settings menu, and optionally one dismissible card **after engagement** (second visit or
  after the user finished a top task). Dismissed → hidden for 30 days.
- **iOS/iPadOS Safari** has no install event: the same button opens a short sheet with the
  steps (Share icon → "Tambah ke Layar Utama"). Only in Safari, and not in standalone.
- Already installed (standalone, or after `appinstalled`) → hide every install entry.

```html
<button class="btn btn--secondary" type="button" data-pwa-install hidden>Pasang aplikasi</button>

<div class="card" data-pwa-install-card hidden>
  <p>Buka lebih cepat dari layar utama.</p>
  <button class="btn btn--primary" type="button" data-pwa-install>Pasang</button>
  <button class="btn btn--ghost" type="button" data-pwa-dismiss>Nanti</button>
</div>

<link rel="stylesheet" href="/pwa/pwa.css">
<script src="/pwa/pwa.js" data-sw="/sw.js" defer></script>
```

## Permissions (notifications, location, camera)

- Ask **in context, after a user action** ("Ingatkan saya" → then the permission), never
  on load.
- Show a design-system pre-prompt first (what and why, "Izinkan"/"Nanti"); only call the
  browser's request after "Izinkan". If the user said no, don't ask again on every visit;
  show how to enable it in settings when they try the feature.

## Per stack

| Stack | Use |
|---|---|
| Plain HTML / PHP / Laravel / Django | `assets/pwa/` copied into the public root (`public/`, `static/`); `sw.js` must be served from `/` |
| Vite (Vue, React, Svelte) | `vite-plugin-pwa` (Workbox); keep the strategies table above in its config |
| Next.js | Serwist (`@serwist/next`) |
| Nuxt | `@vite-pwa/nuxt` |
| Angular | `ng add @angular/pwa` (ngsw-config.json) |
| SvelteKit | built-in `src/service-worker.js` |

With a plugin, still use `pwa.js`-style UI for install, update and offline (or the same
behavior in a component) and the offline page from the design system.

## Verify

1. `node <skill>/scripts/pwa_check.js --url <base> --root <public-dir>`: manifest fields,
   icons (sizes, maskable safe zone), head tags on every page, service worker registered
   and controlling the page, offline reload shows the offline page instead of a browser
   error, install/update UI present, no orientation lock.
2. `device_check.js` in standalone-like conditions (`--standalone`) for back buttons and safe areas.
3. Manually once: install on a real Android phone (Chrome) and an iPhone (Safari), open
   offline, deploy a change and see the update banner.

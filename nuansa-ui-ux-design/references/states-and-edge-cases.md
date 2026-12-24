# States & Edge Cases — design for real data, not the perfect mockup

Mockups show the happy path with ideal data: names fit, lists have 4 items, the network
is fast. Real products show 80-character product names, 0 results, 10,000 rows, slow
connections and errors. A senior designer specifies every state; a clean UI stays clean
in all of them.

## Contents
- Check every state, not only the happy path
- The state matrix (per component)
- Page/data states
- Content edge cases
- How each component should cope
- Layers: Back, Esc, outside click, reopening
- Optimistic UI, undo and feedback timing
- Offline & slow network
- Bad-data test set
- Verify with the stress test

---

## Check every state, not only the happy path

Static screens hide most problems. A page checked only with full data where everything
succeeds will still break for real users: an empty list that shows a blank box, a failed
request with no message, a form that silently refuses to submit, a modal that runs off a
phone screen, a button that gives no sign it was pressed. Prototyping teams find user-flow
problems and missing interactions exactly here, before release. Check these on every page
of the checklist:

| State | What good looks like | Checked by |
|---|---|---|
| Button hover / focus / active | visible change on hover; a focus ring for keyboard; press feedback | `state_check.js` (hover + keyboard focus on every control) |
| Button loading / disabled | spinner inside, same width, no double submit; disabled looks disabled and says why | manual (trigger a slow save) |
| Clickable things | real `<button>`/`<a>`; no clickable `<div>`/`<span>` | `state_check.js` |
| Labels | say what happens ("Simpan produk"), never "Klik di sini", "Submit", "OK" | `state_check.js` |
| Form submitted empty | an inline message under every invalid field, focus on the first one, no `alert()` | `state_check.js` (never really submits) |
| Form invalid value / server error | inline message in plain words; values kept | manual (wrong email, duplicate data) |
| Form success | toast or inline confirmation, then the next sensible step | manual |
| Loading | skeleton shaped like the final layout; no blank page, no layout jump | `state_check.js` (slow API) for JSON pages |
| Empty data | a short message + the first action ("Belum ada pesanan. Buat pesanan") | `state_check.js` (empty API) for JSON pages |
| Error | the reason in plain words + "Coba lagi"; the rest of the page still works | `state_check.js` (API 500) for JSON pages |
| Offline | says the connection is lost + "Coba lagi"; what was loaded stays | `state_check.js` (connection lost) for JSON pages |
| No permission | says there is no access and who to ask; no useless "Coba lagi" | `state_check.js` (API 403) for JSON pages |
| One item / thousands of items | one item keeps a balanced layout; long lists are paged, "Muat lagi" or virtualized, with the total shown | `state_check.js` (1 and 2,000 items) for JSON pages; look at the `-single` and `-many` screenshots |
| No results for a filter/search | "Tidak ada hasil untuk 'xyz'" + clear filter | manual |
| Modal / drawer / sheet | opens, fits 375px (scrolls inside), has a title, focus moves in, Esc closes, focus returns | `state_check.js` (screenshots at 375px) |
| Dialog on a small or sideways phone | main button reachable at 320×568 and 844×390, also with a 200-character title | `state_check.js` |
| Menu / dropdown | inside a 375px screen, every item reachable, closes with Esc and a tap outside | `state_check.js` (screenshot of each) |
| Close and reopen | the page behind doesn't jump; the dialog starts at its top | `state_check.js` |
| Missing values / broken files | never "null", "undefined", "NaN" or a broken image on screen | `responsive_check.js` |
| Notifications | success/error toasts for save, delete, send; undo where possible | `state_check.js` checks a toast system exists; trigger each action by hand |
| Long content / big numbers | wraps or truncates, no overflow | `responsive_check.js --stress` |

Server-rendered pages (Laravel, Django, PHP) have no JSON calls to intercept: check their
empty and error states by hand (empty database or a filter with no results, a wrong id,
the server's validation errors) and screenshot them. List each state you checked in the
report.

## The state matrix (per component)

Every interactive component must define these. Missing states are bugs.

| State | Button | Input | Card / row | Toggle / chip | Link / nav item |
|---|---|---|---|---|---|
| Default | ✔ | ✔ | ✔ | ✔ | ✔ |
| Hover (pointer) | bg shift | border darker | subtle bg | bg shift | color/underline |
| Focus-visible | ring | ring + border | ring if clickable | ring | ring |
| Active / pressed | darker / scale .98 | — | — | — | — |
| Selected / current | — | — | highlighted bg | filled | `aria-current`, bold/accent |
| Disabled | 50% + no pointer | muted bg, no edit | dimmed | dimmed | not a link |
| Loading | spinner in place, width kept | — | skeleton | pending dot | — |
| Error | — | red border + message | inline error strip | revert + toast | — |
| Success | brief check / toast | ✓ optional | flash highlight | — | — |
| Read-only | — | plain text look | — | static label | — |

Rules:
- Loading buttons keep their width (no layout jump) and block double submit.
- Disabled buttons should explain why when it isn't obvious (helper text or tooltip:
  "Lengkapi alamat dulu").
- Hover never carries essential information (touch has no hover).

## Page/data states

Every list, table, chart, search and detail view needs:

| State | What to show |
|---|---|
| **First load** | skeleton matching the final layout (not a full-page spinner) |
| **Empty – first use** | icon + "Belum ada produk" + [Tambah produk] (the action that fills it) |
| **Empty – no results** | "Tidak ada hasil untuk 'kaos merah'" + [Reset filter], keep the filters visible |
| **Partial** | e.g. 1 item: layout still balanced (cards don't stretch to full width awkwardly) |
| **Many** | pagination / infinite scroll / virtualized table; counts ("312 produk") |
| **Error** | short message + [Coba lagi]; keep what was already loaded |
| **No permission** | explain + who to ask; hide actions the user can't do (keep existing permission logic) |
| **Offline** | banner "Kamu sedang offline" + queued actions, or a clear retry |
| **Stale / updating** | subtle refresh indicator; don't blank the content |

## Content edge cases

Design and test with:
- **Long text**: product names of 80+ chars, Indonesian compound words, long emails and
  URLs (`nama.sangat.panjang@perusahaan-contoh.co.id`), long person names
  ("Raden Mas Muhammad Yusuf Wicaksono Adiningrat").
- **Short text**: 1-character names, empty optional fields (don't render empty labels or
  "null").
- **Numbers**: `Rp9.999.999.999`, negative values (refunds), 0, decimals, percentages > 100%.
- **Counts**: 0, 1 (singular wording), 99+, 10.000+.
- **Dates/times**: today/yesterday/relative vs absolute, time zones (WIB/WITA/WIT), long
  month names.
- **Media**: missing image (fallback placeholder with the same aspect ratio), portrait vs
  landscape uploads, huge images.
- **User input**: emoji, HTML-like strings (must render as text), pasted line breaks.
- **Translations**: English strings are often 20–30% shorter than Indonesian; leave room.

## How each component should cope

| Component | Rule for long/extreme content |
|---|---|
| Card title | max 2 lines → `-webkit-line-clamp: 2`; full text in `title`/detail |
| Table cell | wrap text columns; truncate IDs/emails with ellipsis + tooltip; numbers never wrap (`white-space: nowrap`) |
| Button | never truncate. Keep labels short; allow wrapping only on mobile full-width buttons |
| Badge / chip | `white-space: nowrap`, max-width + ellipsis for user-generated values |
| Nav item | short labels by design; overflow into "Lainnya" menu, never overlap |
| Unbroken strings | `overflow-wrap: anywhere` on user content containers (emails, URLs, tokens) |
| Flex rows | `min-width: 0` on the flexible child so ellipsis works; `flex-wrap: wrap` for button groups |
| Grid cards | `minmax(min(100%, 220px), 1fr)` so one long card doesn't break the grid |
| Big numbers | `font-variant-numeric: tabular-nums`; shrink with `clamp()` in tight tiles; abbreviate (12,4 jt) where precision isn't needed, full value in tooltip |
| Images | fixed `aspect-ratio` + `object-fit: cover`; fallback background |

```css
.clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.user-content { overflow-wrap: anywhere; }
```

## Layers: Back, Esc, outside click, reopening

Menus, sheets, dialogs and photo viewers stack. Closing always takes the **top** layer only.

- **Esc, outside click and the Back button** (Android Back, browser Back) close the top layer
  before anything else; Back must not leave the page while a layer is open. In a SPA, push a
  history entry when a layer opens and close it on `popstate` (or use router state). Chrome on
  Android closes a native `<dialog>` with Back by itself; iPhone swipe-back and desktop Back don't.
- Outside click does not discard typed input: keep the dialog, or ask first.
- **Close, then reopen:** the page behind keeps its scroll position; lists and panels keep the
  selection, filter and tab; a form or panel meant to start fresh does start fresh (no old
  errors, no stale spinner, scrolled to its top).
- Two traps: a scroll lock with `body { position: fixed }` sends the page to the top on close
  (save `scrollY`, restore it), and a native `<dialog>` that stays in the DOM reopens scrolled
  where it was left (`scrollTop = 0` on open).
- Dropdowns inside a card or table with `overflow: hidden/auto` get cut off: render them in the
  top layer (`popover`, `<dialog>`, portal), flip them to the free side, cap the height.
- Open every menu, dropdown and dialog by hand once: bugs hide there more than on the page.

## Optimistic UI, undo and feedback timing

- < 100ms: feels instant, no indicator needed.
- 100ms–1s: subtle indicator (button spinner, row pending state).
- > 1s: skeleton/progress; > 10s: progress with explanation and the option to continue
  working.
- For safe, reversible actions (archive, mark as read, toggle), update the UI
  immediately, then sync; on failure revert and show an error toast.
- Prefer **Undo** in a toast over a confirmation dialog for reversible deletes
  ("Produk dihapus · Batalkan", 5–8s).
- Never leave the user wondering: every action gets visible feedback.

## Offline & slow network

- Show cached content with a "terakhir diperbarui" note rather than an empty page.
- Disable submit while offline, or queue and say so.
- Images: lazy-load with aspect-ratio placeholders; low-quality previews for big heroes.
- Test with `responsive_check.js --slow`.
- Installable apps: offline page, offline banner, cached data marked as old and the update
  prompt are in `pwa.md` (templates in `assets/pwa/`, checked by `pwa_check.js`).

## Bad-data test set

Put these through every list, card, title, table cell, toast and dialog:

| Input | Watch for |
|---|---|
| 200-character name without spaces | sideways scroll, buttons pushed out of a dialog |
| emoji (👨‍👩‍👧‍👦, flags) and Japanese text | clipped glyphs, cut in the middle of a character |
| quotes and `# % & ?` | broken URLs, file names, HTML shown as markup |
| `0` | treated as "empty" (`value || '-'` hides a real zero: use `??`) |
| empty list, thousands of items | blank box; frozen page without pagination or virtualization |
| broken image, empty (0-byte) file | broken icon, endless spinner, upload accepted silently |

`--stress` injects the long, emoji, Japanese and symbol strings. `state_check.js` tries 1 and
2,000 items. Zero, broken and empty files need real test data: add them by hand.

## Verify with the stress test

```bash
node <skill>/scripts/responsive_check.js --url http://localhost:8000 --paths / /produk /admin/pesanan --stress
```
The stress pass doubles every text, injects long unbroken words, a 200-character string,
emoji, Japanese text, quotes and symbols, and `9.999.999.999` numbers, fills inputs with long values, then reports overflow, overlaps and clipped text
and saves `*-stress.png` screenshots. Fix with the rules above until the layout holds.
Also manually open each list with 0 items and with an error (stop the API, or use a
query that returns nothing).

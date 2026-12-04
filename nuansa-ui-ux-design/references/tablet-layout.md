# Tablet & Large-Screen Layout

Tablets are not stretched phones and not small desktops. A phone layout blown up to 820px
gives one long column of giant cards and wasted space; a desktop layout squeezed down gives
hover-only actions and tiny targets. This reference adds the missing middle: **choose the
layout from the space available, keep the same content and routes, and keep it touch-first.**

It extends `mobile-app.md` (phone patterns) and `layout-system.md` (grid, container,
collapse table). Reusable CSS: `assets/ui-adaptive.css`. Checked by `scripts/device_check.js`.

## Contents
- Size classes (decide from width and height, not device names)
- Navigation per size class
- Canonical layouts: list–detail, supporting pane, feed
- Content width limits (stop the stretch)
- Dialogs, sheets and side sheets
- Touch, pointer and keyboard on tablets
- Orientation, split screen and foldables
- Components that adapt to their container
- Sizes to test
- Self-check

---

## Size classes

Decide layout by the **window**, never by user agent or "is tablet". An iPad in split view
is 500–700px wide; a phone in landscape is 850px wide but only 390px tall.

| Class | Width | Typical window | Layout |
|---|---|---|---|
| **Compact** | < 640px | phones portrait | one pane, bottom nav, sheets |
| **Medium** | 640–1023px | tablet portrait, foldable open, split view, large phone landscape | one pane with wider content or a 2-col grid; nav rail |
| **Expanded** | ≥ 1024px | tablet landscape, laptop, desktop | two panes (list–detail, main + side); rail or sidebar |

Plus one height rule: **short height** (< 500px, phones in landscape). Fixed bars together
take at most ~25% of the height there; drop the large title, hide the bottom nav while
scrolling down, never stack a sticky header, sticky tabs and a sticky CTA.

These use the skill's breakpoints (`sm 640`, `md 768`, `lg 1024`, `xl 1280`;
`design-tokens.md`). Write mobile-first: compact styles without a query, then
`@media (min-width: 640px)` and `@media (min-width: 1024px)`.

## Navigation per size class

Same destinations, same order, same icons and labels in every class; only the container changes.

| Class | Navigation | Notes |
|---|---|---|
| Compact | bottom nav (3–5 items) or top bar + drawer | `mobile-app.md` → Bottom navigation |
| Medium | **navigation rail** on the left: 72–80px wide, icon 24px + label 12px under it, items 56px tall | main create action as the first item of the rail (FAB-style), not floating over content |
| Expanded | rail, or the full sidebar (240–280px) when there are > 5 destinations or groups | admin panels keep their sidebar (`admin-panel.md`) |

- **Never show two navigations at once** (bottom nav + rail, rail + hamburger for the same items).
- The rail is the bottom nav turned sideways: active item as the same soft pill, same
  `aria-current="page"`, labels kept (icon-only rails need very familiar icons + `aria-label`).
- For app-like UIs with a tablet layout, switch bottom nav → rail at **640px**. Sites
  without a rail keep the default from `mobile-app.md` (bottom nav until 1024px).
- `body.has-bottom-nav` padding only applies while the bottom nav is visible; with the rail,
  content gets `padding-left` of the rail width instead.

```css
/* assets/ui-adaptive.css has the full version */
.nav-rail { display: none; }
@media (min-width: 640px) {
  .nav-rail { display: flex; flex-direction: column; gap: var(--space-1); position: fixed; inset: 0 auto 0 0;
    width: 80px; padding: max(var(--space-3), env(safe-area-inset-top)) var(--space-2) var(--space-3); background: var(--color-surface); border-right: 1px solid var(--color-border); }
  .app-adaptive .bottom-nav { display: none; }
  .app-adaptive { padding-left: 80px; }
  body.has-bottom-nav.app-adaptive { padding-bottom: 0; }
}
```

## Canonical layouts

Pick one per screen. They cover almost every app screen at tablet size.

### 1. List–detail (inbox, orders, contacts, chats, products in admin)

| Compact | Medium | Expanded |
|---|---|---|
| list screen → tap → detail screen with back | list full width, or two panes if the list fits in ≤ 320px | list 320–380px + detail fills the rest |

- **The URL is the source of truth.** `/pesanan/42` shows the detail with the list beside it
  on expanded, and only the detail (with back) on compact. Rotating or resizing never loses
  the selection, the scroll position of the list or typed input.
- The selected row is highlighted (soft pill/background + `aria-current="true"`).
- Empty detail pane: one quiet line + icon ("Pilih pesanan untuk melihat detail"), never a
  blank white area; or open the first item automatically when that's what users want.
- The back button exists only in the one-pane layout; in two panes the list is the back.
- Each pane scrolls on its own (`overflow: auto; min-height: 0` on the panes,
  `height: 100dvh` on the shell); the page itself doesn't scroll.

### 2. Supporting pane (main + filters / cart summary / properties / help)

| Compact | Medium | Expanded |
|---|---|---|
| main only; supporting content in a bottom sheet or below | same, or side panel when it's essential | main + side pane 280–360px |

The supporting pane never takes more than ~1/3 of the width. Sticky (`position: sticky; top`)
when it holds the action (checkout total, "Simpan").

### 3. Feed / collection grid (products, articles, photos, dashboard tiles)

Columns follow the space, not the device: `grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr))`.
Expected result: 2 compact cards on phones (or 1 for rich cards), 3 on tablet portrait,
4–5 on landscape. A tablet showing one 760px-wide card per row is a bug.

## Content width limits (stop the stretch)

On tablets, the most common "berantakan" is content that stretches edge to edge.

| Content | Max width |
|---|---|
| Reading text (paragraphs, articles, help) | 65–75 characters (≈ 680px at 16px) |
| Forms | 560–640px, centered or left-aligned in the main pane; 2 columns only for related short fields (city + postal code) at ≥ 768px |
| Single cards / settings lists in one column | 720px; past that, switch to a grid or a two-pane layout |
| Full-width buttons | only on compact; from 640px buttons take their natural width (min 120px) |
| Empty / error states | 400–480px centered block |
| Dialogs | 480–640px |

Utility classes in `assets/ui-adaptive.css`: `.measure` (reading), `.form-width`, `.stack-width`.

## Dialogs, sheets and side sheets

| Content | Compact | Medium / Expanded |
|---|---|---|
| Short confirm | centered dialog (full width minus 16px margins) | centered dialog 400–480px |
| Action list ("Bagikan", "Urutkan") | bottom sheet | popover/menu anchored to the button |
| Form (create/edit) | full-screen sheet or bottom sheet to 90dvh | centered dialog 560–640px, or **side sheet** 400–480px from the right on expanded when the list behind stays useful |
| Filters | bottom sheet | supporting pane or side sheet |

A bottom sheet stretched to 1024px wide looks broken: from 640px cap it (`max-width: 640px;
margin-inline: auto`) or switch to a dialog.

## Touch, pointer and keyboard on tablets

Tablets are touch first, but many have a trackpad or keyboard attached.

- Touch targets stay ≥ 44px on every size class (≥ 24px is the WCAG minimum, not the goal).
- **No hover-only actions.** Row actions revealed on hover must be visible (or reachable via
  a kebab menu) where `@media (hover: none)`. Tooltips must also show on long-press/focus.
- Hover styles only under `@media (hover: hover)` so a tap doesn't leave a "stuck" hover.
- Keyboard: visible focus ring, Tab order follows the panes left → right, Esc closes sheets.
- Pointer type for density: `@media (pointer: coarse)` keeps controls at 44px even at
  expanded width; `(pointer: fine)` may use the 40px default.

## Orientation, split screen and foldables

- **Never lock orientation** and never show "please rotate your device" (WCAG 1.3.4), except
  where the content truly needs one (a game, a camera scanner).
- Layout reacts to width and height, not to `orientation: portrait`.
- Rotation keeps state: scroll position, form input, selection, open sheet.
- Use `100dvh` (or `100svh` for heroes), never `100vh` for full-height shells.
- Split view gives the app 1/3–2/3 of a tablet: it must work at 320–700px wide with a
  tall height (it's just compact/medium).
- Foldables: open inner screen ≈ 670–900px wide, almost square; treat it as medium/expanded.
  Keep important content away from the fold when `@media (horizontal-viewport-segments: 2)`
  matches (two-pane layouts naturally split there). Optional; don't build special UIs.
- Landscape phone: safe areas are on the left and right (notch) —
  `padding-inline: max(var(--space-4), env(safe-area-inset-left))`.

## Components that adapt to their container

A card or list row may live in a 320px list pane and in a 900px main pane on the same
screen. Make components respond to **their container**, not the viewport:

```css
.card-host { container-type: inline-size; }
@container (min-width: 480px) {
  .row-card { grid-template-columns: 56px minmax(0, 1fr) auto; }   /* media · text · actions in one row */
}
```

Use media queries for the page shell (nav, panes) and container queries for components.

## Sizes to test

`device_check.js` emulates these devices (touch, pixel ratio, mobile browser; `--list`).
The default set covers two phones, a phone in landscape, the small tablet, iPad mini and
iPad Air in both orientations and iPad Pro in landscape; `--devices all` runs every row.

| Group | Devices (CSS px) |
|---|---|
| Phones | 360×780 (small Android), 390×844 (iPhone 14/15), 412×915 (Pixel / Galaxy S) |
| Phone landscape | 844×390 |
| Small tablet / split view / foldable | 600×960, 640×1024 (Galaxy Tab S9) |
| Tablet portrait | 768×1024 (iPad mini/9.7"), 820×1180 (iPad Air) |
| Tablet landscape | 1024×768, 1180×820, 1366×1024 (iPad Pro 12.9") |

## Self-check

- [ ] Each screen is in one canonical layout per size class (written in the UX brief).
- [ ] One navigation visible at a time; same destinations and order on every class.
- [ ] At 820×1180 and 1180×820 nothing is a single stretched column of giant cards,
      paragraphs stay ≤ 75ch and forms ≤ 640px.
- [ ] List–detail keeps the selection and scroll position on rotate/resize; the URL opens the right state.
- [ ] Empty detail pane has a quiet placeholder.
- [ ] Bottom sheets are capped or become dialogs from 640px.
- [ ] Every hover-revealed action is reachable on touch; targets ≥ 44px.
- [ ] Short height (844×390): fixed bars ≤ 25% of the height; the form field in focus is visible.
- [ ] No orientation lock, no `100vh` shells, safe areas respected in landscape.
- [ ] `device_check.js` passes.

# Responsive — adapt the layout, don't squeeze it

The two failures this file prevents:

1. **Luber (overflow):** something is wider than the screen, so the page scrolls sideways,
   text runs off the edge or cards stick out.
2. **Dipaksakan (forced):** the desktop layout is kept and shrunk: three columns squeezed
   onto a tablet, two columns of sentences on a phone, tiny type, a sidebar still eating a
   third of the screen, buttons crammed into one row.

The rule: **each device gets its own arrangement of the same content.** Change the
structure (columns, navigation, where actions sit), not just the size. Read this before
writing any layout CSS, and verify with `scripts/responsive_check.js` (5 widths, reports
overflow and forced-desktop layouts).

## Contents
- Device tiers
- The anti-luber baseline (paste first)
- What changes per tier
- Overflow: causes and fixes
- Forced layouts: signs and fixes
- Intrinsic layouts (fewer breakpoints)
- Tablet: the forgotten size
- Self-check

---

## Device tiers

The tiers follow the size classes in `tablet-layout.md` (compact < 640, medium 640–1023,
expanded ≥ 1024) and the skill's breakpoints (`sm 640`, `md 768`, `lg 1024`, `xl 1280`).

| Tier | Size class | Widths | Check at | Typical layout |
|---|---|---|---|---|
| Phone | compact | < 640 | 360, 375 | 1 column, bottom/drawer nav, full-width actions; 2-col only for small tiles |
| Tablet portrait | medium | 640–1023 | 768 | 2 columns, nav rail (72–80px) or drawer, no permanent full sidebar |
| Tablet landscape / small laptop | expanded | 1024–1279 | 1024 | Desktop structure, fewer columns (8/4 not 3+6+3), rail or compact sidebar |
| Desktop | expanded | ≥ 1280 | 1280, 1440 | Full grid, container capped at 1200–1440px |

Mobile-first: write the phone layout as the default CSS, then add `min-width` media
queries that **add** columns. Desktop-first CSS (`max-width` overrides) is how layouts end
up forced: every desktop rule leaks down unless someone remembered to undo it.

Breakpoints come from the content: add one where the layout starts to look wrong while
dragging the window, not at a device's exact width. The tiers above are where to *check*.

## The anti-luber baseline (paste first)

Most overflow comes from a handful of defaults. Put this in the base CSS of every project
(`assets/starter/nuansa.css` already has the equivalent):

```css
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; overflow-wrap: break-word; }          /* long words/URLs wrap */
img, svg, video, canvas, iframe { display: block; max-width: 100%; height: auto; }
input, select, textarea, button { font: inherit; max-width: 100%; }
table { border-collapse: collapse; }
pre, code { white-space: pre-wrap; overflow-wrap: anywhere; }

/* Flex and grid children refuse to shrink below their content by default: */
.flex > *, .grid > *, [class*="col"], .card, .main { min-width: 0; }
.grid { display: grid; grid-template-columns: minmax(0, 1fr); }  /* not 1fr: that's minmax(auto, 1fr) */
```

And in the `<head>`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

Never `maximum-scale=1` or `user-scalable=no`, and **never `body { overflow-x: hidden }`
as the fix**: it hides the symptom, breaks `position: sticky`, and the cut-off content
is still cut off. Find the element and fix it (`responsive_check.js` names it).

## What changes per tier

| Element | Phone | Tablet portrait (768) | Tablet landscape (1024) | Desktop |
|---|---|---|---|---|
| Main nav (site) | hamburger → full-screen or drawer menu | hamburger or 4–5 inline links | inline links | inline links + CTA |
| Admin sidebar | off-canvas drawer (or bottom nav for ≤ 5 items) | drawer or 72–80px nav rail | rail, or 220–240px sidebar | 240–280px sidebar |
| Page header | title, then actions full-width below (or one primary + "⋯") | title left, 1–2 actions right | split header | split header |
| Card / feature grid | 1 column (2 for tiny tiles) | 2 columns | 3 columns | 3–4 columns |
| KPI / stat tiles | 2 × 2 compact, or a horizontal scroller | 2 or 4 across | 4 across | 4 across |
| Bento 8/4 | stacked, most important first | stacked or 6/6 | 7/5 or 8/4 | 8/4 |
| Hero text + visual | stacked; decorative visual hidden or small | stacked, visual below | side by side | side by side |
| Form | 1 column, full-width fields, sticky submit if long | 1–2 columns | 2 columns | 2 columns, max ~720px wide |
| Button pair | stacked full-width, primary on top (or bottom in thumb zone) | inline, right-aligned | inline | inline |
| Filters / toolbar | search full-width + "Filter" button opening a sheet | search + 2 filters + "More" | inline | inline |
| Data table | row-cards, or scroll inside its card | scroll inside its card, optional columns hidden | full table | full table |
| Modal | bottom sheet or full-screen, scrolls inside | centered dialog 480–640px (sheets capped at 640px) | centered dialog or side sheet | centered dialog or side sheet |
| Tabs / chips | horizontal scroller with edge fade (`ui-scroll.js`) | scroller or full row | full row | full row |
| Headline | `clamp()`: big but fits in ≤ 3 lines | | | |

Keep across tiers: **reading order** (title → key value → action), the **left gutter**
(16px phones, 24–32px tablets), and every feature. Nothing is removed on mobile; it moves
behind a menu, sheet, "More" or a scroller.

## Screen sweep before calling it done

Build for 360px, then squeeze to 320px, then go up to tablet and desktop. Final check:
`--matrix` = 320, 360, 390, 768, 1024, 1366, 1920 and a phone on its side (844×390).

- **Sideways phone** is short, not wide: it needs its own arrangement (two columns, compact
  bars), not the tablet layout.
- **Floating layers** (bottom bar, FAB, toast, side panel, cookie bar) never cover each other
  or the last row of content: give them one stacking order and reserve their space
  (`composition.md`).
- **iPhone safe areas:** `env(safe-area-inset-*)` on fixed bars; `dvh`, not only `vh`.
- Then open every screenshot. A passing script does not mean a tidy screen.

## Overflow: causes and fixes

`responsive_check.js` prints the outermost element causing `horizontal overflow`. Match it:

| Cause | Fix |
|---|---|
| Fixed `width: 600px` / `min-width: 500px` on a box | `width: 100%; max-width: 600px` |
| Flex/grid child with long content won't shrink | `min-width: 0` on the child; grid tracks `minmax(0, 1fr)` |
| `grid-template-columns: repeat(3, 1fr)` with no breakpoint | `repeat(auto-fit, minmax(min(100%, 280px), 1fr))` |
| `white-space: nowrap` on a label/title | allow wrap, or `overflow: hidden; text-overflow: ellipsis` + `title` |
| Long URL, email, order id, token | `overflow-wrap: anywhere` on that element |
| `width: 100vw` (includes scrollbar width) | `width: 100%` |
| Image/iframe/video with fixed width | baseline `max-width: 100%; height: auto`; iframes `aspect-ratio: 16/9; width: 100%` |
| Wide table straight in the page | wrap in `.table-wrap { overflow-x: auto }` inside its card, or row-cards on phones |
| Too many buttons/chips in one row | `flex-wrap: wrap`, a scroller, or collapse extras into "⋯" |
| Negative margins / `left: -20px` decoration | `overflow: clip` on the decorated section (not on body) |
| Absolutely positioned badge/menu past the edge | anchor inside the box; dropdowns flip/align to the viewport edge |
| Padding added to a `width: 100%` element | `box-sizing: border-box` (baseline) |
| Big fixed `font-size` on headings/numbers | `font-size: clamp(1.75rem, 1.2rem + 3vw, 3.5rem)`; large numbers `clamp()` too |
| Code block | `white-space: pre-wrap` or scroll inside the block |
| Third-party widget (map, embed, chat) | wrap: `max-width: 100%; overflow: hidden` on its container |

Then run with `--stress` (long names, big numbers, long words) to catch overflow that
only appears with real data.

## Forced layouts: signs and fixes

These don't scroll sideways, so they slip through, but they are what makes a mobile or
tablet view look "dipaksakan". `responsive_check.js` reports the first three as `forced
desktop layout`; check the rest on the screenshots.

| Sign | Fix |
|---|---|
| Sentences in columns narrower than ~200px (150px on phones) | fewer columns at that width: 1 on phones, 2 on tablets |
| Text below 12px on a phone ("so it fits") | body ≥ 14px, inputs 16px; re-arrange instead of shrinking |
| Desktop sidebar beside the content on a phone or 768 tablet | drawer / nav rail / bottom nav below 1024px |
| 3–4 buttons squeezed into one row, labels truncated to "Simp…" | primary + "⋯" menu, or stacked full-width |
| Page header title wrapped into 3 lines beside 3 buttons | stack: title row, then actions row |
| Cards with equal fixed height cutting text, or huge empty gaps | `height: auto`; equal height only within a row (`align-items: stretch`) |
| Stats grid of 4 squeezed into 4 tiny columns | 2 × 2, or horizontal scroller with snap |
| Hero image shrunk to a postage stamp beside the headline | stack; hide if purely decorative |
| Split 50/50 form + illustration on a phone (auth pages) | form only, full width; illustration hidden or a small top banner |
| Hover-only actions (row actions appear on hover) | always visible on touch: `@media (hover: none)` shows them |
| Fixed `height: 100vh` hero cutting content on short phones | `min-height: 100dvh` or no fixed height |
| Sticky header + sticky filters + bottom nav leaving a sliver of content | at most one sticky bar on phones besides the bottom nav |
| Desktop dropdown menus with many levels | a drawer with accordion groups |
| Modal wider than the phone or taller with no inner scroll | bottom sheet, `max-height: 90dvh; overflow-y: auto` |

## Intrinsic layouts (fewer breakpoints)

Layouts that adapt to the space they're in break less than a pile of media queries:

```css
/* Card grids: as many ≥ 280px columns as fit, never wider than the screen */
.auto-grid { display: grid; gap: var(--gutter); grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }

/* Two areas side by side when there's room, stacked when not — no media query */
.sidebar-layout { display: flex; flex-wrap: wrap; gap: var(--gutter); }
.sidebar-layout > :first-child { flex: 1 1 260px; }
.sidebar-layout > :last-child  { flex: 999 1 480px; min-width: 0; }

/* Fluid type and spacing */
h1 { font-size: clamp(2rem, 1.4rem + 3vw, 3.5rem); line-height: 1.1; }
.section { padding-block: clamp(3rem, 2rem + 5vw, 8rem); }

/* Components that live in both a wide main column and a narrow sidebar: container queries */
.card-host { container-type: inline-size; }
@container (max-width: 360px) { .product-card { grid-template-columns: 1fr; } .product-card .actions { flex-direction: column; } }
```

Use container queries for reusable components (cards, list items, toolbars) that appear in
different column widths; use media queries for page-level structure (nav, sidebar, grid).

## Tablet: the forgotten size

Most "responsive" work is tested on a phone and a laptop. 640–1023px then gets either the
phone layout stretched (one giant column of cards with huge images) or the desktop layout
squeezed (sidebar + three columns). `tablet-layout.md` covers the stretched-phone side in
depth (rail, list–detail, width limits, sheets, orientation; checked by `device_check.js`);
this file covers the squeezed-desktop side. Both apply:

- **Navigation:** nav rail (72–80px, `tablet-layout.md`) or drawer. A full sidebar at 768
  leaves ~500px for content.
- **Grids:** 2 columns for cards and forms; KPI tiles 2 or 4 across.
- **Content width:** cap single-column reading content at ~680px and center it, so lines
  don't stretch to 100+ characters.
- **Touch:** tablets are touch devices: 44px targets, no hover-only actions.
- **Landscape (1024):** the desktop structure can start here, but use fewer columns than
  at 1440 (8/4 instead of 3/6/3) and a compact sidebar.

## Self-check

- [ ] Base CSS has the anti-luber baseline; no `body { overflow-x: hidden }` used as a fix.
- [ ] Layout CSS is mobile-first (`min-width` queries add columns).
- [ ] Tablet rules from `tablet-layout.md` hold too (no stretched phone column, rail not
      bottom nav + sidebar, width limits); `device_check.js` for app-like UIs.
- [ ] `responsive_check.js` (default widths 375, 768, 1024, 1280, 1440) reports no
      `horizontal overflow` and no `forced desktop layout` on any page.
- [ ] `--stress` holds: long names, big numbers and long words wrap or truncate cleanly.
- [ ] `--matrix` is clean, including 320px and 844×390.
- [ ] Looked at every screenshot, especially **768 and 1024**: each tier has its own
      arrangement, not a stretched phone or squeezed desktop.
- [ ] Phone: one column of text, nav in a drawer/bottom bar, actions reachable, no text
      under 12px, nothing hover-only.
- [ ] Every feature still reachable on every tier (moved behind menus or sheets, not removed).

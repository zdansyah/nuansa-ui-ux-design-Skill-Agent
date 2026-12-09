# Visual Fundamentals — the five rules that turn "berantakan" into "rapi"

These are the rules UI/UX designers teach first, because they fix most messy designs on
their own. Each one below has a concrete number, how to apply it in code, and what
`scripts/responsive_check.js` reports when it's broken. They're **invariants**: every
direction and preset follows them (`design-direction.md` decides the look, not these).

| # | Rule | Concrete target | Checked by `responsive_check.js` |
|---|---|---|---|
| 1 | Grid + multiples of 4/8 | 12-col grid; spacing 4, 8, 12, 16, 24, 32, 48, 64… | off-scale spacing values, near-miss alignment |
| 2 | Generous whitespace | card padding 16–24px; sections 64–128px apart; ≥ 40% quiet space in the first screen | quiet space measured on the screenshot (< 35% = crowded), text budget |
| 3 | Visual hierarchy | users get the key info, the main action and the supporting info without reading the page; one primary action; h1 > h2 > h3 | title and main action in the first screen, "seen first" top 3, competing primaries, heading order |
| 4 | Color 60-30-10 | ~60% neutral, ~30% surfaces/tints/text, ~10% accent | accent share > 25%, > 2 accent hues |
| 5 | 1–2 font families | one family (or heading + body pair); 6–8 sizes; 2–3 weights | families, sizes, weights |

## Contents
- 1. Grid and multiples of 4/8
- 2. Whitespace
- 3. Visual hierarchy
- 4. Color: the 60-30-10 rule
- 5. Typography: 1–2 families, one scale
- Fixing a messy page in order
- UX first, UI second

---

## 1. Grid and multiples of 4/8

- Every padding, margin and gap comes from the spacing scale: **4, 8, 12, 16, 20, 24,
  32, 40, 48, 64, 96, 128**. Half-steps (6, 10, 14) only inside small badges, chips and
  counters. 5, 7, 9, 11, 13, 15, 17, 19, 22, 27px are bugs, not choices.
- Sizes of controls follow the same scale: heights 32/40/48, icons 16/20/24, avatars
  24/32/40/48, radius from the radius tokens.
- Layout on a 12-column grid inside one container (`layout-system.md`); blocks start and
  end on column lines, edges line up exactly.
- In code: spacing only via tokens (`var(--space-4)`, Tailwind `p-4`, Bootstrap `p-3`).
  A raw `px` value in a component is a review comment.

The checker lists each off-scale value with how often it's used and an example element.
Fix the most frequent first; they usually come from 2–3 old classes.

## 2. Whitespace

*Not every area has to be filled.* Planned empty space separates information and makes
the screen comfortable. Whitespace is what makes a page look expensive; messy pages are
usually *crowded*, not ugly.

- Measured: `responsive_check.js` reports the share of **quiet space** in the first screen
  (flat 16px blocks on the screenshot, empty tail below short pages ignored). Calm pages
  measure 55–80%; dense ones 15–30%. Below 35% with real content is flagged.

- Inside a group < between groups < between sections, each step ~2–3× larger
  (e.g. 8 → 16–24 → 64–96).
- Balance matters as much as the values: no gap ≥ 2.5× its neighbors without a section
  start, no rounded surfaces touching, leftover height on app screens given to one element,
  bottom bars in one rhythm (`composition.md`, checked by `composition_check.js`).
- Card padding 16–20px on mobile, 20–24px on desktop. Section padding 48–64px mobile,
  64–128px desktop.
- Don't fill space for the sake of it: no decorative dividers, background stripes or
  filler text to "balance" an empty area. If a card feels empty after cutting text, make
  the remaining content bigger or the card smaller (`content-clarity.md`).
- Line length 60–75 characters for paragraphs; line-height 1.5–1.7 for body.

## 3. Visual hierarchy

The eye should know in one second: what is this page, what matters most, what do I do.
Users get the most important information, the main action and the supporting information
**without having to read the whole page**.

- Measured: the page title must be in the first screen, and on desktop the main action
  too. `responsive_check.js` prints **"seen first"**: the three most prominent elements
  (size × weight × contrast, filled buttons and big images weigh more). Read it like a
  user would: "1) Pesanan 2) Rp1,2 jt 3) Tambah pesanan" is right; "1) banner 2) KOPI
  TERENAK!!! 3) Daftar member" means the hierarchy is upside down.

- **One primary action per view** (filled accent button). Everything else is secondary
  (outline), ghost or a link. Repeating the same action in a list ("Beli" on every card)
  is still one action. Four colorful buttons side by side = no hierarchy.
- **Headings step down**: h1 > h2 > h3 in size; the page title is ≥ 1.5× body size (or
  clearly bolder). A shouting second headline bigger than the h1 is a bug.
- Show importance with, in this order: **size → weight → color/contrast → position →
  space around it**. Not with borders, shadows, ALL CAPS, exclamation marks or icons on
  everything.
- Per card: 2–3 text sizes at most (title, value, meta). Meta text is smaller *and* muted.
- Squint test on the screenshot: the blurred page should still show 1 focal point,
  then 2–3 secondary areas.

## 4. Color: the 60-30-10 rule

| Share | Role | In UI terms |
|---|---|---|
| ~60% | dominant | page background, large neutral areas (white, off-white, near-black in dark mode) |
| ~30% | secondary | cards/surfaces, soft tints, text, borders, secondary buttons |
| ~10% | accent | primary buttons, active states, links, one highlight per screen, key chart series |

- **One brand accent** (plus at most one secondary color for a duo/brand style). Status
  colors (success/warning/danger/info) are extra but stay small: badges, icons, inline
  messages.
- Large areas (hero, card grids, headers) are neutral or a soft tint of the accent, not
  the saturated accent. A saturated hero is fine only as a deliberate "brand-saturated"
  direction, and then everything else on the page goes neutral.
- Don't give every card its own color. Use one tint system at the same lightness if
  categories need color (`style-presets.md` → Pastel Blocks).
- Gradients: at most one, subtle, in brand hues, not across the whole page.
- Contrast still applies: text ≥ 4.5:1, UI parts ≥ 3:1 (`accessibility.md`).

The checker samples the painted backgrounds of the first screen and reports the split as
neutral / tint / accent. It flags a strong accent over ~25% of the screen and more than 2
competing accent hues. Images are ignored. Mark a deliberate exception (an embedded map,
a brand illustration block) with `data-no-design-check`.

## 5. Typography: 1–2 families, one scale

- **One family** for the whole UI is the safe default. **Two at most**: a display face for
  headings + a text face for body (e.g. a serif display + sans body). A monospace is
  allowed for code and tabular numbers only.
- Buttons, inputs and selects must inherit the font (`font: inherit`). Otherwise the
  browser shows Arial/system fonts and you silently have a third family.
- **One type scale** of 6–8 steps from tokens (12, 14, 16, 18, 20, 24, 30, 36–48 display).
  No 13/15/17/19/21/23px one-offs.
- **2–3 weights**: regular (400) + medium/semibold (500/600) + bold (700). Thin (100–300)
  and black (800–900) only for a deliberate display style, and then for headings only.
- Load only the weights you use (≤ 4 font files, `performance.md`).

## Fixing a messy page in order

1. Tokens first: spacing scale, type scale, font families, color roles
   (`design-tokens.md`).
2. Replace every raw value with a token (the checker's off-scale list is your to-do list).
3. Pick the one primary action per view; demote the rest.
4. Repaint large areas neutral; keep the accent for actions and highlights.
5. Cut text and decoration (`content-clarity.md`), then add whitespace between groups.
6. Re-run `responsive_check.js` until the design lines are clean, then judge the
   screenshots: the script catches broken rules, not taste.

## UX first, UI second

These five rules are **UI** (how it looks). They can't save a confusing flow. Before
styling, do the **UX** part: who the users are, their top tasks, how many steps each task
takes, and what each screen is for (`ux-flows.md`, `heuristics.md`). A tidy page on the
wrong path still fails; a clear path with a messy look loses trust. Do both, in that order.

# Product Design Standards — the default values in one place

One sheet with the default for every element. Use these values unless the project's
design system or the chosen design direction says otherwise, and then change them **once,
in the tokens**, never per page. Other references explain the why and show code; this
sheet is the single source for the numbers. If a number elsewhere disagrees, this sheet wins.

These are synthesized starting points, not rules from one designer or one company. They
match common practice in well-made product UIs.

## Contents
- The standards at a glance
- 01 Design philosophy
- 02 Visual foundation
- 03 Component system
- 04 UX logic & behavior
- 05 Responsive & accessibility
- 06 Audit & quality gate

---

## The standards at a glance

| Element | Default | Details | Checked by |
|---|---|---|---|
| Spacing | 4, 8, 12, 16, 24, 32, 48 (sections 64, 96, 128; 20 and 40 only inside components) | `visual-fundamentals.md` §1 | `responsive_check.js` off-scale spacing |
| Composition | gap matches the relationship (4–8 parts · 8–16 items · 24–32 groups · 48+ sections); no gap ≥ 2.5× its neighbors without a section start; rounded surfaces ≥ 8px apart; app screens: one element absorbs leftover height, last group 12–16px above the bottom stack, stack items 12px apart; every surface on the gutter | `composition.md` | `composition_check.js` |
| Grid | one container (1200–1280px), 12 columns on desktop, columns follow the content (`auto-fill, minmax()`) | `layout-system.md` | near-miss alignment |
| Typography | body 16px public / 14–15px dense admin, never < 12px; 1–2 families; 6–8 sizes; 2–3 weights; line-height 1.5–1.6 body, 1.1–1.3 headings | `visual-fundamentals.md` §5 | families, sizes, weights, heading order |
| Icons | one family, 16 / 20 / 24px, one stroke (1.5–2), `currentColor` | `components.md` → Icons | icon sources, sizes, strokes |
| Card | one radius per product, default 8–12px (sharp 4–6 or round 16–24 only by design direction); padding 16px phones / 24px desktop; border **or** soft shadow, not both | `components.md` → Card | card text budget, button pairs |
| Color | semantic tokens (primary, surface, text, muted, border, success, warning, danger, info); 60-30-10; text ≥ 4.5:1, UI ≥ 3:1 | `design-tokens.md`, `visual-fundamentals.md` §4 | accent share, accent hues, axe contrast |
| Border | 1px, one border token (+ one stronger); no double borders; prefer space over dividers | `layout-system.md` | screenshots |
| Buttons | heights 40 (default) / 32 (small) / 48 (large, hero); horizontal padding 16 / 12; icon left, 16–20px, 8px gap; one radius; one primary per area | `components.md` → Button, Action pair | cramped, uneven rows, heights/corners per page and across pages, competing primaries |
| Forms | label above the field (≤ 3 words), hint below, error below in danger color + `aria-invalid`; inputs as tall as buttons; one column on phones; inputs ≥ 16px text on mobile | `components.md` → Form field | `state_check.js` empty submit, axe labels |
| Modal | design-system dialog, never `alert/confirm/prompt`; 480–640px wide on desktop, full width or bottom sheet on phones; title + close; actions bottom right; Esc and backdrop close; focus moves in and returns | `components.md` → Modal, `native-ui.md` | `state_check.js` modals, native dialog scan |
| Tables | text left, numbers right with tabular figures, actions last; header 12–13px muted; rows 48–56px; mobile: stacked rows or scroll inside the card | `components.md` → Table, `layout-system.md` | overflow, number formatting |
| Responsive | mobile-first; tested at 375, 768, 1024, 1280, 1440px; each tier re-arranged, not shrunk; no horizontal page scroll; text ≥ 12px on phones; touch targets ≥ 44px (min 24) | `responsive.md`, `layout-system.md`, `mobile-app.md` | `responsive_check.js` |
| Tablet | size classes compact < 640 / medium 640–1023 / expanded ≥ 1024; bottom nav → rail (80px) at 640; list–detail from 1024 (list 320–380px); reading text ≤ 70ch, forms ≤ 640px, single-column cards ≤ 720px; sheets capped at 640px; no hover-only actions; no orientation lock | `tablet-layout.md` | `device_check.js` |
| PWA | manifest (name, short_name ≤ 12, start_url, standalone, background = page bg, theme = app bar), icons 192 + 512 + 512 maskable + apple-touch 180; service worker: pages network first → offline page; install, update and offline in the design system | `pwa.md` | `pwa_check.js` |
| States | loading (skeleton), empty (message + action), success (toast), error (message + retry), disabled (looks disabled, says why), hover / focus / active | `states-and-edge-cases.md` | `state_check.js` |

## 01 Design philosophy

Five principles behind every decision; each has a test:

| Principle | Test |
|---|---|
| **Usability** | Every button says what it does and reacts; every action gets a response; nobody wonders what happened. |
| **Simplicity** | Nothing on the screen can be removed without losing information the user needs. |
| **Clarity** | Plain words, short labels, numbers instead of sentences; no jargon. |
| **Consistency** | The same thing looks and behaves the same on every page (one Button, one Card, one icon set). |
| **Hierarchy** | Users see the key info, the main action and the supporting info without reading the page ("seen first"). |

Plus the skill's own one-line test: *bersih, rapi, tidak kebanyakan teks.*

## 02 Visual foundation

Grid, spacing, typography, color, border, radius and whitespace: the values above, as
tokens. Whitespace target: ≥ 40% quiet space in the first screen (measured). Radius has
three tokens at most (control, card, pill) and they don't change between pages.

## 03 Component system

Button, form field, modal, sidebar, table, card, navigation, toast, tabs, chips, badges,
empty state: built once with variants and every state, used everywhere. Position rules:

- Page header: title left, primary action right (on phones: below the title, full width
  if it's the only action).
- Dialog/form footer: secondary left of primary, right-aligned on desktop; stacked full
  width on phones with the primary on top.
- Card actions: bottom of the card, equal height; in narrow cards icon + primary.
- Destructive actions: last, separated, always confirmed with a design-system dialog.
- Sidebar: grouped with labels, active item as a soft pill, icons from the one set at 20px.

## 04 UX logic & behavior

User flow before pixels (`ux-flows.md`); every action has feedback (toast, inline message,
state change within 100ms); validation inline, as the user leaves a field and on submit;
confirmation only for destructive or irreversible actions, with the object named
("Hapus produk *Kaos Polos*?"); errors say what happened and what to do; empty states say
what's missing and offer the first action (`states-and-edge-cases.md`).

## 05 Responsive & accessibility

Mobile-first; 375 / 768 / 1024 / 1280 / 1440 checked, each with its own arrangement
(`responsive.md`); phones and tablets in both orientations on
emulated devices for app-like UIs (`device_check.js`); keyboard reaches everything with a visible
focus ring; contrast 4.5:1 text, 3:1 UI; touch targets ≥ 44px; labels on every input;
`aria-label` on icon-only buttons; reduced motion respected (`accessibility.md`).

## 06 Audit & quality gate

1. Inspect every page (`find_pages.py` → `REDESIGN-CHECKLIST.md`).
2. Fix through tokens and components, page by page.
3. Review screenshots yourself: the order of what's "seen first", the whitespace, the
   states (loading, empty, error, modal, form errors).
4. Re-test with `check_all.js` until it prints ALL CHECKS PASS, then re-check the
   screenshots once more.

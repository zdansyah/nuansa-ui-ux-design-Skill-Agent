---
name: nuansa-ui-ux-design
description: Design, redesign and tidy the UI/UX of any website or web app (company profile, landing, e-commerce, blog, booking, education, dashboard, admin panel, forms, mobile web, tablet, installable PWA) into a clean, tidy, low-text, modern, responsive design that is easy to re-theme, without breaking features. Use when the user wants to build or redesign a site, page or UI; "rapikan", "perbaiki tampilan", modernize, declutter, make it premium or "tidak jadul"; redesign a whole app so every page is covered (auth, dashboard sub-pages, modals, settings, errors); fix layout, spacing, alignment or responsive issues; standardize buttons, forms, tables, cards, modals; replace alert/confirm/prompt; follow reference screenshots, images or a URL (busy references become clean); make colors, theme or dark mode settable; or make it work on phones and tablets or installable (PWA, offline). Applies to a single page or component too, and to requests in Indonesian.
---

# Nuansa UI/UX Design

Make any website or web app feel calm, modern and premium: clean, tidy and light on text.
For an existing site, hold two goals at once:

1. **Look**: modern, minimalist, clean, simple, professional, consistent, responsive.
2. **Safety**: every feature, route, form field, handler, permission check and workflow
   that worked before still works after.

When in doubt, keep behavior intact and make future visual changes cheap (one token or
one component changes, not fifty files).

## Design principles

The one-line test for every decision: **is it clean, tidy, and light on text?**
("bersih, rapi, tidak kebanyakan teks"). Glass, gradients and 3D are optional styles;
clean structure with little text is not.

- **Same quality bar, own identity.** Rules make a site tidy; brand and personality make
  it recognizable. Never ship one house style to every project (`references/design-direction.md`).
- **Every page, not most pages.** A redesign covers every route: public pages, auth,
  every dashboard sub-page, tab and modal, settings, empty and error states. Pages come
  from a scanner, are tracked in `REDESIGN-CHECKLIST.md`, and the work is done only when
  the checks pass (see "Full coverage").
- **Path before pixels.** Know the 3–5 top tasks and make them short before styling
  (`references/ux-flows.md`).
- **Hierarchy over decoration.** One obvious primary action and a clear reading order,
  shown with size, weight, spacing and contrast, not borders, shadows and icons everywhere.
- **Less text, more structure.** Numbers, chips, badges, icons and progress instead of
  sentences; details move behind "Lihat detail" instead of being deleted. Budgets live in
  `references/content-clarity.md`.
- **Remove, then refine.** Most "jadul"/"ramai" UIs are cluttered, not ugly. Cut clutter
  first, but never information a user needs to finish a task ("What may be removed").
- **One system, applied everywhere.** Tokens for color, spacing, type, radius and shadow;
  shared components with variants; pages only compose them. The five visual fundamentals
  (4/8 spacing and grid, whitespace, hierarchy, color 60-30-10, 1–2 fonts) are
  non-negotiable (`references/visual-fundamentals.md`).
- **Distance tells relationships.** Related things close, separate groups clearly apart,
  no random holes, nothing touching: a gap ≥ 2.5× its neighbors without a section start is
  a bug even when the value is on the scale. On app screens one element absorbs the
  leftover height and the bottom stack (bars, FAB, nav) keeps one 12px rhythm
  (`references/composition.md`).
- **Small parts decide "rapi".** Breathing room in every control, one line per label,
  button pairs of equal height, one icon set at three sizes, scrolling rows that rest on
  the gutter and keep the selection in view (`references/components.md`).
- **Usable, not just pretty.** Every button says what it does and reacts (hover, focus,
  press, loading); every action gets a response (inline error, toast, empty or error
  state); users never wonder what happened.
- **Every state, not the happy path.** Check each page with empty data, a failed or slow
  request, offline, no permission, an empty form submit, every menu, modal and notification,
  and bad data (200-character names, emoji, 0, broken images), not only when all data is
  present and everything succeeds (`references/states-and-edge-cases.md`).
- **Every device gets its own layout.** Design for 360px first, then give tablet (768) and
  small laptop (1024) their own arrangement: change columns, navigation and where actions
  sit, never just shrink the desktop. Nothing overflows, overlaps or needs pinch-zoom
  (`references/responsive.md`).
- **Tablet is a layout too.** Choose the layout from the space (compact / medium /
  expanded): rail instead of bottom nav, list–detail, width limits; never a stretched phone
  column, never hover-only actions (`references/tablet-layout.md`). An installable app
  designs its offline, install and update states like any other (`references/pwa.md`).
- **Themeable by design.** Tokens make accent, dark mode, corners and density switchable
  from one place (`references/theming.md`).
- **No native browser/OS UI.** No `alert/confirm/prompt`, validation bubbles, "Leave
  site?" dialogs, yellow `title` tooltips or OS-styled controls; one toast + modal +
  inline-error system instead (`references/native-ui.md`).

## Pick the scope first

| Request | Do | Skip |
|---|---|---|
| **Quick fix**: one component or detail ("rapikan tombol ini", a spacing bug) | Find the shared component/token behind it and fix it there (components, visual-fundamentals). Check the pages that use it with `responsive_check.js`. | Taste questions, UX brief, heuristics, checklist |
| **One page** | Phase 1 steps 1–2, scoped audit, reuse or create the shared components it needs, Phase 4 for that page, `responsive_check.js` on it. | Full checklist, taste questions (unless the look is open) |
| **Full redesign** of an existing site/app | All phases. Coverage checklist required. | — |
| **New site** | Phase 1 = *Define* (below), then Phases 2–5. | Feature-regression parts that don't apply |
| **Not a website** (native app, Figma, slides) | Principles and references apply. | Scripts (web-only) |

For every scope, read `references/site-types.md` for the type of site in front of you
(pages, components, text level, preset), and ask questions only for what you can't infer.

## Workflow (full redesign / new site)

Don't restyle before the audit: redesigns that skip it are the ones that silently delete a
form field or break a submit handler.

### Phase 1 — Understand (read, don't change)

1. **Stack.** Plain HTML/CSS, Bootstrap or an admin template (AdminLTE, Stisla, Mazer),
   Tailwind, shadcn/ui, MUI, Ant Design, Vuetify, Element Plus, Filament, Blade, Jinja,
   PHP… Work with it: theme the library at its source of truth, never a second framework
   or per-page overrides (`references/frameworks-and-libraries.md`).
2. **Inventory every page with the scanner, not from memory:**
   `python <skill>/scripts/find_pages.py <root> --out REDESIGN-CHECKLIST.md`. It finds
   file-based and code-defined routes and templates across stacks, plus modals, tabs,
   forms and tables per page, layouts, shared components and missing must-haves (404,
   reset password). Then click through the running app (every sidebar item, role menu,
   tab, "Edit"/"Tambah") and add what it missed. Note `git rev-parse HEAD` as the baseline.
   *New site:* identify the site type, list pages and content, pick the stack, and write
   the page list in the same checklist format.
3. **Facts, not guesses:** `find_native_dialogs.py <root>` (every alert/confirm/prompt)
   and `style_audit.py <root>` (colors, font sizes, off-grid spacing, inline styles,
   `!important`, frameworks, icon libraries).
4. **Baseline:** if the app runs, `responsive_check.js --url <base> --paths-file
   REDESIGN-CHECKLIST.md --out ui-before` (pages behind login: see `login_state.js`).

### Phase 2 — UX, audit, direction

1. **UX brief** (`references/ux-flows.md`): top tasks, flows with step counts (now →
   proposed), sitemap, naming, per screen "purpose · main element · main action". Flow
   changes that alter behavior need the user's OK.
2. **Heuristics** (`references/heuristics.md`): key screens, severity 0–4.
3. **Visual audit** (`references/audit-checklist.md`) of every page in the checklist.
   Write a short audit (`UI-AUDIT.md` for big projects): problems by type with file
   references, a **feature inventory** (forms and fields, buttons and their actions,
   routes, columns, filters, bulk actions, role visibility) and the plan.
4. **Taste (skippable, new site or large redesign):** quick multiple-choice questions in one
   message (`references/discovery-questions.md`), always with "lewati, pakai rekomendasi".
   Ask for reference images in `design-references/` (or attached) and links; follow
   `references/reference-images.md`: run `analyze_references.py`, borrow the feel (one
   accent, shape, type mood, one signature detail), leave the noise (extra colors, dense
   text, decoration). Reference URLs: `extract_design.js`.
5. **Design direction** (`references/design-direction.md`, presets in
   `references/style-presets.md`): personality, type, color strategy, shape, surfaces,
   density, signature detail; pass the sameness check; show it before building when the
   change is large.

### Phase 3 — Foundation (tokens + base + components)

1. **Tokens** in one source matching the stack, starting from the defaults in
   `references/standards.md` (`references/design-tokens.md`; mechanics
   from `assets/starter/nuansa.css` with the skin replaced, see `assets/examples/skins.css`).
   Keep an existing brand color. Include semantic colors plus `--color-primary-text`,
   `--color-ink` and `--radius-control` (presets and runtime theming rely on them).
2. **Base styles**: reset, `box-sizing`, body type, headings, links, focus-visible ring,
   `img { max-width: 100% }`, form defaults.
3. **Components** (`references/components.md`): button, form field, card, table (+ mobile),
   badge, modal, toast, dropdown, tabs, pagination, empty/loading/error, icons, and the
   modern patterns the direction calls for, each with every state
   (`references/states-and-edge-cases.md`). Real components in React/Vue/Blade; classes +
   partials in plain HTML.
   **Components gate: no page work until checklist section 0 "Foundation" is ticked.**
   Button standard: heights from tokens (40px default, 32px small, optional 48px), one
   radius, max one primary per area; others secondary/outline/ghost. One icon set,
   16/20/24px, one stroke. No hand-written button/input/card styles in page files.
4. **Feedback system**: `assets/ui-feedback.js/.css` + `ui-controls.css` (or the UI
   library's dialog/toast). Follow "Replacing native dialogs safely" in
   `references/native-ui.md`: sync → async is where bugs come from.
5. **Style guide**: `make_styleguide.py --tokens … --css … --out styleguide.html`; open it.
6. **Theming**: structure tokens so color is settable later; if wanted now, `theme.js` +
   `theme.css` and a "Tampilan" section (`references/theming.md`).

### Phase 4 — Layouts and pages

1. **Layouts first** (`references/visual-fundamentals.md`, `references/layout-system.md`,
   `references/responsive.md`: mobile-first CSS, the anti-overflow baseline, what changes
   per device tier), then by area: `landing-page.md`, `admin-panel.md`, `data-dashboards.md`
   (charts via the project's library or `assets/charts.js`), `mobile-app.md`,
   `tablet-layout.md` (any app used on tablets; `assets/ui-adaptive.css`), `pwa.md`
   (installable apps; `assets/pwa/`).
2. **Pages straight down the checklist**, 3–5 per batch: shared layouts (public, auth,
   dashboard) first, then Auth → Dashboard (every sub-page) → Settings → Public → Errors.
   Per page: page header (title, primary action); content grouped in sections/cards on the
   grid; the text diet (card text ≤ 15 words, intro ≤ 1 line, no welcome paragraphs);
   8pt spacing (cards 16px phones / 24px desktop, 24px between blocks, 12px between
   controls) composed by relationship, no dead gaps or touching surfaces (`composition.md`);
   tokens/components instead of one-off styles. Keep every `id`, `name`,
   `data-*`, form `action/method`, handler, route and CSRF token (grep before renaming a
   class). Check the page's states (loading, empty, error, empty form submit, each modal,
   notifications), then tick it and its sub-items; run `responsive_check.js` and
   `state_check.js` after each batch.
3. Accessibility while restyling (`references/accessibility.md`), data states for every
   page, performance budget (`references/performance.md`).

### Phase 5 — Verify (not optional)

1. **One command for every check:**
   `node <skill>/scripts/check_all.js --root <root> [--url <base>] [--storage .auth/state.json] --since <baseline>`.
   It runs the coverage gate (`find_pages.py --verify`), the native-dialog scan,
   `responsive_check.js`, `state_check.js` and `composition_check.js` on every static route (logged out for
   auth/public/error, logged in for dashboard/settings), the cross-page button comparison
   and a style summary, then prints PASS/FAIL. `state_check.js` submits forms empty (never
   for real), opens modals and menus at 375px, fakes empty/failed/slow data and 1 or 2,000
   items for pages that load JSON, and checks hover and keyboard focus on every control; non-GET requests are blocked. Plain HTML is served automatically; other stacks need the app running.
   Pages behind login: `NUANSA_USER=… NUANSA_PASSWORD=… node <skill>/scripts/login_state.js
   --url <login-page>` with a test account from the user (keep `.auth/` out of git).
   Dynamic routes: re-run with `--paths` and real ids. Use `--full` before the final report
   (4 widths, performance, and the axe audit if `axe-core` is installed: `npm i -D axe-core`)
   and `--stress` for long content. For the final run add `--matrix` (320 to 1920px plus a
   phone on its side) and, if the site has a dark theme, `--dark`. Mobile web apps and anything used on tablets: add
   `--devices` (emulated phones and tablets, portrait and landscape: touch targets, tablet
   stretch, one navigation, keyboard, rotation). Installable apps: add `--pwa` (manifest,
   icons, service worker, offline, install/update UI); `--pwa-light` for manifest + icons only.
2. **Fix until it passes** (the root cause, never `overflow: hidden` on the page), then look
   at the screenshots one by one: scripts catch broken rules, not taste. Open every menu and
   dialog too. Do the manual 10-minute accessibility pass.
3. **Feature regression**: walk the feature inventory (every form submits the same
   fields, every button and confirm still works); submit each form empty once (inline
   errors, never a browser bubble); run the project's tests/build.
4. **Heuristic re-score** of the Phase 2 screens.
5. **Report**: coverage first ("30/30 pages: 4 auth, 18 dashboard, 3 settings, 3 public,
   2 error; 9 modals, 6 tab groups"), what changed, flow changes, where tokens/components
   live and how to re-theme, what was removed and why, accessibility and performance,
   anything unverified. Name the screen sizes and devices you tested and what you did not:
   emulated Chromium is not real Safari or a real iPhone, so say so. With a baseline: `responsive_check.js … --out ui-after`, then
   `before_after.js --before ui-before --after ui-after --out ui-report` for the client.

## Full coverage: no skipped pages

The most common failure is a partial redesign: home and main dashboard look new; login,
register, forgot password, sub-pages, modals, tabs and settings keep the old look.

- **The checklist is the scope.** Every line gets done. Auth pages are the first thing
  users see; settings and 404 are where an unfinished redesign shows.
- **No shortcuts.** Never "the other pages follow the same pattern", never placeholder code
  (`// ... rest unchanged`, `<!-- same as above -->`). Every file gets its real markup.
- **Sub-views count.** A page isn't done while a tab, modal, drawer, form or table state
  still has the old style.
- **Tick only what you checked** (new components, no legacy styling, seen at 375, 768 and 1280px).
- **Long projects: keep going in batches** and report progress ("Auth 4/4 · Dashboard
  7/18"). Context is managed automatically; the checklist keeps your place.
- **If you must stop**, list every unticked item under "Belum selesai" and don't call the
  redesign finished. `[-]` (out of scope) needs a reason the user agreed to.
- **Done means `check_all.js` passes** (or each remaining finding is explained).

## What may be removed (and what may not)

Test: *does a user need this to know where they are, decide, or finish a task?* Yes →
keep it (restyle, shorten or move it). No → remove it.

- Usually safe: repeated titles, filler copy ("Selamat datang di halaman…"), decorative
  icons on every label, heavy gradients and shadows, duplicate buttons/links, version
  numbers outside the footer, placeholders that repeat the label.
- Never without asking: form fields, table columns, filters, actions, menu entries,
  settings (hide behind "More" instead), validation and legal text, prices, error/empty
  states, status info, anything used by JS, tests, analytics or SEO.

## Quality bar, not a template

Every project gets the same invariants (tidy grid, little text, clear hierarchy, full
states, accessibility, responsiveness, no native UI, performance) and its **own**
identity. `assets/examples/admin-produk.html` shows the level; open it with
`?skin=editorial`, `?skin=tech` and `?skin=playful` to see the same markup wear three
unrelated identities. Reuse the mechanics of `assets/starter/nuansa.css`, replace its
skin. If the result looks like a default Bootstrap template or an unchanged Nuansa page,
it isn't done.

## Bundled resources

Organized in six parts. **Default values for every element: `references/standards.md`.**

**01 Design philosophy** — principles above · `site-types.md` (read first) ·
`design-direction.md` · `discovery-questions.md` · `reference-images.md`

**02 Visual foundation** — `standards.md` · `visual-fundamentals.md` · `composition.md`
(balanced gaps, leftover space, bottom stack, exact edges) · `design-tokens.md` ·
`layout-system.md` · `style-presets.md` · `theming.md` · `frameworks-and-libraries.md`

**03 Component system** — `components.md` (button, form, modal, table, card, nav, icons,
action pair, scroller edges) · `native-ui.md` · `admin-panel.md` · `data-dashboards.md` ·
`landing-page.md` · `mobile-app.md` · `tablet-layout.md` (size classes, rail, list–detail,
width limits) · `pwa.md` (manifest, icons, service worker, offline, install, updates)

**04 UX logic & behavior** — `ux-flows.md` · `content-clarity.md` ·
`states-and-edge-cases.md` · `heuristics.md`

**05 Responsive & accessibility** — `responsive.md` (device tiers, anti-overflow
baseline, forced-layout fixes) · `accessibility.md` · `performance.md` ·
`responsive_check.js` (5 widths, overflow, forced desktop layout, design, first screen, quiet
space, icons, buttons, numbers, axe, performance, `--stress`) · `device_check.js` (emulated
phones and tablets, portrait and landscape, keyboard, rotation, `--standalone`) ·
`pwa_check.js` (installable app) · `composition_check.js` (dead gaps, touching surfaces,
bottom stack, near-miss edges at 3 phone heights, tablet, desktop; annotated screenshots)

**06 Audit & quality gate** — `audit-checklist.md` · `check_all.js` (every check, one
PASS/FAIL) · `find_pages.py` (page inventory → `REDESIGN-CHECKLIST.md`, `--verify`) ·
`state_check.js` (empty form submit, modals, menus, empty/error/slow/huge data, hover/focus, vague
labels) · `login_state.js` (session for pages behind login) · `find_native_dialogs.py` ·
`style_audit.py` · `before_after.js` (client report)

**Helpers** — `analyze_references.py` · `extract_colors.py` · `extract_design.js` ·
`make_styleguide.py`

References live in `references/`, scripts in `scripts/` (run with `--help`).

**Assets** — `starter/nuansa.css` (mechanics + example skin) · `examples/skins.css` ·
`examples/admin-produk.html`, `admin-statistik.html`, `styleguide.html` (quality bar) ·
`ui-feedback.js/.css` (toast, confirm, prompt, inline validation, unsaved guard,
tooltips) · `ui-controls.css` (native controls restyled) · `ui-scroll.js` (scroller edges) ·
`theme.js/.css` (runtime theming) · `charts.js` (token-driven charts) · `ui-screen.css` (app screen:
one element absorbs leftover height, controls docked, bottom stack) · `ui-adaptive.css`
(nav rail, list–detail, supporting pane, feed grid, width limits, adaptive forms and sheets) ·
`pwa/` (manifest, `sw.js`, `offline.html`, `pwa.js/.css`: install, update, offline UI)

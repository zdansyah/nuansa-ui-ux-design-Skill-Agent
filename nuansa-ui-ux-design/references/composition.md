# Composition — balanced spacing between groups

A screen can use only on-scale spacing values and still look wrong: 8px between every row,
then a 70px hole, then a bar squeezed against the navigation. "Rapi" is not only *which*
numbers are used but whether **the distances tell the truth about relationships**: related
things close, separate groups clearly apart, nothing floating in a random gap, nothing
touching.

This reference adds the balance rules on top of the spacing scale (`visual-fundamentals.md`)
and the rhythm table (`layout-system.md` → Spacing rhythm). CSS mechanics:
`assets/ui-screen.css`. Checked by `scripts/composition_check.js` (part of `check_all.js`).

## Contents
- The proximity rule
- The balance test (too far, too close, touching)
- Leftover space on app screens
- The bottom stack (bars, FAB, bottom nav)
- One gutter, exact edges
- Worked examples: POS screen, landing page, signup form, dashboard
- Self-check

---

## The proximity rule

Distance is information. Users read **closer = belongs together** before they read a word.

| Relationship | Gap | Example |
|---|---|---|
| Parts of one item | 4–8px | label → field, title → subtitle, icon → text |
| Items of one group | 8–16px | rows of a keypad, fields of one form, cards in a list |
| Separate groups | 24–32px (mobile) / 32–48px (desktop) | filters → list, list → form |
| Sections | 48–64px (mobile) / 64–128px (desktop) | with a section heading |

Each step is clearly larger than the one before (~2×). Two consequences:

- **The gap between two things must match how related they are.** If the field row belongs
  to the keypad, it sits at the keypad's gap (8–12px); if it starts a new group, 24px.
- **A gap that matches no relationship is a bug**, even when the value is on the scale.

## The balance test

Run it on every screen (the checker does it automatically):

| Problem | Rule | Fix |
|---|---|---|
| **Too far (dead gap)** | A gap between neighbors is ≥ 48px **and** ≥ 2.5× the other gaps around it, and the next block doesn't start a new section (heading, `<section>`, footer) | close the gap to the group's rhythm, or make it a real section break (heading + section spacing) |
| **Too close (touching)** | Two rounded surfaces (cards, bars, buttons, inputs) less than 4px apart | at least the item gap (8px), usually 12–16px |
| **Uneven siblings** | Items of the same group with different gaps (8, 8, 20, 8) | one gap per group (`gap` on the parent instead of margins on children) |
| **Lopsided** | A block much closer to one neighbor than the other when it belongs to neither more | center it in its relationship: equal space, or attach it to the group it belongs to |

Use `gap` on flex/grid parents. Margins on children are where uneven gaps come from.

## Leftover space on app screens

On app-like screens (POS, calculator, chat, checkout, forms with a fixed action bar) the
content often doesn't fill the screen. The leftover depends on the phone: 40px on a small
Android, 100px on a tall one. **Decide who receives it; never let it fall between two
groups that belong together.**

Give the leftover, in this order:

1. **To the main content that benefits**: the scrollable list, the display/summary card,
   the map, the image, the chat history (`flex: 1`).
2. **To the controls, up to a cap**: keypad keys grow from 56px to ~80px
   (`grid-auto-rows: minmax(56px, 80px)`), so the spare space becomes easier tapping.
3. **Above the controls, not between them**: when nothing can grow further, the controls
   stay together in the thumb zone above the bottom stack and the extra space sits at the
   top of the screen (behind the header/display), where it reads as calm, not as a hole.

The last content group sits **12–16px above the bottom stack**, the same distance on every
phone. Check at three heights (740, 852, 915px on a 360–412px wide phone): the gaps inside
the content must not change; only the element that absorbs the leftover may grow.

```css
/* assets/ui-screen.css */
.app-screen { min-height: 100dvh; display: flex; flex-direction: column; }
.app-screen__body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--space-3); padding-inline: var(--gutter); }
.app-screen__grow { flex: 1 1 auto; min-height: 0; }          /* the one element that absorbs leftover space */
.app-screen__dock { margin-top: auto; display: flex; flex-direction: column; gap: var(--space-3); } /* controls kept together, at the bottom */
```

## The bottom stack (bars, FAB, bottom nav)

Everything anchored to the bottom (sticky action bar, cart bar, toast area, FAB, bottom
nav) is **one stack** with one rhythm:

- **Order** from the bottom: system area (safe inset) → bottom nav → action/cart bar → the
  last content group. One primary action per stack (the cart bar's "Bayar" *or* a FAB
  "+", not both competing).
- **Equal gaps**: 12px between stack items (8px minimum, 16px maximum), and the same 12px
  between the last content group and the top of the stack.
- **A raised center button counts**: measure from its top, not from the nav bar's top. A
  bar 22px above the raised button but 42px above the nav "looks" 22px.
- **Nothing overlaps**: a FAB never covers a bar or its button; bars never cover content
  (content gets `padding-bottom` = stack height + 12px + safe area).
- **Same edges as the content**: stack items use the content gutter (16px on phones),
  unless they are deliberately full-bleed (edge to edge, then no side radius).

```css
.bottom-stack { position: fixed; left: 0; right: 0; bottom: 0; z-index: var(--z-sticky);
  display: flex; flex-direction: column; gap: var(--space-3);
  padding: var(--space-3) var(--gutter) max(var(--space-3), env(safe-area-inset-bottom)); }
```

## One gutter, exact edges

- On phones every surface (cards, inputs, bars, segmented controls, the search field)
  starts and ends on the same 16px gutter. Full-bleed is the only exception.
- A surface 1–6px off the gutter reads as a mistake (a near miss). The checker flags it on
  phones and tablets; `responsive_check.js` already does it on desktop.
- Shadows don't count as edges, but a bar wider than the cards above it does.

## Worked examples

The rules are the same for every kind of product: a shop, a company site, a school form, an
admin panel. Each "before" below is what `composition_check.js` reports; each "after" passes
the check at every default size.

### 1. App screen: POS (kasir)

Before (360×800):

```
search row · tabs · display card · keypad rows (8px apart) · [Nama | Masukkan]   ← 8px rhythm
                                                                                   ← 70px empty band
[5 barang · Rp19.400            Bayar]   ← cart bar, 3px wider than the cards
                                          ← 22px to the raised "Kasir" button
[Beranda  Produk  (Kasir)  Laporan  Lainnya]
```

Problems: dead gap (70px vs an 8px rhythm, grows on taller phones), uneven bottom stack
(70 above vs 22 below), cart bar off the gutter.

After:

- Display card is `app-screen__grow`: it absorbs the leftover (or keys grow to ≤ 80px).
- Keypad + `[Nama | Masukkan]` are one `app-screen__dock` group: 8px inside, sitting 12px
  above the cart bar.
- Cart bar → raised "Kasir" button: 12px. Cart bar edges on the 16px gutter.
- Same picture on a 740px and a 915px tall phone; only the display card changes height.


### 2. Landing page (1280×800)

Before:

```
H1 · subtitle · [Coba gratis] [Lihat demo]      ← 16–24px rhythm in the hero
                                                 ← 120px empty band
TOKOKITA  KOPI.ID  BATIKU  SAYURIN               ← "trusted by" logos
[Stok][Pesanan][Laporan]                         ← feature cards 2px apart
```

Checker: `dead gap: 120px between div.cta and div.logos while the group's other gaps are
~24px` and `touching: div.f … and div.f … 2px apart`.

After:

- The logos belong to the hero (they support the CTA), so they sit one group step below
  it: **40px**, not 120px. If they were a new section, they would get a heading
  ("Dipakai oleh 2.000+ toko") and section spacing.
- Feature cards: `gap: 24px` on the grid (cards of one group, desktop).
- Big section spacing (64–128px) stays *between* real sections with headings: hero →
  features → pricing → FAQ → footer.

### 3. Signup form (phone, 393×852)

Before:

```
Buat akun
Nama · Email · Nomor HP · Kata sandi             ← fields 16px apart
                                                 ← ~300px hole (submit has margin-top: auto)
[Daftar]
[Sudah punya akun? Masuk]                        ← 2px under the submit button
```

Checker: `dead gap: 301px between div.field "Kata sandi" and button.submit "Daftar" while
the group's other gaps are ~16px` and `touching: button.submit and button.login 2px apart`.

After:

- Fields in one wrapper with `gap: 16px` (one gap for the group, no margins per field, so
  one field can't end up 40px off by accident).
- The actions follow the fields: **24px** below the last field, **12px** between the two
  buttons. The leftover height stays under the form, where it reads as calm.
- Only pin the submit to the bottom when it is a real sticky action bar (bottom stack,
  12px above the safe area), never with a hole between the last field and the button.
- Same picture at 740, 852 and 915px tall.

### 4. Dashboard (tablet, 820×1180)

Before:

```
Ringkasan
[Penjualan][Pesanan]                             ← KPI tiles 2px apart (2×2 grid)
[Pelanggan][Retur]
[        Grafik penjualan        ]               ← 16px rhythm
                                                 ← 64px gap
[ #1021 · #1020 · #1019 ]                        ← table without a heading
```

Checker: `touching: div.kpi … and div.kpi … 2px apart` (grid neighbors) and
`dead gap: 64px between div.chart and div.table while the group's other gaps are ~16px`.

After:

- One rhythm for the page: `main { display: flex; flex-direction: column; gap: 16px }`,
  and the same 16px between KPI tiles (`gap` on the grid).
- The table starts a real section: `<section>` with `<h2>Pesanan terbaru</h2>` 12px above
  it, 32px after the chart (a group step, not a random 64px).
- Every card on the same gutter; nothing pulled out with negative margins.

### The pattern behind all four

1. Find the group rhythm (8, 12, 16 or 24px) and put it in one `gap` on the parent.
2. A bigger gap must mean a new group (24–32px) or a new section with a heading (48px+).
3. Leftover height goes to one element that benefits, or stays at the end, never between
   things that belong together.
4. Rounded surfaces never touch: at least 8px, usually 12–16px.

## Self-check

- [ ] Every gap matches a relationship from the proximity table; no gap ≥ 2.5× its neighbors without a section start.
- [ ] No two rounded surfaces closer than 4px; siblings in a group share one gap.
- [ ] App screens: one element absorbs the leftover; the last group is 12–16px above the bottom stack at 740, 852 and 915px tall.
- [ ] Bottom stack: equal 12px gaps (measured from a raised button's top), nothing overlaps, content padded.
- [ ] All surfaces on the same gutter (no 1–6px near misses) on phones and tablets.
- [ ] `composition_check.js` passes (or each finding is explained).

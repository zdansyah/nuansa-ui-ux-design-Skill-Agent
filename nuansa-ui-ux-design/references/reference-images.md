# Reference Images — borrow the feel, keep it clean

Users often show what they like with screenshots: a Dribbble shot, a competitor, an app
on their phone. That's the fastest way to learn their taste. But many references are
**busy**: five accent colors, paragraphs everywhere, decoration on every card. The job is
to take what they love about it and still deliver something clean, tidy, low on text and
eye-catching. This file covers how to ask for references, how to read them, and how to
translate a busy one into a clean result.

## Contents
- Ask for references (new sites and big redesigns)
- Read them: measure, then look
- Borrow vs leave behind
- Making "clean" still eye-catching
- Write the reference style spec
- Confirm with the user

---

## Ask for references (new sites and big redesigns)

At the start of a new site (or a redesign where the look is open), ask in the same
message as the taste questions (`discovery-questions.md`):

> Punya contoh desain yang Anda suka? Taruh screenshot-nya di folder
> **`design-references/`** di proyek ini (atau lampirkan di chat), boleh juga kirim link.
> Sebutkan apa yang Anda suka dari tiap contoh: warnanya, bentuknya, tata letaknya, atau
> kesannya. Kalau ada contoh yang **tidak** Anda suka, kirim juga.

- In Claude Code, create the empty folder `design-references/` for them if it doesn't
  exist and say where it is. Images attached in chat count too: save or view them directly.
- 2–5 references is ideal. More than 8 usually means no clear direction: ask which 3 they
  like most.
- Always allow skipping ("lewati, pakai rekomendasi"): then use the site-type defaults.
- References are for the visual language only. Never copy logos, product photos,
  illustrations, text or a recognizable brand look of another company.

## Read them: measure, then look

1. Run the analyzer on the folder:
   ```
   python <skill>/scripts/analyze_references.py design-references/ --out design-references/REFERENCE-SPEC.md
   ```
   Per image: palette with shares and suggested primary / secondary / ink / canvas,
   **quiet surface** (share of flat, empty area, a proxy for whitespace), **fine detail**
   (edges from text and ornaments), number of competing **accent hues**, colorfulness, and
   a verdict: **calm / balanced / busy** with what to borrow. Then a combined accent,
   canvas and ink.
2. **Look at every image yourself.** The numbers don't see shape language, type mood or
   the one detail that makes it memorable. Write down per image: what the user said they
   like, and what you see (radius, borders vs shadows, type style, signature element).
3. For a reference URL, use `extract_design.js` (`style-presets.md` → "Learning from a
   live reference URL").

A busy verdict is not a reason to reject the reference. The user liked something real
in it. Find what that is and carry only that over.

## Borrow vs leave behind

| Borrow (the feel) | Leave behind (the noise) |
|---|---|
| The accent color (one) and the mood of the palette (warm, cool, dark, pastel) | Extra accents: more than 1 accent (+1 secondary at most) becomes soft tints or goes |
| Canvas and surface treatment (cream canvas, white cards, dark-first) | Saturated color on large areas: big areas go neutral or soft tint (60-30-10) |
| Shape language: radius, pill vs sharp, borders vs soft shadows | Shadows + borders + gradients on everything at once |
| Type mood: geometric/serif/grotesk, weight contrast, big display numbers | More than 2 font families, more than 3 weights, shouting caps |
| **One** signature detail (hatched progress, circular icon buttons, a color-block hero) | Every decoration they had: patterns, blobs, stickers, icon on every label |
| Imagery style (photo vs illustration, rounded vs full-bleed) | Their photos, illustrations, logos and copy (never copy these) |
| Layout ideas that serve the task (bento KPIs, sticky buy bar) | Their density: we use fewer elements per screen and 2–3× more space between groups |
| Microinteractions that give feedback | Long paragraphs, taglines, filler: we use numbers, badges and short labels (`content-clarity.md`) |

Rule of thumb: **borrow 3–4 things, not 15.** Palette + shape + type mood + one
signature detail is usually enough to make the user recognize "their" style.

When references disagree (one dark, one pastel), ask which direction wins, or use the
calmest reference for structure and the other only for the accent.

## Making "clean" still eye-catching

Clean doesn't mean boring. Remove noise, then put the impact into a few deliberate places:

- **One hero moment per page**: a big display headline, a large number, a strong product
  image, or one color-blocked card. Not all four.
- **Scale contrast**: a really big heading or KPI next to small muted labels catches the
  eye better than many medium-sized things.
- **Color as a spotlight**: the accent on the primary action and one highlight per screen.
  On a neutral page that small amount of color is what people see first.
- **One signature detail repeated consistently** (the same pill shape, the same hatched
  bar, the same icon-button style) gives identity without clutter.
- **Good imagery**: one consistent style, same ratio, same radius (`content-clarity.md`).
- **Subtle motion** on hover/press and on state changes, respecting reduced motion.
- **Whitespace around the hero moment**: emptiness around it is what makes it pop.

## Write the reference style spec

Fill in `REFERENCE-SPEC.md` (the analyzer writes the measured part), or write it in the
conversation using the format in `style-presets.md` → "How to extract a style from
reference images". It must contain both lists: **Borrow** and **Leave behind**. Then map
it to tokens (`design-tokens.md`) and, if it's close to a preset, start from that preset.

## Confirm with the user

Before building, summarize in 3–5 lines what you'll take and what you'll drop, in plain
words:

```
Dari referensi Anda saya ambil:
• Warna terakota sebagai aksen, latar krem lembut
• Sudut bulat + tombol pill, kartu putih tanpa garis
• Angka besar untuk statistik (ciri khas referensi 2)
Yang tidak saya ambil supaya tetap bersih: 4 warna lain, paragraf panjang di kartu, pola dekoratif.
Lanjut, atau ada yang mau diubah?
```

Then build, and run the usual checks: `responsive_check.js` will flag it if the result
drifted back toward the reference's noise (too many fonts, accent over ~25%, competing
primaries, long card text).

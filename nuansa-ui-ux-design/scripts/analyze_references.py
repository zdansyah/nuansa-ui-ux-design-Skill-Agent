#!/usr/bin/env python3
"""Read the user's reference images and say what to borrow — and what to leave behind.

Users often share references that are busy: many colors, dense text, decoration
everywhere. This measures each image so the result keeps the *feel* (palette, mood) but
still follows the skill's rules (clean, little text, one accent, lots of whitespace).

Usage:
    python analyze_references.py [design-references/ | img1.png img2.jpg …] [--out REFERENCE-SPEC.md] [--json]

With no argument it looks for a folder named design-references/, references/, referensi/,
inspiration/ or moodboard/ in the current directory.

Per image it reports:
  - palette with shares and the suggested primary / secondary / ink / canvas
    (same method as extract_colors.py)
  - visual noise: share of the image covered by fine detail (edges, text, ornaments)
  - calm area: share of flat, quiet surface (a proxy for whitespace)
  - accent hues: how many clearly different saturated colors take ≥ 3% of the image
  - colorfulness (Hasler–Süsstrunk)
  - a verdict: calm / balanced / busy, and what to borrow from it
Then a combined recommendation across all images (one accent, canvas, ink) and, with --out,
a REFERENCE-SPEC.md skeleton with the measured values and a "borrow / leave" table to fill in
after looking at the images.
Requires Pillow (`pip install pillow`).
"""
import argparse
import importlib.util
import json
import math
import os
import sys

try:
    from PIL import Image, ImageChops, ImageFilter, ImageOps, ImageStat
except ImportError:
    sys.exit("Pillow is required: pip install pillow")

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("extract_colors", os.path.join(HERE, "extract_colors.py"))
ec = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ec)

IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp")
DEFAULT_DIRS = ("design-references", "design-reference", "references", "referensi", "inspiration", "moodboard", "refs")


def find_images(args):
    paths = []
    targets = args or [d for d in DEFAULT_DIRS if os.path.isdir(d)][:1]
    for t in targets:
        if os.path.isdir(t):
            for dp, _, fns in os.walk(t):
                paths += [os.path.join(dp, f) for f in sorted(fns) if f.lower().endswith(IMAGE_EXTS)]
        elif os.path.isfile(t) and t.lower().endswith(IMAGE_EXTS):
            paths.append(t)
    return paths


def pixels(img):
    getter = getattr(img, "get_flattened_data", None) or img.getdata  # Pillow ≥ 12 renamed getdata
    return list(getter())


def crop_to_content(img):
    """Full-page screenshots of short pages end in empty background; measure the designed part only."""
    w, h = img.size
    corner = img.getpixel((w - 2, h - 2))
    diff = ImageChops.difference(img, Image.new("RGB", img.size, corner)).convert("L").point(lambda v: 255 if v > 12 else 0)
    box = diff.getbbox()
    if box and (box[3] - box[1]) > h * 0.25:
        return img.crop((0, 0, w, min(h, box[3] + 16)))
    return img


def metrics(path):
    img = Image.open(path).convert("RGB")
    img.thumbnail((640, 640))
    img = crop_to_content(img)
    gray = ImageOps.grayscale(img)
    edges = gray.filter(ImageFilter.FIND_EDGES)
    w, h = edges.size
    ep = pixels(edges)
    noise = sum(1 for v in ep if v > 40) / len(ep)
    # Calm area: 16×16 blocks with almost no edges and little variance = quiet surface/whitespace.
    blk, calm, total = 16, 0, 0
    for y in range(0, h - blk + 1, blk):
        for x in range(0, w - blk + 1, blk):
            box = (x, y, x + blk, y + blk)
            e = ImageStat.Stat(edges.crop(box)).mean[0]
            v = ImageStat.Stat(gray.crop(box)).stddev[0]
            total += 1
            if e < 6 and v < 6:
                calm += 1
    calm_share = calm / total if total else 0
    # Colorfulness (Hasler & Süsstrunk 2003)
    rg, yb = [], []
    for r, g, b in pixels(img):
        rg.append(r - g)
        yb.append(0.5 * (r + g) - b)
    def ms(a):
        m = sum(a) / len(a)
        return m, math.sqrt(sum((x - m) ** 2 for x in a) / len(a))
    (mrg, srg), (myb, syb) = ms(rg), ms(yb)
    colorfulness = math.sqrt(srg ** 2 + syb ** 2) + 0.3 * math.sqrt(mrg ** 2 + myb ** 2)
    colors = ec.palette(path, 8)
    primary, secondary, ink, canvas = ec.suggest(colors)
    hues = []
    for c in colors:
        if c["neutral"] or c["share"] < 0.03 or not (0.2 < c["lightness"] < 0.85) or c["saturation"] < 0.35:
            continue
        if all(min(abs(c["hue"] - x) % 360, 360 - abs(c["hue"] - x) % 360) > 30 for x in hues):
            hues.append(c["hue"])
    score = 0
    score += 2 if noise > 0.16 else 1 if noise > 0.09 else 0
    score += 2 if calm_share < 0.30 else 1 if calm_share < 0.50 else 0
    score += 2 if len(hues) >= 3 else 1 if len(hues) == 2 else 0
    score += 2 if colorfulness > 80 else 1 if colorfulness > 50 else 0
    verdict = "busy" if score >= 4 else "balanced" if score >= 2 else "calm"
    return {
        "file": path, "size": Image.open(path).size, "noise": round(noise, 3), "calm": round(calm_share, 3),
        "accent_hues": hues, "colorfulness": round(colorfulness, 1), "verdict": verdict,
        "palette": [{k: c[k] for k in ("hex", "share", "hue", "lightness", "saturation", "neutral")} for c in colors],
        "primary": primary["hex"] if primary else None, "secondary": secondary["hex"] if secondary else None,
        "ink": ink["hex"] if ink else None, "canvas": canvas["hex"] if canvas else None,
    }


def advice(m):
    tips = []
    if m["verdict"] == "busy":
        tips.append("busy reference: borrow the palette, shape language and ONE signature detail; take layout density, amount of text and decoration from the skill's rules instead")
    elif m["verdict"] == "balanced":
        tips.append("balanced reference: borrow palette, shapes, type mood and 1–2 signature details; still apply the text budget")
    else:
        tips.append("calm reference: its spacing and restraint are worth copying too (card padding, section gaps, few colors)")
    if len(m["accent_hues"]) >= 3:
        tips.append(f"{len(m['accent_hues'])} competing accent colors: keep {m['primary']} as the one accent (~10%), turn the others into soft tints or drop them")
    if m["calm"] < 0.35:
        tips.append(f"only {round(m['calm'] * 100)}% quiet surface: add whitespace (bigger gaps, fewer elements per screen) rather than matching its density")
    if m["noise"] > 0.16:
        tips.append("lots of fine detail (text/ornament): replace paragraphs with numbers, badges and short labels; skip decorative patterns")
    if m["colorfulness"] > 60:
        tips.append("very colorful: use the colors as fills on a few elements, keep large areas neutral (60-30-10)")
    return tips


def combined(ms):
    prim = [m["primary"] for m in ms if m["primary"]]
    canv = [m["canvas"] for m in ms if m["canvas"]]
    inks = [m["ink"] for m in ms if m["ink"]]
    pick = lambda xs: max(set(xs), key=xs.count) if xs else None
    # the accent most images agree on; on a tie, the one from the calmest image
    calmest = sorted(ms, key=lambda m: (m["verdict"] != "calm", m["verdict"] != "balanced", -m["calm"]))
    votes = {x: prim.count(x) for x in prim}
    best = max(votes.values()) if votes else 0
    tied = [x for x, n in votes.items() if n == best]
    primary = next((m["primary"] for m in calmest if m["primary"] in tied), None)
    return {"primary": primary, "canvas": pick(canv), "ink": pick(inks),
            "busy": sum(1 for m in ms if m["verdict"] == "busy"), "count": len(ms)}


def spec_md(ms, comb):
    lines = ["# Reference style spec", "",
             f"Measured by `analyze_references.py` from {comb['count']} image(s). Look at each image, then fill in the blanks.",
             "The result must stay clean: one accent, neutral-dominant (60-30-10), 1–2 fonts, 4/8 spacing, short text.", "",
             "## Measured", "", "| Image | Verdict | Quiet surface | Fine detail | Accent hues | Primary | Canvas |", "|---|---|---|---|---|---|---|"]
    for m in ms:
        lines.append(f"| `{m['file']}` | {m['verdict']} | {round(m['calm'] * 100)}% | {round(m['noise'] * 100)}% | {len(m['accent_hues'])} | {m['primary'] or '—'} | {m['canvas'] or '—'} |")
    lines += ["", "## Tokens to start from", "",
              f"- Accent (≈10%): {comb['primary'] or 'choose one'}",
              f"- Canvas (≈60%): {comb['canvas'] or 'light neutral'}",
              f"- Ink / text: {comb['ink'] or 'near-black'}",
              "- Surfaces / tints (≈30%): white cards + a soft tint of the accent", "",
              "## Borrow (what the user likes)", "",
              "- Colors: ", "- Shape language (radius, pill/sharp, borders vs shadows): ", "- Type mood (family style, weight, size contrast): ",
              "- Signature detail (max 1–2): ", "- Imagery / icon style: ", "",
              "## Leave behind (clashes with clean)", "",
              "- [ ] Extra accent colors beyond one (+ one secondary at most)",
              "- [ ] Long paragraphs, taglines, filler copy → numbers, badges, short labels",
              "- [ ] Dense layout → fewer elements per screen, 2–3× more space between groups",
              "- [ ] Decorative patterns, heavy gradients, shadows everywhere",
              "- [ ] More than 2 font families / more than 3 weights",
              "- [ ] Multiple competing primary buttons", "",
              "## Per image", ""]
    for m in ms:
        lines.append(f"### `{m['file']}` — {m['verdict']}")
        lines += [f"- {t}" for t in advice(m)]
        lines.append("")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="*")
    ap.add_argument("--out", help="write a REFERENCE-SPEC.md skeleton here")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    imgs = find_images(a.paths)
    if not imgs:
        sys.exit("No reference images found. Ask the user to put screenshots in design-references/ "
                 "(or attach them), then run: python analyze_references.py design-references/")
    ms = []
    for p in imgs:
        try:
            ms.append(metrics(p))
        except Exception as e:  # unreadable image: report and continue
            print(f"! skipped {p}: {e}")
    if not ms:
        sys.exit("No readable images.")
    comb = combined(ms)
    if a.json:
        print(json.dumps({"images": ms, "combined": comb}, indent=2))
        return
    for m in ms:
        print(f"{m['file']}  [{m['verdict']}]  quiet surface {round(m['calm'] * 100)}% · fine detail {round(m['noise'] * 100)}% · "
              f"accent hues {len(m['accent_hues'])} · colorfulness {m['colorfulness']}")
        print(f"    palette: " + ", ".join(f"{c['hex']} {round(c['share'] * 100)}%" for c in m["palette"][:6]))
        print(f"    primary {m['primary']} · secondary {m['secondary']} · ink {m['ink']} · canvas {m['canvas']}")
        for t in advice(m):
            print(f"    → {t}")
    print(f"\nCombined: accent {comb['primary']} · canvas {comb['canvas']} · ink {comb['ink']}"
          f"{' · ' + str(comb['busy']) + ' busy reference(s): borrow the feel, not the density' if comb['busy'] else ''}")
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(spec_md(ms, comb) + "\n")
        print(f"Wrote {a.out} — look at the images and fill in Borrow / Leave behind before building.")


if __name__ == "__main__":
    main()

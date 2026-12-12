"""Subset the self-hosted variable fonts to Latin and write WOFF2 files.

Usage:  python scripts/subset-fonts.py
Input:  scripts/.work/fonts/*.ttf  (downloaded from github.com/google/fonts, OFL)
Output: public/fonts/<slug>.woff2 and public/fonts/metrics.json (fallback metrics
        used to build a size-matched local fallback so swapping fonts does not shift layout).
"""
import json
import pathlib
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / ".work" / "fonts"
OUT = ROOT / "public" / "fonts"
OUT.mkdir(parents=True, exist_ok=True)

# Basic Latin, Latin-1, Latin Extended-A, punctuation, currency, arrows used in UI.
UNICODES = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0100-017F,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215"

FONTS = {
    "quicksand": ("Quicksand.ttf", (300, 700)),
    "nunito": ("Nunito.ttf", (300, 900)),
    "figtree": ("Figtree.ttf", (300, 900)),
    "outfit": ("Outfit.ttf", (300, 900)),
    "plus-jakarta-sans": ("PlusJakartaSans.ttf", (300, 800)),
    "lora": ("Lora.ttf", (400, 700)),
    "fraunces": ("Fraunces.ttf", (300, 900)),
}

SAMPLE = "the quick brown fox jumps over a lazy dog and then watches a film of light "


def avg_width(font):
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    widths = [hmtx[cmap[ord(c)]][0] for c in SAMPLE if ord(c) in cmap]
    return sum(widths) / len(widths) / upm


ARIAL_AVG = avg_width(TTFont("C:/Windows/Fonts/arial.ttf"))

metrics = {}
for slug, (fname, wrange) in FONTS.items():
    font = TTFont(SRC / fname)
    # Pin every axis except weight so the file stays small (Fraunces has opsz/SOFT/WONK).
    axes = {a.axisTag: a for a in font["fvar"].axes}
    limits = {}
    for tag, axis in axes.items():
        if tag == "wght":
            limits[tag] = (max(axis.minValue, wrange[0]), axis.defaultValue if axis.defaultValue > wrange[0] else wrange[0], min(axis.maxValue, wrange[1]))
        else:
            limits[tag] = axis.defaultValue
    pinned = {k: v for k, v in limits.items() if k != "wght"}
    if pinned:
        font = instancer.instantiateVariableFont(font, pinned)
        import io
        buf = io.BytesIO()
        font.save(buf)
        buf.seek(0)
        font = TTFont(buf, lazy=False)
    w = axes["wght"]
    limits["wght"] = (w.minValue, w.defaultValue, w.maxValue)

    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "calt", "tnum", "lnum", "pnum", "case", "ccmp", "locl", "mark", "mkmk"]
    opts.name_IDs = [1, 2, 3, 4, 6]
    opts.notdef_outline = True
    opts.drop_tables += ["DSIG"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)

    upm = font["head"].unitsPerEm
    os2 = font["OS/2"]
    hhea = font["hhea"]
    has_tnum = any(fr.FeatureTag == "tnum" for fr in font["GSUB"].table.FeatureList.FeatureRecord) if "GSUB" in font else False
    avg = avg_width(font)
    size_adjust = round(avg / ARIAL_AVG * 100, 2)
    metrics[slug] = {
        "file": f"{slug}.woff2",
        "weights": [int(limits["wght"][0]), int(limits["wght"][2])],
        "sizeAdjust": size_adjust,
        "ascent": round(hhea.ascent / upm / (size_adjust / 100) * 100, 2),
        "descent": round(abs(hhea.descent) / upm / (size_adjust / 100) * 100, 2),
        "lineGap": round(hhea.lineGap / upm / (size_adjust / 100) * 100, 2),
        "tnum": has_tnum,
    }
    out = OUT / f"{slug}.woff2"
    font.flavor = "woff2"
    font.save(out)
    print(f"{slug:20s} {out.stat().st_size/1024:6.1f} KB  tnum={has_tnum}")

(OUT / "metrics.json").write_text(json.dumps(metrics, indent=2))
print("wrote", OUT / "metrics.json")

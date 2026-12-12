"""Trace the dove-and-cross mark from the old PNG logo into a single-colour SVG.

Usage: python scripts/trace-logo.py <path-to-logo1.png>
Writes public/img/logo-mark.svg (fill="currentColor", so CSS colours it per theme)
and scripts/.work/logo-preview.png for checking.
"""
import sys
import pathlib
import numpy as np
from PIL import Image, ImageFilter
import potrace

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1])
im = Image.open(src).convert("RGBA")
alpha = im.split()[3]
box = alpha.crop((0, 0, im.width, int(im.height * 0.68))).getbbox()
pad = 6
box = (box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad)
mark = alpha.crop(box)

SCALE = 6
big = mark.resize((mark.width * SCALE, mark.height * SCALE), Image.LANCZOS).filter(ImageFilter.GaussianBlur(SCALE * 0.6))
bitmap = potrace.Bitmap(np.array(big) <= 110)
path = bitmap.trace(turdsize=SCALE * SCALE * 6, alphamax=1.1, opticurve=True, opttolerance=0.3)


def f(v):
    return f"{v / SCALE:.1f}".rstrip("0").rstrip(".")


parts = []
for curve in path:
    s = curve.start_point
    d = [f"M{f(s.x)} {f(s.y)}"]
    for seg in curve.segments:
        if seg.is_corner:
            d.append(f"L{f(seg.c.x)} {f(seg.c.y)}L{f(seg.end_point.x)} {f(seg.end_point.y)}")
        else:
            d.append(f"C{f(seg.c1.x)} {f(seg.c1.y)} {f(seg.c2.x)} {f(seg.c2.y)} {f(seg.end_point.x)} {f(seg.end_point.y)}")
    parts.append("".join(d) + "Z")

w, h = mark.width, mark.height
svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" fill="currentColor" fill-rule="evenodd" role="img" aria-label="LumenDeo.TV">'
    f'<path d="{"".join(parts)}"/></svg>\n'
)
out = ROOT / "public" / "img" / "logo-mark.svg"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(svg)
print(f"wrote {out} ({len(svg)/1024:.1f} KB, {len(parts)} subpaths, viewBox {w}x{h})")

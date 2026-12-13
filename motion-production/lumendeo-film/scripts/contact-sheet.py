"""QC helper: tile rendered frames into one image. python scripts/contact-sheet.py <dir> <out.jpg> [cols]"""
import sys, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 2
files = sorted(f for f in os.listdir(d) if f.lower().endswith(('.jpg', '.jpeg', '.png')))
w, h = 960, 540
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), (40, 40, 40))
for i, f in enumerate(files):
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((w, h))
    ImageDraw.Draw(im).text((10, 8), f, fill=(255, 80, 80))
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out, quality=85)

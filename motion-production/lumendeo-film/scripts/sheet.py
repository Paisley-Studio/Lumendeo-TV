"""python scripts/sheet.py <shot,shot> [columns] [every]   Contact sheet of rendered frames -> work/sheet.jpg"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
R = Path(__file__).resolve().parent.parent / 'work'; W = int(sys.argv[2]) if len(sys.argv) > 2 else 4; every = int(sys.argv[3]) if len(sys.argv) > 3 else 12
ROOTDIR = 'stills' if '--stills' in sys.argv else 'frames'
fs = [f for s in sys.argv[1].split(',') for f in sorted((R / ROOTDIR / s).glob('*.jpg')) if ROOTDIR == 'stills' or (int(f.stem) - 1) % every == 0]
w = 1600 // W; h = w * 9 // 16; im = Image.new('RGB', (W * w, -(-len(fs) // W) * h)); d = ImageDraw.Draw(im)
for i, f in enumerate(fs):
    p = Image.open(f); p.draft('RGB', (w, h)); im.paste(p.resize((w, h)), (i % W * w, i // W * h)); d.text((i % W * w + 6, i // W * h + 4), f'{f.parent.name} {f.stem}', fill='white')
im.save(R / 'sheet.jpg', quality=88); print(len(fs), im.size)

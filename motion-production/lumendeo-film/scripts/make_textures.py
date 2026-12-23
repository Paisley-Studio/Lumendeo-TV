"""Prepare pictures used inside the 3D sets. Reads the app's artwork, writes only inside this project.

  assets/tex/scroll.jpg     the endless, forgettable catalogue the man scrolls through (invented titles, no real brands)
  assets/tex/<film>.jpg     real LumenDeo catalogue artwork
  public/img/logo.png     official logo, enlarged for 4K
"""
import random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT.parent.parent
TEX = ROOT / 'assets/tex'; TEX.mkdir(parents=True, exist_ok=True)
PUB = ROOT / 'public/img'; PUB.mkdir(parents=True, exist_ok=True)
FONT = 'C:/Windows/Fonts/arialbd.ttf'


def font(px):
    try:
        return ImageFont.truetype(FONT, px)
    except OSError:
        return ImageFont.load_default(px)


def scroll():
    """A tall wall of bland tiles. The titles are the joke: they are forgettable on purpose."""
    random.seed(7)
    titles = ['MEH', 'EXPLOSION 9', 'LOUD CARS', 'SEQUEL AGAIN', 'PEOPLE YELLING', 'SHARKS?', 'THE BLAND', 'NAP: THE MOVIE', 'REBOOT 4',
              'BEIGE', 'SO RANDOM', 'JUST NOISE', 'FILLER', 'EPISODE 612', 'MAYBE LATER', 'OK I GUESS', 'STILL LOADING', 'THE SAME ONE']
    W, H = 1600, 5400
    im = Image.new('RGB', (W, H), (10, 12, 18)); d = ImageDraw.Draw(im)
    tw, th, g = 366, 206, 26
    row = 0
    for y in range(30, H - th, th + 64):
        for i in range(4):
            x = 30 + i * (tw + g); hue = random.choice([(70, 90, 120), (110, 74, 74), (76, 100, 92), (104, 96, 70), (88, 76, 110), (60, 66, 78)])
            t = np.linspace(1.25, 0.45, th)[:, None, None] * np.array(hue)[None, None] * (0.85 + 0.3 * np.linspace(0, 1, tw))[None, :, None]
            tile = Image.fromarray(t.clip(0, 255).astype(np.uint8)); td = ImageDraw.Draw(tile)
            for _ in range(3):
                r = random.randint(30, 90); cx, cy = random.randint(0, tw), random.randint(0, th); c = tuple(min(255, int(v * 1.35)) for v in hue)
                td.ellipse([cx - r, cy - r, cx + r, cy + r], fill=c)
            tile = tile.filter(ImageFilter.GaussianBlur(9)); td = ImageDraw.Draw(tile)
            name = titles[(row * 4 + i * 5) % len(titles)]; f = font(34 if len(name) < 11 else 26)
            td.text((16, th - 52), name, font=f, fill=(226, 230, 236)); im.paste(tile, (x, y))
        row += 1
    im.save(TEX / 'scroll.jpg', quality=90)


def artwork():
    src = APP / 'scripts/.work/sample-media'
    wr = Image.open(src / 'war-room-1600.webp').convert('RGB')
    # A joke tagline is baked into this copy of the artwork. It does not belong in the campaign, so it is painted out here.
    mask = Image.new('L', wr.size, 0); ImageDraw.Draw(mask).rectangle([700, 462, 1600, 530], fill=255)
    wr.paste(Image.new('RGB', wr.size, (9, 6, 4)), (0, 0), mask.filter(ImageFilter.GaussianBlur(10)))
    wr.save(TEX / 'war-room.jpg', quality=94)
    Image.open(src / 'heaven-1600.webp').convert('RGB').save(TEX / 'heaven.jpg', quality=94)
    v = Image.open(src / 'vatican-1600.webp').convert('RGB')  # crop below the third-party format badges
    v.crop((0, 110, 1404, 900)).resize((1600, 900), Image.LANCZOS).save(TEX / 'vatican.jpg', quality=94)
    Image.open(src / 'magical-1600.webp').convert('RGB').save(TEX / 'saints.jpg', quality=94)


def logo():
    """Enlarge the official artwork (no redrawing): bleed solid colour outward, then rebuild a crisp alpha edge."""
    K = 6; lg = Image.open(APP / 'public/img/logo-full.png').convert('RGBA'); a = np.asarray(lg).astype(np.float32)
    w = (a[..., 3] > 216).astype(np.float32); blur = lambda x: np.asarray(Image.fromarray(x.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32)
    pre, wb = blur(a[..., :3] * w[..., None]), blur(w * 255)[..., None]
    rgb = np.where(w[..., None] > 0, a[..., :3], np.where(wb > 1, pre / np.maximum(wb, 1) * 255, 0)).clip(0, 255).astype(np.uint8)
    size = (lg.width * K, lg.height * K); big = Image.fromarray(rgb).resize(size, Image.LANCZOS)
    al = np.asarray(lg.split()[3].resize(size, Image.BICUBIC).filter(ImageFilter.GaussianBlur(K * 0.35))).astype(np.float32)
    big.putalpha(Image.fromarray(((al - 80) / 96 * 255).clip(0, 255).astype(np.uint8))); big.save(PUB / 'logo.png', optimize=True)


scroll(); artwork(); logo()
(ROOT / 'public/fonts').mkdir(exist_ok=True); (ROOT / 'public/fonts/quicksand.woff2').write_bytes((APP / 'public/fonts/quicksand.woff2').read_bytes())
print('textures ready')

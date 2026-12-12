# Builds the social share images (Open Graph / X / WhatsApp) from the real logo.
# python scripts/make-share.py  ->  public/img/og-image.jpg (1200x630) and og-square.jpg (1200x1200)
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
img = lambda *p: os.path.join(root, 'public', 'img', *p)
FONT = os.path.join(root, 'scripts', '.work', 'fonts', 'Quicksand.ttf')
NAVY, DEEP, TEAL, ORANGE, WHITE = (1, 64, 109), (1, 26, 46), (1, 180, 186), (255, 122, 15), (245, 254, 254)

def font(size, weight=700):
    f = ImageFont.truetype(FONT, size)
    try: f.set_variation_by_axes([weight])
    except Exception: pass
    return f

def backdrop(w, h):
    bg = Image.new('RGB', (w, h), DEEP)
    px = bg.load()
    for y in range(h):
        for x in range(0, w):
            t = min(1, (x / w) * 0.55 + (1 - y / h) * 0.45)
            px[x, y] = tuple(int(DEEP[i] + (NAVY[i] - DEEP[i]) * t) for i in range(3))
    glow = Image.new('L', (w, h), 0)
    ImageDraw.Draw(glow).ellipse((-w * 0.15, h * 0.05, w * 0.55, h * 1.15), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    bg = Image.composite(Image.new('RGB', (w, h), (40, 110, 150)), bg, glow)
    return bg

def logo(height):
    lg = Image.open(img('logo.png')).convert('RGBA')
    lg = lg.crop(lg.getbbox())
    return lg.resize((round(lg.width * height / lg.height), height), Image.LANCZOS)

def pill(d, xy, text, f, fill, color):
    x, y = xy
    l, t, r, b = d.textbbox((0, 0), text, font=f)
    pw, ph = r - l + 44, b - t + 26
    d.rounded_rectangle((x, y, x + pw, y + ph), radius=ph // 2, fill=fill)
    d.text((x + 22 - l, y + 13 - t), text, font=f, fill=color)
    return pw, ph

# 1200 x 630
W, H = 1200, 630
bg = backdrop(W, H)
lg = logo(440)
bg.paste(lg, (70, (H - lg.height) // 2), lg)
d = ImageDraw.Draw(bg)
x = 70 + lg.width + 70
pill(d, (x, 150), 'FILM OF THE MONTH', font(24, 700), ORANGE, WHITE)
d.text((x, 215), 'Christian films', font=font(66, 700), fill=WHITE)
d.text((x, 290), 'to watch tonight', font=font(66, 700), fill=WHITE)
d.text((x, 390), 'On your phone · Pay with M-PESA', font=font(30, 600), fill=TEAL)
d.text((x, 440), 'Faith, scriptures, saints and more', font=font(26, 500), fill=(190, 215, 225))
d.rectangle((0, H - 10, W, H), fill=ORANGE)
d.rectangle((0, H - 10, W * 0.62, H), fill=TEAL)
bg.save(img('og-image.jpg'), quality=88, optimize=True, progressive=True)

# 1200 x 1200 (WhatsApp and others that crop to a square)
S = 1200
sq = backdrop(S, S)
lg = logo(700)
sq.paste(lg, ((S - lg.width) // 2, 130), lg)
d = ImageDraw.Draw(sq)
t = 'Christian films to watch tonight'
f = font(56, 700); l, _, r, _ = d.textbbox((0, 0), t, font=f)
d.text(((S - (r - l)) // 2 - l, 900), t, font=f, fill=WHITE)
t = 'On your phone · Pay with M-PESA'
f = font(38, 600); l, _, r, _ = d.textbbox((0, 0), t, font=f)
d.text(((S - (r - l)) // 2 - l, 990), t, font=f, fill=TEAL)
d.rectangle((0, S - 14, S, S), fill=ORANGE)
d.rectangle((0, S - 14, S * 0.62, S), fill=TEAL)
sq.save(img('og-square.jpg'), quality=86, optimize=True, progressive=True)
print('ok', os.path.getsize(img('og-image.jpg')), os.path.getsize(img('og-square.jpg')))

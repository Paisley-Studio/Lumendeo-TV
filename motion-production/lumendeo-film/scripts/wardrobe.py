"""Costume and make-up for the CG family, so they read as one family. Writes assets/tex/{girl,mum}/*.jpg."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

R = Path(__file__).resolve().parent.parent; A = R / 'work/assets/avatars'


def load(p): return np.asarray(Image.open(p).convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
def save(x, p): p.parent.mkdir(parents=True, exist_ok=True); Image.fromarray((x.clip(0, 1) * 255).astype(np.uint8)).save(p, quality=94)
def poly(pts, blur=9):
    m = Image.new('L', (1024, 1024)); ImageDraw.Draw(m).polygon([(x * 2.048, y * 2.048) for x, y in pts], fill=255)
    return (np.asarray(m.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255)[..., None]
def tone(x, mean, target, contrast=1.0):
    """Shift colour toward a target tone while keeping all painted detail (multiplicative)."""
    return np.array(target) * (x / np.array(mean)) ** contrast
def skin_mask(x, blur=2):
    r, g, b = x[..., 0], x[..., 1], x[..., 2]; m = ((r > g * 1.12) & (g > b * 1.05) & (r > 0.42) & (r - b > 0.14)).astype(np.float32)
    return (np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255)[..., None]


SKIN = (0.40, 0.235, 0.15)
# ---- daughter
h = load(A / 'Female_Child_01/head_color.jpg')
skin = poly([(0, 212), (62, 212), (104, 200), (112, 162), (138, 156), (162, 142), (186, 114), (216, 96), (250, 88), (278, 93), (312, 110), (336, 138), (366, 150), (390, 164), (396, 204), (440, 213), (500, 205), (500, 300), (380, 325), (290, 385), (250, 400), (175, 380), (110, 300), (0, 305)])
keep = np.maximum(poly([(0, 305), (62, 312), (100, 395), (190, 430), (190, 500), (0, 500)], 3), 0)
hair = tone(h.mean(2, keepdims=True), 0.5, (0.075, 0.052, 0.042), 1.25)
face = tone(h, (0.80, 0.62, 0.48), SKIN, 1.15)
y, x = np.mgrid[0:1024, 0:1024] / 2.048
lips = (np.exp(-(((x - 250) / 24) ** 2 + ((y - 203) / 8) ** 2) * 1.2))[..., None]; face = face * (1 - 0.35 * lips) + 0.35 * lips * np.array([0.42, 0.17, 0.15])
out = hair * (1 - skin) + face * skin; pink = ((h[..., 0] - h[..., 1] > 0.12) & (h[..., 2] > h[..., 1] * 0.93) & (y > 400) & (x > 240)).astype(np.float32)[..., None]
out = out * (1 - pink) + pink * np.array([0.85, 0.3, 0.2]) * h.mean(2, keepdims=True) * 1.2; out = out * (1 - keep) + h * keep
brow = sum(np.exp(-(((x - cx) / 15) ** 2 + ((y - (123 + 0.012 * (x - cx) ** 2)) / 2.6) ** 2)) for cx in (216, 278))[..., None]; out = out * (1 - 0.72 * brow.clip(0, 1))
iris = np.clip(1.35 - np.hypot(x - 131, y - 466) / 9.5, 0, 1)[..., None]; out = out * (1 - iris) + iris * out.mean(2, keepdims=True) * np.array([0.95, 0.55, 0.32])
save(out, R / 'assets/tex/girl/head_color.jpg')
b = load(A / 'Female_Child_01/body_color.jpg'); mg = np.clip((np.minimum(b[..., 0], b[..., 2]) - b[..., 1]) * 4, 0, 1)[..., None]
sm = skin_mask(b) * (y < 140)[..., None]
b2 = b * (1 - mg) + mg * np.array([1.0, 0.36, 0.24]) * b.max(2, keepdims=True) * 1.05; b2 = b2 * (1 - sm) + tone(b, (0.88, 0.70, 0.58), SKIN, 1.2) * sm
save(b2, R / 'assets/tex/girl/body_color.jpg')
# ---- mum
h = load(A / 'Female_Party_02/head_color.jpg'); lum = h.mean(2, keepdims=True); m = np.clip((lum - 0.2) * 6, 0, 1) * (1 - keep)
save(h * (1 - m) + tone(h, (0.82, 0.60, 0.40), (0.47, 0.285, 0.18), 1.1) * m, R / 'assets/tex/mum/head_color.jpg')
b = load(A / 'Female_Party_02/body_color.jpg'); sm = skin_mask(b); save(b * (1 - sm) + tone(b, (0.82, 0.60, 0.40), (0.47, 0.285, 0.18), 1.1) * sm, R / 'assets/tex/mum/body_color.jpg')
s = Image.new('RGB', (2000, 500))
for i, p in enumerate(('girl/head_color', 'girl/body_color', 'mum/head_color', 'mum/body_color')): s.paste(Image.open(R / f'assets/tex/{p}.jpg').resize((500, 500)), (i * 500, 0))
s.save(R / 'assets/tex-check.jpg')

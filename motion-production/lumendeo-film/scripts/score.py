"""Original score and sound design, synthesised for this film and cut to its timeline.

  .tools/vo/Scripts/python scripts/score.py      reads src/data/timeline.json, writes public/audio/{music,sfx}.wav

Timeline cues (seconds) come from the edit, so every hit lands on a cut. Nothing here is sampled or licensed.
"""
import json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
T = json.loads((ROOT / 'src/data/timeline.json').read_text())
CUE = T['cues']; DUR = T['totalFrames'] / T['fps']; N = int(DUR * SR) + SR
rng = np.random.default_rng(12)
BPM = 112; BEAT = 60 / BPM


def f(m): return 440 * 2 ** ((m - 69) / 12)
def filt(x, lo=None, hi=None, o=2):
    if lo: x = sosfilt(butter(o, lo, 'high', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(o, hi, 'low', fs=SR, output='sos'), x)
    return x
def t_(d): return np.arange(int(d * SR)) / SR


class Bus:
    def __init__(s): s.a = np.zeros((N, 2)); s.send = np.zeros((N, 2))
    def add(s, x, at, g=1.0, pan=0.0, rev=0.2):
        i = int(at * SR)
        if i < 0: x = x[-i:]; i = 0
        x = x[:max(0, N - i)]; st = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414
        s.a[i:i + len(x)] += st; s.send[i:i + len(x)] += st * rev
    def out(s, secs=2.6):
        t = t_(secs); ir = rng.normal(size=(len(t), 2)) * np.exp(-t * 2.6)[:, None]; ir = np.stack([filt(ir[:, k], 180, 6500) for k in (0, 1)], 1); ir /= np.sqrt((ir ** 2).sum(0))
        w = np.stack([fftconvolve(s.send[:, k], ir[:, k])[:N] for k in (0, 1)], 1)
        return s.a + w * 0.9


# ---------- instruments ----------
def pizz(m, v=1):
    t = t_(0.55); x = sum(np.sin(2 * np.pi * f(m) * k * t) * np.exp(-t * (9 + 5 * k)) / k for k in range(1, 7)); return v * x * np.minimum(1, t * 900) + v * 0.08 * filt(rng.normal(size=len(t)), 1500) * np.exp(-t * 130)
def piano(m, d=3.0, v=1):
    t = t_(d); x = sum(np.sin(2 * np.pi * f(m) * k * np.sqrt(1 + 0.0004 * k * k) * t + k) * np.exp(-t * (0.9 + 0.55 * k)) / k ** 1.25 for k in range(1, 11)); return v * 0.6 * x * np.minimum(1, t * 500)
def strings(m, d, v=1, att=0.35, bright=2600):
    t = t_(d + 0.5); x = np.zeros(len(t))
    for det in (-0.11, -0.05, 0.03, 0.08, 0.14):
        ph = np.cumsum(f(m + det + 0.05 * np.sin(2 * np.pi * (5.1 + det) * t + det * 40) * np.minimum(1, t / 0.8))) / SR + rng.random(); x += 2 * (ph % 1) - 1
    e = np.minimum(1, t / att) * np.clip((d + 0.5 - t) / 0.5, 0, 1); return v * 0.16 * filt(x, 90, bright) * e
def brass(m, d, v=1):
    t = t_(d + 0.3); x = np.zeros(len(t))
    for det in (-0.06, 0.0, 0.07): x += 2 * ((np.cumsum(np.full(len(t), f(m + det))) / SR + rng.random()) % 1) - 1
    sw = np.minimum(1, t / 0.16) * np.clip((d + 0.3 - t) / 0.3, 0, 1); lo, hi = filt(x, 60, 700), filt(x, 60, 2800); return v * 0.24 * (lo * (1 - sw) + hi * sw) * sw
def choir(m, d, v=1):
    t = t_(d + 0.8); s = strings(m, d + 0.3, 1, 0.7, 5000); s = np.pad(s, (0, max(0, len(t) - len(s))))[:len(t)]
    return v * 1.6 * sum(sosfilt(butter(1, [c * 0.88, c * 1.12], 'band', fs=SR, output='sos'), s) * g for c, g in ((620, 1), (1050, .7), (2700, .25)))
def taiko(v=1, p=62):
    t = t_(1.5); return v * (np.sin(2 * np.pi * (p * t + 28 * (1 - np.exp(-t * 26)) / 26 * 3)) * np.exp(-t * 4.2) + 0.35 * filt(rng.normal(size=len(t)), 120, 1400) * np.exp(-t * 32))
def kick(v=1):
    t = t_(0.4); return v * np.sin(2 * np.pi * (48 * t + 3.2 * (1 - np.exp(-t * 38)))) * np.exp(-t * 9)
def clap(v=1):
    t = t_(0.3); n = filt(rng.normal(size=len(t)), 900, 6500); return v * 0.5 * n * (np.exp(-t * 26) + 0.6 * np.exp(-((t - 0.012) / 0.004) ** 2))
def hat(v=1, d=55):
    t = t_(0.12); return v * 0.22 * filt(rng.normal(size=len(t)), 7500) * np.exp(-t * d)
def bass(m, d, v=1):
    t = t_(d); return v * 0.7 * np.tanh(1.6 * (np.sin(2 * np.pi * f(m) * t) + 0.3 * np.sin(4 * np.pi * f(m) * t))) * np.minimum(1, t * 120) * np.exp(-t * 2.2)
def bell(m, d=3, v=1):
    t = t_(d); return v * 0.35 * sum(np.sin(2 * np.pi * f(m) * r * t) * np.exp(-t * dc) * g for r, dc, g in ((1, 1.4, 1), (2.0, 2.2, .5), (2.76, 3.5, .3), (5.4, 6, .15)))
def riser(d, v=1):
    t = t_(d); u = t / d; n = rng.normal(size=len(t)); return v * 0.4 * (filt(n, 300, 2000) * (1 - u) + filt(n, 2500, 11000) * u) * u ** 2.4 + v * 0.12 * np.sin(2 * np.pi * np.cumsum(180 * 2 ** (u * 2.4)) / SR) * u ** 3
def boom(v=1):
    t = t_(3.2); return v * (np.sin(2 * np.pi * (34 * t + 5 * (1 - np.exp(-t * 14)))) * np.exp(-t * 1.5) + 0.5 * filt(rng.normal(size=len(t)), 40, 900) * np.exp(-t * 7))
def whoosh(d=0.7, v=1):
    t = t_(d); u = t / d; n = rng.normal(size=len(t)); return v * 0.55 * filt(n, 250, 5200) * np.sin(np.pi * u) ** 3
def click(v=1):
    t = t_(0.05); return v * (filt(rng.normal(size=len(t)), 2200, 9000) * np.exp(-t * 420) + 0.5 * np.sin(2 * np.pi * 1750 * t) * np.exp(-t * 260))


M, S = Bus(), Bus()
s1, wait, warm, s2, s3, s4, dark, s5, meet, s6, logo = [CUE[k] for k in ('s1', 'wait', 'warm', 's2', 's3', 's4', 'dark', 's5', 'meet', 's6', 'logo')]

# ---------- 1. playful pizzicato that keeps getting bored, then stops dead on WAIT ----------
tune = [62, 65, 69, 65, 61, 65, 69, None, 60, 65, 69, 65, 59, None, 58, 57]
b = 0
while s1 + b * BEAT / 2 < wait - 0.05:
    m = tune[b % 16]
    if m: M.add(pizz(m, 0.42), s1 + b * BEAT / 2, 1, -0.25 + 0.5 * (b % 2), 0.12)
    if b % 4 == 0: M.add(pizz([38, 37, 36, 35][b // 4 % 4], 0.6), s1 + b * BEAT / 2, 1, 0, 0.1)
    if b % 4 == 2: M.add(hat(0.5), s1 + b * BEAT / 2, 1, 0.3, 0.05)
    b += 1
# record stop
t = t_(0.5); u = t / 0.5; S.add(0.5 * np.sin(2 * np.pi * np.cumsum(620 * (1 - u) ** 2 + 40) / SR) * (1 - u) + 0.35 * filt(rng.normal(size=len(t)), 700, 5000) * (1 - u) ** 2, wait - 0.06, 0.9)
S.add(boom(0.75), wait, 1, 0, 0.3)
for c in CUE['clicks']: S.add(click(0.5), c, 1, 0.15, 0.1)
# curiosity: one held note, then warm chords arrive with the light
for k, m in enumerate((69, 72, 76)): M.add(piano(m, 3, 0.18), warm - 0.9 + k * 0.32, 1, 0.2, 0.6)
for m in (50, 57, 62, 66, 69): M.add(strings(m, s2 - warm + 0.4, 0.42, 1.2), warm, 1, (m - 60) / 40, 0.5)
S.add(riser(s2 - warm, 0.55), warm, 1, 0, 0.3); S.add(whoosh(0.8, 0.6), s2 - 0.4)

# ---------- 2 and 3. a joyful groove in D that gathers layers ----------
CH = [(38, (62, 66, 69)), (35, (59, 62, 66)), (43, (59, 62, 67)), (33, (57, 61, 64))]
end = s4 - 1.9; b = 0
while True:
    at = s2 + b * BEAT
    if at >= end: break
    r, ch = CH[b // 4 % 4]; full = at >= s3
    M.add(kick(0.62), at, 1, 0, 0.05)
    if b % 2: M.add(clap(0.42), at, 1, 0.05, 0.2)
    for h in (0, .5): M.add(hat(0.55 if h else 0.3), at + h * BEAT, 1, 0.35, 0.05)
    if full:
        for h in (.25, .75): M.add(hat(0.3), at + h * BEAT, 1, -0.35, 0.05)
    M.add(bass(r, BEAT * 0.9, 0.42), at); M.add(bass(r + 12, BEAT * 0.4, 0.26), at + BEAT * 0.5)
    for i, h in enumerate((0, .5)): M.add(pizz(ch[(b + i) % 3] + 12, 0.24), at + h * BEAT, 1, -0.4 + 0.8 * i, 0.25)
    if b % 4 == 0:
        for m in ch: M.add(piano(m, 2.4, 0.34), at, 1, -0.1, 0.25); M.add(strings(m + (12 if full else 0), BEAT * 4, 0.34 if full else 0.2, 0.3), at, 1, (m - 62) / 14, 0.4)
    if full and b % 4 == 2: M.add(brass(ch[1], BEAT * 1.4, 0.28), at, 1, 0.2, 0.3)
    b += 1
for c in CUE['cuts3']: S.add(whoosh(0.45, 0.34), c - 0.22, 1, rng.uniform(-.6, .6))
M.add(piano(78, 4, 0.4), end + 0.1, 1, 0, 0.8); M.add(piano(74, 4, 0.3), end + 0.75, 1, 0, 0.8)
S.add(riser(1.7, 0.95), s4 - 1.7, 1, 0, 0.3)

# ---------- 4. the epic: D minor, hits on every cut ----------
hits = CUE['hits4']
prog = [(38, (62, 65, 69)), (34, (58, 62, 65)), (41, (57, 60, 65)), (36, (55, 60, 64)), (43, (58, 62, 67))]
for i, h in enumerate(hits):
    d = (hits[i + 1] if i + 1 < len(hits) else dark) - h; r, ch = prog[i % 5]
    S.add(boom(0.62), h, 1, 0, 0.35); M.add(taiko(0.75), h, 1, -0.1, 0.4)
    for m in (r, r + 12, *ch): M.add(brass(m, max(.4, d - 0.15), 0.42), h, 1, (m - 55) / 30, 0.35)
    for m in ch: M.add(strings(m + 12, d, 0.6, 0.12, 4200), h, 1, (m - 62) / 14, 0.4); M.add(choir(m + 12, d, 0.42), h, 1, 0, 0.6)
a = hits[0]; k = 0
while a < dark - 0.05:
    r, ch = prog[max(i for i, h in enumerate(hits) if h <= a + 1e-3) % 5]
    M.add(strings([ch[0], ch[2], ch[1], ch[2]][k % 4], 0.1, 0.62, 0.012, 3800), a, 1, -0.3, 0.2)
    if k % 8 in (0, 3, 6): M.add(taiko(0.42 + 0.1 * (k % 8 == 0), 74), a, 1, 0.25, 0.3)
    a += BEAT / 4; k += 1
# "even in our darkest moments": everything falls away, then climbs back
for m in (50, 57, 65): M.add(strings(m, s5 - dark, 0.34, 1.0, 1500), dark, 1, (m - 57) / 20, 0.6)
for i, m in enumerate((74, 77, 81, 86)): M.add(piano(m, 3, 0.3), dark + 0.35 + i * (s5 - dark - 0.8) / 4, 1, 0.1 * i, 0.7)
for m in (62, 66, 69, 74): M.add(strings(m, (s5 - dark) * 0.5, 0.42, (s5 - dark) * 0.42, 3600), dark + (s5 - dark) * 0.5, 1, (m - 67) / 14, 0.5)
S.add(riser((s5 - dark) * 0.6, 0.6), s5 - (s5 - dark) * 0.6)

# ---------- 5. a breath, the dare, then the reveal in D major ----------
S.add(boom(0.55), s5, 1, 0, 0.5)
t = t_(meet - s5); M.add(0.2 * np.sin(2 * np.pi * 36.7 * t) * np.minimum(1, t) * (0.7 + 0.3 * np.sin(2 * np.pi * 1.86 * t)), s5)
S.add(riser(meet - s5 - 0.25, 1.05), s5 + 0.12, 1, 0, 0.3)
S.add(boom(1.0), meet, 1, 0, 0.45); M.add(taiko(1.0, 55), meet, 1, 0, 0.4); S.add(bell(86, 4, 0.45), meet, 1, 0, 0.8)
theme = [(0, 69, 1.5), (1.5, 74, .5), (2, 78, 1.5), (3.5, 76, .5), (4, 74, 1.5), (5.5, 71, .5), (6, 73, 2), (8, 74, 1.5), (9.5, 78, .5), (10, 81, 2), (12, 79, 1), (13, 78, 1), (14, 76, 2)]
MAJ = [(38, (62, 66, 69)), (35, (59, 62, 66)), (31, (59, 62, 67)), (33, (57, 61, 64))]
b = 0; stop = CUE['thin']
while meet + b * BEAT < logo - 0.05:
    at = meet + b * BEAT; r, ch = MAJ[b // 4 % 4]; big = at < s6; thin = at >= stop
    if b % 4 == 0:
        for m in ch: M.add(strings(m + 12, BEAT * 4, 0.24 if thin else 0.52, 0.18, 4200), at, 1, (m - 62) / 12, 0.45)
        if not thin:
            for m in (r + 12, *ch): M.add(brass(m, BEAT * 3.6, 0.36 if big else 0.2), at, 1, (m - 55) / 30, 0.35)
        if big:
            for m in ch: M.add(choir(m + 12, BEAT * 4, 0.36), at, 1, 0, 0.6)
        if not big:
            for m in ch: M.add(piano(m, 2.6, 0.36), at, 1, 0, 0.3)
    if not thin:
        M.add(bass(r, BEAT * 0.95, 0.5), at)
        if big: M.add(taiko(0.62 if b % 4 == 0 else 0.3), at, 1, 0, 0.3)
        else: M.add(kick(0.55), at); M.add(hat(0.4), at + BEAT / 2, 1, 0.3); (b % 2) and M.add(clap(0.3), at, 1, 0, 0.2)
        for q in range(4): M.add(strings(ch[(q + b) % 3] + 12, 0.1, 0.36, 0.012, 3600), at + q * BEAT / 4, 1, 0.35, 0.2)
    b += 1
span = 16 * BEAT; rep = 0
while meet + rep * span < stop:
    for at, m, d in theme:
        w = meet + rep * span + at * BEAT
        if w < stop:
            big = w < s6; M.add(strings(m + 12, d * BEAT, 0.72 if big else 0.42, 0.08, 5200), w, 1, -0.2, 0.45); big and M.add(brass(m, d * BEAT, 0.6), w, 1, 0.15, 0.35)
    rep += 1
for c in CUE['cuts6']: S.add(whoosh(0.4, 0.28), c - 0.2, 1, rng.uniform(-.6, .6))

# ---------- the signature: four rising notes, one warm chord ----------
S.add(riser(1.0, 0.45), logo - 1.0, 1, 0, 0.3); S.add(boom(0.6), logo, 1, 0, 0.4)
for m in (38, 50, 57, 62, 66, 69): M.add(strings(m, max(2.5, DUR - logo - 1.2), 0.4, 0.25, 3200), logo, 1, (m - 55) / 30, 0.5)
sig = max(logo + 2.5, DUR - 2.7)
for i, m in enumerate((69, 74, 78, 86)): S.add(bell(m, 3.2, 0.62), sig + i * 0.2, 1, -0.3 + 0.2 * i, 0.7); M.add(piano(m - 12, 3, 0.4), sig + i * 0.2, 1, 0, 0.5)

out = ROOT / 'public/audio'; out.mkdir(parents=True, exist_ok=True)
L = int(DUR * SR); mu, sx = M.out()[:L], S.out(2.0)[:L]
fade = np.ones(L); q = int(0.7 * SR); fade[-q:] = np.linspace(1, 0, q) ** 1.5
for n, x, peak in (('music', mu, 0.82), ('sfx', sx, 0.8)):
    x = np.stack([filt(x[:, k], 28) for k in (0, 1)], 1); x = np.tanh(x / np.percentile(np.abs(x), 99.7) * 0.62) * fade[:, None]
    sf.write(out / f'{n}.wav', x * peak, SR, subtype='PCM_16'); print(n, 'peak', round(float(np.abs(x).max() * peak), 2))

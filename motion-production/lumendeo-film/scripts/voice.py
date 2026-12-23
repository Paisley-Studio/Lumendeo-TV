"""Perform voiceover/script.json with Kokoro (Apache-2.0), or use a licensed recording when one is supplied.

  .tools/vo/Scripts/python scripts/voice.py audition         one line in several voices -> work/audition
  .tools/vo/Scripts/python scripts/voice.py perform [ids]    all (or some) lines -> public/audio/vo + src/data/vo.json

voiceover/final/<id>.wav always wins over the generated performance.
"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
# Fenrir measured liveliest and Puck deepest in `audition`; the mix shifts per line (see script.json).
BLEND = {'am_fenrir': 0.65, 'am_puck': 0.35}


def engine():
    from kokoro_onnx import Kokoro
    return Kokoro(str(ROOT / '.tools/kokoro/kokoro.onnx'), str(ROOT / '.tools/kokoro/voices.bin'))


def style(k, blend):
    return sum(k.get_voice_style(v) * w for v, w in blend.items())


def trim(x, sr, pad=0.03, thresh=0.012):
    loud = np.flatnonzero(np.abs(x) > thresh)
    if not len(loud):
        raise SystemExit('silent line')
    p = int(pad * sr)
    return x[max(0, loud[0] - p):loud[-1] + p * 3]


def master(x, sr, gain):
    """Broadcast-style chain: high-pass, body, presence, compression, level."""
    if x.ndim > 1:
        x = x.mean(1)
    x = resample_poly(x, SR, sr)
    x = sosfilt(butter(2, 75, 'high', fs=SR, output='sos'), x)
    x = x + 0.22 * sosfilt(butter(1, [110, 230], 'band', fs=SR, output='sos'), x)
    x = x + 0.30 * sosfilt(butter(1, [2800, 6500], 'band', fs=SR, output='sos'), x)
    env = np.sqrt(np.maximum(sosfilt(butter(1, 18, fs=SR, output='sos'), x * x), 1e-9))
    ref = np.percentile(env, 90)
    x = x * np.minimum(1.6, (env / ref) ** -0.38)
    active = np.abs(x) > 0.02 * np.abs(x).max()
    x = x * 10 ** ((-19 + gain) / 20) / np.sqrt(np.mean(x[active] ** 2))
    x = np.tanh(x * 1.15) / 1.15
    f = int(0.008 * SR)
    x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    return x


def melody(x, sr):
    """How alive a read is: median pitch, pitch spread in semitones, loudness spread in dB."""
    n, h = int(0.04 * sr), int(0.01 * sr); f0, db = [], []
    for i in range(0, len(x) - n, h):
        w = x[i:i + n] - x[i:i + n].mean(); e = np.sqrt((w ** 2).mean())
        if e < 0.02: continue
        a = np.correlate(w, w, 'full')[n - 1:]; lo, hi = int(sr / 320), int(sr / 65); k = lo + a[lo:hi].argmax()
        db.append(20 * np.log10(e))
        if a[k] > 0.45 * a[0]: f0.append(sr / k)
    f0 = np.array(f0); st = 12 * np.log2(f0 / np.median(f0)); st = st[np.abs(st) < 11]
    return {'pitch_hz': int(np.median(f0)), 'spread_semitones': round(float(st.std()), 2), 'loudness_spread_db': round(float(np.std(db)), 1)}


def main():
    mode, ids = (sys.argv[1:2] or ['perform'])[0], sys.argv[2:]
    lines = json.loads((ROOT / 'voiceover/script.json').read_text('utf8'))['lines']
    k = None
    if mode == 'audition':
        k = engine(); out = ROOT / 'work/audition'; out.mkdir(parents=True, exist_ok=True)
        text = "Wait! Before you spend another weekend scrolling... Meet Loomen Dayo T V!"
        for name, blend in {'michael': {'am_michael': 1}, 'fenrir': {'am_fenrir': 1}, 'puck': {'am_puck': 1}, 'blend': BLEND}.items():
            x, sr = k.create(text, voice=style(k, blend), speed=1.05, lang='en-us')
            sf.write(out / f'{name}.wav', master(trim(x, sr), sr, 0), SR); print(name, round(len(x) / sr, 2), melody(x, sr), flush=True)
        return
    out = ROOT / 'public/audio/vo'; out.mkdir(parents=True, exist_ok=True)
    meta_path = ROOT / 'src/data/vo.json'; meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    for l in lines:
        if ids and l['id'] not in ids:
            continue
        final = ROOT / 'voiceover/final' / f"{l['id']}.wav"
        if final.exists():
            x, sr = sf.read(final)
        else:
            k = k or engine()
            x, sr = k.create(l['text'], voice=style(k, l.get('blend', BLEND)), speed=l['speed'], lang='en-us')
        y = master(trim(x if x.ndim == 1 else x.mean(1), sr), sr, l['gain'])
        sf.write(out / f"{l['id']}.wav", y, SR, subtype='PCM_16')
        meta[l['id']] = {'scene': l['scene'], 'seconds': round(len(y) / SR, 3), 'source': 'recording' if final.exists() else 'kokoro'}
        meta_path.write_text(json.dumps(dict(sorted(meta.items())), indent=1)); print(l['id'], meta[l['id']]['seconds'], flush=True)
    print('total speech', round(sum(m['seconds'] for m in meta.values()), 1))


main()

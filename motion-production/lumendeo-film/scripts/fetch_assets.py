"""Fetch the Microsoft Rocketbox (MIT) avatars and motion capture this film uses into work/assets.

  python scripts/fetch_assets.py [scene1|all]

Textures arrive as 12-16 MB TGAs and are stored as JPEG/PNG straight away. Existing files are skipped.
"""
import gzip, io, os, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'work/assets'
RAW = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/'
# avatar -> texture prefix is discovered from the repository listing
CAST = {
    'scene1': ['Adults/Male_Adult_04'],
    'all': ['Adults/Male_Adult_04', 'Adults/Male_Adult_12', 'Adults/Female_Party_02', 'Children/Male_Child_02', 'Children/Female_Child_01',
            'Professions/Business_Female_01', 'Professions/Business_Male_05', 'Adults/Male_Adult_18', 'Adults/Female_Adult_11', 'Adults/Female_Adult_12'],
}
CLIPS = {
    'scene1': ['m_sit_chair_idle_relaxed_01', 'm_sit_chair_idle_neutral_01', 'm_sit_chair_idle_look_around'],
    'all': ['m_sit_chair_idle_relaxed_01', 'm_sit_chair_idle_neutral_01', 'm_sit_chair_idle_look_around', 'm_sit_chair_idle_neutral_02',
            'f_sit_chair_idle_relaxed_01', 'f_sit_chair_idle_neutral_01', 'f_sit_chair_idle_touch_hair', 'f_sit_down_chair_01',
            'm_gestic_laugh_low', 'f_gestic_laugh_low', 'f_gestic_laugh_loud', 'm_gestic_laugh_loud', 'f_cheer_01', 'm_cheer_01', 'f_cheer_03', 'm_idle_neutral_01', 'f_idle_neutral_01', 'm_walk_neutral_01', 'm_run_neutral_01', 'f_walk_neutral_01', 'f_crouch_idle'],
}


def get(path):
    req = urllib.request.Request(RAW + urllib.parse.quote(path), headers={'Accept-Encoding': 'gzip', 'User-Agent': 'asset-fetch'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
                return gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b
        except Exception:
            if attempt == 3:
                raise


def job(src, dst):
    if dst.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    b = get(src)
    if src.endswith('.tga'):
        im = Image.open(io.BytesIO(b))
        if dst.suffix == '.jpg':
            im.convert('RGB').save(dst, quality=94)
        else:
            im.save(dst)
    else:
        dst.write_bytes(b)
    print(dst.relative_to(OUT), round(len(b) / 1e6, 1), flush=True)


def main():
    import json
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    listing = OUT / 'listing.json'
    if not listing.exists():
        OUT.mkdir(parents=True, exist_ok=True)
        tok = os.environ.get('GITHUB_TOKEN'); req = urllib.request.Request('https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1', headers={'User-Agent': 'asset-fetch', **({'Authorization': f'Bearer {tok}'} if tok else {})})
        listing.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    paths = [f['path'] for f in json.loads(listing.read_text('utf8'))['tree'] if f['type'] == 'blob']
    jobs = [('LICENSE.md' if 'LICENSE.md' in paths else 'LICENSE', OUT / 'ROCKETBOX-LICENSE.txt')]
    for a in CAST[which]:
        name = a.split('/')[1]
        for p in paths:
            if not p.startswith(f'Assets/Avatars/{a}/'):
                continue
            f = p.split('/')[-1]
            if f.endswith('_facial.fbx'):
                jobs.append((p, OUT / 'avatars' / name / 'avatar.fbx'))
            elif f.endswith('.tga') and 'specular' not in f:
                part = 'opacity' if 'opacity' in f else ('head' if 'head' in f else 'body') + ('_normal' if 'normal' in f else '_color')
                jobs.append((p, OUT / 'avatars' / name / (part + ('.png' if part == 'opacity' else '.jpg'))))
    for c in CLIPS[which]:
        src = next((p for p in paths if p.startswith('Assets/Animations/') and p.endswith(f'/{c}.max.fbx')), None)
        if not src:
            print('MISSING', c); continue
        jobs.append((src, OUT / 'clips' / f'{c}.fbx'))
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda j: job(*j), jobs))
    print('done', len(jobs))


main()

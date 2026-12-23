"""python scripts/encode.py <shot,shot|all>   work/frames/<shot>/*.jpg -> public/shots/<shot>.mp4 (near-lossless edit master).
Uses ffmpeg from PATH when there is one, otherwise the copy that ships with Remotion."""
import json, shutil, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; OUT = R / 'public/shots'; OUT.mkdir(parents=True, exist_ok=True)
want = {c['shot']: c['frames'] for c in json.loads((R / 'src/data/timeline.json').read_text())['shots']}
ff = ['ffmpeg'] if shutil.which('ffmpeg') else [shutil.which('npx') or 'npx', 'remotion', 'ffmpeg']
for s in (want if sys.argv[1] == 'all' else sys.argv[1].split(',')):
    fs = sorted((R / 'work/frames' / s).glob('*.jpg')); nums = [int(f.stem) for f in fs]
    if not fs or nums != list(range(1, len(nums) + 1)):
        print(s, 'INCOMPLETE:', len(fs), 'frames on disk'); sys.exit(1)
    subprocess.run([*ff, '-y', '-loglevel', 'error', '-framerate', '30', '-i', str(R / f'work/frames/{s}/%04d.jpg'), '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-g', '15', '-movflags', '+faststart', str(OUT / f'{s}.mp4')], check=True, cwd=R)
    print(s, len(fs), 'frames', round((OUT / f'{s}.mp4').stat().st_size / 1e6, 1), 'MB')

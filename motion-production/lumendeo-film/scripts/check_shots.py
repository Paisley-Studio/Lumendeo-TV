"""python scripts/check_shots.py   Every shot in the edit must exist in public/shots and be long enough. Lists all problems at once."""
import json, subprocess, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; t = json.loads((R / 'src/data/timeline.json').read_text()); hold = t['freeze']['to'] - t['freeze']['from']; bad = []
for c in t['shots']:
    s, need = c['shot'], c['frames'] - (hold if c['shot'] == '1C' else 0); p = R / f'public/shots/{s}.mp4'
    if not p.exists(): bad.append(f'{s}: missing'); continue
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', str(p)], capture_output=True, text=True)
    n = int(r.stdout.strip().strip(',') or 0); print(s, n, 'frames, needs', need)
    if n < need: bad.append(f'{s}: {n} frames, needs {need}')
if bad: print('PROBLEMS\n' + '\n'.join(bad)); sys.exit(1)
print('all', len(t['shots']), 'shots ready')

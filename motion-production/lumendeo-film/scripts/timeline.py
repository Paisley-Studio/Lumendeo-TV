"""Cut the film to the recorded voice. Reads src/data/vo.json, writes src/data/timeline.json (frames at 30 fps).

Each scene lists its voice lines with the pause before them; shots are then laid over those times, so replacing a
recording and re-running this script re-times picture, titles and score together.
"""
import json
from pathlib import Path

R = Path(__file__).resolve().parent.parent; FPS = 30
vo = {k[:2]: (k, v['seconds']) for k, v in json.loads((R / 'src/data/vo.json').read_text()).items()}
at, end, voice = {}, {}, []


def say(n, t):
    k, d = vo[n]; at[n] = t; end[n] = t + d; voice.append({'id': k, 'from': round(t * FPS), 'seconds': d}); return t + d


# Scene 1: scroll, scroll, WAIT
wait = 2.9
t = say('01', wait); t = say('02', max(t + 0.12, wait + 0.95)); warm = t + 0.25; t = say('03', warm + 0.15)
s2 = t + 0.35
# Scene 2
t = say('04', s2 + 0.1); t = say('05', t + 0.3); t = say('06', t + 0.25); s3 = t + 0.3
# Scene 3
t = say('07', s3 + 0.05); s4 = t + 1.0
# Scene 4
t = say('08', s4 + 0.12); dark = t + 0.25; t = say('09', dark + 0.35); s5 = t + 0.5
# Scene 5
t = say('10', s5 + 0.55); meet = t + 0.75; t = say('11', meet + 0.1); t = say('12', t + 0.55); s6 = t + 0.35
# Scene 6
t = say('13', s6 + 0.05); t = say('14', t + 0.15); thin = t + 0.1; t = say('15', t + 0.3); logo = t + 0.35
t = say('16', logo + 0.45); t = say('17', t + 0.35); total = t + 2.4

F = lambda x: round(x * FPS)
shots = []
def cut(scene, items, stop):
    """items: [(shot, start seconds, clip-in frame)]"""
    for i, (s, a, off) in enumerate(items):
        b = items[i + 1][1] if i + 1 < len(items) else stop
        shots.append({'shot': s, 'scene': scene, 'from': F(a), 'frames': F(b) - F(a), 'in': off})
def split(a, b, parts):
    w = sum(parts); out = []; x = a
    for p in parts: out.append(x); x += (b - a) * p / w
    return out

hold = at['02'] - 0.05  # frozen until the narrator carries on
cut(1, [('1A', 0, 1), ('1B', 1.6, 1), ('1C', 2.5, 1), ('1D', warm, 1)], s2)
a = split(s2, s3, [4.3, 2.7, 2.7, 3.2]); a[1] = at['05'] - 0.12; a[2] = at['06'] - 0.05; a[3] = a[2] + (s3 - a[2]) * 0.48
cut(2, list(zip(['2A', '2B', '2C', '2D'], a, [1] * 4)), s3)
a = split(s3, s4, [1.75, 1.6, 1.5, 1.4, 2.4]); cut(3, list(zip(['3A', '3B', '3C', '3D', '3E'], a, [1] * 5)), s4); cuts3 = a
a = split(s4, dark, [2.6, 1.7, 1.5, 1.6]); cut(4, list(zip(['4A', '4B', '4C', '4D'], a, [1] * 4)) + [('4E', dark, 1)], s5); hits4 = a
c = split(at['12'] - 0.2, s6, [1, 1]); cut(5, [('5A', s5, 1), ('5B', meet, 1), ('5C', at['12'] - 0.25, 1)], s6)
order = ['6A', '6B', '6C', '6D', '6E', '6F']; a = split(s6, at['15'] - 0.15, [1] * 6); cut(6, list(zip(order, a, [1] * 6)) + [('6G', at['15'] - 0.15, 1)], logo); cuts6 = a

clicks = [0.27, 0.8, 1.23] + [1.6 + k / 30 for k in range(3, 27, 6)] + [2.7]
r = lambda x: round(x, 3)
out = {'fps': FPS, 'totalFrames': F(total), 'voice': voice, 'shots': shots, 'freeze': {'from': F(wait), 'to': F(hold)}, 'logoFrom': F(logo),
       'cues': {'s1': 0, 'wait': r(wait), 'warm': r(warm), 's2': r(s2), 's3': r(s3), 's4': r(s4), 'dark': r(dark), 's5': r(s5), 'meet': r(meet), 's6': r(s6), 'thin': r(thin), 'logo': r(logo),
                'clicks': [r(x) for x in clicks], 'cuts3': [r(x) for x in cuts3], 'hits4': [r(x) for x in hits4], 'cuts6': [r(x) for x in cuts6],
                'words': {k: [r(at[k]), r(end[k])] for k in at}}}
(R / 'src/data/timeline.json').write_text(json.dumps(out, indent=1))
print('total', round(total, 1), 's'); [print(s['shot'], s['from'], s['frames']) for s in shots]

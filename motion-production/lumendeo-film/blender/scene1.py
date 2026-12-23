"""Scene 1, the weekend scrolling problem.  blender -b -P blender/scene1.py -- 1A,1B,1C,1D [WxH] [still,frames]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
from sets import *


def build(shot):
    LEN = length(shot)
    s = reset(LEN, samples=12, exposure=1.05); world_color((0.02, 0.026, 0.045), 1.0)

    scroll = picture('scroll', ROOT / 'assets/tex/scroll.jpg', 1.5, window=900 / 5400)
    L = lounge(tv_mat=scroll, lamp_power=55, window=1.0, wall=(0.065, 0.07, 0.095), fabric=(0.13, 0.042, 0.016), leather=True, rug=(0.16, 0.15, 0.14))
    key(L['lamp'].data, 'energy', [(1, 55)])
    T = tv_light(L['tv_pos'])

    # Scrolling happens in flicks, one per click, not as a smooth crawl.
    sc = scroll.node_tree.nodes['Scroll'].inputs['Location']
    clicks = {'1A': [8, 24, 37], '1B': list(range(3, 27, 6)), '1C': [6], '1D': []}[shot]
    pos = 0.12; loc = [(1, pos)]
    for c in clicks:
        loc += [(c, pos), (c + 5, pos + 270 / 5400 * (2 if shot == '1B' else 1))]; pos = loc[-1][1]
    for f, v in loc:
        sc.default_value[1] = v; sc.keyframe_insert('default_value', index=1, frame=f)
    # Each new page changes the colour the television throws on him.
    rnd = random.Random(4); cold = [(0.42, 0.62, 1.0), (0.55, 0.7, 1.0), (0.66, 0.6, 1.0), (0.5, 0.66, 1.0)]
    warm = (1.0, 0.72, 0.42)
    if shot != '1D':
        for c in [1] + clicks:
            T.data.color = rnd.choice(cold); T.data.energy = rnd.uniform(85, 140)
            T.data.keyframe_insert('color', frame=c + 2); T.data.keyframe_insert('energy', frame=c + 2)
    else:
        key(T.data, 'energy', [(1, 95), (30, 95), (80, 190)])
        for f, c in ((1, cold[0]), (30, cold[0]), (75, warm)): T.data.color = c; T.data.keyframe_insert('color', frame=f)
        key(scroll.node_tree.nodes['Emission'].inputs[1], 'default_value', [(1, 1.5), (30, 1.5), (55, 9)])
        key(L['lamp'].data, 'energy', [(1, 55), (40, 55), (90, 110)])

    # He has been here a while: a slumped cushion, a mug, an abandoned bowl.
    prop('throw_pillows_01', (0.72, 0.36, 0.45), -24, 0.8); prop('wooden_bowl_01', (-0.28, -1.28, 0.47), 0, 0.9)
    cyl('mug', 0.04, 0.095, (0.12, -1.18, 0.52), mat('mug', (0.75, 0.72, 0.66), 0.4), 32)
    man = Actor('Male_Adult_04').place((0, 0.1, -0.03))


    def breathe(f): return math.sin(f / 30 * 1.7)


    def body(f):
        b = breathe(f); e = {'Bip01 Spine': (-15, 0, 0), 'Bip01 Spine1': (0.8 * b - 3, 0, 0), 'Bip01 Neck': (9, 0, 0)}  # sunk into the cushions
        # the remote hand rests raised on his thigh and jabs on every click
        jab = sum(math.exp(-((f - c - 1) / 2.2) ** 2) for c in clicks); lift = 0 if shot != '1D' else 14 * max(0, min(1, (f - 40) / 40))
        e['Bip01 R UpperArm'] = (-8 + lift * 0.4, 0, 0); e['Bip01 R Forearm'] = (-20 - 4 * jab + lift, 0, 0); e['Bip01 R Hand'] = (14 - 8 * jab, -68, 0)
        for d in '1234':               # fingers wrap around the remote
            e[f'Bip01 R Finger{d}'] = (38, 0, 0); e[f'Bip01 R Finger{d}1'] = (46, 0, 0); e[f'Bip01 R Finger{d}2'] = (28, 0, 0)
        if shot in ('1A', '1B'):       # slumped, chin low, small head bob on each click
            k = sum(math.exp(-((f - c) / 3.0) ** 2) for c in clicks); e['Bip01 Neck'] = (13 + 1.5 * k, 0, 0); e['Bip01 Head'] = (5, 5, 2 * math.sin(f / 23))
        if shot == '1C':               # head tips back in despair, then drops
            t = max(0, min(1, (f - 12) / 26)); u = max(0, min(1, (f - 52) / 20)); sm = lambda x: x * x * (3 - 2 * x)
            e['Bip01 Neck'] = (13 - 14 * sm(t) + 12 * sm(u), 0, 0); e['Bip01 Head'] = (4 - 9 * sm(t) + 7 * sm(u), 6 * sm(t) - 4 * sm(u), 0)
        if shot == '1D':               # something catches his attention: he lifts and leans in
            t = max(0, min(1, (f - 26) / 34)); t = t * t * (3 - 2 * t)
            e['Bip01 Spine'] = (-15 + 21 * t, 0, 0); e['Bip01 Neck'] = (13 - 15 * t, 0, 0); e['Bip01 Head'] = (4 - 6 * t, 4 - 4 * t, 0)
        return e


    man.perform([(1, 'm_sit_chair_idle_relaxed_01', 20, 0.9, 0)], body)
    man.hold(remote(), 'R', (-0.03, 0.015, 0.012))
    F = man.face
    if shot in ('1A', '1B'):
        man.blinks([20, 62]); F('mouthFrownLeft', [(1, 0.35), (60, 0.6)]); F('mouthFrownRight', [(1, 0.35), (60, 0.6)])
        F('browInnerUp', [(1, 0.0)])
    if shot == '1C':
        F('eyeLookUpLeft', [(10, 0), (22, 1), (44, 1), (54, 0)]); F('eyeLookUpRight', [(10, 0), (22, 1), (44, 1), (54, 0)])
        F('browInnerUp', [(8, 0), (22, 0.7), (50, 0.2)]); F('jawOpen', [(24, 0), (36, 0.22), (52, 0.02)]); F('mouthPucker', [(34, 0), (42, 0.4), (54, 0)])
        F('mouthFrownLeft', [(1, 0.5), (60, 0.65)]); F('mouthFrownRight', [(1, 0.5), (60, 0.65)]); man.blinks([5, 58])
    if shot == '1D':
        man.blinks([18, 34]); F('eyeWideLeft', [(28, 0), (44, 0.6), (80, 0.35)]); F('eyeWideRight', [(28, 0), (44, 0.6), (80, 0.35)])
        F('browInnerUp', [(28, 0), (46, 0.6), (90, 0.4)]); F('mouthFrownLeft', [(1, 0.4), (40, 0)]); F('mouthFrownRight', [(1, 0.4), (40, 0)])
        F('mouthSmileLeft', [(50, 0), (88, 0.55)]); F('mouthSmileRight', [(50, 0), (88, 0.5)])

    s.frame_set(1); hd = man.arm.matrix_world @ man.arm.pose.bones['Bip01 Head'].matrix.to_translation() + Vector((0, -0.05, 0.08))
    print('HEAD', hd)
    area('kick', hd + Vector((1.6, 1.0, 0.9)), hd, 0.7, 22, (1.0, 0.55, 0.25))
    moves = {
        '1A': [(1, (0.95, -2.75, 1.18), hd + Vector((0.02, 0, -0.22)), 38, hd), (LEN, (0.62, -2.05, 1.16), hd + Vector((0.02, 0, -0.14)), 42, hd)],
        '1B': [(1, hd + Vector((0.42, 0.95, 0.14)), (0.0, -3.6, 1.12), 50, (0, -3.6, 1.1)), (LEN, hd + Vector((0.36, 0.7, 0.1)), (0.0, -3.6, 1.14), 58, (0, -3.6, 1.1))],
        '1C': [(1, hd + Vector((0.34, -1.5, 0.0)), hd + Vector((0, 0, -0.03)), 70, hd), (LEN, hd + Vector((0.2, -1.12, 0.0)), hd + Vector((0, 0, -0.01)), 78, hd)],
        '1D': [(1, hd + Vector((-0.75, -1.35, -0.18)), hd + Vector((0, 0, -0.06)), 50, hd), (LEN, hd + Vector((-0.42, -1.05, -0.14)), hd + Vector((0, 0, -0.02)), 60, hd)],
    }[shot]
    camera(moves, fstop={'1A': 2.0, '1B': 2.4, '1C': 1.8, '1D': 1.8}[shot], handheld=0.006, seed=ord(shot[1]), track=None if shot == '1B' else man, follow=0.45)


if __name__ == '__main__': main(build)

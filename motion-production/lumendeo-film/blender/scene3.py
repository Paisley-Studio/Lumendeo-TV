"""Scene 3, something for every moment.  blender -b -P blender/scene3.py -- 3A,3B,3C,3D,3E [WxH] [still,frames]
Five homes, five colours. Each camera move leaves in the direction the next one enters."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
from sets import *
from scene2 import smile, nod, look, merge, bowl, GIRL, MUM

ROOMS = {
    '3A': dict(wall=(0.1, 0.075, 0.13), floor=(0.17, 0.09, 0.06), fabric=(0.27, 0.075, 0.065), rug=(0.2, 0.16, 0.2), width=2.0, slats=None, art=True),
    '3B': dict(wall=(0.05, 0.115, 0.115), floor=(0.2, 0.12, 0.07), fabric=(0.34, 0.24, 0.12), rug=(0.1, 0.17, 0.17), width=1.5, slats=(0.22, 0.13, 0.075), slat_w=1.3),
    '3C': dict(wall=(0.22, 0.15, 0.085), floor=(0.26, 0.15, 0.08), fabric=(0.3, 0.25, 0.19), rug=(0.36, 0.22, 0.12), width=2.0, slats=None, art=True),
    '3D': dict(wall=(0.115, 0.05, 0.075), floor=(0.13, 0.07, 0.045), fabric=(0.05, 0.075, 0.17), rug=(0.22, 0.09, 0.08), width=2.6, slats=(0.2, 0.09, 0.05), slat_w=1.9),
    '3E': dict(wall=(0.03, 0.04, 0.07), floor=(0.1, 0.06, 0.04), fabric=(0.1, 0.1, 0.12), rug=(0.1, 0.1, 0.12), width=1.5, slats=None),
}
KEY = {'3A': (1.0, 0.78, 0.7), '3B': (0.7, 0.92, 1.0), '3C': (1.0, 0.84, 0.62), '3D': (1.0, 0.74, 0.66), '3E': (0.78, 0.88, 1.0)}
RIM = {'3A': (0.72, 0.4, 1.0), '3B': (1.0, 0.62, 0.3), '3C': (1.0, 0.68, 0.36), '3D': (1.0, 0.34, 0.5), '3E': (1.0, 0.7, 0.42)}


def build(shot):
    LEN = length(shot)
    s = reset(LEN, samples=12, exposure=0.75); world_color(tuple(c * 0.3 for c in ROOMS[shot]['wall']), 1.0)
    L = lounge(lamp_power=95 if shot != '3E' else 18, window=1.5, props=shot != '3E', **ROOMS[shot])
    T = tv_light(L['tv_pos']); T.data.color = KEY[shot]; r = random.Random(ord(shot[1])); base = 95 if shot != '3E' else 60
    key(T.data, 'energy', [(f, base * r.uniform(0.75, 1.25)) for f in range(1, LEN + 1, 12)])
    area('rim', (1.5, 1.2, 2.4), (0, 0, 1.0), 1.2, 75, RIM[shot]); area('fill', (-2.4, -1.6, 1.9), (0, 0, 0.9), 1.4, 26, RIM[shot])
    head = lambda a: a.arm.matrix_world @ a.arm.pose.bones['Bip01 Head'].matrix.to_translation() + Vector((0, -0.05, 0.08))

    if shot == '3A':     # couple: she cracks up, he turns to enjoy her laugh more than the film
        him = Actor('Business_Male_05').place((-0.34, 0.1, -0.03), 6).perform([(1, 'm_sit_chair_idle_neutral_01', 150, 1, 0)], lambda f: look(8 + 26 * min(1, max(0, (f - 14) / 18)), 0, 4))
        her = Actor('Female_Party_02', **MUM).place((0.3, 0.1, -0.03), -8).perform([(1, 'f_sit_chair_idle_neutral_01', 20, 1, 0)], lambda f: merge(look(-14, -nod(f, 8), -7), Spine1=(nod(f, 8, 4), 0, 0)))
        smile(her, (4, 14), 1.0, 0.42); smile(him, (16, 34), 0.8); him.blinks([12]); her.blinks([30]); c = (head(him) + head(her)) / 2
        cam = [(1, c + Vector((-0.75, -1.75, 0.08)), c + Vector((0, 0, -0.12)), 48, head(her)), (LEN, c + Vector((0.1, -1.55, 0.04)), c + Vector((0, 0, -0.09)), 50, head(her))]
    if shot == '3B':     # the end of a long day: she lets her head fall back and breathes out
        a = Actor('Business_Female_01').place((0, 0.1, -0.03), 0)
        a.perform([(1, 'f_sit_chair_idle_relaxed_01', 60, 1, 0)], lambda f: {'Bip01 Spine': (-6 - 12 * min(1, f / 26), 0, 0), 'Bip01 Neck': (4 - 12 * min(1, f / 30) + 14 * min(1, max(0, (f - 38) / 20)), 3, 0), 'Bip01 Head': (0, 5, 6)})
        a.face('eyeBlinkLeft', [(6, 0), (16, 1), (34, 1), (42, 0)]); a.face('eyeBlinkRight', [(6, 0), (16, 1), (34, 1), (42, 0)]); a.face('jawOpen', [(12, 0), (22, 0.16), (36, 0)]); smile(a, (36, 56), 0.7); c = head(a)
        cam = [(1, c + Vector((-0.55, -1.7, 0.12)), c + Vector((0, 0, -0.16)), 50, c), (LEN, c + Vector((0.18, -1.35, 0.03)), c + Vector((0, 0, -0.1)), 54, c)]
    if shot == '3C':     # father and daughter share a look
        dad = Actor('Male_Adult_12').place((-0.3, 0.1, -0.03), 8).perform([(1, 'm_sit_chair_idle_neutral_02', 20, 1, 0)], lambda f: look(10 + 24 * min(1, max(0, (f - 10) / 18)), 7 * min(1, max(0, (f - 10) / 18))))
        kid = Actor('Female_Child_01', **GIRL).place((0.24, 0.05, 0.02), -10).perform([(1, 'f_sit_chair_idle_neutral_01', 60, 1, 0)], lambda f: look(-10 - 28 * min(1, max(0, (f - 4) / 16)), -9 * min(1, max(0, (f - 4) / 16)), 0, -5))
        smile(kid, (8, 24), 1.0, 0.25); smile(dad, (18, 36), 0.85); dad.blinks([14]); kid.blinks([44]); c = (head(dad) + head(kid)) / 2
        cam = [(1, c + Vector((-0.4, -1.75, 0.0)), c + Vector((0, 0, -0.1)), 50, head(kid)), (LEN, c + Vector((0.22, -1.4, 0.0)), c + Vector((0, 0, -0.06)), 54, head(kid))]
    if shot == '3D':     # friends: the big moment lands and they all go up
        a = Actor('Male_Adult_18').place((-0.78, -0.15, 0), 14).perform([(1, 'm_cheer_01', 14, 1.1, 0)]); b = Actor('Female_Adult_11').place((0.02, -0.2, 0), 0).perform([(1, 'f_cheer_03', 6, 1.1, 0)]); d = Actor('Male_Adult_04').place((0.82, -0.15, 0), -14).perform([(1, 'm_cheer_01', 44, 1.0, 0)])
        for k, x in enumerate((a, b, d)): smile(x, (2 + 3 * k, 10 + 3 * k), 1.0, 0.5)
        cam = [(1, (-1.25, -3.0, 1.35), (0, -0.2, 1.3), 28, (0, -0.2, 1.4)), (LEN, (0.7, -2.75, 1.25), (0, -0.2, 1.34), 30, (0, -0.2, 1.4))]
    if shot == '3E':     # one face, the film reaches her
        a = Actor('Female_Party_02', **MUM).place((0, 0.1, -0.03), 0)
        a.perform([(1, 'f_sit_chair_idle_relaxed_01', 10, 0.7, 0)], lambda f: {'Bip01 Spine': (-10, 0, 0), 'Bip01 Neck': (9, 2, 0), 'Bip01 Head': (2 - 4 * min(1, f / 70), 3, 0)})
        a.blinks([26, 64]); a.face('browInnerUp', [(1, 0.1), (40, 0.75), (90, 0.45)]); a.face('jawOpen', [(20, 0), (44, 0.07), (70, 0.02)]); smile(a, (46, 86), 0.65); c = head(a)
        cam = [(1, c + Vector((0.3, -1.1, 0.0)), c + Vector((0, 0, -0.03)), 72, c), (LEN, c + Vector((0.1, -0.85, 0.0)), c + Vector((0, 0, -0.01)), 80, c)]
    camera(cam, fstop={'3D': 4.0, '3E': 1.8}.get(shot, 2.2), handheld=0.007, seed=ord(shot[1]))


if __name__ == '__main__': main(build)

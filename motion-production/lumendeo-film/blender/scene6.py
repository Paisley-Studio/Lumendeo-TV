"""Scene 6, the finale: the same people, seen from new angles.  blender -b -P blender/scene6.py -- 6A,...,6G [WxH] [still,frames]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import film
from film import *
import scene2, scene3, scene4, scene5

BASE = {'6A': (scene2, '2C'), '6B': (scene3, '3A'), '6C': (scene3, '3E'), '6D': (scene4, '4A'), '6E': (scene5, '5C'), '6F': (scene3, '3C'), '6G': (scene2, '2B')}


def build(shot):
    mod, base = BASE[shot]; film.ALIAS.clear(); film.ALIAS[base] = shot
    mod.build(base); s = bpy.context.scene; LEN = length(shot); film.ALIAS.clear()
    old = s.camera; bpy.data.objects.remove(old); s.frame_set(1); H = [a.head() for a in CAST]
    mid = sum(H, Vector()) / len(H) if H else None; V = Vector
    if shot == '6A':   # low from the coffee table, all four in frame
        mv, fs = [(1, (-0.75, -2.35, 0.72), mid + V((0, 0, -0.2)), 34, mid), (LEN, (0.25, -2.2, 0.8), mid + V((0, 0, -0.16)), 35, mid)], 4.0
    if shot == '6B':   # tight two-shot from his side
        mv, fs = [(1, mid + V((1.0, -1.15, 0.05)), mid + V((-0.04, 0, -0.05)), 58, H[1]), (LEN, mid + V((0.75, -1.1, 0.03)), mid + V((-0.02, 0, -0.04)), 62, H[1])], 2.0
    if shot == '6C':   # profile, screen light across her face
        mv, fs = [(1, mid + V((-0.85, -0.62, 0.02)), mid + V((0, 0, -0.02)), 72, mid), (LEN, mid + V((-0.72, -0.72, 0.0)), mid + V((0, 0, -0.01)), 76, mid)], 1.8
    if shot == '6D':   # orbiting the summit
        mv, fs = [(1, mid + V((26, -20, 5)), mid + V((-8, 40, -3)), 30, mid), (LEN, mid + V((14, -25, 7)), mid + V((-2, 40, -2)), 30, mid)], None
    if shot == '6E':   # skimming the artwork
        mv, fs = [(1, (-1.9, 1.2, 0.75), (3.4, 7.0, 2.2), 24, None), (LEN, (-1.5, 4.2, 0.95), (3.2, 10.5, 2.3), 24, None)], None
    if shot == '6F':   # over the father's shoulder to the daughter's grin
        mv, fs = [(1, mid + V((-0.95, -1.0, 0.16)), H[1] + V((0, 0, -0.03)), 62, H[1]), (LEN, mid + V((-0.8, -1.05, 0.12)), H[1] + V((0, 0, -0.02)), 66, H[1])], 1.9
    if shot == '6G':   # the whole family, one long gentle push
        mv, fs = [(1, mid + V((0.15, -2.75, 0.1)), mid + V((0, 0, -0.2)), 38, mid), (LEN, mid + V((0.0, -2.05, 0.02)), mid + V((0, 0, -0.12)), 40, mid)], 3.2
    camera(mv, fstop=fs, handheld=0.1 if shot == '6D' else 0.008, seed=ord(shot[1]))


if __name__ == '__main__': main(build)

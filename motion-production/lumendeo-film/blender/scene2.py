"""Scene 2, the movie night.  blender -b -P blender/scene2.py -- 2A,2B,2C,2D [WxH] [still,frames]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
from sets import *

GIRL = dict(tex_dir=ROOT / 'assets/tex/girl'); MUM = dict(tex_dir=ROOT / 'assets/tex/mum')


def smile(a, frames, amount=0.7, teeth=0.0):
    """A smile that reaches the eyes. frames: when it grows and settles."""
    f0, f1 = frames
    for n in ('mouthSmileLeft', 'mouthSmileRight'): a.face(n, [(f0, 0.25), (f1, amount)])
    for n in ('cheekSquintLeft', 'cheekSquintRight', 'eyeSquintLeft', 'eyeSquintRight'): a.face(n, [(f0, 0.1), (f1, amount * 0.45)])
    if teeth: a.face('jawOpen', [(f0, 0), (f1, teeth), (f1 + 16, teeth * 0.35), (f1 + 28, teeth * 0.8), (f1 + 46, teeth * 0.2)])


def nod(f, start, amp=3.0, rate=0.55):
    """The small shoulder bounce of real laughter."""
    t = f - start
    return 0 if t < 0 else amp * math.exp(-t / 45) * abs(math.sin(t * rate))


def look(yaw, pitch=0, roll=0, spine=-12):
    return {'Bip01 Spine': (spine, 0, 0), 'Bip01 Neck': (6 + pitch * 0.4, roll * 0.5, yaw * 0.45), 'Bip01 Head': (4 + pitch * 0.6, roll * 0.5, yaw * 0.55)}


def merge(d, **k):
    for b, (x, y, z) in k.items():
        n = 'Bip01 ' + b; p = d.get(n, (0, 0, 0)); d[n] = (p[0] + x, p[1] + y, p[2] + z)
    return d


def bowl(loc, parent=None):
    """Popcorn: a real heap of irregular kernels, not a texture."""
    m = mat('bowl', (0.75, 0.1, 0.05), 0.35, coat=0.5); pc = mat('popcorn', (0.95, 0.83, 0.55), 0.9, noise=0.15, scale=40); rnd = random.Random(2)
    root = bpy.data.objects.new('bowl', None); add(root)
    b = cyl('bowl', 0.075, 0.1, (0, 0, 0.05), m, 40, 0.13); b.parent = root
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.016); k = bpy.context.object; k.data.materials.append(pc)
    for v in k.data.vertices: v.co *= rnd.uniform(0.7, 1.35)
    bpy.ops.object.shade_smooth(); k.parent = root; k.location = (0, 0, 0.11)
    for i in range(110):
        r = 0.115 * math.sqrt(rnd.random()); a = rnd.uniform(0, 6.28); o = bpy.data.objects.new('kernel', k.data); add(o); o.parent = root
        o.location = (r * math.cos(a), r * math.sin(a), 0.1 + 0.045 * (1 - (r / 0.12) ** 2) + rnd.uniform(-.006, .008)); o.rotation_euler = [rnd.uniform(0, 6) for _ in range(3)]
    root.location = loc
    return root


def build(shot):
    LEN = length(shot)
    s = reset(LEN, samples=12, exposure=0.7); world_color((0.05, 0.036, 0.03), 1.0)
    film = picture('movie', ROOT / 'assets/tex/heaven.jpg', 1.6)
    L = lounge(tv_mat=film, lamp_power=120, window=1.2, wall=(0.17, 0.115, 0.08), floor=(0.24, 0.13, 0.065), fabric=(0.09, 0.15, 0.145), rug=(0.34, 0.25, 0.17), width=2.9, slats=(0.26, 0.14, 0.07), slat_w=2.2)
    T = tv_light(L['tv_pos']); T.data.color = (0.95, 0.86, 0.72)
    r = random.Random(8); key(T.data, 'energy', [(f, r.uniform(70, 120)) for f in range(1, LEN + 1, 14)])
    prop('throw_pillows_01', (1.18, 0.33, 0.47), -20, 0.75)
    area('warmfill', (-2.6, -1.8, 2.3), (0, 0, 0.8), 1.6, 45, (1.0, 0.7, 0.42)); area('rim', (1.8, 1.15, 2.5), (0, 0, 1.0), 1.4, 60, (1.0, 0.72, 0.45))
    hall = area('hall', (-3.0, -1.0, 2.2), (0, -0.6, 0.6), 0.8, 25, (1.0, 0.8, 0.6))

    dad = Actor('Male_Adult_12').place((-0.95, 0.1, -0.03), 8); mum = Actor('Female_Party_02', **MUM).place((-0.22, 0.1, -0.03), -4)
    girl = Actor('Female_Child_01', **GIRL); boy = Actor('Male_Child_02')
    big = shot in ('2A', '2B'); j = 2 if shot == '2B' else 22  # 2B is short: the laugh is already breaking as we cut in
    dad.perform([(1, 'm_sit_chair_idle_neutral_01', 40, 1, 0)], lambda f: merge(look(26 if shot == '2B' else 14 if shot == '2A' else 0, -nod(f, j) * 0.5), Spine1=(nod(f, j), 0, 0)))
    mum.perform([(1, 'f_sit_chair_idle_neutral_01', 90, 1, 0)], lambda f: merge(look(-24 if shot == '2B' else 20 if shot == '2A' else 0, -nod(f, j + 5) * 0.6, 4), Spine1=(nod(f, j + 5, 3.6), 0, 0)))
    smile(dad, (j - 1, j + 9), 0.85 if big else 0.55, 0.3 if shot == '2B' else 0); smile(mum, (j - 1, j + 12), 0.9 if big else 0.55, 0.34 if shot == '2B' else 0)
    dad.blinks([16, 70]); mum.blinks([40, 92])

    if shot == '2A':
        # The girl bounces and cheers on her end of the sofa while her brother brings the popcorn in.
        girl.place((0.62, -0.42, 0.0), 12, 1.0).perform([(1, 'f_cheer_01', 10, 1, 0)], lambda f: {'Bip01 Head': (0, 0, 14)})
        boy.perform([(1, 'm_walk_neutral_01', 0, 1, 0)], lambda f: {'Bip01 R UpperArm': (-28, 0, 0), 'Bip01 L UpperArm': (-28, 0, 0), 'Bip01 Head': (0, 0, -18)})
        boy.root.rotation_euler = (0, 0, math.radians(90)); pace = 1.012 * 0.78 / 30  # metres per frame of this walk at his leg length
        for f in (1, LEN): boy.root.location = (-2.35 + pace * f, -0.86, 0); boy.root.keyframe_insert('location', frame=f)
        for fc in boy.root.animation_data.action.fcurves:
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    else:
        girl.place((0.5, 0.02, 0.02), -6).perform([(1, 'f_sit_chair_idle_relaxed_01', 30, 1, 0)], lambda f: merge(look(8 if shot == '2C' else 0, 0, 5, -4), Spine1=(nod(f, 24, 3), 0, 0)))
        boy.place((1.08, 0.02, 0.02), -10).perform([(1, 'm_sit_chair_idle_neutral_02', 60, 1, 0)], lambda f: merge(look(-14 if shot == '2C' and f > 40 else 0, 0, -4, -4), Spine1=(nod(f, 30, 3), 0, 0)))
    for k, a in enumerate((girl, boy)):
        smile(a, (2 + 6 * k, 14 + 6 * k), 0.95, 0.34); a.blinks([40 + 14 * k, 80])
        for n in ('eyeWideLeft', 'eyeWideRight', 'browInnerUp'): a.face(n, [(18, 0), (34, 0.45), (90, 0.25)])

    s.frame_set(1)
    at = lambda a: a.arm.matrix_world @ a.arm.pose.bones['Bip01 Head'].matrix.to_translation() + Vector((0, -0.05, 0.08))
    if shot in ('2C', '2D'):
        bowl(((at(girl).x + at(boy).x) / 2, -0.36, 0.5))
    else:
        b = bowl((0, 0, 0))
        for f in range(1, LEN + 1):   # carried between the hands (2A) or resting on the table (2B)
            s.frame_set(f)
            if shot == '2A':
                h = [boy.arm.matrix_world @ boy.arm.pose.bones[f'Bip01 {q} Hand'].matrix.to_translation() for q in 'LR']; b.location = (h[0] + h[1]) / 2 + Vector((0.05, 0, -0.03))
            else: b.location = (0.1, -1.35, 0.47)
            b.keyframe_insert('location', frame=f)
        s.frame_set(1)
    par = (at(dad) + at(mum)) / 2; kid = (at(girl) + at(boy)) / 2
    camera({
        '2A': [(1, (1.9, -3.0, 1.25), (-0.1, -0.3, 0.85), 26, (0.2, -0.3, 0.9)), (LEN, (0.7, -3.2, 1.2), (-0.15, -0.3, 0.88), 28, (-0.2, -0.3, 0.9))],
        '2B': [(1, par + Vector((0.75, -1.75, 0.05)), par + Vector((0, 0, -0.08)), 52, at(mum)), (LEN, par + Vector((0.1, -1.7, 0.03)), par + Vector((0, 0, -0.06)), 56, at(dad))],
        '2C': [(1, kid + Vector((-0.55, -1.7, 0.0)), kid + Vector((0, 0, -0.14)), 48, at(boy)), (LEN, kid + Vector((-0.2, -1.35, 0.0)), kid + Vector((0, 0, -0.1)), 52, at(girl))],
        '2D': [(1, (0.35, 1.2, 1.35), (0.05, -3.6, 1.0), 20, (0, -3.6, 1.1)), (LEN, (-0.1, 1.15, 1.85), (0.0, -3.6, 1.02), 21, (0, -3.6, 1.1))],
    }[shot], fstop={'2A': 4.0, '2B': 2.4, '2C': 2.2, '2D': 3.2}[shot], handheld=0.007, seed=ord(shot[1]))


if __name__ == '__main__': main(build)

"""blender -b -P blender/inspect_avatar.py -- <avatar> [clip]   Report rig facts and render a face test."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
import time, faulthandler
faulthandler.dump_traceback_later(35, exit=True)
T0 = time.time(); lap = lambda n: print('LAP', n, round(time.time() - T0, 1))

av, clip = (sys.argv[sys.argv.index('--') + 1:] + [None])[:2]
s = reset(30, samples=16); world_color((0.05, 0.06, 0.08), 1)
a = Actor(av); lap('import')
print('BASE', a.base); print('MESHES', [(m.name, len(m.data.vertices), [x.material.name for x in m.material_slots]) for m in a.meshes])
print('BONES', len(a.arm.data.bones), [b.name for b in a.arm.data.bones][:90])
print('SHAPES', len(a.shapes), sorted(a.shapes)[:200])
if clip:
    fr = load_clip(clip); M = fr[0]
    print('CLIP', len(fr), {k: tuple(round(v, 3) for v in M[k].to_translation()) for k in ('Bip01 Pelvis', 'Bip01 L Calf', 'Bip01 L Foot', 'Bip01 Head', 'Bip01 L Hand', 'Bip01 R Hand') if k in M})
    a.perform([(1, clip, 0, 1, 0)]); lap('perform')
s.frame_set(1); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); ev = a.body.evaluated_get(dg); co = [ev.matrix_world @ Vector(c) for c in ev.bound_box]
print('BOUNDS', [round(min(c[i] for c in co), 3) for i in range(3)], [round(max(c[i] for c in co), 3) for i in range(3)])
W = lambda n: a.arm.matrix_world @ a.arm.pose.bones[n].matrix.to_translation()
hd = W('Bip01 Head'); print('HEAD', hd, 'PELVIS', W('Bip01 Pelvis'), 'KNEE', W('Bip01 L Calf'), 'FOOT', W('Bip01 L Foot'))
area('key', hd + Vector((-1, -1.5, 0.6)), hd, 0.8, 40, (1, 0.9, 0.8)); area('rim', hd + Vector((1.2, 1.2, 0.7)), hd, 0.5, 60, (0.6, 0.75, 1))
camera([(1, hd + Vector((0.5, -2.6, 0.0)), hd + Vector((0, 0, -0.28)), 50, None)], fstop=None)
t = time.time(); render(ROOT / 'work/inspect' / av, 960, 540, still=[1]); print('RENDER', round(time.time() - t, 1))

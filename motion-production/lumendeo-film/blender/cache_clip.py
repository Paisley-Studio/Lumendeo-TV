"""blender -b -P blender/cache_clip.py -- <clip> [clip...]   Convert motion capture FBX to work/clipcache/<clip>.npz (once)."""
import bpy, sys, numpy as np, time
from pathlib import Path
R = Path(__file__).resolve().parent.parent; O = R / 'work/clipcache'; O.mkdir(parents=True, exist_ok=True)
MAX = 420  # 14 s is longer than any shot
for c in sys.argv[sys.argv.index('--') + 1:]:
    if (O / f'{c}.npz').exists(): continue
    t = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(R / 'work/assets/clips' / f'{c}.fbx'), use_anim=True)
    for o in [o for o in bpy.data.objects if o.type == 'MESH']: bpy.data.objects.remove(o)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); a, b = [int(round(v)) for v in arm.animation_data.action.frame_range]
    names = [p.name for p in arm.pose.bones]; b = min(b, a + MAX); q = np.zeros((b - a + 1, len(names), 4), 'f4'); l = np.zeros((b - a + 1, len(names), 3), 'f4')
    for f in range(a, b + 1):
        bpy.context.scene.frame_set(f)
        for i, p in enumerate(arm.pose.bones):
            m = arm.matrix_world @ p.matrix; q[f - a, i] = m.to_quaternion(); l[f - a, i] = m.to_translation()
    np.savez(O / f'{c}.npz', names=names, q=q, l=l); print('CACHED', c, len(q), 'frames', round(time.time() - t, 1), 's', flush=True)

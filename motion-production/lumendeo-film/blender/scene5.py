"""Scene 5, the reveal.  blender -b -P blender/scene5.py -- 5A,5B,5C [WxH] [still,frames]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
from scene4 import haze

NAVY = (0.004, 0.03, 0.065); GOLD = (1.0, 0.74, 0.34)


def curved(name, w, h, radius, loc, m, rot=0.0, seg=48):
    """A picture bent around a vertical axis, UVs left to right as seen from inside."""
    me = bpy.data.meshes.new(name); vs, fs, uv = [], [], []; a = w / radius
    for i in range(seg + 1):
        t = (i / seg - 0.5) * a
        for z in (0, 1): vs.append((radius * math.sin(t), radius * math.cos(t) - radius, (z - 0.5) * h))
    for i in range(seg): fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    me.from_pydata(vs, [], fs); lay = me.uv_layers.new()
    for p in me.polygons:
        for li in p.loop_indices: v = me.loops[li].vertex_index; lay.data[li].uv = ((v // 2) / seg, v % 2)
    me.materials.append(m); o = bpy.data.objects.new(name, me); add(o); o.location = loc; o.rotation_euler = (0, 0, math.radians(rot)); return o


def seats(rows, per):
    m = mat('velvet', (0.012, 0.035, 0.075), 0.85, sheen=0.8); parts = []
    for size, loc, rx in (((0.52, 0.12, 0.72), (0, 0.0, 0.72), -0.16), ((0.5, 0.46, 0.13), (0, 0.24, 0.42), 0), ((0.06, 0.5, 0.36), (-0.3, 0.16, 0.5), 0), ((0.06, 0.5, 0.36), (0.3, 0.16, 0.5), 0)):
        o = box('p', size, loc, m, 0.045, 4, rot=(rx, 0, 0)); parts.append(o)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new('seat'); import bmesh; bm = bmesh.new()
    for o in parts:
        t = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); t.transform(o.matrix_world); bm.from_mesh(t)
    for o in parts: bpy.data.objects.remove(o)
    bm.to_mesh(me); me.materials.append(m); [setattr(p, 'use_smooth', True) for p in me.polygons]
    for r in range(rows):
        for i in range(per):
            for q in (-1, 1): o = bpy.data.objects.new('seat', me); add(o); o.location = (q * (1.05 + i * 0.66), r * 1.15, -r * 0.16); o.rotation_euler = (0, 0, q * 0.03 * i)


def theatre():
    dark = mat('wall', (0.012, 0.018, 0.03), 0.6); fl = mat('floor', (0.01, 0.014, 0.022), 0.18, noise=0.2, scale=3)
    plane('stage', 60, 20, (0, 19, -1.35), (0, 0, 0), fl); o = plane('rake', 60, 16, (0, 4, -0.6), (math.radians(-8), 0, 0), fl); plane('ceil', 60, 60, (0, 5, 11), (math.pi, 0, 0), dark)
    for q in (-1, 1):
        for i in range(7): box('fin', (0.35, 0.5, 10), (q * (9.6 - 0.12 * i), -4 + i * 3.1, 4), dark, 0.05); x = emit('strip', GOLD, 2.2); box('strip', (0.03, 0.03, 9.4), (q * (9.35 - 0.12 * i), -4.2 + i * 3.1, 4), x, 0.004)
    for r in range(9):
        x = emit('step', GOLD, 2.5)
        for q in (-1, 1): box('step', (0.03, 0.2, 0.02), (q * 0.66, r * 1.15 - 0.2, -r * 0.16 + 0.04), x, 0.004)


def build(shot):
    LEN = length(shot)
    s = reset(LEN, samples=12, exposure=0.25); world_color(NAVY, 0.25)
    if shot in ('5A', '5B'):
        theatre(); seats(9, 9); haze(0.02, (1, 0.93, 0.85), (22, 34, 13), (0, 8, 4.5), 0.45)
        W, H = 15.5, 6.6; Y = 21.5; Z = 3.1
        navy = emit('screen', (0.004, 0.035, 0.08), 1.0); scr = curved('screen', W, H, 24, (0, Y, Z), navy)
        frame = mat('trim', (0.02, 0.02, 0.025), 0.3); L = area('screen_light', (0, Y - 1.2, Z), (0, 0, 0.5), W * 0.8, 0, (0.7, 0.82, 1.0), H * 0.8)
        E = navy.node_tree.nodes['Emission'].inputs
        beams = [spot('beam', (x, Y - 0.6, 9.6), (x * 0.35, 2 + abs(x) * 0.5, -0.5), 0, GOLD, 13, 0.5, 0.05, 2.2) for x in (-7, -4.2, -1.5, 1.5, 4.2, 7)]
        if shot == '5A':     # almost nothing... a hairline of light opens across the dark
            line = emit('line', (1.0, 0.86, 0.6), 0); b = box('line', (W, 0.03, 0.035), (0, Y - 1.35, Z), line, 0.004); key(line.node_tree.nodes['Emission'].inputs[1], 'default_value', [(1, 0), (14, 8), (LEN - 14, 26), (LEN, 90)])
            for f, v in ((1, 0.001), (40, 0.2), (LEN - 12, 1.0)): b.scale[0] = v; b.keyframe_insert('scale', index=0, frame=f)
            key(L.data, 'energy', [(1, 6), (50, 60), (LEN - 12, 260), (LEN, 1500)]); key(E[1], 'default_value', [(1, 0.1), (LEN, 0.8)])
            camera([(1, (0, -5.5, 1.25), (0, 12, 1.5), 24, None), (LEN, (0, 3.2, 1.05), (0, 18, 2.6), 24, None)], fstop=None, handheld=0.01)
        else:                # the screen ignites, the beams swing, the mark arrives
            key(E[1], 'default_value', [(1, 10), (12, 2.2), (60, 1.6)]); key(L.data, 'energy', [(1, 5200), (14, 1900), (LEN, 1500)])
            t = nt = None; lm = emit('logo', (1, 0.86, 0.2), 0); nt = lm.node_tree; img = nt.nodes.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(str(ROOT / 'public/img/logo.png')); em = nt.nodes['Emission']; tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); fac = nt.nodes.new('ShaderNodeMath'); fac.operation = 'MULTIPLY'
            nt.links.new(img.outputs[0], em.inputs[0]); nt.links.new(img.outputs[1], fac.inputs[0]); nt.links.new(fac.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs[0]); lm.surface_render_method = 'BLENDED'
            key(fac.inputs[1], 'default_value', [(6, 0), (14, 1)]); key(em.inputs[1], 'default_value', [(6, 14), (30, 2.6), (LEN, 2.2)])
            lg = plane('logo', 5.6, 5.6, (0, Y - 0.9, Z + 0.05), (math.pi / 2, 0, 0), lm)
            for f, v in ((6, 1.5), (26, 1.0), (LEN, 1.05)): lg.scale = (v,) * 3; lg.keyframe_insert('scale', frame=f)
            for i, b in enumerate(beams):
                key(b.data, 'energy', [(1, 0), (5 + i, 9000), (LEN, 5200)]); r0 = b.rotation_euler.copy()
                for f in range(1, LEN + 1, 8): b.rotation_euler = (r0[0] + 0.12 * math.sin(f / 34 + i), r0[1] + 0.2 * math.sin(f / 26 + i * 1.7), r0[2]); b.keyframe_insert('rotation_euler', frame=f)
            camera([(1, (0, 1.4, 0.35), (0, 20, 3.0), 23, None), (46, (0, 3.4, 1.4), (0, 20, 3.1), 25, None), (LEN, (0, 6.4, 2.1), (0, 20, 3.1), 27, None)], fstop=None, handheld=0.012)
    else:                    # the collection: a corridor of real LumenDeo artwork over a dark mirror
        plane('mirror', 80, 80, (0, 10, 0), (0, 0, 0), mat('mirror', (0.006, 0.012, 0.022), 0.1, noise=0.1, scale=2)); haze(0.012, (0.9, 0.93, 1), (40, 60, 12), (0, 14, 5), 0.3); arts = ['war-room', 'heaven', 'vatican', 'saints']; edge = emit('edge', GOLD, 5)
        def panel(art, x, y, z, rot, w=5.4):
            pm = picture(art, ROOT / f'assets/tex/{art}.jpg', 1.35); h = w * 9 / 16; o = curved(art, w, h, 11, (x, y, z), pm, rot); a = area('glow', (x, y, z), (0, y - 2.5, z - 0.3), w * 0.8, 120, (1.0, 0.86, 0.7), h * 0.8, shadow=False)
            bx = bpy.data.objects.new('e', None); add(bx); bx.location = (x, y, z); bx.rotation_euler = (0, 0, math.radians(rot)); e = box('edge', (w * 0.99, 0.03, 0.02), (0, -0.3, -h / 2 - 0.06), edge, 0.004); e.parent = bx
            for f in range(1, LEN + 1, 9): o.location.z = z + 0.05 * math.sin(f / 40 + y); o.keyframe_insert('location', index=2, frame=f)
        for i in range(8): q = -1 if i % 2 else 1; panel(arts[i % 4] if i < 4 else arts[(i + 1) % 4], q * 4.3, 4.5 + i * 3.7, 2.05, -q * 58)
        panel('war-room', 0, 37, 3.4, 0, 13)
        for x in (-6, 6): spot('top', (x, 30, 11), (0, 14, 0), 7000, GOLD, 18, 0.6, 0.1, 1.6)
        camera([(1, (-0.9, -3.4, 1.3), (1.6, 6, 1.9), 26, None), (int(LEN * .5), (0.9, 9.5, 1.75), (-1.0, 21, 2.3), 26, None), (LEN, (0, 21.5, 2.5), (0, 37, 3.3), 30, None)], fstop=None, handheld=0.015)


if __name__ == '__main__': main(build)

"""Scene 4, the stories.  blender -b -P blender/scene4.py -- 4A,4B,4C,4D,4E [WxH] [still,frames]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import *
from mathutils import noise
from scene2 import smile, GIRL


def terrain(size, res, height, seed, mt, peak=None, flat=0.0, loc=(0, 0, 0)):
    """Ridged multifractal mountains. `flat` keeps a clearing around the origin."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=res, y_subdivisions=res, size=size, location=loc); o = bpy.context.object
    for v in o.data.vertices:
        p = Vector((v.co.x + seed * 37, v.co.y - seed * 11, seed)) * (3.2 / size)
        h = noise.ridged_multi_fractal(p, 0.95, 2.1, 7, 1.0, 2.0) * 0.5
        d = math.hypot(v.co.x, v.co.y)
        if flat: h *= min(1, max(0, (d - flat) / (size * 0.16))) ** 1.3
        if peak: h += peak[2] * math.exp(-((v.co.x - peak[0]) ** 2 + (v.co.y - peak[1]) ** 2) / peak[3] ** 2)
        v.co.z = h * height
    bpy.ops.object.shade_smooth(); o.data.materials.append(mt)
    return o


def rock(snow=True):
    """Slope-aware: steep faces are bare rock, ledges hold snow or grass."""
    m = mat('rock', (0.1, 0.085, 0.075), 0.95, noise=0.5, scale=0.35, bump=1.0); nt = m.node_tree; b = nt.nodes['Principled BSDF']
    src = b.inputs['Base Color'].links[0].from_socket; geo = nt.nodes.new('ShaderNodeNewGeometry'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    nt.links.new(geo.outputs['Normal'], sx.inputs[0]); nt.links.new(sx.outputs[2], mr.inputs[0]); mr.inputs['From Min'].default_value = 0.72; mr.inputs['From Max'].default_value = 0.9
    nt.links.new(mr.outputs[0], mx.inputs[0]); nt.links.new(src, mx.inputs[6]); mx.inputs[7].default_value = (0.75, 0.78, 0.85, 1) if snow else (0.13, 0.12, 0.045, 1); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    return m


def haze(density, color, size, loc=(0, 0, 0), aniso=0.6, falloff=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.scale = size; m = bpy.data.materials.new('haze'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (*color, 1); v.inputs['Density'].default_value = density; v.inputs['Anisotropy'].default_value = aniso
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(v.outputs[0], out.inputs['Volume'])
    if falloff:  # valley mist: dense low, clear high
        g = nt.nodes.new('ShaderNodeNewGeometry'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); nt.links.new(g.outputs['Position'], sx.inputs[0]); nt.links.new(sx.outputs[2], mr.inputs[0])
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = falloff; mr.inputs['To Min'].default_value = density; mr.inputs['To Max'].default_value = 0; nt.links.new(mr.outputs[0], v.inputs['Density'])
    o.data.materials.append(m); return o


def sun(direction, energy, color, angle=1.2):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = energy; l.color = color; l.angle = math.radians(angle); o = bpy.data.objects.new('sun', l); add(o); o.rotation_euler = (-Vector(direction)).to_track_quat('-Z', 'Y').to_euler(); return o


def grass(n, spread, h=0.5, color=(0.5, 0.33, 0.1), seed=1, avoid=0.5):
    """Wind-blown golden grass from three instanced tufts."""
    rnd = random.Random(seed); g = mat('grass', color, 0.8, noise=0.3, scale=3); kinds = []
    for k in range(3):
        me = bpy.data.meshes.new('tuft'); vs, fs = [], []
        for _ in range(26):
            a = rnd.uniform(0, 6.28); r = rnd.uniform(0, 0.16); x, y = r * math.cos(a), r * math.sin(a); l = h * rnd.uniform(0.6, 1.2); bx, by = rnd.uniform(-.15, .2) * l + 0.12 * l, rnd.uniform(-.12, .12) * l; w = 0.005; i = len(vs)
            vs += [(x - w, y, 0), (x + w, y, 0), (x + bx * .4 - w * .8, y + by * .4, l * .55), (x + bx * .4 + w * .8, y + by * .4, l * .55), (x + bx, y + by, l)]; fs += [(i, i + 1, i + 3, i + 2), (i + 2, i + 3, i + 4)]
        me.from_pydata(vs, [], fs); me.materials.append(g); kinds.append(me)
    out = []
    for i in range(n):
        x, y = rnd.uniform(-spread, spread), rnd.uniform(-spread, spread)
        o = bpy.data.objects.new('g', kinds[i % 3]); add(o); o.location = (x, y, -0.03); o.rotation_euler = (0, 0, rnd.uniform(-0.5, 0.5)); o.scale = (1, 1, rnd.uniform(0.6, 1.15)); out.append(o)
    for o in out[::2]:
        ph = o.location.x * 0.8 + o.location.y * 0.3
        for f in range(1, bpy.context.scene.frame_end + 8, 7): o.rotation_euler[1] = 0.12 + 0.1 * math.sin(f / 30 * 2.6 + ph); o.keyframe_insert('rotation_euler', index=1, frame=f)
    return out


def build(shot):
    LEN = length(shot)
    s = reset(LEN, samples=12, exposure=0.3); gold = (1.0, 0.62, 0.3)
    if shot in ('4A', '4B'):
        world_hdri('the_sky_is_on_fire' if shot == '4B' else 'belfast_sunset_puresky', 0.9, 95 if shot == '4B' else 180)
        sun((0.25, 1, 0.16), 5.5, gold, 0.8); r = rock()
        if shot == '4A':
            terrain(900, 300, 95, 3, r, peak=(0, 60, 0.75, 38), loc=(0, 0, -20)); terrain(2600, 180, 260, 8, r, loc=(0, 1500, -80)); haze(0.004, (1.0, 0.8, 0.62), (2400, 2400, 120), (0, 700, 10), falloff=(-20, 62))
            top = 95 * 0.0; bpy.context.view_layer.update(); hit = s.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((0, 60, 400)), Vector((0, 0, -1))); P = hit[1]; print('NOTE summit', P)
            man = Actor('Male_Adult_18').place(P + Vector((0, 0, -0.15)), 180, 2.2).perform([(1, 'm_idle_neutral_01', 0, 1, 0)])
            camera([(1, P + Vector((-75, -190, 6)), P + Vector((30, 120, -10)), 26, P), (LEN, P + Vector((-5, -17, 7)), P + Vector((3, 40, 2)), 26, P)], fstop=None, handheld=0.12)
        else:
            root = prop('namaqualand_cliff_01', (0, 0.4, -1.55), 15, 1.0); terrain(2600, 180, 260, 5, r, loc=(0, 1300, -190)); haze(0.012, (1.0, 0.7, 0.5), (500, 600, 80), (0, 260, -20), falloff=(-30, 30))
            man = Actor('Male_Adult_12').place((0, 0, 0.0), 24); man.perform([(1, 'm_idle_neutral_01', 30, 1, 0)], lambda f: {'Bip01 Head': (6 - 14 * min(1, f / 40), 0, 0)})
            man.face('browDownLeft', [(1, 0.5)]); man.face('browDownRight', [(1, 0.5)]); man.face('jawForward', [(1, 0.2)]); area('bounce', (-1.8, -2.6, 1.2), (0, 0, 1.5), 1.8, 130, (1.0, 0.74, 0.5)); h = man.head()
            camera([(1, h + Vector((0.5, -1.9, -0.75)), h + Vector((0, 0, -0.12)), 32, h), (LEN, h + Vector((-0.35, -1.5, -0.4)), h + Vector((0, 0, -0.04)), 36, h)], fstop=2.8, handheld=0.012, track=man, follow=0.9)
    if shot == '4C':     # one shaft of light in a vast dark hall: a second chance
        world_color((0.012, 0.018, 0.035), 1); st = mat('stone', (0.23, 0.2, 0.17), 0.85, noise=0.3, scale=5, bump=0.5); fl = mat('floor', (0.12, 0.11, 0.1), 0.22, noise=0.3, scale=2)
        plane('floor', 60, 90, (0, 20, 0), (0, 0, 0), fl)
        for i in range(9):
            for q in (-1, 1):
                x, y = q * 4.6, -4 + i * 5
                cyl('col', 0.62, 9, (x, y, 4.5), st, 24, 0.52); box('base', (1.7, 1.7, 0.5), (x, y, 0.25), st, 0.06); box('cap', (1.7, 1.7, 0.5), (x, y, 9.1), st, 0.08)
            bpy.ops.mesh.primitive_torus_add(major_radius=4.6, minor_radius=0.42, major_segments=48, minor_segments=10, location=(0, -4 + i * 5, 9.2), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(st); bpy.ops.object.shade_smooth()
        plane('end', 14, 18, (0, 41, 8), (math.pi / 2, 0, 0), st); w = emit('window', (0.6, 0.75, 1.0), 6); cyl('rose', 1.9, 0.1, (0, 40.8, 9.5), w, 48, rot=(math.pi / 2, 0, 0))
        haze(0.028, (1, 0.92, 0.8), (14, 60, 16), (0, 18, 8)); spot('shaft', (3.4, 9.5, 11), (0, 3.0, 0.9), 9000, (1.0, 0.8, 0.52), 17, 0.35, 0.12, 1.6); spot('back', (-3, 14, 9), (0, 3, 1.4), 1500, (0.5, 0.65, 1.0), 25, 0.6)
        a = Actor('Business_Female_01').place((0, 3, 0), -18).perform([(1, 'f_idle_neutral_01', 0, 1, 0)], lambda f: {'Bip01 Spine1': (-3 * min(1, f / 50), 0, 0), 'Bip01 Neck': (4 - 14 * min(1, f / 50), 0, 0), 'Bip01 Head': (6 - 20 * min(1, f / 50), 0, 0)})
        a.face('browInnerUp', [(1, 0.2), (45, 0.8)]); smile(a, (40, 70), 0.45); h = a.head()
        camera([(1, (-1.3, -1.6, 1.15), h + Vector((0.15, 0, 0.35)), 26, h), (LEN, (-0.55, 0.75, 1.35), h + Vector((0.05, 0, 0.02)), 34, h)], fstop=2.8, handheld=0.01, track=a, follow=0.8)
    if shot == '4D':     # reunion in a golden field
        bg = world_hdri('belfast_sunset_puresky', 1.0, 180); sun((0.2, 1, 0.13), 6, (1.0, 0.58, 0.26), 1.0)
        plane('ground', 400, 400, (0, 100, 0), (0, 0, 0), mat('soil', (0.17, 0.11, 0.045), 1, noise=0.3, scale=2)); grass(1500, 9, 0.55); terrain(700, 90, 40, 6, mat('hill', (0.1, 0.085, 0.045), 1), flat=60, loc=(0, 150, -1.5)); haze(0.006, (1, 0.72, 0.42), (160, 200, 14), (0, 60, 5))
        dad = Actor('Business_Male_05').place((-0.24, 0, 0), 62); son = Actor('Male_Adult_18').place((0.24, 0.02, 0), -118)
        arms = lambda f, t=0: {'Bip01 L UpperArm': (-52 * t, 0, 10 * t), 'Bip01 R UpperArm': (-46 * t, 0, -10 * t), 'Bip01 L Forearm': (-26 * t, 0, 0), 'Bip01 R Forearm': (-26 * t, 0, 0)}
        for a, dx in ((dad, -1), (son, 1)):
            a.perform([(1, 'm_idle_neutral_01', 20, 1, 0)], lambda f, a=a: {'Bip01 Spine1': (7, 0, 0), 'Bip01 Head': (10, 0, 14)})
            for f in range(1, LEN + 1, 4): u = min(1, f / 34); u = u * u * (3 - 2 * u); a.root.location.x = dx * (0.75 - 0.53 * u); a.root.keyframe_insert('location', index=0, frame=f)
            smile(a, (24, 48), 0.8)
        dad.face('eyeBlinkLeft', [(36, 0), (46, 1)]); dad.face('eyeBlinkRight', [(36, 0), (46, 1)]); c = (dad.head() + son.head()) / 2; c.x = 0
        area('bounce', (-1.5, -2.6, 1.4), c, 2.2, 90, (1.0, 0.75, 0.5))
        camera([(1, c + Vector((-1.6, -3.0, -0.2)), c + Vector((0, 0, -0.25)), 48, c), (LEN, c + Vector((0.5, -2.7, -0.15)), c + Vector((0, 0, -0.18)), 56, c)], fstop=2.4, handheld=0.01)
    if shot == '4E':     # darkness, then sunrise behind the cross
        st = world_hdri('belfast_sunset_puresky', 0.06, 180); key(st, 'default_value', [(1, 0.05), (int(LEN * .4), 0.09), (LEN - 20, 1.25)])
        k = sun((0.05, 1, 0.09), 0.2, (1.0, 0.56, 0.24), 1.0); key(k.data, 'energy', [(1, 0.05), (int(LEN * .4), 0.3), (LEN - 20, 9)])
        hill = mat('hill', (0.055, 0.05, 0.03), 1, noise=0.4, scale=2); terrain(260, 160, 9, 2, hill, peak=(0, 22, 0.75, 13), loc=(0, 0, 0)); terrain(1800, 120, 120, 4, mat('far', (0.05, 0.05, 0.06), 1), loc=(0, 1000, -45)); haze(0.006, (1.0, 0.68, 0.42), (260, 400, 40), (0, 150, 8), falloff=(-4, 16))
        bpy.context.view_layer.update(); P = s.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((0, 22, 200)), Vector((0, 0, -1)))[1]; wd = wood('timber', (0.12, 0.07, 0.04), 1.5, 0.8)
        box('post', (0.26, 0.24, 4.4), P + Vector((0, 0, 1.9)), wd, 0.03); box('beam', (2.3, 0.22, 0.26), P + Vector((0, 0, 3.05)), wd, 0.03)
        man = Actor('Male_Adult_12').place(P + Vector((-1.9, -1.1, -0.35)), 160).perform([(1, 'm_idle_neutral_01', 60, 1, 0)], lambda f: {'Bip01 Neck': (22 - 32 * min(1, max(0, (f - LEN * .4) / 50)), 0, 0), 'Bip01 Head': (12 - 16 * min(1, max(0, (f - LEN * .4) / 50)), 0, 0)})
        camera([(1, P + Vector((-3.4, -9.5, -0.4)), P + Vector((-0.5, 0, 1.4)), 34, P + Vector((0, 0, 2))), (LEN, P + Vector((0.8, -13.5, 1.6)), P + Vector((0, 0, 2.0)), 30, P + Vector((0, 0, 2)))], fstop=None, handheld=0.02)


if __name__ == '__main__': main(build)

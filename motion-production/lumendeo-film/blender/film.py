"""Shared toolkit for every shot: render setup, materials, sets, lights, camera and actors."""
import bpy, math, random, sys, os
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion, Euler, Color

sys.stdout.reconfigure(line_buffering=True)
ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'work/assets'
FPS = 30


# ---------- scene ----------
ALIAS = {}   # finale shots reuse an earlier set-up: {base shot: finale shot}
CAST = []    # actors in the current set


def length(shot, handle=4):
    """Frames to render for a shot: its length in the edit (minus any freeze) plus a small safety handle."""
    import json
    shot = ALIAS.get(shot, shot); t = json.loads((ROOT / 'src/data/timeline.json').read_text()); c = next(c for c in t['shots'] if c['shot'] == shot)
    return c['frames'] - (t['freeze']['to'] - t['freeze']['from'] if shot == '1C' else 0) + handle


def reset(frames, samples=24, raytrace=True, exposure=0.0, look='AgX - Medium High Contrast'):
    bpy.ops.wm.read_factory_settings(use_empty=True); CAST.clear()
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.render.fps = FPS
    s.frame_start, s.frame_end = 1, frames
    e = s.eevee
    e.taa_render_samples = samples
    e.use_raytracing = raytrace
    e.ray_tracing_options.resolution_scale = '2'
    e.use_shadows = True
    e.shadow_ray_count = 1
    e.shadow_step_count = 4
    e.volumetric_tile_size = '8'
    e.volumetric_samples = 48
    e.shadow_pool_size = '128'; e.gi_irradiance_pool_size = '16'  # integrated GPUs take these from system RAM
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = look
    s.view_settings.exposure = exposure
    w = bpy.data.worlds.new('World'); s.world = w; w.use_nodes = True
    return s


def world_color(rgb, strength):
    bg = bpy.context.scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (*rgb, 1); bg.inputs[1].default_value = strength


def world_hdri(name, strength=1.0, rot=0.0):
    nt = bpy.context.scene.world.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(str(ASSETS / 'skies' / f'{name}.hdr'))
    mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord')
    mp.inputs['Rotation'].default_value[2] = math.radians(rot)
    nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], env.inputs[0])
    nt.links.new(env.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = strength
    return nt.nodes['Background'].inputs[1]


# ---------- materials ----------
def mat(name, color, rough=0.6, metal=0.0, noise=0.0, scale=60, bump=0.0, sheen=0.0, coat=0.0):
    """Principled material with optional procedural colour variation and bump so nothing reads as flat plastic."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Coat Weight'].default_value = coat
    if noise or bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 6
        tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
        if noise:
            r = nt.nodes.new('ShaderNodeValToRGB')
            r.color_ramp.elements[0].color = (*[c * (1 - noise) for c in color], 1)
            r.color_ramp.elements[1].color = (*[min(1, c * (1 + noise)) for c in color], 1)
            nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color'])
        if bump:
            bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.01
            nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    return m


def wood(name, color, scale=3.0, rough=0.45):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale * 12, scale)
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2; n.inputs['Detail'].default_value = 8; n.inputs['Distortion'].default_value = 0.6
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position = 0.3; r.color_ramp.elements[0].color = (*[c * 0.55 for c in color], 1)
    r.color_ramp.elements[1].position = 0.7; r.color_ramp.elements[1].color = (*color, 1)
    nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs[0]); nt.links.new(n.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    return m


def emit(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*color, 1); e.inputs[1].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m


def picture(name, path, strength=1.0, window=None):
    """Emissive picture. `window` = visible fraction of the image height, for scrolling with the Mapping node."""
    m = emit(name, (1, 1, 1), strength); nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(path), check_existing=True); t.extension = 'REPEAT'
    uv = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.name = 'Scroll'
    if window:
        mp.inputs['Scale'].default_value = (1, window, 1)
    nt.links.new(uv.outputs['UV'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], nt.nodes['Emission'].inputs[0])
    return m


# ---------- geometry ----------
def add(obj, m=None, parent=None):
    if obj.name not in bpy.context.scene.collection.all_objects:
        bpy.context.scene.collection.objects.link(obj)
    if m:
        obj.data.materials.clear(); obj.data.materials.append(m)
    if parent:
        obj.parent = parent
    return obj


def box(name, size, loc, m, bevel=0.01, seg=3, rot=(0, 0, 0), puff=0.0, parent=None):
    """Rounded box. puff > 0 turns it into a soft cushion."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name
    o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if puff:
        md = o.modifiers.new('sub', 'SUBSURF'); md.subdivision_type = 'SIMPLE'; md.levels = md.render_levels = 4
        c = o.modifiers.new('cast', 'CAST'); c.cast_type = 'SPHERE'; c.factor = puff; c.use_radius_as_size = False; c.size = max(size) / 2
    b = o.modifiers.new('bev', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    if puff:
        o.modifiers.move(len(o.modifiers) - 1, 0)
        s = o.modifiers.new('sm', 'SMOOTH'); s.iterations = 6
    bpy.ops.object.shade_smooth()
    o.data.materials.append(m)
    if parent:
        o.parent = parent
    return o


def plane(name, w, h, loc, rot, m, uv_flip=False):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name
    o.scale = (w, h, 1); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if m:
        o.data.materials.append(m)
    return o


def cyl(name, r, h, loc, m, verts=48, r2=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=h, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; bpy.ops.object.shade_smooth_by_angle(angle=0.6); o.data.materials.append(m)
    return o


def prop(name, loc, rot=0.0, scale=1.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / 'props' / name / f'{name}.gltf'))
    root = bpy.data.objects.new(name, None); add(root)
    for o in set(bpy.data.objects) - before - {root}:
        if o.parent is None:
            o.parent = root
    root.location = loc; root.rotation_euler = (0, 0, math.radians(rot)); root.scale = (scale,) * 3
    return root


# ---------- light and camera ----------
def area(name, loc, target, size, energy, color, size_y=None, shadow=True):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.color = color; l.size = size
    if size_y:
        l.shape = 'RECTANGLE'; l.size_y = size_y
    l.use_shadow = shadow
    o = bpy.data.objects.new(name, l); add(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def spot(name, loc, target, energy, color, angle=40, blend=0.6, radius=0.1, volume=1.0):
    l = bpy.data.lights.new(name, 'SPOT'); l.energy = energy; l.color = color
    l.spot_size = math.radians(angle); l.spot_blend = blend; l.shadow_soft_size = radius; l.volume_factor = volume
    o = bpy.data.objects.new(name, l); add(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def point(name, loc, energy, color, radius=0.08):
    l = bpy.data.lights.new(name, 'POINT'); l.energy = energy; l.color = color; l.shadow_soft_size = radius
    o = bpy.data.objects.new(name, l); add(o); o.location = loc
    return o


def key(target, path, values, interp='BEZIER', index=-1):
    """values: [(frame, value), ...] on any animatable property, including node sockets."""
    owner = target.id_data
    for f, v in values:
        setattr(target, path, v); target.keyframe_insert(path, frame=f, index=index)
    ad = owner.animation_data
    if ad and ad.action:
        for fc in ad.action.fcurves:
            for k in fc.keyframe_points:
                if k.co.x in [f for f, _ in values]:
                    k.interpolation = interp
                    if interp == 'BEZIER':
                        k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'


def camera(moves, fstop=2.8, handheld=0.0, seed=1, track=None, follow=0.5):
    """moves: [(frame, position, look_at, lens, focus_point or None), ...] eased with a gentle organic drift.
    track: an Actor whose face holds focus (and whom the framing follows by `follow`) as they move."""
    s = bpy.context.scene; c = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', c); add(o); s.camera = o
    c.dof.use_dof = fstop is not None
    c.dof.aperture_fstop = fstop or 8; c.clip_end = 5000; c.sensor_width = 36
    def ease(t): return t * t * (3 - 2 * t)
    rnd = random.Random(seed); ph = [rnd.uniform(0, 6.28) for _ in range(6)]
    if track: s.frame_set(s.frame_start); home = track.head()
    for f in range(s.frame_start, s.frame_end + 1):
        if track: s.frame_set(f); face = track.head()
        i = max([k for k, m in enumerate(moves) if m[0] <= f] or [0]); a = moves[i]; b = moves[min(i + 1, len(moves) - 1)]
        t = 0 if a is b else ease((f - a[0]) / (b[0] - a[0]))
        L = lambda p, q: Vector(p).lerp(Vector(q), t)
        pos, look = L(a[1], b[1]), L(a[2], b[2]); foc = L(a[4] or a[2], b[4] or b[2])
        if track: look = look + (face - home) * follow; foc = face + (pos - face).normalized() * 0.07  # the eyes, not the skull
        w = f / FPS
        d = Vector([math.sin(w * (0.9 + 0.37 * k) + ph[k]) + 0.5 * math.sin(w * (2.1 + 0.6 * k) + ph[k + 3]) for k in range(3)]) * handheld
        o.location = pos + d; q = (look + d * 0.4 - o.location).to_track_quat('-Z', 'Y'); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q
        c.lens = a[3] + (b[3] - a[3]) * t; c.dof.focus_distance = (foc - o.location).length
        o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
        c.keyframe_insert('lens', frame=f); c.dof.keyframe_insert('focus_distance', frame=f)
    return o


# ---------- motion capture ----------
_clips = {}


def load_clip(name):
    """Motion capture prepared by cache_clip.py: a list of {bone: world matrix} per frame."""
    if name not in _clips:
        z = np.load(ROOT / 'work/clipcache' / f'{name}.npz'); names = [str(n) for n in z['names']]; loc = z['l'].copy()
        if len(loc) < 60:  # locomotion: take the forward travel out so the cycle loops; the scene moves the actor instead
            k = names.index('Bip01 Pelvis'); loc -= (loc[-1, k] - loc[0, k])[None, None] * np.linspace(0, 1, len(loc))[:, None, None]
        _clips[name] = [{n: Matrix.LocRotScale(Vector(map(float, l[i])), Quaternion(map(float, q[i])), (1, 1, 1)) for i, n in enumerate(names)} for q, l in zip(z['q'], loc)]
    return _clips[name]


class Actor:
    def __init__(self, name, skin_sss=0.12, tex_dir=None):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=str(ASSETS / 'avatars' / name / 'avatar.fbx'), use_anim=False)
        new = list(set(bpy.data.objects) - before)
        self.name = name; self.arm = next(o for o in new if o.type == 'ARMATURE'); self.meshes = [o for o in new if o.type == 'MESH']
        self.body = max(self.meshes, key=lambda o: len(o.data.vertices))
        self.root = bpy.data.objects.new(name + '_root', None); add(self.root); self.arm.parent = self.root
        self.base = self.arm.matrix_world.copy()
        self._materials(tex_dir or ASSETS / 'avatars' / name, skin_sss)
        self.shapes = {}; CAST.append(self)
        for o in self.meshes:
            if o.data.shape_keys:
                for k in o.data.shape_keys.key_blocks:
                    self.shapes.setdefault(k.name.split('.')[-1], []).append(k)

    def _materials(self, d, sss):
        src = ASSETS / 'avatars' / self.name
        pick = lambda f: str(d / f if (d / f).exists() else src / f)  # costume override, else the original
        for o in self.meshes:
            for sl in o.material_slots:
                n = sl.material.name.lower()
                part = 'opacity' if 'opac' in n else 'head' if 'head' in n else 'body'
                m = bpy.data.materials.new(f'{self.name}_{part}'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
                t = nt.nodes.new('ShaderNodeTexImage')
                f = pick('opacity.png' if part == 'opacity' else f'{part}_color.jpg')
                t.image = bpy.data.images.load(str(f), check_existing=True); nt.links.new(t.outputs[0], b.inputs['Base Color'])
                if part == 'opacity':
                    nt.links.new(t.outputs[1], b.inputs['Alpha']); m.surface_render_method = 'DITHERED'; b.inputs['Roughness'].default_value = 1.0; b.inputs['Specular IOR Level'].default_value = 0.0
                else:
                    nm = nt.nodes.new('ShaderNodeNormalMap'); ni = nt.nodes.new('ShaderNodeTexImage')
                    ni.image = bpy.data.images.load(pick(f'{part}_normal.jpg'), check_existing=True); ni.image.colorspace_settings.name = 'Non-Color'
                    nt.links.new(ni.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
                    b.inputs['Roughness'].default_value = 0.72
                    if part == 'head':  # dark hair and beard are matte, skin has a soft sheen
                        lum = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(t.outputs[0], lum.inputs[0])
                        for sock, a, z in (('Roughness', 1.0, 0.5), ('Specular IOR Level', 0.0, 0.42)):
                            mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.012; mr.inputs['From Max'].default_value = 0.07
                            mr.inputs['To Min'].default_value = a; mr.inputs['To Max'].default_value = z
                            nt.links.new(lum.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], b.inputs[sock])
                        # the eyeballs live in the bottom-left corner of the head texture: calm their reflections, keep the iris readable
                        uv = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uv.outputs['UV'], sx.inputs[0])
                        def cmp(op, src, v):
                            c = nt.nodes.new('ShaderNodeMath'); c.operation = op; c.inputs[1].default_value = v; nt.links.new(src, c.inputs[0]); return c.outputs[0]
                        a1 = cmp('LESS_THAN', sx.outputs[1], 0.165); a2 = cmp('GREATER_THAN', sx.outputs[0], 0.19); a3 = cmp('LESS_THAN', sx.outputs[0], 0.37)
                        m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; nt.links.new(a1, m1.inputs[0]); nt.links.new(a2, m1.inputs[1])
                        eye = nt.nodes.new('ShaderNodeMath'); eye.operation = 'MULTIPLY'; nt.links.new(m1.outputs[0], eye.inputs[0]); nt.links.new(a3, eye.inputs[1])
                        inv_ = nt.nodes.new('ShaderNodeMapRange'); inv_.inputs['To Min'].default_value = 1; inv_.inputs['To Max'].default_value = 0.12; nt.links.new(eye.outputs[0], inv_.inputs[0])
                        sp = nt.nodes.new('ShaderNodeMath'); sp.operation = 'MULTIPLY'; nt.links.new(mr.outputs[0], sp.inputs[0]); nt.links.new(inv_.outputs[0], sp.inputs[1]); nt.links.new(sp.outputs[0], b.inputs['Specular IOR Level'])
                        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; nt.links.new(eye.outputs[0], mx.inputs[0])
                        mx.inputs[7].default_value = (0.5, 0.5, 0.5, 1); nt.links.new(t.outputs[0], mx.inputs[6]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
                    if part == 'head':
                        b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (0.02, 0.008, 0.004)
                    else:
                        b.inputs['Sheen Weight'].default_value = 0.15
                sl.material = m

    def place(self, loc, rot=0.0, scale=1.0):
        self.root.location = loc; self.root.rotation_euler = (0, 0, math.radians(rot)); self.root.scale = (scale,) * 3
        return self

    def perform(self, segments, layers=None, seated=False):
        """segments: [(start_frame, clip, clip_offset, speed, blend_frames)]. layers: fn(frame) -> {bone: (pitch, roll, yaw) degrees}, pitch > 0 leans forward.
        The body is retargeted by matching armature-space bone rotations, so limb lengths stay those of the avatar."""
        s = bpy.context.scene; arm = self.arm; bones = arm.data.bones
        clips = [(st, load_clip(c), off, sp, bl) for st, c, off, sp, bl in segments]
        order = []
        def walk(b):
            order.append(b)
            for c in b.children: walk(c)
        for b in bones:
            if b.parent is None: walk(b)
        inv = self.base.inverted(); sc = self.base.to_scale().x
        rest = {b.name: b.matrix_local.copy() for b in bones}
        pel = next(b.name for b in order if b.name.endswith('Pelvis'))
        hip_ratio = 1.0
        ref = clips[0][1][0]
        thigh = lambda M: (M['Bip01 L Thigh'].to_translation() - M['Bip01 L Calf'].to_translation()).length + (M['Bip01 L Calf'].to_translation() - M['Bip01 L Foot'].to_translation()).length
        hip_ratio = thigh({k: self.base @ v for k, v in rest.items()}) / thigh(ref)
        for p in arm.pose.bones: p.rotation_mode = 'QUATERNION'
        prev = {}
        br = self.base.to_quaternion(); bi = br.inverted()
        def world_rot(e): return bi @ Euler([math.radians(a) for a in e]).to_quaternion() @ br
        def sample(c, f):
            st, fr, off, sp, _ = c; x = max(0, off + (f - st) * sp); n = len(fr) - 1
            if n < 60: x = x % n  # walk and run cycles loop
            else: x = x % (2 * n); x = 2 * n - x if x > n else x  # idles play there and back
            i = min(int(x), n - 1); return fr[i], fr[i + 1], x - i
        for f in range(s.frame_start, s.frame_end + 1):
            i = max([k for k, c in enumerate(clips) if c[0] <= f] or [0]); cur = sample(clips[i], f); old = None
            if i and f - clips[i][0] < clips[i][4]:
                old = sample(clips[i - 1], f); w = (f - clips[i][0]) / clips[i][4]; w = w * w * (3 - 2 * w)
            def rot(smp, n): return smp[0][n].to_quaternion().slerp(smp[1][n].to_quaternion(), smp[2])
            def loc(smp, n): return smp[0][n].to_translation().lerp(smp[1][n].to_translation(), smp[2])
            extra = layers(f) if layers else {}
            M = {}; A = {}
            for b in order:
                n = b.name; P = b.parent
                A[n] = A[P.name] if P else Quaternion()  # additive rotation inherited from every ancestor
                if n in extra: A[n] = A[n] @ world_rot(extra[n])
                L = rest[P.name].inverted() @ rest[n] if P else rest[n]
                base = (M[P.name] if P else Matrix()) @ L
                if n in cur[0]:
                    q = rot(cur, n)
                    if old: q = rot(old, n).slerp(q, w)
                    q = inv.to_quaternion() @ q
                    q = A[n] @ q
                    t = base.to_translation()
                    if n == pel:
                        t = loc(cur, n) if not old else loc(old, n).lerp(loc(cur, n), w)
                        t = inv @ (t * hip_ratio)
                    m = Matrix.LocRotScale(t, q, (1, 1, 1))
                else:
                    m = base
                M[n] = m; loc_m = base.inverted() @ m; p = arm.pose.bones[n]
                q = loc_m.to_quaternion()
                if n in prev and prev[n].dot(q) < 0: q.negate()
                prev[n] = q; p.rotation_quaternion = q; p.keyframe_insert('rotation_quaternion', frame=f)
                if n == pel:
                    p.location = loc_m.to_translation(); p.keyframe_insert('location', frame=f)
        return self

    def head(self):
        return self.arm.matrix_world @ self.arm.pose.bones['Bip01 Head'].matrix.to_translation() + Vector((0, 0, 0.07))

    def bone(self, n):
        return self.arm.matrix_world @ self.arm.pose.bones['Bip01 ' + n].matrix.to_translation()

    def hold(self, obj, side='R', offset=(0, 0, 0)):
        """Keep an object in the hand: aligned from wrist to knuckles on every frame."""
        s = bpy.context.scene; obj.rotation_mode = 'QUATERNION'
        for f in range(s.frame_start, s.frame_end + 1):
            s.frame_set(f); w, k, th = self.bone(f'{side} Hand'), self.bone(f'{side} Finger2'), self.bone(f'{side} Finger0')
            y = (k - w).normalized(); x = y.cross((th - w).normalized()).normalized(); z = x.cross(y)  # z points toward the thumb
            m = Matrix((x, y, z)).transposed(); obj.location = k + m @ Vector(offset); obj.rotation_quaternion = m.to_quaternion()
            obj.keyframe_insert('location', frame=f); obj.keyframe_insert('rotation_quaternion', frame=f)

    def face(self, name, values):
        """Animate a facial blendshape: [(frame, 0..1), ...]"""
        hits = [k for n, ks in self.shapes.items() if n.lower().endswith(name.lower()) for k in ks]
        if not hits: print('NO SHAPE', self.name, name)
        for k in hits:
            for f, v in values:
                k.value = v; k.keyframe_insert('value', frame=f)

    def blinks(self, frames, left='eyeBlinkLeft', right='eyeBlinkRight'):
        for n in (left, right):
            v = []
            for f in frames: v += [(f - 3, 0), (f, 1), (f + 1, 1), (f + 5, 0)]
            self.face(n, v)


# ---------- output ----------
def render(out, w=1280, h=720, still=None):
    s = bpy.context.scene; r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 95
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    every = list(range(s.frame_start, s.frame_end + 1)); rough = every[::12]  # a rough pass first, so motion can be judged early
    for f in (still or rough + [f for f in every if f not in rough]):
        p = out / f'{f:04d}.jpg'
        if p.exists() and not still: continue
        s.frame_set(f); r.filepath = str(p); bpy.ops.render.render(write_still=True)


def main(build):
    """Command line shared by every scene: -- <shot,shot> [WxH] [frame,frame | all]. One session renders many shots."""
    a = sys.argv[sys.argv.index('--') + 1:]; w, h = map(int, (a[1] if len(a) > 1 else '1280x720').split('x'))
    still = [int(x) for x in a[2].split(',')] if len(a) > 2 and a[2] != 'all' else None
    import time
    for shot in a[0].split(','):
        t = time.time(); _clips.clear(); build(shot); print('LAP built', shot, round(time.time() - t, 1))
        render(ROOT / ('work/stills' if still else 'work/frames') / shot, w, h, still=still); print('LAP rendered', shot, round(time.time() - t, 1))

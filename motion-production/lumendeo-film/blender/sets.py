"""Interior sets. Everyone sits near the origin facing -Y; the television is on the -Y wall."""
import math, random
from film import *

SEAT = 0.46


def sofa(width, fabric, leg, x=0.0, y=0.0, seat=SEAT, cushions=None):
    n = cushions or max(1, round(width / 0.8)); d = 0.92; arm_w = 0.2
    Y = y + 0.18  # seat centre sits a little behind the sitter's hips
    box('sofa_base', (width + 2 * arm_w, d, 0.2), (x, Y, seat - 0.24), fabric, 0.03)
    box('sofa_back', (width + 2 * arm_w, 0.2, 0.62), (x, Y + d / 2 - 0.02, seat + 0.1), fabric, 0.07, 5, rot=(math.radians(-7), 0, 0))
    for s in (-1, 1):
        box('sofa_arm', (arm_w, d + 0.04, 0.5), (x + s * (width / 2 + arm_w / 2), Y, seat - 0.08), fabric, 0.07, 5)
        for q in (-1, 1): cyl('leg', 0.022, 0.13, (x + s * (width / 2 + 0.08), Y + q * 0.36, 0.065), leg, 16, 0.03)
    w = width / n
    for i in range(n):
        cx = x - width / 2 + w * (i + 0.5)
        box('seat_cushion', (w - 0.012, d - 0.2, 0.17), (cx, Y - 0.08, seat - 0.075), fabric, 0.055, 5)
        box('back_cushion', (w - 0.02, 0.17, 0.44), (cx, Y + 0.24, seat + 0.23), fabric, 0.075, 6, rot=(math.radians(-13), 0, 0))


def remote():
    """Lies flat across the palm: width on x, length on y (pointing away), keys toward the thumb (z)."""
    r = box('remote', (0.042, 0.17, 0.018), (0, 0, 0), mat('remote', (0.012, 0.012, 0.014), 0.35), 0.007)
    k = mat('keys', (0.35, 0.36, 0.38), 0.6); red = mat('power', (0.7, 0.03, 0.02), 0.5)
    for i in range(5):
        for q in (-1, 0, 1): b = box('key', (0.008, 0.008, 0.004), (q * 0.012, -0.045 + i * 0.022, 0.01), red if i == 4 and q == 1 else k, 0.001, 1); b.parent = r
    return r


def lamp(x, y, power, color=(1.0, 0.62, 0.32), h=1.55):
    brass = mat('brass', (0.55, 0.38, 0.17), 0.28, 1.0); shade = mat('shade', (0.95, 0.82, 0.62), 0.8)
    b = shade.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = min(3.2, power / 26)
    cyl('lamp_foot', 0.15, 0.025, (x, y, 0.013), brass); cyl('lamp_pole', 0.011, h, (x, y, h / 2), brass, 16)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.21, radius2=0.15, depth=0.28, end_fill_type='NOTHING', location=(x, y, h)); o = bpy.context.object
    bpy.ops.object.shade_smooth(); o.data.materials.append(shade); o.visible_shadow = False
    return point('lamp', (x, y, h), power, color, 0.1), b.inputs['Emission Strength']


def city_window(x, y, z, w, h, axis='x', strength=1.0, seed=3):
    """Night window: real geometry frame, soft city bokeh far outside so it falls out of focus naturally."""
    fr = mat('frame', (0.03, 0.03, 0.035), 0.4); rnd = random.Random(seed)
    s = 1 if x > 0 else -1
    for q in (-1, 0, 1): box('mullion', (0.06, 0.05, h), (x, y + q * w / 2, z), fr, 0.008)
    for q in (-1, 1): box('rail', (0.06, w + 0.05, 0.05), (x, y, z + q * h / 2), fr, 0.008)
    sky = emit('dusk', (0.02, 0.035, 0.09), 1.0 * strength); plane('sky', 40, 60, (x + s * 16, y, 4), (0, math.pi / 2, 0), sky)
    cols = [(1, .62, .28), (1, .8, .55), (.5, .7, 1), (1, .4, .25)]
    ms = [emit(f'city{i}', c, 9 * strength) for i, c in enumerate(cols)]
    for _ in range(150):
        r = rnd.uniform(0.03, 0.09); px, pz = x + s * rnd.uniform(9, 15), rnd.triangular(-3, 6, -0.5)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(px, y + rnd.uniform(-11, 11), z - 0.4 + pz * 0.55)); bpy.context.object.data.materials.append(rnd.choice(ms))


def tv(y, material, w=1.9, z=1.15, x=0.0):
    body = mat('tvbody', (0.008, 0.008, 0.01), 0.25)
    box('tv', (w + 0.03, 0.05, w * 9 / 16 + 0.03), (x, y, z), body, 0.008)
    o = plane('screen', w, w * 9 / 16, (x, y + 0.028, z), (math.pi / 2, 0, math.pi), material)
    return o


def lounge(wall=(0.045, 0.06, 0.085), floor=(0.16, 0.085, 0.045), fabric=(0.055, 0.075, 0.1), rug=(0.12, 0.13, 0.16), width=2.0,
           lamp_power=28, window=1.0, tv_mat=None, depth=1.35, props=True, slats=(0.2, 0.1, 0.05), slat_w=1.75, art=False, leather=False):
    """A modern living room. Returns the animatable lights."""
    W = 3.2; H = 2.8; back = depth; front = -3.7
    wm = mat('wall', wall, 0.9, noise=0.12, scale=4, bump=0.05); fm = wood('floor', floor, 1.2, 0.35)
    plane('floor', 2 * W, back - front, (0, (back + front) / 2, 0), (0, 0, 0), fm)
    plane('ceiling', 2 * W, back - front, (0, (back + front) / 2, H), (math.pi, 0, 0), mat('ceil', tuple(c * 1.5 for c in wall), 0.95))
    plane('back', 2 * W, H, (0, back, H / 2), (math.pi / 2, 0, 0), wm); plane('front', 2 * W, H, (0, front, H / 2), (math.pi / 2, 0, math.pi), wm)
    plane('left', back - front, H, (-W, (back + front) / 2, H / 2), (math.pi / 2, 0, math.pi / 2), wm)
    # right wall, built around the window
    y0, y1, z0, z1 = -1.7, 0.9, 0.55, 2.45
    for a, b, c, d in ((front, y0, 0, H), (y1, back, 0, H), (y0, y1, 0, z0), (y0, y1, z1, H)):
        box('right', (0.12, b - a, d - c), (W + 0.06, (a + b) / 2, (c + d) / 2), wm, 0.002)
    if window: city_window(W + 0.04, (y0 + y1) / 2, (z0 + z1) / 2, y1 - y0, z1 - z0, strength=window)
    cur = mat('curtain', tuple(min(1, c * 2.4) for c in wall), 0.9, sheen=0.4)
    for yy in (y0 - 0.12, y1 + 0.1):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=80, y_subdivisions=2, size=1, location=(W - 0.12, yy, 1.35), rotation=(math.pi / 2, 0, math.pi / 2)); c = bpy.context.object
        c.scale = (0.55, 2.6, 1); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        for v in c.data.vertices: v.co.z += 0.045 * math.sin(v.co.x * 62) + 0.015 * math.sin(v.co.x * 27)
        bpy.ops.object.shade_smooth(); c.data.materials.append(cur)
    if slats:  # walnut slat wall behind the sofa, the room's signature
        sm = wood('slat', slats, 1.5, 0.5); o = box('slat', (0.045, 0.035, H), (-slat_w, back - 0.018, H / 2), sm, 0.004, 1)
        ar = o.modifiers.new('arr', 'ARRAY'); ar.use_relative_offset = False; ar.use_constant_offset = True; ar.constant_offset_displace = (0.085, 0, 0); ar.count = int(2 * slat_w / 0.085)
    box('skirting', (2 * W, 0.02, 0.1), (0, back - 0.01, 0.05), mat('skirt', tuple(c * 1.8 for c in wall), 0.5), 0.004)
    fab = mat('leather', fabric, 0.38, noise=0.35, scale=9, bump=0.12) if leather else mat('fabric', fabric, 0.95, noise=0.25, scale=260, bump=0.35, sheen=0.25); leg = wood('leg', (0.12, 0.06, 0.03))
    sofa(width, fab, leg)
    box('rug', (3.1, 2.2, 0.018), (0, -1.05, 0.011), mat('rug', rug, 1.0, noise=0.35, scale=190, bump=0.7, sheen=0.4), 0.006)
    L, glow = lamp(-(width / 2 + 0.62), 0.42, lamp_power)
    screen = tv(front + 0.06, tv_mat) if tv_mat else None
    if props:
        prop('modern_coffee_table_01', (0, -1.35, 0.02), 0, 1.0); prop('modern_wooden_cabinet', (0, front + 0.3, 0), 180, 1.0)
        prop('potted_plant_01', (width / 2 + 0.75, 0.75, 0), 40, 1.9); prop('potted_plant_04', (0.45, -1.3, 0.47), 0, 0.9)
        for i, (px, pz, w, h) in enumerate(() if not art else ((-0.62, 1.72, .5, .66), (0.05, 1.8, .6, .44), (0.72, 1.7, .44, .58))):
            box('frame', (w, 0.03, h), (px, back - 0.02, pz), mat('fr', (0.02, 0.018, 0.016), 0.4), 0.006)
            art = mat('art', [(0.35, 0.16, 0.08), (0.08, 0.17, 0.24), (0.36, 0.27, 0.13)][i], 0.8, noise=0.7, scale=3 + i * 2)
            plane('art', w - 0.09, h - 0.09, (px, back - 0.037, pz), (math.pi / 2, 0, 0), art)
    return {'lamp': L, 'glow': glow, 'screen': screen, 'tv_pos': Vector((0, front + 0.2, 1.15))}


def tv_light(pos, size=1.9):
    """The television as a real light source: a soft area light in front of the screen."""
    return area('tv_light', (pos.x, pos.y + 0.05, pos.z), (0, 0, 1.0), size, 60, (0.55, 0.72, 1.0), size * 9 / 16)

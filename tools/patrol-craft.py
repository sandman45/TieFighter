# The IPV-1 System Patrol Craft (webGL/models/patrol-craft), ours from nothing. Its
# shape is taken by eye from LucasArts' own models of it, as pictured from every
# side: TIE Fighter's PATRL, X-Wing Alliance's (sco.emperorshammer.org's fleet
# manual, Wookieepedia's IPV-1 page) and Empire at War's. No model of anybody's
# was used. The hull's plating, windows and wear are painted here, into maps the
# hull's two sides share. In headless Blender (the maps are written beside it):
#   blender -b --python tools/patrol-craft.py -- webGL/models/patrol-craft/patrol-craft.glb <folder for the maps>
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix

OUT, MAPS = sys.argv[sys.argv.index('--') + 1:]
LENGTH = 10.0                     # nose at +Y here (-Z in the file, turned at the end)
rnd = random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ── the hull: from nose (t = 0) to stern (1), as shares of its length ──
def curve(keys):
    """a smooth line through keys that never overshoots them (monotone cubic)"""
    x, y = np.array(keys, float).T
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.empty(len(x)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    def at(t):
        i = int(np.clip(np.searchsorted(x, t) - 1, 0, len(h) - 1)); s = (t - x[i]) / h[i]
        return ((2*s**3 - 3*s*s + 1) * y[i] + (s**3 - 2*s*s + s) * h[i] * m[i] + (3*s*s - 2*s**3) * y[i+1] + (s**3 - s*s) * h[i] * m[i+1])
    return at
half = curve([(0, .004), (.012, .022), (.05, .046), (.17, .107), (.36, .166), (.55, .208), (.76, .232), (.85, .23), (.93, .19), (1, .125)])
top = curve([(0, .002), (.012, .016), (.05, .037), (.17, .098), (.34, .137), (.51, .157), (.74, .166), (.82, .154), (.9, .082), (1, -.052)])
low = curve([(0, -.002), (.012, -.013), (.05, -.026), (.26, -.082), (.55, -.15), (.8, -.19), (.87, -.19), (.94, -.155), (1, -.1)])
# a slice of it, from the keel's middle up one side to the spine: flat-bottomed,
# widest low down, leaning in to a narrow back; its corners rounded off
corners = [(0, 0), (.45, 0), (.74, .03), (1, .27), (.96, .42), (.8, .67), (.38, .97), (.2, 1), (0, 1)]
pts = np.array(corners, float)
for _ in range(3):
    cut = [pts[0]]
    for a, b in zip(pts[:-1], pts[1:]): cut += [a * .75 + b * .25, a * .25 + b * .75]
    pts = np.array(cut + [pts[-1]])
pts[0, 0] = pts[-1, 0] = 0
run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]); run /= run[-1]

def skin(t, v, out=0.0, side=1):
    """a place on the hull: t along it, v from keel (0) to spine (1), `out` off it"""
    def at(t, v):
        x, z = np.interp(v, run, pts[:, 0]), np.interp(v, run, pts[:, 1])
        return Vector((x * half(t), .5 - t, low(t) + z * (top(t) - low(t)))) * LENGTH
    p = at(t, v)
    if out:
        e = 2e-3
        a = at(min(1, t + e), v) - at(max(0, t - e), v); b = at(t, min(1, v + e)) - at(t, max(0, v - e))
        n = b.cross(a)
        p = p + n.normalized() * out if n.length > 1e-9 else p
    return Vector((p.x * side, p.y, p.z))

def normal_at(t, v, side=1):
    return (skin(t, v, .02, side) - skin(t, v, 0, side)).normalized()

parts = []
def mesh(name, verts, faces, mat, uvs=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in verts], [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    layer = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        poly.use_smooth = smooth
        for li in poly.loop_indices:
            layer.data[li].uv = uvs[me.loops[li].vertex_index] if uvs else (.5, .02)
    parts.append(o); return o

# ── its maps ──
W, H = 4096, 2048                 # t along, v up; one side's, the other mirrors it
def noise(w, h, seed):
    import numpy.random as r
    a = r.default_rng(seed).random((h, w)).astype(np.float32)
    ys, xs = np.linspace(0, h - 1, H), np.linspace(0, w - 1, W)
    y0, x0 = np.minimum(ys.astype(int), h - 2), np.minimum(xs.astype(int), w - 2)
    fy, fx = (ys - y0)[:, None].astype(np.float32), (xs - x0)[None].astype(np.float32)
    fy, fx = fy*fy*(3 - 2*fy), fx*fx*(3 - 2*fx)
    a00, a01, a10, a11 = a[y0][:, x0], a[y0][:, x0 + 1], a[y0 + 1][:, x0], a[y0 + 1][:, x0 + 1]
    return (a00*(1-fx) + a01*fx)*(1-fy) + (a10*(1-fx) + a11*fx)*fy - .5
def soften(a, n):
    for axis in (0, 1):
        pad = [(n, n) if k == axis else (0, 0) for k in (0, 1)]
        c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
        c = np.insert(c, 0, 0, axis=axis); k = 2*n + 1
        a = ((c[k:] - c[:-k]) if axis == 0 else (c[:, k:] - c[:, :-k])) / k
    return a.astype(np.float32)

height = np.zeros((H, W), np.float32); tone = np.ones((H, W), np.float32); dark = np.zeros((H, W), np.float32); lit = np.zeros((H, W), np.float32)
X, Y = (lambda t: int(t * W)), (lambda v: int(v * H))
def box(a, t0, t1, v0, v1, value, add=False):
    s = np.s_[max(0, Y(v0)):max(0, Y(v1)), max(0, X(t0)):max(0, X(t1))]
    if add: a[s] += value
    else: a[s] = value
def groove(t0, t1, v0, v1, deep=1.0, black=.75):
    box(height, t0, t1, v0, v1, -deep); box(dark, t0, t1, v0, v1, black)
# plates: big ones split again and again, each a little lighter or darker than its neighbours
FINE = 2.2 / W
def plate(t0, t1, v0, v1, level=0):
    dt, dv = (t1 - t0) * 2, v1 - v0          # (the map is twice as long as it is high)
    if level > 1: box(tone, t0, t1, v0, v1, 1 + rnd.uniform(-.14, .1)); box(height, t0, t1, v0, v1, rnd.choice((0, 0, .18, .32)))
    stop = level > 2 and (max(dt, dv) < .11 or rnd.random() < .22)
    if not stop and max(dt, dv) > .05:
        k = rnd.uniform(.3, .7)
        if dt > dv: m = t0 + (t1 - t0) * k; plate(t0, m, v0, v1, level + 1); plate(m, t1, v0, v1, level + 1)
        else: m = v0 + (v1 - v0) * k; plate(t0, t1, v0, m, level + 1); plate(t0, t1, m, v1, level + 1)
        return
    w = FINE
    groove(t0, t1, v0, v0 + w * 2, .7, .6); groove(t0, t0 + w, v0, v1, .7, .6)
    if rnd.random() < .16 and dt > .03 and dv > .03:       # a hatch, or a row of slots
        c, d = (t0 + t1) / 2, (v0 + v1) / 2
        if rnd.random() < .5: box(height, c - dt/7, c + dt/7, d - dv/4, d + dv/4, .7)
        else:
            for i in range(4): groove(c + (i - 2) * .0042, c + (i - 2) * .0042 + .002, d - dv/5, d + dv/5, 1.1, .85)
SEAMS = [0, .035, .085, .168, .3, .43, .57, .69, .79, .88, 1]
BANDS = [0, .2, .34, .455, .62, .82, 1]
for a, b in zip(SEAMS[:-1], SEAMS[1:]):
    for c, d in zip(BANDS[:-1], BANDS[1:]): plate(a, b, c, d)
for s in SEAMS[1:-1]: groove(s - .0011, s + .0011, 0, 1, 1.6, .92)
for v, a, b in ((.34, .085, .88), (.455, .035, 1), (.82, .168, .79), (.2, .168, .88)): groove(a, b, v - .0022, v + .0022, 1.6, .9)
# dark machinery trenches along the widest line, and louvres on the back
for a, b in ((.19, .28), (.32, .42), (.59, .68), (.71, .78)):
    groove(a, b, .385, .425, 1.5, .55)
    t = a + .002
    while t < b - .003:
        w = rnd.uniform(.002, .008); lo, hi = sorted((rnd.uniform(.388, .404), rnd.uniform(.406, .423)))
        box(height, t, min(b, t + w), lo, hi, rnd.uniform(-.6, .9)); box(dark, t, min(b, t + w), lo, hi, rnd.uniform(.1, .5)); t += w + .0012
for a, v in ((.45, .9), (.475, .9), (.6, .885), (.625, .885), (.36, .7), (.72, .7), (.24, .74)):
    for i in range(6): groove(a + i * .0036, a + i * .0036 + .0018, v, v + .05, 1.4, .92)
# ports: rows of small lit windows along the decks
for v, a, b in ((.365, .11, .86), (.475, .1, .84), (.53, .32, .78), (.31, .3, .84), (.645, .46, .76)):
    t = a
    while t < b:
        if rnd.random() < .6:
            for i in range(rnd.randint(2, 7)):
                box(height, t, t + .0016, v, v + .0042, -.6); box(lit, t, t + .0019, v, v + .005, rnd.choice((0, .8, 1, 1))); box(dark, t, t + .0016, v, v + .0042, .8); t += .0034
        t += rnd.uniform(.006, .03)
# wear: blotches, soot trailing aft from the seams, pale scuffed edges
ink = np.clip(dark, 0, 1)
clouds = noise(26, 14, 1) * .5 + noise(90, 46, 2) * .3 + noise(420, 210, 3) * .2
streaks = noise(34, 420, 4) * .6 + noise(120, 900, 5) * .4
grime = np.clip(soften(ink, 14) * 1.5, 0, .5) + np.clip(clouds + .02, 0, 1) * .95 + np.clip(streaks, 0, 1) * .5
edges = np.clip(height - soften(height, 3), 0, 1)
shade = tone * (1 - np.clip(grime, 0, 1) * .6) * (1 - ink * .86) + edges * .34
rgb = np.stack([shade * c for c in (.66, .66, .642)], -1)
rust = np.clip(noise(40, 30, 8) + noise(300, 160, 9) * .6 - .16, 0, 1)[..., None]
rgb = np.clip(rgb * (1 - rust * np.array([.12, .22, .34])), 0, 1)
relief = soften(height, 1)
dy, dx = np.gradient(relief * 3.6)
n = np.stack([-dx, -dy, np.ones_like(dx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
glow = np.stack([lit * c for c in (1, .86, .58)], -1)
def image(name, a, colour=True, size=None, quality=90):
    im = bpy.data.images.new(name, W, H, alpha=False)
    im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    im.pixels.foreach_set(np.concatenate([a, np.ones((H, W, 1))], -1).astype(np.float32).ravel())
    if size: im.scale(*size)
    path = os.path.join(MAPS, name + '.jpg'); im.filepath_raw = path; im.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = quality; im.save(quality=quality)
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'; return im
maps = dict(colour=image('patrol-colour', rgb), normal=image('patrol-normal', n * .5 + .5, False), glow=image('patrol-glow', glow))

# ── materials (little metal in them: the game has nothing for it to reflect) ──
def material(name, colour, metal=.15, rough=.7, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    return m, b
HULL, b = material('Hull', (1, 1, 1))
tree = HULL.node_tree
def tex(im): x = tree.nodes.new('ShaderNodeTexImage'); x.image = im; return x
tree.links.new(tex(maps['colour']).outputs['Color'], b.inputs['Base Color'])
tree.links.new(tex(maps['glow']).outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
bump = tree.nodes.new('ShaderNodeNormalMap'); tree.links.new(tex(maps['normal']).outputs['Color'], bump.inputs['Color']); tree.links.new(bump.outputs['Normal'], b.inputs['Normal'])
PALE, MID, DARK = material('Pale', (.4, .4, .385))[0], material('Mid', (.2, .2, .2))[0], material('Dark', (.035, .035, .038))[0]
GLASS = material('Glass', (.012, .016, .03), .1, .25)[0]
LIGHT = material('Light', (.3, .3, .28), 0, .6, (.5, .52, .44))[0]
ENGINE = material('EngineGlow', (.6, .78, .95), 0, .6, (.6, .85, 1))[0]

# the hull itself, one side then the other
NT, NV = 150, 44
ts = np.unique(np.concatenate([np.linspace(0, 1, NT) ** 1.15, [.012, .05]])); vs = np.linspace(0, 1, NV)
for side in (1, -1):
    V = [skin(t, v, 0, side) for t in ts for v in vs]; U = [(t, v) for t in ts for v in vs]; n_ = len(vs)
    F = [(i*n_+j, i*n_+j+1, (i+1)*n_+j+1, (i+1)*n_+j) for i in range(len(ts)-1) for j in range(n_-1)]
    mesh('hull', V, [f if side == 1 else f[::-1] for f in F], HULL, U)
# closed at the stern's lip
lip = [skin(1, v, 0, 1) for v in vs] + [skin(1, v, 0, -1) for v in vs[::-1]]
mesh('lip', lip, [tuple(range(len(lip)))], MID, smooth=False)

def slab(t0, t1, v0, v1, out, mat, taper=.012, steps=18, both=True, uv=True):
    """a raised plate following the hull: v0, v1 may be functions of t; bevelled all round"""
    f0, f1 = (v0 if callable(v0) else lambda t: v0), (v1 if callable(v1) else lambda t: v1)
    for side in ((1, -1) if both else (1,)):
        V, U = [], []; m = 12
        for i in range(steps + 3):
            a = np.clip((i - 1) / steps, 0, 1); rim_t = i in (0, steps + 2)
            for j in range(m + 3):
                c = np.clip((j - 1) / m, 0, 1); rim = rim_t or j in (0, m + 2)
                t = t0 + (t1 - t0) * a; g0, g1 = f0(t), f1(t); v = g0 + (g1 - g0) * c
                if not rim_t: t = np.clip(t, t0 + taper * .5, t1 - taper * .5)
                if not (j in (0, m + 2)): v = np.clip(v, g0 + taper * .7, g1 - taper * .7 if g1 < .999 else 1)
                V.append(skin(t, v, -.01 if rim else out, side)); U.append((t, v))
        k = m + 3; F = [(i*k+j, i*k+j+1, (i+1)*k+j+1, (i+1)*k+j) for i in range(steps+2) for j in range(k-1)]
        o = mesh('slab', V, [f if side == 1 else f[::-1] for f in F], mat, U if uv else None)
        o.data.shade_smooth()

def solid(kind, mat, where, size, turn=None, smooth=True, **k):
    bm = bmesh.new()
    if kind == 'cyl': bmesh.ops.create_cone(bm, cap_ends=True, segments=k.get('n', 20), radius1=k.get('r1', 1), radius2=k.get('r2', 1), depth=1)
    elif kind == 'ball': bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1)
    else:
        bmesh.ops.create_cube(bm, size=1)
        if k.get('pinch'):
            for v in bm.verts:
                if v.co.z > 0: v.co.x *= k['pinch'][0]; v.co.y = v.co.y * k['pinch'][1] + k['pinch'][2]
    M = Matrix.Translation(where) @ (turn or Matrix()).to_4x4() @ Matrix.Diagonal((*size, 1)); bm.transform(M)
    if M.determinant() < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new(kind); bm.to_mesh(me); bm.free()
    if k.get('bevel'):
        pass
    o = bpy.data.objects.new(kind, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    l = me.uv_layers.new(name='UVMap')
    for x in l.data: x.uv = (.5, .02)
    for p in me.polygons: p.use_smooth = smooth and len(p.vertices) == 4 and kind != 'box' or kind == 'ball'
    parts.append(o); return o
def facing(forward, up):
    f = Vector(forward).normalized(); u = Vector(up); u = (u - f * u.dot(f)).normalized(); r = f.cross(u)
    return Matrix((r, f, u)).transposed()      # x starboard, y forward, z up, as columns
def rod(a, b, r, mat, r2=None, n=12):
    a, b = Vector(a), Vector(b); d = b - a
    return solid('cyl', mat, (a + b) / 2, (1, 1, d.length), d.to_track_quat('Z', 'Y').to_matrix(), r1=r, r2=r if r2 is None else r2, n=n)

# ── plating that stands off it ──
slab(.2, .43, lambda t: .80 + (.06 if t > .4 else 0), 1, .045, HULL)            # the back's armour
slab(.43, .69, .84, 1, .085, HULL)
slab(.69, .8, .80, 1, .05, HULL)
slab(.31, .565, .5, .76, .035, HULL); slab(.575, .78, .48, .77, .05, HULL)     # the flanks'
slab(.2, .3, .5, .7, .03, HULL)
slab(.1, .165, .5, .8, .022, HULL)
slab(.12, .86, .435, .452, .05, MID, .004, 60, uv=False)                          # a rail round the widest line
slab(.3, .56, .03, .3, .035, HULL); slab(.58, .8, .03, .3, .05, HULL)           # the belly's
# the bridge: a dark band of glass across the brow, under a hood
slab(.172, .188, .78, 1, .012, GLASS, .002, 6, uv=False)
slab(.188, .2, .76, 1, .05, MID, .004, 6, uv=False)
# lit hatches in its sides (the shuttle bay), framed
slab(.355, .398, .525, .605, .05, MID, .004, 8, uv=False); slab(.361, .392, .537, .593, .056, LIGHT, .002, 8, uv=False)

for a, b, c, d in ((.361, .392, .537, .5445), (.361, .392, .551, .5535), (.361, .392, .583, .593)): slab(a, b, c, d, .07, DARK, .0006, 4, uv=False)

# ── four turbolasers in teardrop housings, two to a side ──
def turret(t, v, side, s=1.0, back=False):
    up = normal_at(t, v, side); ahead = (skin(t - .01, v, 0, side) - skin(t + .01, v, 0, side)).normalized() * (-1 if back else 1)
    R = facing(ahead, up); at = lambda x, y, z: skin(t, v, 0, side) + R @ Vector((x, y, z)) * s
    solid('ball', MID, at(0, -.26, .02), (.15*s, .46*s, .14*s), R)                 # the fairing behind
    solid('cyl', PALE, at(0, 0, .04), (.17*s, .17*s, .1*s), R, n=24)
    solid('ball', PALE, at(0, .02, .09), (.145*s, .2*s, .12*s), R)
    for x in (-.055, .055):
        rod(at(x, .12, .11), at(x, .34, .125), .026*s, MID); rod(at(x, .3, .123), at(x, .62, .145), .014*s, DARK); rod(at(x, .57, .142), at(x, .63, .146), .02*s, DARK)
for side in (1, -1):
    turret(.395, .79, side); turret(.665, .44, side, 1.05)
# the warhead launcher, low in the bow
for side in (1, -1): rod(skin(.16, .1, -.05, side), skin(.085, .12, .06, side), .035, DARK)

# ── the chin pod, its ports lit ──
# (let into the keel under the bow: [t, half its width at the keel, at its foot, its foot's height])
POD = [(.032, .1, .13, -.44), (.05, .13, .17, -.5), (.13, .17, .21, -.62), (.185, .17, .19, -.66)]
V = [Vector((side * w, (.5 - t) * LENGTH, z)) for t, w0, w1, foot in POD for side, w, z in ((1, w0, low(t) * LENGTH + .06), (1, w1, foot + .07), (1, w1 - .06, foot), (-1, w1 - .06, foot), (-1, w1, foot + .07), (-1, w0, low(t) * LENGTH + .06))]
mesh('pod', V, [(i*6+j, i*6+j+1, i*6+j+7, i*6+j+6) for i in range(3) for j in range(5)] + [(5, 4, 3, 2, 1, 0), (18, 19, 20, 21, 22, 23)], MID, smooth=False)
for i in range(9):
    t = .046 + i * .0135; w, z = np.interp(t, [q[0] for q in POD], [q[2] for q in POD]), np.interp(t, [q[0] for q in POD], [q[3] for q in POD])
    for side in (1, -1): solid('box', LIGHT, Vector((side * (w + .002), (.5 - t) * LENGTH, z + .1)), (.012, .05, .025))
solid('box', DARK, Vector((0, (.5 - .032) * LENGTH, -.35)), (.16, .05, .07))

# ── sensors: the vaned mast to port, the dish on its arm to starboard, one below ──
root = skin(.765, .88, 0, -1); tip = root + Vector((-.16, .28, .95))
solid('box', DARK, (root + tip) / 2, (.1, .34, (tip - root).length), facing(Vector((0, 1, -.28)), tip - root), pinch=(.5, .25, .02))
hub = tip + Vector((0, 0, .1)); rod(hub - Vector((0, .07, 0)), hub + Vector((0, .07, 0)), .09, MID, n=6)
for s in (1, -1):
    for lift, r in ((0, .46), ):
        V = [hub + Vector((s * x, y, z)) for y in (-.02, .02) for x, z in ((.09, 0), (.3, .38), (.52, 0), (.3, -.38))]
        F = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]
        o = mesh('vane', V, F, PALE, smooth=False)
        rod(hub + Vector((s*.09, 0, 0)), hub + Vector((s*.52, 0, 0)), .016, MID, n=6); rod(hub + Vector((s*.3, 0, -.36)), hub + Vector((s*.3, 0, .36)), .013, MID, n=6)
root = skin(.745, .88, 0, 1); dish = root + Vector((.42, -.06, .46))
rod(root - Vector((.05, 0, .05)), dish, .07, DARK, .04)
prof = [(.05, 0), (.2, .025), (.36, .085), (.5, .17), (.5, .195), (.36, .115), (.2, .055), (0, .035)]; n_ = 24
V = [dish + Vector((r * math.cos(a), r * math.sin(a), z)) for r, z in prof for a in np.linspace(0, 2*math.pi, n_, endpoint=False)]
mesh('dish', V, [(i*n_+j, i*n_+(j+1) % n_, (i+1)*n_+(j+1) % n_, (i+1)*n_+j) for i in range(len(prof)-1) for j in range(n_)], PALE)
for i in range(8):
    a = i * math.pi / 4; rod(dish + Vector((0, 0, .05)), dish + Vector((.49*math.cos(a), .49*math.sin(a), .195)), .012, MID, n=6)
rod(dish, dish + Vector((0, 0, .26)), .02, DARK, .01); solid('ball', DARK, dish + Vector((0, 0, .27)), (.035,) * 3)
root = Vector((0, -.9, low(.59) * LENGTH)); tip = root + Vector((0, -.14, -.42))
solid('box', DARK, (root + tip) / 2, (.1, .24, .46), facing(Vector((0, 1, -.3)), Vector((0, .14, .42))), pinch=(1.2, 1.5, .02))
for s in (1, -1): solid('box', MID, tip + Vector((s * .26, .02, -.02)), (.48, .14, .07), Matrix.Rotation(s * math.radians(-12), 3, 'Y'), pinch=(1, .7, 0))
for p, h in ((skin(.7, 1, 0), .55), (skin(.6, .93, .05, -1), .35), (skin(.55, .95, .05, 1), .42)): rod(p, p + Vector((0, -.05, h)), .016, DARK, .006, 8)

# ── the stern: machinery let into the slope, a blister, and two engines beneath ──
for side in (1, -1):
    slab_t = [(.845, .86), (.868, .883), (.891, .906), (.914, .929)]
for a, b_ in ((.845, .858), (.866, .879), (.887, .9), (.908, .921), (.929, .942)): slab(a, b_, .86, 1, .022, DARK, .003, 4, uv=False)
solid('ball', PALE, skin(.91, .8, 0, 1), (.27, .27, .2), facing(Vector((0, 1, 0)), normal_at(.91, .8, 1)))
solid('box', MID, skin(.91, .8, 0, -1), (.3, .5, .16), facing(skin(.9, .8, 0, -1) - skin(.92, .8, 0, -1), normal_at(.91, .8, -1)))
solid('box', DARK, Vector((0, -4.33, -1.5)), (2.5, .75, .5), pinch=(1.05, 1.25, 0))
EX, EZ, ER = .58, -1.5, .37
for side in (1, -1):
    c = Vector((side * EX, 0, EZ))
    for y0, y1, r0, r1, mat in ((-4.1, -4.75, .41, .41, MID), (-4.72, -4.86, .45, .45, PALE), (-4.84, -4.9, .44, .42, MID)): rod(c + Vector((0, y0, 0)), c + Vector((0, y1, 0)), r0, mat, r1, 28)
    ring = [(.42, -4.88), (ER + .01, -5.08), (ER - .05, -5.08), (ER - .09, -4.93)]
    V = [c + Vector((r * math.cos(a), y, r * math.sin(a))) for r, y in ring for a in np.linspace(0, 2*math.pi, 28, endpoint=False)]
    mesh('bell', V, [(i*28+j, (i+1)*28+j, (i+1)*28+(j+1) % 28, i*28+(j+1) % 28) for i in range(3) for j in range(28)], MID)
    rod(c + Vector((0, -4.88, 0)), c + Vector((0, -4.94, 0)), ER - .085, ENGINE, n=28)
    for i in range(10):
        a = i * math.pi / 5; solid('box', DARK, c + Vector((.43*math.cos(a), -4.55, .43*math.sin(a))), (.06, .34, .06), Matrix.Rotation(-a, 3, 'Y'))

# ── one mesh, shaded where its parts crowd each other, nose to +Z in the file ──
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); ship = bpy.context.object; ship.name = 'PatrolCraft'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
ao = ship.data.color_attributes.new('AO', 'BYTE_COLOR', 'CORNER'); ship.data.color_attributes.active_color = ao
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 48
s.world = s.world or bpy.data.worlds.new('w'); s.world.light_settings.distance = 1.0
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
buf = np.empty(len(ao.data) * 4, np.float32); ao.data.foreach_get('color', buf); buf = buf.reshape(-1, 4)
buf[:, :3] = .42 + .58 * np.clip(buf[:, :3], 0, 1); ao.data.foreach_set('color', buf.ravel())
ship.data.transform(Matrix.Rotation(math.pi, 4, 'Z'))
lo = Vector(map(min, zip(*[v.co for v in ship.data.vertices]))); hi = Vector(map(max, zip(*[v.co for v in ship.data.vertices])))
size, mid = hi - lo, (hi + lo) / 2
print('TRIS', sum(len(p.vertices) - 2 for p in ship.data.polygons), 'SIZE', [round(x, 3) for x in size], 'SHARE', [round(x / size.y, 3) for x in (size.x, size.z, size.y)])
print('ENGINES', dict(u=round(EX / size.x, 4), v=round((EZ - mid.z) / size.z, 4), r=round((ER - .09) / size.x, 4), d=round((hi.y - 4.94) / size.y, 4)))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_image_format='JPEG', export_jpeg_quality=88, export_animations=False)

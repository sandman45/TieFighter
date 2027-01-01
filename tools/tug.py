# The Tug (webGL/models/tug), ours from nothing: the hull is on the corner points
# of the original TIE Fighter's own TUG model, and its fittings are taken by eye
# from X-Wing Alliance's Utility Tug, as pictured from every side in
# sco.emperorshammer.org's fleet manual. The two lit thrusters in its stern are
# ours (theirs shows machinery there, one piece of it round and toothed). Its paint
# is done here. In headless Blender (the maps are written to the folder given):
#   blender -b --python tools/tug.py -- webGL/models/tug/tug.glb <folder for the maps>
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix

OUT, MAPS = sys.argv[sys.argv.index('--') + 1:]
rnd = random.Random(23)
bpy.ops.wm.read_factory_settings(use_empty=True)

# ── the hull's shape (nose at +Y here; the original's units / 100) ──
NOSE_T, NOSE_B, MIDY, TAIL_T, TAIL_B = 2.51, 2.26, 0.0, -1.07, -1.2
lerp = lambda a, b, k: a + (b - a) * k
def roof(y): return lerp(1.38, .67, y / NOSE_T) if y > 0 else lerp(1.38, 1.16, y / TAIL_T)
def half_top(y): return lerp(.79, .35, y / NOSE_T) if y > 0 else lerp(.79, .63, y / TAIL_T)
def half_low(y): return lerp(1.05, .54, y / NOSE_B) if y > 0 else lerp(1.05, .85, y / TAIL_B)
def at(face, a, b, side=1):
    """a place on one of its faces: side (y, z), top and belly (y, x), nose and stern (x, z)"""
    if face == 'side': return Vector((side * lerp(half_low(a), half_top(a), b / roof(a)), a, b))
    if face == 'top': return Vector((side * b, a, roof(a)))
    if face == 'belly': return Vector((side * b, a, 0))
    if face == 'nose': return Vector((side * a, lerp(NOSE_B, NOSE_T, b / .67), b))
    return Vector((side * a, lerp(TAIL_B, TAIL_T, b / 1.16), b))
OUTWARD = dict(side=lambda s: (s, 0, .2), top=lambda s: (0, 0, 1), belly=lambda s: (0, 0, -1), nose=lambda s: (0, 1, -.3), stern=lambda s: (0, -1, .1))
def normal(face, a, b, side=1):
    e = 1e-3; p = at(face, a, b, side)
    n = (at(face, a + e, b, side) - p).cross(at(face, a, b + e, side) - p).normalized()
    return n if n.dot(Vector(OUTWARD[face](side))) > 0 else -n

# ── its paint: each face seen square on, 540 dots to the unit, in one map ──
W, H, D = 4096, 2048, 540
TILES = dict(top=(10, 10), side=(10, 1180), belly=(2058, 10), stern=(2058, 1180), nose=(3080, 1180))
ORIGIN = dict(top=(-1.25, -1.05), side=(-1.25, 0), belly=(-1.25, -1.05), stern=(-.9, 0), nose=(-.6, 0))
EXTENT = dict(top=(3.78, 2.1), side=(3.78, 1.42), belly=(3.78, 2.1), stern=(1.8, 1.2), nose=(1.2, .72))
def spot(face, a, b): return TILES[face][0] + (a - ORIGIN[face][0]) * D, TILES[face][1] + (b - ORIGIN[face][1]) * D
def noise(w, h, seed):
    a = np.random.default_rng(seed).random((h, w)).astype(np.float32)
    ys, xs = np.linspace(0, h - 1, H), np.linspace(0, w - 1, W)
    y0, x0 = np.minimum(ys.astype(int), h - 2), np.minimum(xs.astype(int), w - 2)
    fy, fx = (ys - y0)[:, None].astype(np.float32), (xs - x0)[None].astype(np.float32)
    fy, fx = fy*fy*(3 - 2*fy), fx*fx*(3 - 2*fx)
    return (a[y0][:, x0]*(1-fx) + a[y0][:, x0+1]*fx)*(1-fy) + (a[y0+1][:, x0]*(1-fx) + a[y0+1][:, x0+1]*fx)*fy - .5
def soften(a, n):
    for axis in (0, 1):
        pad = [(n, n) if k == axis else (0, 0) for k in (0, 1)]
        c = np.insert(np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64), 0, 0, axis=axis); k = 2*n + 1
        a = ((c[k:] - c[:-k]) if axis == 0 else (c[:, k:] - c[:, :-k])) / k
    return a.astype(np.float32)
height, dark, tone = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32), np.ones((H, W), np.float32)
yellow, black, rusty = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
def box(m, face, a0, a1, b0, b1, value):
    (x0, y0), (x1, y1) = spot(face, a0, b0), spot(face, a1, b1)
    m[max(0, int(y0)):int(y1), max(0, int(x0)):int(x1)] = value
def seam(face, a0, a1, b0, b1, deep=1.0, ink=.7): box(height, face, a0, a1, b0, b1, -deep); box(dark, face, a0, a1, b0, b1, ink)
PX = 1 / D
def plates(face, a0, a1, b0, b1, level=0):
    da, db = a1 - a0, b1 - b0
    if level: box(tone, face, a0, a1, b0, b1, 1 + rnd.uniform(-.1, .08))
    if max(da, db) > .32 and (level < 2 or rnd.random() > .25):
        k = rnd.uniform(.3, .7)
        if da > db: m = lerp(a0, a1, k); plates(face, a0, m, b0, b1, level + 1); plates(face, m, a1, b0, b1, level + 1)
        else: m = lerp(b0, b1, k); plates(face, a0, a1, b0, m, level + 1); plates(face, a0, a1, m, b1, level + 1)
        return
    seam(face, a0, a1, b0, b0 + 3*PX); seam(face, a0, a0 + 3*PX, b0, b1)
    if min(da, db) > .1:                              # rivets down two of its edges
        for i in range(int(da / .045)):
            for b in (b0 + 9*PX, b1 - 8*PX): box(height, face, a0 + .02 + i*.045, a0 + .02 + i*.045 + 4*PX, b, b + 4*PX, .9)
for face in TILES:
    (a, b), (w, h) = ORIGIN[face], EXTENT[face]; plates(face, a, a + w, b, b + h)
for face in ('top', 'side', 'belly'): seam(face, -4*PX, 4*PX, *((0, 1.42) if face == 'side' else (-1.05, 1.05)), 1.6, .85)
# the nose's warning stripes, scuffed
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
scuff = noise(300, 150, 31) + noise(900, 450, 32) * .7
for face, a0, a1, b0, b1 in (('side', 2.02, 2.56, 0, .9), ('top', 2.14, 2.56, -.6, .6), ('nose', -.6, .6, 0, .72)):
    (x0, y0), (x1, y1) = (int(v) for v in spot(face, a0, b0)), (int(v) for v in spot(face, a1, b1)); s = np.s_[y0:y1, x0:x1]
    band = ((xx[s] - x0 + (yy[s] - y0) * .62) % 118) < 59; worn = scuff[s] < .33
    yellow[s] = band & worn; black[s] = ~band & worn
    if face != 'nose': seam(face, a0 - 4*PX, a0, b0, b1, 1.4, .8)
# rust run down from the vents, soot behind the cab
for i in range(26):
    a = rnd.uniform(.08, .62); z0 = rnd.uniform(.02, .16); box(rusty, 'side', a, a + rnd.uniform(.01, .05), z0, .28, rnd.uniform(.4, 1))
ink = np.clip(dark, 0, 1)
clouds = noise(40, 22, 1) * .5 + noise(130, 70, 2) * .3 + noise(600, 300, 3) * .2
streaks = noise(700, 34, 4) * .6 + noise(1500, 90, 5) * .4                       # (down the sides)
grime = np.clip(soften(ink, 12) * 1.6, 0, .45) + np.clip(clouds + .03, 0, 1) * .9 + np.clip(streaks, 0, 1) * .55
scratches = np.clip(height - soften(height, 2), 0, 1)
shade = tone * (1 - np.clip(grime, 0, 1) * .55) * (1 - ink * .8) + scratches * .22
rgb = np.stack([shade * c for c in (.6, .605, .6)], -1)
paint = lambda rgb, m, c, k=.95: rgb * (1 - m[..., None] * k) + (np.array(c) * (shade / .75)[..., None]) * m[..., None] * k
rgb = paint(rgb, yellow, (.86, .66, .05)); rgb = paint(rgb, black, (.055, .055, .055))
rust = np.clip(soften(rusty, 5) * .9 + np.clip(noise(70, 40, 8) + noise(420, 220, 9) * .7 - .3, 0, 1) * 1.3, 0, 1)[..., None]
rgb = np.clip(rgb * (1 - rust * np.array([.2, .48, .72])), 0, 1)
dy, dx = np.gradient(soften(height, 1) * 2.6)
n = np.stack([-dx, -dy, np.ones_like(dx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
def image(name, a, colour):
    space = 'sRGB' if colour else 'Non-Color'
    im = bpy.data.images.new(name, W, H, alpha=False); im.colorspace_settings.name = space
    im.pixels.foreach_set(np.concatenate([a, np.ones((H, W, 1))], -1).astype(np.float32).ravel())
    im.scale(W // 2, H // 2)
    path = os.path.join(MAPS, name + '.jpg'); im.filepath_raw = path; im.file_format = 'JPEG'; im.save(quality=92)
    im = bpy.data.images.load(path); im.colorspace_settings.name = space; return im

# ── materials (little metal in them: the game has nothing for it to reflect) ──
def material(name, colour, metal=.15, rough=.7, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    return m
HULL = material('Hull', (1, 1, 1)); tree = HULL.node_tree; b = next(x for x in tree.nodes if x.type == 'BSDF_PRINCIPLED')
def tex(im): x = tree.nodes.new('ShaderNodeTexImage'); x.image = im; return x
tree.links.new(tex(image('tug-colour', rgb, True)).outputs['Color'], b.inputs['Base Color'])
bump = tree.nodes.new('ShaderNodeNormalMap'); tree.links.new(tex(image('tug-normal', n * .5 + .5, False)).outputs['Color'], bump.inputs['Color']); tree.links.new(bump.outputs['Normal'], b.inputs['Normal'])
PALE, MID, DARK = material('Pale', (.36, .36, .35)), material('Mid', (.24, .24, .245)), material('Dark', (.05, .05, .055))
GLASS = material('Glass', (.012, .018, .03), .1, .2)
LAMP = material('Lamp', (.9, .9, .85), 0, .6, (.85, .88, .8))
RED = material('Emitter', (.6, .03, .02), 0, .4, (.75, .04, .02))
COPPER, WIRE = material('Copper', (.42, .2, .08)), material('Warning', (.62, .46, .03))
ENGINE = material('EngineGlow', (.6, .78, .95), 0, .6, (.6, .85, 1))

parts = []
def build(name, verts, faces, mat, bevel=0, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, profile=.6, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); parts.append(o); return o
def prism(face, pts, low, high, mat, side=1, bevel=0):
    """a plate (or, for a cutter, a block) standing on a face, its outline given in the face's own measure"""
    base = [at(face, a, b, side) for a, b in pts]; ns = [normal(face, a, b, side) for a, b in pts]; k = len(pts)
    V = [p + m * low for p, m in zip(base, ns)] + [p + m * high for p, m in zip(base, ns)]
    return build('plate', V, [tuple(range(k)), tuple(range(k, 2*k))] + [(i, (i+1) % k, k + (i+1) % k, k + i) for i in range(k)], mat, bevel)
rect = lambda a0, a1, b0, b1: [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
def both(face, pts, low, high, mat, bevel=0): return [prism(face, pts, low, high, mat, s, bevel) for s in (1, -1)]
def rod(a, b, r, mat, r2=None, n=14, cap=True):
    a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y'); r2 = r if r2 is None else r2
    ring = lambda p, r: [p + q @ Vector((r*math.cos(t), r*math.sin(t), 0)) for t in np.linspace(0, 2*math.pi, n, endpoint=False)]
    o = build('rod', ring(a, r) + ring(b, r2), [(i, (i+1) % n, n + (i+1) % n, n + i) for i in range(n)] + ([tuple(range(n)), tuple(range(n, 2*n))] if cap else []), mat)
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o
def pipe(points, r, mat, n=8):
    for a, b in zip(points[:-1], points[1:]): rod(a, b, r, mat, n=n)
    for p in points[1:-1]: ball(p, r * 1.02, mat)
def ball(c, r, mat):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r); bm.transform(Matrix.Translation(c))
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new('ball', me); bpy.context.scene.collection.objects.link(o); parts.append(o); return o
def lathe(centre, axis, prof, mat, n=32):
    """rings of (radius, along the axis), joined"""
    q = Vector(axis).to_track_quat('Z', 'Y'); c = Vector(centre)
    V = [c + q @ Vector((r*math.cos(t), r*math.sin(t), h)) for r, h in prof for t in np.linspace(0, 2*math.pi, n, endpoint=False)]
    o = build('lathe', V, [(i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j) for i in range(len(prof)-1) for j in range(n)], mat)
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); return o
def block(c, size, mat, bevel=.008, turn=None):
    c, (x, y, z) = Vector(c), (s / 2 for s in size); R = turn or Matrix.Identity(3)
    V = [c + R @ Vector((i*x, j*y, k*z)) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    return build('block', V, [(0,1,3,2), (4,6,7,5), (0,4,5,1), (2,3,7,6), (0,2,6,4), (1,5,7,3)], mat, bevel)

# ── the hull, its edges rounded, then hollowed for the windows, the nose and the stern ──
V = [at('belly', NOSE_B, half_low(NOSE_B)), at('top', NOSE_T, .35), at('belly', 0, 1.05), at('top', 0, .79), at('belly', TAIL_B, .85), at('top', TAIL_T, .63)]
V += [Vector((-v.x, v.y, v.z)) for v in V]
hull = build('hull', V, [(0, 2, 3, 1), (2, 4, 5, 3), (6, 8, 9, 7), (8, 10, 11, 9), (1, 3, 9, 7), (3, 5, 11, 9), (0, 2, 8, 6), (2, 4, 10, 8), (0, 1, 7, 6), (4, 5, 11, 10)], HULL, .03)
parts.remove(hull)
SIDE_WIN = [[(.44, 1.13), (.61, 1.08), (.61, .88), (.53, .97)], [(.77, 1.05), (1.2, .93), (1.15, .8), (.8, .83)], [(.78, .71), (1.13, .71), (1.0, .57), (.81, .55)]]
TOP_WIN = [(1.05, .17), (1.0, .4), (.8, .5), (.57, .55), (.55, .3), (.64, .17)]
start = len(parts)
for w in SIDE_WIN: both('side', w, -.05, .1, GLASS)
both('top', TOP_WIN, -.05, .1, GLASS)
prism('nose', [(-.44, .05), (.44, .05), (.29, .6), (-.29, .6)], -.34, .2, DARK)
prism('stern', [(-.73, .08), (.73, .08), (.54, 1.08), (-.54, 1.08)], -.3, .2, DARK)
both('side', rect(-.1, .7, .2, .62), -.06, .1, MID)
ring = [(.12 + .68*math.cos(t), .68*math.sin(t)) for t in np.linspace(0, 2*math.pi, 40, endpoint=False)]
prism('belly', ring, -.1, .1, DARK)
for o in parts[start:]:
    mod = hull.modifiers.new('cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.object = o; mod.material_mode = 'TRANSFER'
bpy.context.view_layer.objects.active = hull
for mod in list(hull.modifiers): bpy.ops.object.modifier_apply(modifier=mod.name)
for o in parts[start:]: bpy.data.objects.remove(o)
del parts[start:]; parts.insert(0, hull)

# ── plating and fittings on it ──
def frame(face, pts, w, h, mat):
    """a raised rim round an outline"""
    c = np.mean(pts, axis=0); k = len(pts); pts = [np.array(p) for p in pts]
    outer = [p + (p - c) / np.linalg.norm(p - c) * w * 1.5 for p in pts]
    for i in range(k): both(face, [tuple(p) for p in (pts[i], outer[i], outer[(i+1) % k], pts[(i+1) % k])], -.01, h, mat, .004)
for w in SIDE_WIN: frame('side', w, .022, .016, PALE)
frame('top', TOP_WIN, .025, .018, PALE)
# the sides: conduit housings aft, the vents let into a well, a fuel point, a step, grab rails
both('side', rect(-.86, .26, .84, .97), -.01, .03, PALE, .01); both('side', rect(-.62, -.42, .26, .84), -.01, .03, PALE, .01); both('side', rect(-1.05, -.62, .63, .73), -.01, .03, PALE, .01)
for a in (-.8, -.55, -.28, 0, .18): both('side', rect(a, a + .035, .825, .985), 0, .042, MID, .004)
for z in (.3, .45, .6, .75): both('side', rect(-.635, -.405, z, z + .03), 0, .042, MID, .004)
for i in range(4):
    z = .25 + i * .085
    for s in (1, -1): prism('side', rect(.16, .6, z, z + .045), -.045, .028, PALE, s, .008)
both('side', rect(-.06, .1, .25, .57), -.06, .01, MID, .01)
for z in (.31, .41, .51):
    for s in (1, -1): p, m = at('side', .02, z, s), normal('side', .02, z, s); lathe(p, m, [(.0, .03), (.03, .03), (.038, .015), (.038, -.01)], COPPER if z < .4 else DARK, 12)
both('side', rect(1.42, 1.95, .36, .47), -.01, .022, HULL, .008); both('side', rect(-1.0, -.72, .15, .5), -.01, .025, HULL, .01)
both('side', rect(-.96, -.76, .2, .23), 0, .035, DARK, .003); both('side', rect(-.96, -.76, .3, .33), 0, .035, DARK, .003)
both('side', rect(.98, 1.3, .1, .4), -.01, .02, HULL, .01)
for s in (1, -1):
    for z in (.16, .25, .34):
        q = [at('side', a, z, s) + normal('side', a, z, s) * h for a, h in ((1.05, 0), (1.05, .06), (1.23, .06), (1.23, 0))]; pipe(q, .009, MID, 6)
    q = [at('side', a, roof(a) - .1, s) + normal('side', a, .5, s) * h for a, h in ((1.35, 0), (1.35, .055), (1.95, .055), (1.95, 0))]; pipe(q, .011, WIRE, 6)
    lathe(at('side', -.2, 1.16, s), normal('side', -.2, 1.16, s), [(0, .035), (.04, .03), (.05, 0)], LAMP, 14)     # running lights
# its back: ladder, pipes, hatches, a beacon, aerials, work lamps over the cab
for x in (-.14, .0): block(at('top', 1.62, x) + Vector((0, 0, .03)), (.014, .56, .014), MID, 0, Matrix.Rotation(-math.atan(.71/2.51), 3, 'X'))
for i in range(9): y = 1.37 + i * .0625; rod(at('top', y, -.14) + Vector((0, 0, .03)), at('top', y, 0) + Vector((0, 0, .03)), .007, MID, n=6)
for x in (.09, .15): pipe([at('top', y, x) + Vector((0, 0, .025)) for y in (1.33, 1.88)] + [at('top', 1.93, x + .05)], .022, COPPER if x < .1 else PALE)
prism('top', rect(1.28, 1.98, -.26, .24), -.01, .012, HULL, 1, .008)
prism('top', rect(1.08, 1.2, -.2, .2), -.01, .05, MID, 1, .012)
prism('top', rect(-.95, -.14, .1, .58), -.01, .03, HULL, 1, .012)
for a0, a1, b0, b1 in ((-.42, -.2, .16, .52), (-.66, -.48, .16, .38), (-.89, -.72, .16, .52)): prism('top', rect(a0, a1, b0, b1), .02, .045, HULL, 1, .008)
for i in range(5): prism('top', rect(-.64 + i*.032, -.625 + i*.032, .41, .53), .02, .05, DARK, 1)
prism('top', rect(-.95, -.14, -.58, -.12), -.01, .02, HULL, 1, .012)
c = at('top', -.5, -.34); m = normal('top', -.5, -.34)
lathe(c, m, [(.17, 0), (.17, .05), (.15, .065), (.12, .065), (.115, .045), (0, .045)], PALE); lathe(c, m, [(.05, .04), (.05, .08), (0, .09)], MID, 16)
for i in range(8): t = i * math.pi / 4; rod(c + m*.055 + Vector((.05*math.cos(t), .05*math.sin(t), 0)), c + m*.055 + Vector((.12*math.cos(t), .12*math.sin(t), 0)), .01, MID, n=6)
for s in (1, -1):
    p = at('top', .24, .46, s); block(p + Vector((0, 0, .05)), (.2, .12, .09), MID, .012)
    for dx in (-.045, .045): lathe(p + Vector((dx, .055, .055)), (0, 1, -.15), [(0, .014), (.03, .014), (.038, 0), (.038, -.02)], LAMP, 14)
pipe([at('top', -.02, -.5) , at('top', -.02, -.5) + Vector((0, -.05, .62))], .012, DARK); pipe([at('top', -.1, -.5), at('top', -.1, -.5) + Vector((0, -.03, .38))], .009, DARK)
lathe(at('top', -.06, 0), (0, 0, 1), [(.09, 0), (.08, .05), (.055, .05)], MID, 20); lathe(at('top', -.06, 0), (0, 0, 1), [(.05, .045), (.05, .11), (.03, .135), (0, .14)], RED, 16)
# the nose, hollow: bars, a big lamp, a small one, pipes
at_n = lambda x, z, d: at('nose', x, z) + normal('nose', 0, .3) * d
for x in (-.33, -.25, -.17, .05, .13, .25, .33):
    rod(at_n(x, .05, -.2), at_n(x * .72, .6, -.2), .022, MID, n=8)
block(at_n(0, .46, -.08), (.27, .14, .17), MID, .02); block(at_n(0, .46, .0), (.22, .03, .115), LAMP, .012, Matrix.Rotation(-math.atan(.25/.67), 3, 'X'))
lathe(at_n(.17, .17, -.14), normal('nose', 0, .3), [(.075, 0), (.075, .12), (.06, .13), (.055, .11)], PALE, 20); lathe(at_n(.17, .17, -.04), normal('nose', 0, .3), [(0, .012), (.055, .005)], LAMP, 20)
for i, z in enumerate((.1, .15, .2, .25)): rod(at_n(-.1, z, -.16), at_n(.03, z, -.16), .012, COPPER if i == 2 else PALE, n=8)
pipe([at_n(-.3, .08, -.1), at_n(-.3, .22, -.1), at_n(-.2, .3, -.14), at_n(-.19, .55, -.2)], .016, COPPER)
# the stern, hollow: ribs, a shelf of switchgear, and a thruster each side in a toothed collar
at_s = lambda x, z, d: at('stern', x, z) + normal('stern', 0, .5) * d
for x in np.linspace(-.6, .6, 9): rod(at_s(x, .08, -.22), at_s(x * .78, 1.08, -.22), .03, PALE if abs(x) < .62 else MID, n=8)
block(at_s(0, .7, -.12), (1.2, .2, .09), PALE, .012); block(at_s(0, .89, -.17), (1.04, .12, .05), MID, .01)
block(at_s(.0, .58, -.06), (.34, .1, .2), MID, .015); block(at_s(.33, .57, -.06), (.12, .1, .18), RED, .01); block(at_s(-.34, .58, -.06), (.2, .1, .16), COPPER, .012)
pipe([at_s(-.1, .56, 0), at_s(0, .64, .02), at_s(.1, .56, 0)], .014, PALE); pipe([at_s(0, .64, .02), at_s(0, .7, .0)], .014, PALE)
pipe([at_s(0, .1, -.1), at_s(0, .5, -.1)], .035, COPPER); pipe([at_s(.09, .1, -.12), at_s(.09, .5, -.12)], .02, DARK)
TX, TZ, TR = .38, .32, .2
for s in (1, -1):
    c = Vector((s * TX, TAIL_B + .17, TZ))
    lathe(c, (0, -1, 0), [(.24, -.1), (.24, .1), (.22, .13), (.2, .13), (.2, .24), (.185, .25), (.165, .24), (.14, .1)], MID)
    lathe(c, (0, -1, 0), [(.15, .115), (0, .115)], ENGINE)
    for i in range(14): t = i * math.pi / 7; block(c + Vector((.245*math.cos(t), -.06, .245*math.sin(t))), (.05, .1, .05), PALE, .006, Matrix.Rotation(-t, 3, 'Y'))
# the belly: the tow drive's great wheel, its clamps, panels fore and aft
c = Vector((0, .12, 0))
lathe(c, (0, 0, -1), [(.68, -.09), (.68, .02), (.655, .035), (.58, .035), (.565, .015), (.5, .015), (.49, -.06)], MID, 48)
lathe(c, (0, 0, -1), [(.33, -.08), (.33, .03), (.3, .045), (.22, .045), (.2, .02), (0, .02)], PALE, 36)
for i in range(16): t = (i + .5) * math.pi / 8; block(c + Vector((.415*math.cos(t), .415*math.sin(t), -.0)), (.17, .05, .05), PALE, .006, Matrix.Rotation(t, 3, 'Z'))
for i in range(24): t = i * math.pi / 12; block(c + Vector((.617*math.cos(t), .617*math.sin(t), -.04)), (.05, .03, .02), DARK, 0, Matrix.Rotation(t, 3, 'Z'))
for s in (1, -1):
    for y in (-.5, .7): block((s * .62, y, -.03), (.24, .2, .09), MID, .015); rod((s * .62, y, -.06), (s * .62, y, -.1), .06, PALE, n=16)
for a0, a1, b0, b1, mat in ((1.0, 1.5, -.5, -.02, HULL), (1.55, 2.1, -.42, .36, HULL), (1.0, 1.2, .08, .55, COPPER), (1.25, 1.5, .08, .5, HULL), (-1.1, -.68, -.7, .7, HULL)): prism('belly', rect(a0, a1, b0, b1), -.01, .025, mat, 1, .01)
for i in range(6): prism('belly', rect(1.03, 1.17, .12 + i*.07, .155 + i*.07), .02, .04, DARK, 1)
for i in range(12): prism('belly', rect(-1.05, -.95, -.64 + i*.11, -.6 + i*.11), .02, .035, DARK, 1)

# ── the tow rig beneath: a post, a crossbar, and an emitter plate at the end of each arm ──
rod((0, 0, -.02), (0, 0, -.1), .11, MID, .085, 20); rod((0, 0, -.08), (0, 0, -.76), .05, DARK, n=16); rod((0, 0, -.3), (0, 0, -.44), .068, PALE, n=16)
pipe([(.0, -.07, -.05), (.0, -.075, -.6), (0, -.05, -.68)], .014, COPPER); pipe([(0, .3, -.03), (0, .05, -.42)], .024, MID)
rod((-.42, 0, -.7), (.42, 0, -.7), .042, DARK, n=16)
for s in (1, -1):
    rod((s*.38, -.07, -.7), (s*.38, .52, -.7), .032, DARK, n=14); rod((s*.38, .1, -.7), (s*.38, .3, -.7), .046, PALE, n=14); ball((s*.38, 0, -.7), .062, MID)
    pipe([(s*.1, 0, -.64), (s*.3, .03, -.62), (s*.36, .25, -.63), (s*.37, .5, -.64)], .01, RED if s > 0 else COPPER, 6)
    c = Vector((s*.38, .57, -.7)); hexa = lambda r, y: [c + Vector((r*math.sin(t), y, r*math.cos(t))) for t in np.linspace(0, 2*math.pi, 6, endpoint=False)]
    loft = [(.2, -.07), (.335, -.03), (.35, 0), (.35, .03), (.335, .045), (.29, .045), (.275, .025)]
    V = [p for r, y in loft for p in hexa(r, y)]
    build('emitter', V, [(i*6+j, i*6+(j+1) % 6, (i+1)*6+(j+1) % 6, (i+1)*6+j) for i in range(len(loft)-1) for j in range(6)] + [tuple(range(6)), tuple(range(len(V)-6, len(V)))], PALE)
    lathe(c, (0, 1, 0), [(.13, .02), (.13, .065), (.115, .075), (.1, .07), (.095, .05)], MID, 24); lathe(c, (0, 1, 0), [(.1, .045), (.06, .07), (0, .078)], RED, 24)
    for i in range(6):
        t = i * math.pi / 3; d = Vector((math.sin(t), 0, math.cos(t))); rod(c + d*.13 + Vector((0, .04, 0)), c + d*.3 + Vector((0, .035, 0)), .016, MID, n=8)
        t += math.pi / 6; d = Vector((math.sin(t), 0, math.cos(t))); block(c + d*.2 + Vector((0, .03, 0)), (.07, .02, .09), DARK, .004, Matrix.Rotation(t, 3, 'Y'))

# ── one mesh: the paint laid on by which way each face looks, shaded where parts crowd, nose to +Z in the file ──
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    o.data.uv_layers[0].name = 'UVMap'; o.select_set(True)
bpy.context.view_layer.objects.active = hull; bpy.ops.object.join(); ship = bpy.context.object; ship.name = 'Tug'; me = ship.data
uv = me.uv_layers[0]
for p in me.polygons:
    m = p.normal; a = [abs(m.x), abs(m.y) * 1.15, abs(m.z)]; k = a.index(max(a))
    face = ('side' if k == 0 else ('nose' if m.y > 0 else 'stern') if k == 1 else ('top' if m.z > 0 else 'belly'))
    for li in p.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        x, y = spot(face, *((v.y, v.z) if face == 'side' else (v.x, v.z) if k == 1 else (v.y, v.x)))
        uv.data[li].uv = (x / W, y / H)
me.set_sharp_from_angle(angle=math.radians(32))
ao = me.color_attributes.new('AO', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ao
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 48
s.world = s.world or bpy.data.worlds.new('w'); s.world.light_settings.distance = .5
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
buf = np.empty(len(ao.data) * 4, np.float32); ao.data.foreach_get('color', buf); buf = buf.reshape(-1, 4)
buf[:, :3] = .45 + .55 * np.clip(buf[:, :3], 0, 1); ao.data.foreach_set('color', buf.ravel())
me.transform(Matrix.Rotation(math.pi, 4, 'Z'))
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); lo, hi = co.min(0), co.max(0); size, mid = hi - lo, (hi + lo) / 2
print('TRIS', sum(len(p.vertices) - 2 for p in me.polygons), 'SIZE', size.round(3).tolist(), 'SHARE', [round(float(x / size[1]), 3) for x in (size[0], size[2], size[1])])
print('ENGINES', dict(u=round(TX / size[0], 4), v=round(float((TZ - mid[2]) / size[2]), 4), r=round(.16 / size[0], 4), d=round(float((hi[1] + TAIL_B + .17 - .115) / size[1]), 4)))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_image_format='JPEG', export_jpeg_quality=90, export_animations=False)

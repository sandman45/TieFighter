"""The academy's people, in headless Blender: an Imperial officer, a cadet and a TIE
pilot, each with a skeleton, standing at attention and saluting; and lighter ones for
the ranks behind (`crowd`). Bodies are MakeHuman's (the MPFB
add-on, whose body, and the skins, hair, eyes and brows of its "system assets" pack, are
CC0); the uniforms are ours, cut from the body's own shell.

  blender -b --python tools/imperial-people.py -- OUT_DIR ASSETS WHO [PICTURES_DIR]

Or tools/build-people.sh, which runs several at once; docs/people.md is the guide.
WHO is one of PEOPLE below. ASSETS is the pack unzipped. Metres, feet at 0, facing -Y in Blender (so +Z in the game).
"""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, ASSETS, WHO = ARGS[:3]
PICTURES = ARGS[3] if len(ARGS) > 3 else None
BODY, TIGHTS = (0, 13380), (15328, 18002)
SOLE = 0.022

PEOPLE = {
    'officer': {
        'macro': dict(gender=1.0, age=0.76, muscle=0.58, weight=0.47, proportions=0.62, height=0.56),
        'details': {'head-rectangular': 0.5, 'chin-width-incr': 0.35, 'chin-prominent-incr': 0.35, 'l-cheek-bones-incr': 0.55, 'r-cheek-bones-incr': 0.55,
                    'l-cheek-volume-decr': 0.7, 'r-cheek-volume-decr': 0.7, 'nose-hump-incr': 0.4, 'nose-scale-vert-incr': 0.2, 'head-age-incr': 0.7,
                    'nose-scale-horiz-incr': 0.25, 'eyebrows-left-down': 0.45, 'eyebrows-right-down': 0.45, 'mouth-compression': 0.3},
        'skin': 'middleage_caucasian_male', 'eyes': 'blue', 'brows': 'eyebrow001', 'hair': 'short04',
        'cloth': (0.033, 0.038, 0.027), 'trousers': (0.033, 0.038, 0.027), 'trim': (0.012, 0.014, 0.010), 'skirt': 0.245, 'flare': 1.0,
    },
    'cadet': {
        'macro': dict(gender=1.0, age=0.48, muscle=0.55, weight=0.44, proportions=0.62, height=0.53),
        'details': {'head-oval': 0.4, 'chin-width-incr': 0.15, 'l-cheek-volume-decr': 0.2, 'r-cheek-volume-decr': 0.2},
        'skin': 'young_caucasian_male', 'eyes': 'grey', 'brows': 'eyebrow001', 'hair': 'short02',
        'cloth': (0.29, 0.29, 0.28), 'trousers': (0.115, 0.12, 0.128), 'trim': (0.055, 0.058, 0.064), 'skirt': 0.12, 'flare': 0.25,
    },
}
PEOPLE['pilot'] = dict(PEOPLE['cadet'], cloth=(0.017, 0.018, 0.021), trousers=(0.017, 0.018, 0.021), trim=(0.045, 0.047, 0.052), skirt=0, flare=0.75, folds=1.9, keep=0.6)
# for the ranks: other faces, `crowd` the share of the triangles kept
PEOPLE['cadet-a'] = dict(PEOPLE['cadet'], crowd=0.17, skin='young_caucasian_male2', eyes='brown', hair='short04',
                         macro=dict(PEOPLE['cadet']['macro'], height=0.56, weight=0.5), details={'head-square': 0.5, 'chin-width-incr': 0.4, 'nose-scale-horiz-incr': 0.4})
PEOPLE['cadet-b'] = dict(PEOPLE['cadet'], crowd=0.17, skin='young_caucasian_male', eyes='blue', hair='short02',
                         macro=dict(PEOPLE['cadet']['macro'], height=0.58), details={'head-rectangular': 0.5, 'chin-prominent-incr': 0.3, 'nose-scale-vert-incr': 0.3})
PEOPLE['cadet-c'] = dict(PEOPLE['cadet'], crowd=0.17, skin='young_caucasian_male2', eyes='grey', hair='short01',
                         macro=dict(PEOPLE['cadet']['macro'], height=0.54), details={'head-oval': 0.5, 'l-cheek-volume-decr': 0.5, 'r-cheek-volume-decr': 0.5, 'nose-hump-incr': 0.3})
# and two more officers, to stand by
PEOPLE['officer-a'] = dict(PEOPLE['officer'], crowd=0.25, skin='young_caucasian_male2', eyes='brown', hair='short04',
                           macro=dict(PEOPLE['officer']['macro'], age=0.6, height=0.58, weight=0.5), details={'head-square': 0.5, 'chin-width-incr': 0.4, 'nose-scale-horiz-incr': 0.3, 'head-age-incr': 0.3})
PEOPLE['officer-b'] = dict(PEOPLE['officer'], crowd=0.25, skin='middleage_caucasian_male', eyes='grey', hair='short01',
                           macro=dict(PEOPLE['officer']['macro'], age=0.68, height=0.54, weight=0.56), details={'head-oval': 0.6, 'chin-prominent-incr': 0.2, 'nose-scale-vert-incr': 0.3, 'head-age-incr': 0.4})
PEOPLE['pilot-a'] = dict(PEOPLE['pilot'], crowd=0.16)
# who registers the pilots (the pilot screen's), in the black of the Navy's own guards
PEOPLE['officer-c'] = dict(PEOPLE['officer'], crowd=0.5, skin='middleage_caucasian_male', eyes='brown', hair='short04', cloth=(0.011, 0.012, 0.014), trousers=(0.011, 0.012, 0.014), trim=(0.035, 0.036, 0.04),
                           macro=dict(PEOPLE['officer']['macro'], age=0.72, height=0.57, weight=0.6, muscle=0.66),
                           details={'head-square': 0.7, 'chin-width-incr': 0.6, 'nose-scale-horiz-incr': 0.5, 'eyebrows-left-down': 0.5, 'eyebrows-right-down': 0.5, 'head-age-incr': 0.5})
# a stormtrooper: armour over a black suit; he stands with his rifle across him
PEOPLE['trooper'] = dict(PEOPLE['pilot'], flare=0.15, folds=0.7, keep=0.26, macro=dict(PEOPLE['cadet']['macro'], height=0.56, muscle=0.6))
LOOK, KIND = PEOPLE[WHO], WHO.split('-')[0]
MASKED = KIND in ('pilot', 'trooper')           # nothing of the face to be seen

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
scene = bpy.context.scene

# ── the body, and its weights ────────────────────────────────────────────────
def target_file(name):
    import glob
    import bl_ext.blender_org.mpfb as mpfb
    found = glob.glob(os.path.join(os.path.dirname(mpfb.__file__), 'data', 'targets', '**', name + '.target.gz'), recursive=True)
    return next((f for f in found if 'caucasian' in f), found[0])


macro = dict(LOOK['macro'], cupsize=0.5, firmness=0.5, race=LOOK.get('race', dict(asian=0.0, caucasian=1.0, african=0.0)))
human = HumanService.create_human(macro_detail_dict=macro)
for name, weight in LOOK['details'].items():
    TargetService.load_target(human, target_file(name), weight=weight, name=name)
TargetService.bake_targets(human)
rig = HumanService.add_builtin_rig(human, 'game_engine')
rig.name = rig.data.name = 'rig'
# the officer speaks: a jaw, hinged by the ears
if KIND == 'officer':
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones, skull = rig.data.edit_bones, rig.data.edit_bones['head']
    jaw = bones.new('jaw')
    jaw.head = skull.head + Vector((0, -0.006, 0.045))
    jaw.tail = jaw.head + Vector((0, -0.08, -0.05))
    jaw.parent = skull
    bpy.ops.object.mode_set(mode='OBJECT')
# and everyone whose eyes are seen blinks: their upper lids, hinged through the eyes' middles
if KIND == 'trooper':
    # his rifle has a bone of its own, in his right hand
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    gun = bones.new('gun')
    gun.head = bones['hand_r'].head.lerp(bones['hand_r'].tail, 0.85) + Vector((0, -0.035, 0))
    gun.tail = gun.head + Vector((0, -0.2, 0))
    gun.parent = bones['hand_r']
    bpy.ops.object.mode_set(mode='OBJECT')
LIDS = 0.62             # how far they turn to shut, radians (backdropModels.js's too)
EYES = np.array([v.co for v in human.data.vertices[14598:14742]]).mean(0)
if not MASKED:
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    lids = rig.data.edit_bones.new('lids')
    lids.head = (0, EYES[1], EYES[2])
    lids.tail = (0, EYES[1] - 0.03, EYES[2])
    lids.parent = rig.data.edit_bones['head']
    bpy.ops.object.mode_set(mode='OBJECT')
BONES = [b.name for b in rig.data.bones]
CO = np.array([v.co for v in human.data.vertices])
FACES = [tuple(p.vertices) for p in human.data.polygons]
groups = {g.index: BONES.index(g.name) for g in human.vertex_groups if g.name in BONES}
WEIGHTS = np.zeros((len(CO), len(BONES)))
for v in human.data.vertices:
    for g in v.groups:
        if g.group in groups:
            WEIGHTS[v.index, groups[g.group]] = g.weight
WEIGHTS /= np.maximum(WEIGHTS.sum(1, keepdims=True), 1e-9)
step = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
if KIND == 'officer':
    import gzip
    moved = lambda name: [int(l.split()[0]) for l in gzip.open(target_file(name), 'rt') if l.strip() and l[0] != '#']
    upper, lower = ([i for i in moved(f'mouth-{lip}lip-height-incr') if i < BODY[1]] for lip in ('upper', 'lower'))
    mouth = (CO[[i for i in upper if abs(CO[i, 0]) < 0.01], 2].min() + CO[[i for i in lower if abs(CO[i, 0]) < 0.01], 2].max()) / 2
    wide = np.abs(CO[lower, 0]).max() * 0.8
    x, y, z = CO[:BODY[1]].T
    blend = 0.0012 + 0.03 * step(wide * 0.8, wide * 1.8, np.abs(x))
    chin = mouth - 0.055
    share = step(mouth + blend, mouth - blend, z) * step(chin - 0.045, chin - 0.005, z) * step(rig.data.bones['jaw'].head_local[1] + 0.01, rig.data.bones['jaw'].head_local[1] - 0.035, y)
    share[lower] = np.maximum(share[lower], 0.97 * (np.abs(x[lower]) < wide * 0.7))
    share[upper] = np.minimum(share[upper], step(wide * 0.75, wide * 1.1, np.abs(x[upper])) * 0.4)
    WEIGHTS[:BODY[1]] *= (1 - share)[:, None]
    WEIGHTS[:BODY[1], BONES.index('jaw')] = share
    print('MOUTH', round(mouth, 3), 'half', round(wide, 3), len(upper), len(lower))
if not MASKED:
    # how far round the eye each point of a lid goes in MakeHuman's shut eye is its share of the bone
    import gzip
    most = 0
    for side in ('left', 'right'):
        for line in gzip.open(target_file(f'eye-{side}-closure'), 'rt'):
            if not line.strip() or line[0] == '#':
                continue
            i, dx, dy, dz = line.split()
            i = int(i)
            if i >= BODY[1]:
                continue
            before = CO[i, 1:] - EYES[1:]
            after = before + np.array([-float(dz), float(dy)]) * 0.1
            turned = math.atan2(before[1], -before[0]) - math.atan2(after[1], -after[0])
            most = max(most, turned)
            share = float(np.clip(turned * 1.12 / LIDS, 0, 1))
            if share > 0.01:
                WEIGHTS[i] *= 1 - share
                WEIGHTS[i, BONES.index('lids')] = share
    print('LIDS', round(most, 3), 'eyes at', [round(float(n), 4) for n in EYES])
W = lambda *names: WEIGHTS[:, [BONES.index(n) for n in names]].sum(1)
head_of = lambda bone: np.array(rig.data.bones[bone].head_local)


def material(name, colour, rough=0.85, metal=0.0, picture=None, alpha=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*colour, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if picture:
        size = (1024 if name in ('skin', 'hair') else 512) // (2 if 'crowd' in LOOK else 1)
        image = m.node_tree.nodes.new('ShaderNodeTexImage')
        image.image = bpy.data.images.load(picture) if isinstance(picture, str) else picture
        if image.image.size[0] > size:
            image.image.scale(size, size)
            if not alpha:
                image.image.file_format = 'JPEG'
            image.image.pack()
        m.node_tree.links.new(image.outputs['Color'], shader.inputs['Base Color'])
        if alpha:
            # hair is cut out, not see-through, so that its layers need no sorting
            clip = m.node_tree.nodes.new('ShaderNodeMath')
            clip.operation = 'GREATER_THAN'
            clip.inputs[1].default_value = 0.4
            through = image.outputs['Alpha']
            if name == 'hair':
                m.node_tree.links.new(through, clip.inputs[0])
                through = clip.outputs[0]
            m.node_tree.links.new(through, shader.inputs['Alpha'])
    return m


CLOTH = material('cloth', LOOK['cloth'], 0.9)
TROUSERS = material('trousers', LOOK['trousers'], 0.92)
TRIM = material('trim', LOOK['trim'], 0.8)
LEATHER = material('leather', (0.012, 0.012, 0.014), 0.3)
GLOVE = material('glove', (0.014, 0.014, 0.016), 0.55)
STEEL = material('steel', (0.62, 0.64, 0.68), 0.28, 0.6)
RED = material('red', (0.55, 0.03, 0.015), 0.35)
BLUE = material('blue', (0.02, 0.07, 0.5), 0.35)
BLACK = material('black', (0.006, 0.006, 0.007), 0.5)

# weights for what is made new: those of the nearest of the shell
near = KDTree(TIGHTS[1] - TIGHTS[0])
for i in range(*TIGHTS):
    near.insert(CO[i], i)
near.balance()


def weights_at(points):
    out = np.zeros((len(points), len(BONES)))
    for i, p in enumerate(points):
        for _, index, distance in near.find_n(p, 4):
            out[i] += WEIGHTS[index] / (distance + 0.004)
    return out / out.sum(1, keepdims=True)


def rigid(points, **shares):
    out = np.zeros((len(points), len(BONES)))
    for bone, share in shares.items():
        out[:, BONES.index(bone)] = share
    return out


MADE = []


def piece(name, points, faces, weights, mat, smooth=1, flat=False, uvs=None, which=None):
    """a mesh on the skeleton; `smooth`: how often subdivided"""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, p)) for p in points], [], [tuple(map(int, f)) for f in faces])
    for m in mat if isinstance(mat, list) else [mat]:
        mesh.materials.append(m)
    if which is not None:
        mesh.polygons.foreach_set('material_index', which)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for b, bone in enumerate(BONES):
        used = np.nonzero(weights[:, b] > 0.01)[0]
        if len(used):
            group = obj.vertex_groups.new(name=bone)
            for i in used:
                group.add([int(i)], float(weights[i, b]), 'REPLACE')
    if uvs is not None:
        layer = mesh.uv_layers.new(name='UVMap')
        for i, uv in enumerate(uvs):
            layer.data[i].uv = uv
    bpy.context.view_layer.objects.active = obj
    fix = bmesh.new()
    fix.from_mesh(mesh)
    if uvs is None:
        bmesh.ops.recalc_face_normals(fix, faces=fix.faces)
    fix.to_mesh(mesh)
    fix.free()
    if smooth:
        mod = obj.modifiers.new('sub', 'SUBSURF')
        mod.levels = smooth
        bpy.ops.object.modifier_apply(modifier='sub')
    for p in obj.data.polygons:
        p.use_smooth = not flat
    MADE.append(obj)
    return obj


def cut(span, keep):
    """the faces of the body or its shell whose every corner `keep`s: (old index of each point, faces)"""
    ok = np.zeros(len(CO), bool)
    ok[span[0]:span[1]] = keep[span[0]:span[1]]
    faces = [f for f in FACES if all(ok[i] for i in f)]
    used = sorted({i for f in faces for i in f})
    new = {old: i for i, old in enumerate(used)}
    return np.array(used), [tuple(new[i] for i in f) for f in faces]


def neighbours(count, faces):
    links = [set() for _ in range(count)]
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            links[a].add(b)
            links[b].add(a)
    return links


def boundary(faces):
    """its open edges, as loops in order"""
    count = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            count[(a, b)] = count.get((a, b), 0) + 1
    follow = {a: b for (a, b) in count if (b, a) not in count}
    loops = []
    while follow:
        start, at = next(iter(follow)), None
        loop = [start]
        at = follow.pop(start)
        while at != start and at in follow:
            loop.append(at)
            at = follow.pop(at)
        loops.append(loop)
    return loops


def relax(points, faces, times, amount=None, hold=()):
    """smoothed without shrinking (Taubin); `amount` of each point, 0 to 1"""
    links = [list(s) for s in neighbours(len(points), faces)]
    points = points.copy()
    amount = np.ones(len(points)) if amount is None else amount.copy()
    amount[list(hold)] = 0
    for _ in range(times):
        for by in (0.55, -0.57):
            mean = np.array([points[l].mean(0) if l else points[i] for i, l in enumerate(links)])
            points += (mean - points) * by * amount[:, None]
    return points


def normals(points, faces):
    out = np.zeros_like(points)
    for f in faces:
        a, b, c = points[f[0]], points[f[1]], points[f[2]]
        n = np.cross(b - a, c - a)
        out[list(f)] += n
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


HIPS, KNEE = head_of('thigh_l')[2], head_of('calf_l')[2]
CROTCH = HIPS - 0.02
NECK = head_of('neck_01')
WRIST = W('hand_l', 'hand_r', *[b for b in BONES if b[:-5] in ('index', 'middle', 'ring', 'pinky', 'thumb')])
ARM = W('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r') + WRIST

# ── tunic ────────────────────────────────────────────────────────────────────
FOOT = HIPS + 0.045 if MASKED else CROTCH        # (the pilot's suit goes on below, its join under the belt)
used, faces = cut(TIGHTS, ((CO[:, 2] > FOOT) | (ARM > 0.5)) & ~((CO[:, 2] > NECK[2] - 0.012) & (np.hypot(CO[:, 0], CO[:, 1] - NECK[1]) < 0.082)))
top = [l for l in boundary(faces)]
p = CO[used]
arm = ARM[used]
p = relax(p, faces, 22, 1 - 0.6 * step(0.1, 0.5, arm))
n = normals(p, faces)
# looser at the waist, the small of the back and down the sleeves
waist = np.exp(-((p[:, 2] - (HIPS + 0.13)) / 0.1) ** 2) * (1 - step(0.2, 0.6, arm))
loose = 0.011 + 0.006 * waist - 0.006 * step(0.15, 0.6, arm) + 0.007 * step(0.6, 1.0, W('lowerarm_l', 'lowerarm_r')[used])
p = p + n * loose[:, None]
# its neck drawn in to the collar
used_neck, neck_faces = cut(BODY, CO[:, 2] > NECK[2] - 0.12)
neck = BVHTree.FromPolygons([tuple(CO[i]) for i in used_neck], neck_faces)
throat = NECK[2] - 0.002
LEVEL = lambda a: throat + 0.008 - 0.010 * math.cos(a)
opening = max(boundary(faces), key=lambda l: p[l][:, 2].mean())
inner, skin_in = [], []
for i in opening:
    a = math.atan2(p[i][0], -(p[i][1] - NECK[1]))
    way = Vector((math.sin(a), -math.cos(a), 0))
    hit = neck.ray_cast(Vector((0, NECK[1] + 0.004, LEVEL(a))), way)
    inner.append([way.x * (hit[3] + 0.003), NECK[1] + 0.004 + way.y * (hit[3] + 0.003), max(p[i][2], throat - 0.014 - 0.022 * math.cos(a)) + 0.004])
m, first = len(opening), len(p)
p = np.concatenate([p, inner])
used = np.concatenate([used, used[opening]])
faces = faces + [(opening[(k + 1) % m], opening[k], first + k, first + (k + 1) % m) for k in range(m)]
loops = sorted(boundary(faces), key=lambda l: p[l][:, 2].mean())
hem = loops[0] if len(loops[0]) > 20 and abs(p[loops[0]][:, 0].mean()) < 0.03 else max(loops, key=lambda l: len(l) if p[l][:, 2].max() < HIPS + 0.1 else 0)
# the skirt, hung from its edge
points, skin = list(p), [WEIGHTS[i] for i in used]
faces = list(faces)
ring, rows = hem, {'officer': 7, 'cadet': 4}.get(KIND, 0)
plain = len(faces)
mid = p[hem].mean(0)
near_legs = np.where((CO[:BODY[1], 2] < HIPS + 0.15) & (CO[:BODY[1], 2] > HIPS - 0.4) & (W('thigh_l', 'thigh_r', 'pelvis', 'spine_01')[:BODY[1]] > 0.8))[0]
thighs = CO[near_legs]
for row in range(1, rows + 1):
    share, new = row / rows, []
    for k, i in enumerate(hem):
        at = p[i].copy()
        out = (at - mid) * [1, 1, 0]
        angle = math.atan2(out[0], -out[1])
        out /= np.linalg.norm(out)
        flare = (0.042 + 0.006 * LOOK['flare']) * share ** 0.8 * (1 + 0.28 * math.cos(angle * 7) * share) + 0.012 * min(1, 2 * share) * math.sin(angle) ** 2
        at += out * flare
        at[2] = (at[2] * (1 - share) + (HIPS - 0.02) * share) - LOOK['skirt'] * share
        new.append(len(points))
        points.append(at)
        # it goes with whatever of the legs is under it, or they would come through
        side = 1 / (1 + math.exp(-at[0] * 30))
        under = int(np.argmin(((thighs - at) ** 2).sum(1)))
        legs = float(W('thigh_l', 'thigh_r')[near_legs[under]]) * 0.98
        skin.append(rigid([0], pelvis=1 - legs, thigh_l=legs * side, thigh_r=legs * (1 - side))[0])
    for k in range(len(hem)):
        j = (k + 1) % len(hem)
        faces.append((ring[j], ring[k], new[k], new[j]))
    ring = new
# turned under
inner = []
for i in ring:
    at = points[i].copy()
    at[:2] += (mid[:2] - at[:2]) * 0.05
    at[2] += 0.004
    inner.append(len(points))
    points.append(at)
    skin.append(skin[i])
faces += [(ring[(k + 1) % len(ring)], ring[k], inner[k], inner[(k + 1) % len(ring)]) for k in range(len(ring))]
# (the cadet's hem is edged in grey)
edge = plain + (rows - 1) * len(hem) if KIND == 'cadet' else len(faces)
tunic = piece('tunic', np.array(points), faces, np.array(skin), [CLOTH, TRIM], 2, which=[int(i >= edge) for i in range(len(faces))])


def folds(obj):
    """how the cloth hangs: gathers at the elbows, over the belt, under the arms, and down the skirt"""
    from mathutils import noise
    shape, deep = obj.data, LOOK.get('folds', 1)
    at = np.array([v.co for v in shape.vertices])
    way = np.array([v.normal for v in shape.vertices])
    elbows = np.maximum(*[np.exp(-(np.linalg.norm(at - head_of(f'lowerarm_{s}'), axis=1) / 0.075) ** 2) for s in 'lr'])
    belt = np.exp(-((at[:, 2] - (HIPS + 0.145)) / 0.045) ** 2) * (np.abs(at[:, 0]) < 0.24)
    pits = np.maximum(*[np.exp(-(np.linalg.norm(at - head_of(f'upperarm_{s}') - np.array([0, 0, -0.10]), axis=1) / 0.085) ** 2) for s in 'lr'])
    for i, v in enumerate(shape.vertices):
        x, y, z = at[i]
        a = noise.noise((x * 9, y * 9, z * 26 + abs(x) * 20))
        b = noise.noise((x * 24 + 5, y * 24, z * 7))
        c = noise.noise((x * 5, y * 5, z * 5 + 9))
        v.co += Vector(way[i]) * float(elbows[i] * a * 0.022 * deep + belt[i] * b * 0.017 + pits[i] * a * 0.018 * deep + c * 0.005 * deep)
    shape.update()


folds(tunic)
surface = BVHTree.FromObject(tunic, bpy.context.evaluated_depsgraph_get())
front = lambda x, z: surface.ray_cast(Vector((x, -1.5, z)), Vector((0, 1, 0)))


def band(name, low, high, off, mat, thick=0.004, sides=72, tree=None, centre=None, weights=None, smooth=1, level=None):
    """a strap round the body from `low` to `high` (each a height, or one for an angle; 0 is the front)"""
    tree = tree or surface
    low, high = [h if callable(h) else (lambda a, h=h: h) for h in (low, high)]
    points, faces = [], []
    for k in range(sides):
        a = k / sides * 2 * math.pi
        way = Vector((math.sin(a), -math.cos(a), 0))
        for z, out in ((low(a), off), (low(a), off + thick), (high(a), off + thick), (high(a), off)):
            c = Vector((*(centre if centre is not None else (0, mid[1])), z))
            # (`level`: as wide all the way down as it is there)
            hit = tree.ray_cast(Vector((c.x, c.y, max(z, level(a)))) if level else c, way)
            r = hit[3] if hit[0] else 0.1
            points.append(np.array(c + way * (r + out)))
        m = (k + 1) % sides
        faces += [(k * 4 + i, m * 4 + i, m * 4 + (i + 1) % 4, k * 4 + (i + 1) % 4) for i in range(4)]
    points = np.array(points)
    return piece(name, points, faces, weights_at(points) if weights is None else rigid(points, **weights), mat, smooth)


def ribbon(name, path, width, mat, lift=0.0022, cast=front):
    """piping along a path of (x, z) on the chest, seen from the front"""
    points, faces = [], []
    hits = [cast(x, z) for x, z in path]
    hits = [(h[0], h[1]) for h in hits if h[0]]
    for i, (at, n) in enumerate(hits):
        on = (hits[min(i + 1, len(hits) - 1)][0] - hits[max(i - 1, 0)][0]).normalized()
        n = n if cast is not front or n.dot(Vector((0, -1, 0))) > 0 else -n
        across = on.cross(n).normalized() * width / 2
        for side, out in ((-1, -0.001), (-0.8, lift), (0.8, lift), (1, -0.001)):
            points.append(np.array(at + across * side + n * out))
        if i:
            faces += [((i - 1) * 4 + k, (i - 1) * 4 + k + 1, i * 4 + k + 1, i * 4 + k) for k in range(3)]
    points = np.array(points)
    return piece(name, points, faces, weights_at(points), mat, 1)


def box(name, centre, turn, size, mat, weights, bevel=0.0012):
    made = bmesh.new()
    bmesh.ops.create_cube(made, size=1)
    bmesh.ops.scale(made, vec=size, verts=made.verts)
    bmesh.ops.bevel(made, geom=made.edges[:], offset=bevel, segments=2, affect='EDGES')
    bmesh.ops.transform(made, matrix=Matrix.Translation(centre) @ turn.to_4x4(), verts=made.verts)
    return turned(name, made, mat, weights)


def turned(name, made, mat, weights):
    points = np.array([v.co for v in made.verts])
    made.verts.index_update()
    faces = [tuple(v.index for v in f.verts) for f in made.faces]
    made.free()
    return piece(name, points, faces, rigid(points, **weights), mat, 0, flat=name.startswith('tile'))


def facing(normal):
    """axes for something lying on a surface: x across it, y up it, z off it"""
    z = Vector(normal)
    z = z if z.y < 0 else -z
    x = Vector((0, 0, 1)).cross(z).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def rod(name, a, b, radius, mat, weights, sides=14):
    a, b = Vector(a), Vector(b)
    made = bmesh.new()
    bmesh.ops.create_cone(made, cap_ends=True, segments=sides, radius1=radius, radius2=radius, depth=(b - a).length)
    bmesh.ops.transform(made, matrix=Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4(), verts=made.verts)
    return turned(name, made, mat, weights)


def disc(name, centre, normal, radius, thick, mat, weights):
    n = Vector(normal).normalized()
    return rod(name, Vector(centre) - n * thick / 2, Vector(centre) + n * thick / 2, radius, mat, weights, 28)


CHEST = dict(spine_03=1.0)
SHOULDERS = head_of('upperarm_l')[2]

# the collar, standing round the neck
LOW, HIGH = (lambda a: throat - 0.026 - 0.030 * math.cos(a)), (lambda a: throat + 0.036 - 0.024 * math.cos(a))
band('collar', LOW, HIGH, 0.0085, CLOTH, 0.005, tree=neck, centre=(0, NECK[1] + 0.004), weights=dict(spine_03=0.6, neck_01=0.4), level=LEVEL)

WAIST = HIPS + 0.085
if KIND == 'officer':
    band('belt', WAIST - 0.024, WAIST + 0.024, -0.003, LEATHER, 0.0085, sides=72)
    hit = front(0, WAIST)
    turn = facing(hit[1])
    box('buckle', hit[0] + turn.col[2] * 0.008, turn, (0.062, 0.050, 0.006), STEEL, dict(pelvis=0.5, spine_01=0.5))
    disc('buckle-face', hit[0] + turn.col[2] * 0.0115, turn.col[2], 0.016, 0.003, BLACK, dict(pelvis=0.5, spine_01=0.5))
    # the flap the tunic closes under, down the wearer's right side
    ribbon('flap', [(-0.026 - 0.046 * step(0, 0.35, s), throat - 0.045 - s * (throat - 0.045 - WAIST - 0.02)) for s in np.linspace(0, 1, 40)], 0.0045, TRIM, 0.0024)
    # rank: two rows of tiles on the left breast
    x, z = 0.088, SHOULDERS - 0.075
    hit = front(x, z)
    turn = facing(hit[1])
    place = lambda a, b, c: hit[0] + turn @ Vector((a, b, c))
    box('rank', place(0, 0, 0.003), turn, (0.078, 0.042, 0.005), STEEL, CHEST)
    for i in range(4):
        for row, mat in ((0.0096, RED), (-0.0096, BLUE)):
            box(f'tile{i}', place(-0.0285 + i * 0.019, row, 0.0062), turn, (0.0145, 0.0155, 0.003), mat, CHEST, 0.0006)
    # a code cylinder at each shoulder
    for side in (-1, 1):
        for k in (0, 1) if side > 0 else (0,):
            hit = front(side * (0.142 + k * 0.014), SHOULDERS - 0.035)
            n = facing(hit[1]).col[2]
            rod('code', hit[0] + n * 0.004 + Vector((0, 0, 0.022)), hit[0] + n * 0.004 - Vector((0, 0, 0.024)), 0.0042, STEEL, CHEST)
elif KIND == 'cadet':
    hem_z = HIPS - 0.02 - LOOK['skirt']
    band('collar-edge', lambda a: HIGH(a) - 0.008, lambda a: HIGH(a) + 0.0012, 0.0080, TRIM, 0.0066, tree=neck, centre=(0, NECK[1] + 0.004), weights=dict(spine_03=0.6, neck_01=0.4), smooth=0, level=LEVEL)
    ribbon('placket', [(0.0, throat - 0.045 - s * (throat - 0.045 - hem_z - 0.045)) for s in np.linspace(0, 1, 50)], 0.007, TRIM)
    for side in (-1, 1):
        # a yoke from the placket up to each shoulder
        ribbon('yoke', [(side * (0.004 + s * 0.168), SHOULDERS - 0.085 + 0.05 * s ** 1.4) for s in np.linspace(0, 1, 26)], 0.007, TRIM)
    x, z = 0.085, SHOULDERS - 0.10
    # where the ceremony pins their wings (ceremonyShots.js#BREAST): above the rank
    hit = front(0.085, SHOULDERS - 0.062)
    print('BREAST', [round(c, 4) for c in hit[0] + Vector((0, 0, SOLE))], 'facing', [round(c, 3) for c in facing(hit[1]).col[2]])
    hit = front(x, z)
    turn = facing(hit[1])
    place = lambda a, b, c: hit[0] + turn @ Vector((a, b, c))
    box('rank', place(0, 0, 0.002), turn, (0.074, 0.018, 0.004), BLACK, CHEST)
    for i in range(4):
        box(f'tile{i}', place(-0.027 + i * 0.018, 0, 0.0045), turn, (0.016, 0.0145, 0.003), STEEL, CHEST, 0.0006)


def patch(name, tree, eye, way, up, polygons, mat, weights=None, lift=0.0012):
    """flat shapes laid on a surface: `polygons` in (across, up) from where `way` from `eye` strikes it"""
    way = Vector(way).normalized()
    across = way.cross(Vector(up)).normalized()
    up = across.cross(way)
    points, faces = [], []
    for shape in polygons:
        at = []
        for u, v in shape:
            hit = tree.ray_cast(Vector(eye) + across * u + up * v, way)
            if not hit[0]:
                break
            at.append(np.array(hit[0] - way * lift))
        if len(at) == len(shape):
            faces.append(tuple(range(len(points), len(points) + len(at))))
            points += at
    points = np.array(points)
    made = piece(name, points, faces, weights_at(points) if weights is None else rigid(points, **weights), mat, 0)
    if made.data.polygons[0].normal.dot(way) > 0:
        made.data.flip_normals()
    return made


def cog(r):
    """the Empire's wheel, `r` across from its middle: a ring, and the light between six spokes"""
    def arc(a, b, near, far, n):
        t = np.linspace(a, b, n + 1)
        return [[(math.sin(q) * k * r, math.cos(q) * k * r) for q, k in ((t[i], near), (t[i], far), (t[i + 1], far), (t[i + 1], near))] for i in range(n)]
    made = arc(0, 2 * math.pi, 0.88, 1.0, 36)
    for i in range(6):
        a, b = i * math.pi / 3 + 0.13, (i + 1) * math.pi / 3 - 0.13
        made += arc(a, b, 0.52, 0.76, 5) + arc(a + 0.14, b - 0.14, 0.40, 0.52, 3)
    return made + arc(0, 2 * math.pi, 0.0, 0.2, 10)


if KIND == 'pilot':
    SHELL = material('shell', (0.020, 0.021, 0.024), 0.22)
    LENS = material('lens', (0.004, 0.004, 0.005), 0.08)
    PALE = material('pale', (0.55, 0.57, 0.60), 0.5)
    band('belt', WAIST - 0.026, WAIST + 0.026, 0.004, LEATHER, 0.0120, sides=72)
    hit = front(0, WAIST)
    turn = facing(hit[1])
    box('buckle', hit[0] + turn.col[2] * 0.019, turn, (0.092, 0.052, 0.008), STEEL, dict(pelvis=0.5, spine_01=0.5), 0.003)
    disc('buckle-face', hit[0] + turn.col[2] * 0.0235, turn.col[2], 0.011, 0.003, TRIM, dict(pelvis=0.5, spine_01=0.5))
    for side in (-1, 1):
        hit = front(side * 0.088, WAIST)
        box('pouch', hit[0] + facing(hit[1]).col[2] * 0.021, facing(hit[1]), (0.044, 0.046, 0.016), LEATHER, dict(pelvis=0.5, spine_01=0.5), 0.003)
    # the breastplate under the box
    points, faces = [], []
    ACROSS, UP = 27, 21
    BOX_Z = SHOULDERS - 0.175
    for j in range(UP):
        v = j / (UP - 1) * 2 - 1
        for i in range(ACROSS):
            u = i / (ACROSS - 1) * 2 - 1
            half = 0.150 - 0.028 * max(0, v) ** 2 - 0.022 * max(0, -v) ** 2
            x, z = u * half, BOX_Z + 0.005 + v * 0.145 - 0.030 * max(0, v) * (1 - abs(u)) ** 1.0
            hit = front(x, z)
            n = facing(hit[1]).col[2] if hit[0] else Vector((0, -1, 0))
            rim = 1 - max(abs(u), abs(v)) ** 10
            points.append(np.array((hit[0] if hit[0] else Vector((x, mid[1], z))) + n * (0.0 + 0.016 * rim)))
            if i and j:
                q = j * ACROSS + i
                faces.append((q - ACROSS - 1, q - ACROSS, q, q - 1))
    points = np.array(points)
    piece('breastplate', points, faces, rigid(points, **CHEST), SHELL, 1)
    for side in (-1, 1):
        # over the shoulder and down the back
        hub = lambda x: Vector((side * (0.100 + x * 0.008), mid[1] + 0.01, SHOULDERS - 0.09))
        ribbon('strap', [(q, 0) for q in np.linspace(-0.15, math.pi * 0.97, 46)], 0.034, LEATHER, 0.007,
               cast=lambda q, _: surface.ray_cast(hub(math.sin(max(0, q))), Vector((0, -math.cos(q), math.sin(q)))))
    # the box of his life support
    hit = front(0, BOX_Z)
    Y = hit[0].y - 0.046
    flat = Matrix.Rotation(math.pi / 2, 3, 'X')             # x across, y up, z out of it
    on = lambda x, z, out=0.0: Vector((x, Y - 0.030 - out, BOX_Z + z))
    box('pack', Vector((0, Y, BOX_Z)), flat, (0.205, 0.098, 0.060), SHELL, CHEST, 0.009)
    box('pack-top', Vector((0, Y + 0.004, BOX_Z + 0.053)), flat, (0.120, 0.012, 0.036), SHELL, CHEST, 0.004)
    rod('pack-drum', Vector((-0.098, Y - 0.012, BOX_Z - 0.052)), Vector((0.098, Y - 0.012, BOX_Z - 0.052)), 0.017, SHELL, CHEST, 20)
    for x in (0.030, 0.050):
        disc('knob', on(x, -0.052, 0.001), (0, -1, 0), 0.0065, 0.006, STEEL, CHEST)
    box('tile-frame', on(-0.052, 0.006, 0.0005), flat, (0.058, 0.058, 0.003), PALE, CHEST, 0.0008)
    DIM = material('dim', (0.16, 0.18, 0.21), 0.4)
    for i, (x, z, mat) in enumerate(((-1, 1, DIM), (1, 1, PALE), (-1, -1, BLACK), (1, -1, BLUE))):
        box(f'tile{i}', on(-0.052 + x * 0.0132, 0.006 + z * 0.0132, 0.002), flat, (0.0245, 0.0245, 0.003), mat, CHEST, 0.0006)
    box('tile-blue', on(0.000, -0.008, 0.001), flat, (0.026, 0.026, 0.004), BLUE, CHEST, 0.0008)
    for i, x in enumerate((0.036, 0.054, 0.072)):
        box('tile-lever', on(x, -0.002, 0.002), flat @ Matrix.Rotation((-0.25, 0.25, -0.25)[i], 3, 'X'), (0.0145, 0.042, 0.005), PALE if i == 1 else DIM, CHEST, 0.001)
    disc('light', on(0.050, 0.036, 0.001), (0, -1, 0), 0.0075, 0.006, PALE, CHEST)
    disc('light-red', on(0.072, 0.036, 0.001), (0, -1, 0), 0.0075, 0.006, RED, CHEST)
    # the Empire's wheel on each shoulder
    for side, s in (('l', 1), ('r', -1)):
        a, b = head_of(f'upperarm_{side}'), head_of(f'lowerarm_{side}')
        along = Vector(b - a).normalized()
        out = Vector((s, 0, 0)) - along * (along.x * s)
        out = (out.normalized() + Vector((0, -0.25, 0))).normalized()
        at = Vector(a + (b - a) * 0.36)
        patch('tile-cog', surface, at + out * 0.2, -out, -along, cog(0.026), PALE, lift=0.0016)
    # gauntlets
    close = np.minimum(*[np.linalg.norm(CO - head_of(f'hand_{s}'), axis=1) for s in 'lr'])
    used, faces = cut(TIGHTS, (close < 0.125) & (ARM > 0.5))
    p = relax(CO[used], faces, 10)
    p += normals(p, faces) * (0.0165 + 0.006 * step(0.03, 0.12, close[used]))[:, None]
    piece('gauntlets', p, faces, WEIGHTS[used], LEATHER, 1)

# ── trousers ─────────────────────────────────────────────────────────────────
BOOT = KNEE - 0.075
used, faces = cut(TIGHTS, (CO[:, 2] < HIPS + (0.115 if MASKED else 0.07)) & (CO[:, 2] > BOOT - 0.07) & (ARM < 0.5))
p = relax(CO[used], faces, 14)
n = normals(p, faces)
thigh = step(KNEE - 0.02, KNEE + 0.16, p[:, 2]) * (1 - step(HIPS - 0.1, HIPS, p[:, 2]))
outward = np.maximum(0, n[:, 0] * np.sign(p[:, 0]))
p += n * (0.008 + 0.006 * thigh + 0.030 * LOOK['flare'] * thigh * outward)[:, None]
knee = np.exp(-((p[:, 2] - KNEE) / 0.06) ** 2) + 0.6 * np.exp(-((p[:, 2] - BOOT - 0.03) / 0.03) ** 2)
# close to the leg where it goes into the boot
p -= n * (0.007 * (1 - step(BOOT - 0.01, BOOT + 0.05, p[:, 2])))[:, None]
p += n * (knee * 0.003 * np.sin(p[:, 2] * 260 + p[:, 0] * 40))[:, None]
trousers = piece('trousers', p, faces, WEIGHTS[used], TROUSERS, 2 if MASKED else 1)
if KIND == 'pilot':
    from mathutils import noise
    for v in trousers.data.vertices:
        # loose, bunched at the knee and over the boot
        x, y, z = v.co
        bunch = math.exp(-((z - KNEE) / 0.07) ** 2) + 1.3 * math.exp(-((z - BOOT - 0.035) / 0.03) ** 2) + 0.5 * math.exp(-((z - CROTCH) / 0.08) ** 2)
        v.co += v.normal * (bunch * 0.013 * noise.noise((x * 12, y * 12, z * 30)) + 0.006 * noise.noise((x * 7, y * 7, z * 6)) + 0.006 * min(1, max(0, (z - BOOT) / 0.05)) * (z < CROTCH))
    trousers.data.update()

# ── boots ────────────────────────────────────────────────────────────────────
used, faces = cut(TIGHTS, CO[:, 2] < BOOT)
p = relax(CO[used], faces, 30)
n = normals(p, faces)
shaft = step(0.12, 0.3, p[:, 2])
p += n * (0.007 + 0.016 * shaft)[:, None]
p[:, 2] = np.maximum(p[:, 2], 0.001)
creases = np.exp(-((p[:, 2] - 0.115) / 0.035) ** 2)
p += n * (creases * 0.003 * np.sin(p[:, 2] * 300))[:, None]
skin = WEIGHTS[used]
for loop in boundary(faces):
    if p[loop][:, 2].mean() > 0.2:
        c = p[loop].mean(0)
        p[loop, 2] = BOOT + 0.012 - (p[loop][:, 1] - c[1]) * 0.25        # higher in front
        lip = p[loop].copy()
        lip[:, :2] += (c[:2] - lip[:, :2]) * 0.16
        deep = lip - [0, 0, 0.03]
        first = len(p)
        p = np.concatenate([p, lip, deep])
        skin = np.concatenate([skin, skin[loop], skin[loop]])
        m = len(loop)
        for k in range(m):
            j = (k + 1) % m
            faces += [(loop[j], loop[k], first + k, first + j), (first + j, first + k, first + m + k, first + m + j)]
piece('boots', p, faces, skin, material('boot', (0.72, 0.73, 0.74), 0.3) if KIND == 'trooper' else LEATHER, 1)
for side in 'lr':
    foot = p[(p[:, 2] < 0.05) & (np.sign(p[:, 0]) == (1 if side == 'l' else -1))]
    c = foot.mean(0)
    # the sole: the foot's outline, a heel under its back third
    outline = []
    for k in range(40):
        a = k / 40 * 2 * math.pi
        way = np.array([math.cos(a), math.sin(a)])
        outline.append(c[:2] + way * ((foot[:, :2] - c[:2]) @ way).max() * 1.0)
    # (the widest reach each way bulges the corners: drawn in to the hull itself)
    from mathutils.geometry import convex_hull_2d
    hull = np.array([foot[i, :2] for i in convex_hull_2d([Vector(q) for q in foot[:, :2]])])
    def slab(name, ring, low, high, bone):
        m = len(ring)
        pts = np.array([(*q, z) for z in (low, high) for q in ring]) + [0, 0, 0]
        fs = [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)] + [tuple(range(m))[::-1], tuple(range(m, 2 * m))]
        piece(name, pts, fs, rigid(pts, **bone) if bone else weights_at(pts), BLACK, 0)
    hull = c[:2] + (hull - c[:2]) * 1.03
    slab('sole', hull, -0.010, 0.006, None)
    back = hull[:, 1].max()
    heel = np.array([[q[0], max(q[1], back - 0.075)] for q in hull])
    slab('heel', heel, -SOLE, -0.006, {f'foot_{side}': 1.0})

# ── gloves ───────────────────────────────────────────────────────────────────
used, faces = cut(BODY, WRIST > 0.35)
p = CO[used] + normals(CO[used], faces) * 0.0016
piece('gloves', p, faces, WEIGHTS[used], GLOVE, 0)
# ── head ─────────────────────────────────────────────────────────────────────
if not MASKED:
    skins = os.path.join(ASSETS, 'skins', LOOK['skin'])
    SKIN = material('skin', (0.8, 0.6, 0.5), 0.6, picture=next(os.path.join(skins, f) for f in sorted(os.listdir(skins)) if 'diffuse' in f and f.endswith('.png')))
    keep = (CO[:, 2] > NECK[2] - 0.035) & ((CO[:, 1] < NECK[1] - 0.045) & (CO[:, 2] > NECK[2] - 0.02) | (CO[:, 2] > NECK[2] + 0.02) | (np.hypot(CO[:, 0], CO[:, 1] - NECK[1]) < 0.074))
    used, faces = cut(BODY, keep & (ARM < 0.2))
    back_to = list(used)
    uv = human.data.uv_layers.active.data
    corner = {tuple(pl.vertices): [tuple(uv[l].uv) for l in pl.loop_indices] for pl in human.data.polygons if all(keep[i] for i in pl.vertices)}
    uvs = [q for f in faces for q in corner[tuple(back_to[i] for i in f)]]
    piece('head', CO[used], faces, WEIGHTS[used], SKIN, 0, uvs=uvs)


    def worn(kind, name, mat_name, rough, alpha=True, smooth=0, drop=None):
        """one of the pack's own, fitted to this head"""
        folder = os.path.join(ASSETS, kind, name)
        made = HumanService.add_mhclo_asset(os.path.join(folder, name + '.mhclo'), human, asset_type=kind.capitalize(), subdiv_levels=0, material_type='GAMEENGINE')
        for m in list(made.modifiers):
            made.modifiers.remove(m)
        made.parent = None
        made.data.materials.clear()
        pictures = [f for f in sorted(os.listdir(folder)) if f.endswith('.png') and 'normal' not in f and 'bump' not in f]
        return made, pictures, folder


    def dress(made, mat, bone='head', drop=None):
        made.data.materials.append(mat)
        made.vertex_groups.clear()
        if drop:
            edit = bmesh.new()
            edit.from_mesh(made.data)
            bmesh.ops.delete(edit, geom=[v for v in edit.verts if drop(v.co)], context='VERTS')
            edit.to_mesh(made.data)
            edit.free()
        made.vertex_groups.new(name=bone).add(range(len(made.data.vertices)), 1.0, 'REPLACE')
        for pl in made.data.polygons:
            pl.use_smooth = True
            pl.material_index = 0
        MADE.append(made)


    eyes, _, _ = worn('eyes', 'low-poly', 'eyes', 0.1)
    irises = os.path.join(ASSETS, 'eyes', 'materials')
    found = [os.path.join(r, f) for r, _, fs in os.walk(os.path.join(ASSETS, 'eyes')) for f in fs if f.endswith('.png')]
    iris = next((f for f in found if os.path.basename(f).startswith(LOOK['eyes'] + '_eye')), found[0])
    dress(eyes, material('eyes', (1, 1, 1), 0.12, picture=iris))

    BROW = head_of('head')[2] + 0.075
    if KIND == 'officer':
        BROW = float(CO[14598:14742, 2].mean()) + 0.031
    for kind, name, mat in (('eyebrows', LOOK['brows'], 'brows'), ('eyelashes', 'eyelashes02', 'lashes'), ('hair', LOOK['hair'], 'hair')):
        made, pictures, folder = worn(kind, name, mat, 0.7)
        picture = os.path.join(folder, next((f for f in pictures if 'diffuse' in f), pictures[0]))
        # under the cap there is hair only at the sides and back
        under = (lambda c: c.z > BROW + 0.02 - 0.25 * (c.y + 0.02)) if kind == 'hair' and KIND == 'officer' else None
        dress(made, material(mat, (0.1, 0.07, 0.05), 0.75, picture=picture, alpha=True), drop=under)
        if kind == 'eyelashes':
            # the upper ones go down with the lids
            upper = [v.index for v in made.data.vertices if v.co.z > EYES[2]]
            made.vertex_groups['head'].remove(upper)
            made.vertex_groups.new(name='lids').add(upper, 1.0, 'REPLACE')

# ── the officer's cap ────────────────────────────────────────────────────────
if KIND == 'officer':
    used, faces = cut(BODY, CO[:, 2] > NECK[2] + 0.06)
    skull = BVHTree.FromPolygons([tuple(CO[i]) for i in used], faces)
    eye_y = CO[14598:14742, 1].mean()
    crown = CO[:13380, 2].max()
    mid_y = (CO[used][:, 1].min() + 0.02 + CO[used][:, 1].max()) / 2 + 0.008
    SIDES = 72

    def round_head(a, z):
        """how far out the head is at this angle (the ears left out)"""
        z = max(z, BROW + 0.004)
        hit = skull.ray_cast(Vector((0, mid_y, z)), Vector((math.sin(a), -math.cos(a), 0)))
        return hit[3] if hit[0] else 0.08
    radii = np.array([round_head(k / SIDES * 2 * math.pi, BROW + 0.012) for k in range(SIDES)])
    for _ in range(6):
        radii = (np.roll(radii, 1) + radii * 2 + np.roll(radii, -1)) / 4
    fore = lambda a: (1 + math.cos(a)) / 2                   # 1 in front, 0 behind
    foot_of = lambda a: BROW - 0.002 - 0.030 * (1 - fore(a)) ** 1.2
    top_of = lambda a: crown + 0.006 + 0.022 * fore(a)       # high in front, sloping back
    # [how far up, how wide]
    PROFILE = [(0, 1.03), (0.14, 1.045), (0.34, 1.055), (0.55, 1.04), (0.72, 0.99), (0.86, 0.89), (0.95, 0.72), (1.0, 0.46), (1.01, 0.2)]

    def shell(a, k, up, wide):
        low, high = foot_of(a), top_of(a)
        r = radii[k % SIDES] * wide + 0.003
        z = low + (high - low) * up
        lean = 0.016 * up ** 1.5 * fore(a)
        return np.array([math.sin(a) * r, mid_y - math.cos(a) * r + lean, z])
    points, faces = [], []
    for up, wide in PROFILE:
        for k in range(SIDES):
            points.append(shell(k / SIDES * 2 * math.pi, k, up, wide))
    for row in range(len(PROFILE) - 1):
        for k in range(SIDES):
            m = (k + 1) % SIDES
            faces.append((row * SIDES + k, row * SIDES + m, (row + 1) * SIDES + m, (row + 1) * SIDES + k))
    points.append(np.array(points[-SIDES:]).mean(0))
    faces += [((len(PROFILE) - 1) * SIDES + k, (len(PROFILE) - 1) * SIDES + (k + 1) % SIDES, len(points) - 1) for k in range(SIDES)]
    HEAD = dict(head=1.0)
    points = np.array(points)
    piece('cap', points, faces, rigid(points, **HEAD), CLOTH, 1)
    # the flap folded up round its sides and back, lowest over the peak
    points, faces, rims = [], [], [[], []]
    for k in range(SIDES):
        a = k / SIDES * 2 * math.pi
        rise = 0.16 + 0.34 * (1 - fore(a)) ** 0.7
        for up, off in ((0.0, 0.002), (0.0, 0.0075), (rise * 0.5, 0.0095), (rise, 0.0095), (rise, 0.002)):
            at = shell(a, k, up, 1.03 + 0.025 * min(1, up / 0.34))
            at[:2] += np.array([math.sin(a), -math.cos(a)]) * off
            points.append(at)
        m = (k + 1) % SIDES
        faces += [(k * 5 + i, m * 5 + i, m * 5 + i + 1, k * 5 + i + 1) for i in range(4)]
    points = np.array(points)
    piece('cap-flap', points, faces, rigid(points, **HEAD), CLOTH, 1)
    # the peak
    points, faces = [], []
    ACROSS, OUTS = 29, 6
    for face in (0, 1):
        for i in range(ACROSS):
            a = (i / (ACROSS - 1) - 0.5) * 2 * 1.22
            k = a / (2 * math.pi) * SIDES
            lo = math.floor(k)
            r = radii[lo % SIDES] * (1 - (k - lo)) + radii[(lo + 1) % SIDES] * (k - lo)
            reach = 0.056 * max(0.0, math.cos(a / 1.22 * math.pi / 2)) ** 0.62
            for j in range(OUTS):
                s = j / (OUTS - 1)
                out = r * 1.06 + reach * s
                points.append(np.array([math.sin(a) * out * (1 - 0.04 * s), mid_y - math.cos(a) * out - 0.004, foot_of(a) + 0.014 - 0.034 * s ** 1.2 * reach / 0.056 - 0.0035 * face]))
    for face in (0, 1):
        for i in range(ACROSS - 1):
            for j in range(OUTS - 1):
                q = face * ACROSS * OUTS + i * OUTS + j
                f = (q, q + OUTS, q + OUTS + 1, q + 1)
                faces.append(f if face else f[::-1])
    for i in range(ACROSS - 1):
        q, w = i * OUTS + OUTS - 1, ACROSS * OUTS
        faces.append((q, q + OUTS, q + OUTS + w, q + w))
    points = np.array(points)
    piece('cap-peak', points, faces, rigid(points, **HEAD), CLOTH, 1)
    # the badge
    at, over = shell(0, 0, 0.60, 1.025), shell(0, 0, 0.72, 0.99)
    up = Vector(over - at)
    way = Vector((0, -up.z, up.y)).normalized()
    at = Vector(at)
    disc('badge', at + way * 0.004, way, 0.0125, 0.004, STEEL, HEAD)
    disc('badge-dark', at + way * 0.0055, way, 0.0088, 0.003, BLACK, HEAD)
    disc('badge-eye', at + way * 0.0066, way, 0.0042, 0.003, STEEL, HEAD)

# ── the pilot's helmet ───────────────────────────────────────────────────────
if KIND == 'pilot':
    HEAD = dict(head=1.0)
    EYE = float(CO[14598:14742, 2].mean())
    TOP = float(CO[:13380, 2].max()) + 0.030
    face = CO[:13380][(CO[:13380, 2] > EYE - 0.06)]
    CY = float((face[:, 1].min() + face[:, 1].max()) / 2) + 0.004
    bump = lambda x, at, wide: np.exp(-((x - at) / wide) ** 2)
    deg = math.radians

    # the shell: over the crown, down behind the ears and out at the nape
    RX, RY = 0.122, 0.142
    def rim(a):
        side = step(deg(50), deg(74), abs(a))
        return EYE + 0.034 - side * 0.128 - 0.018 * step(deg(100), deg(150), abs(a))
    def dome(a, v):
        low = rim(a)
        mid_z = EYE + 0.028
        z = low + (TOP - low) * v if v < 1 else TOP
        up = max(0.0, (z - mid_z) / (TOP - mid_z))
        r = max(0.0, 1 - up ** 2.3) ** (1 / 2.1)
        below = max(0.0, (mid_z - z) / 0.13)
        r *= 1 - 0.05 * below ** 2 + 0.11 * step(0.6, 1.1, below) * step(deg(80), deg(120), abs(a))
        lip = 0.0055 * math.exp(-v / 0.05) * (1 - step(deg(60), deg(90), abs(a)))
        return np.array([math.sin(a) * (RX * r + lip), CY - math.cos(a) * (RY * r + lip), z])
    ROUND, UPS = 96, 30
    points, faces = [], []
    levels = [0, 0.012, 0.03, 0.05] + [0.05 + 0.95 * math.sin(k / (UPS - 4) * math.pi / 2) for k in range(1, UPS - 3)]
    levels[-1] = 0.9995
    for v in levels:
        for k in range(ROUND):
            points.append(dome((k / ROUND * 2 - 1) * math.pi, v))
    for row in range(len(levels) - 1):
        for k in range(ROUND):
            m = (k + 1) % ROUND
            faces.append((row * ROUND + k, row * ROUND + m, (row + 1) * ROUND + m, (row + 1) * ROUND + k))
    faces.append(tuple((len(levels) - 1) * ROUND + k for k in range(ROUND)))
    first = len(points)           # its thickness, turned in
    points += [np.array([q[0] * 0.90, CY + (q[1] - CY) * 0.90, q[2] + 0.004]) for q in points[:ROUND]]
    faces += [(k, first + k, first + (k + 1) % ROUND, (k + 1) % ROUND) for k in range(ROUND)]
    points = np.array(points)
    shell_obj = piece('helmet', points, faces, rigid(points, **HEAD), SHELL, 1)
    bpy.context.view_layer.update()
    crown_tree = BVHTree.FromObject(shell_obj, bpy.context.evaluated_depsgraph_get())
    heart = Vector((0, CY, EYE + 0.02))

    # the crest from the brow over to the nape
    points, faces, rows = [], [], 40
    for i in range(rows + 1):
        q = deg(6) + (deg(182) - deg(6)) * i / rows
        way = Vector((0, -math.cos(q), math.sin(q)))
        wide = 0.030 - 0.007 * i / rows
        for u, lift in ((-1.12, -0.002), (-1, 0.0075), (-0.8, 0.0105), (-0.3, 0.0118), (0.3, 0.0118), (0.8, 0.0105), (1, 0.0075), (1.12, -0.002)):
            hit = crown_tree.ray_cast(heart + Vector((u * wide, 0, 0)), way)
            lift *= min(1, i / 2 + 0.55)
            points.append(np.array((hit[0] if hit[0] else heart + way * 0.13) + way * lift))
        if i:
            faces += [((i - 1) * 8 + k, (i - 1) * 8 + k + 1, i * 8 + k + 1, i * 8 + k) for k in range(7)]
    faces += [tuple(range(8)), tuple(range(rows * 8, rows * 8 + 8))]
    points = np.array(points)
    piece('crest', points, faces, rigid(points, **HEAD), SHELL, 1)
    # the fittings at its foot, and a row of rivets along the brow
    for x in (-0.018, -0.006, 0.006, 0.018):
        way = Vector((x * 2.2, -1, 0.34)).normalized()
        hit = crown_tree.ray_cast(heart + Vector((x, 0, 0)), way)
        box('tile-vent', hit[0] + way * 0.013, facing(way), (0.006, 0.030, 0.009), TRIM, HEAD, 0.0012)
    for a in (-46, -32, 32, 46):
        way = Vector((math.sin(deg(a)), -math.cos(deg(a)), 0.16)).normalized()
        hit = crown_tree.ray_cast(heart, way)
        disc('rivet', hit[0], way, 0.0032, 0.003, STEEL, HEAD)
    # the Empire's wheel either side of it
    for s in (-1, 1):
        way = Vector((s * 0.60, -0.80, 0.56)).normalized()
        patch('tile-cog', crown_tree, heart + way * 0.3, -way, (0, 0, 1), cog(0.029), PALE, HEAD, 0.0011)
    # an earpiece each side
    for s in (-1, 1):
        at = Vector((s * (RX - 0.006), CY + 0.006, EYE - 0.036))
        for off, radius, mat in ((0.004, 0.034, SHELL), (0.012, 0.027, TRIM), (0.019, 0.019, SHELL), (0.0235, 0.008, STEEL)):
            disc('ear', at + Vector((s * off, 0, 0)), (s, 0, 0), radius, 0.012, mat, HEAD)

    # the mask: its eyes sunk into it, a snout widening down to the breathing gear
    CHIN = EYE - 0.118
    HIGH_EDGE = EYE + 0.040
    COLS, ROWS = 145, 97
    points, faces = [], []
    def eye(a, z):
        """how far inside an eye's outline (in metres, about), less than 0 outside"""
        u = (abs(a) - deg(8)) / deg(45)
        if not 0 < u < 1:
            return -0.02
        top = EYE - 0.002 + 0.026 * u ** 0.75 - 0.018 * u ** 5
        low = EYE - 0.006 - 0.021 * math.sin(math.pi * u ** 0.8) + 0.010 * u ** 3
        return min(top - z, z - low, u * 0.06, (1 - u) * 0.05)
    for j in range(ROWS):
        z = CHIN + (HIGH_EDGE - CHIN) * j / (ROWS - 1)
        h = (z - CHIN) / (EYE - CHIN)                      # 0 at the chin, 1 at the eyes
        for i in range(COLS):
            a = (i / (COLS - 1) * 2 - 1) * deg(96)
            b = abs(a)
            out = 1 - 0.13 * (1 - min(1, h)) ** 1.6
            # the snout: narrow between the eyes, broad at the mouth, steep at its sides
            half = deg(7.5 + 19 * (1 - min(1, h)) ** 0.9)
            snout = 1 - step(half * 0.80, half * 1.12, b)
            deep = 0.004 + 0.034 * step(1.05, 0.30, h) - 0.012 * step(0.18, -0.02, h)
            # the cheeks: full below the eyes, a fold running down and out from the snout
            cheek = 0.011 * bump(h, 0.42, 0.26) * bump(b, deg(50), deg(24))
            fold = -0.0075 * bump(h - 0.50 + (b - half) * 0.55, 0, 0.035) * step(half, half * 1.25, b) * (1 - step(deg(62), deg(74), b))
            jowl = 0.014 * bump(h, 0.06, 0.20) * bump(b, deg(47), deg(17))
            e = eye(a, z)
            socket = -0.011 * step(-0.0005, 0.0022, e) + 0.0045 * bump(e, -0.0035, 0.0028) * (e > -0.015)
            # the grille: upright slots down its front
            slots = -0.0045 * (b < half * 0.62) * step(0.52, 0.44, h) * step(0.04, 0.10, h) * (0.5 + 0.5 * math.cos(a / half * 15))
            r = snout * deep + cheek + fold + jowl + socket + slots
            lower = 1 - 0.10 * step(0.35, -0.1, h) * (1 - snout)
            points.append(np.array([math.sin(a) * (0.108 * out * lower + r), CY - math.cos(a) * (0.124 * out * lower + r), z - 0.014 * (1 - min(1, h)) ** 2 * math.cos(a) ** 2 * (j < 12)]))
            if i and j:
                q = j * COLS + i
                inside = eye((i - 0.5) / (COLS - 1) * 2 * deg(96) - deg(96), z - (HIGH_EDGE - CHIN) / (ROWS - 1) / 2) > 0.0018
                if not inside:
                    faces.append((q - COLS - 1, q - COLS, q, q - 1))
    # closed under the chin, back to the neck
    edge = [i for i in range(COLS)]
    for share, drop in ((0.80, -0.006), (0.55, 0.004)):
        first = len(points)
        points += [np.array([points[i][0] * share, CY + (points[i][1] - CY) * share, points[i][2] + drop]) for i in range(COLS)]
        for k in range(COLS - 1):
            faces.append((edge[k], first + k, first + k + 1, edge[k + 1])[::-1])
        edge = [first + k for k in range(COLS)]
    points = np.array(points)
    piece('mask', points, faces, rigid(points, **HEAD), SHELL, 0)
    # and behind each eye a lens
    for s in (-1, 1):
        points = np.array([[math.sin(q) * 0.0985, CY - math.cos(q) * 0.1145, EYE - 0.034 + 0.066 * j / 7] for j in range(8) for q in (s * deg(3 + 54 * i / 13) for i in range(14))])
        faces = [(j * 14 + i, j * 14 + i + 1, j * 14 + i + 15, j * 14 + i + 14)[::s] for j in range(7) for i in range(13)]
        piece('lens', points, faces, rigid(points, **HEAD), LENS, 0)

    # the hoses, ribbed, from either side of the snout round into the box
    for s in (-1, 1):
        start = Vector((s * 0.040, CY - 0.128, CHIN + 0.014))
        end = Vector((s * 0.100, Y - 0.002, BOX_Z + 0.004))
        keys = [start + Vector((-s * 0.004, 0.030, 0.012)), start, start + Vector((s * 0.040, -0.030, -0.045)), Vector((s * 0.128, (start.y + Y) / 2 - 0.018, BOX_Z + 0.118)), Vector((s * 0.158, Y - 0.006, BOX_Z + 0.050)), Vector((s * 0.140, Y - 0.002, BOX_Z + 0.008)), end, end - Vector((s * 0.02, 0, 0))]
        path = []
        for i in range(1, len(keys) - 2):
            a, b, c, d = keys[i - 1:i + 3]
            for k in range(26):
                t = k / 26
                path.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        path.append(end)
        points, faces, shares, run, SIDES = [], [], [], 0.0, 14
        normal = Vector((0, -1, 0))
        total = sum((path[i + 1] - path[i]).length for i in range(len(path) - 1))
        for i, at in enumerate(path):
            on_way = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            normal = (normal - on_way * normal.dot(on_way)).normalized()
            other = on_way.cross(normal)
            run += (at - path[i - 1]).length if i else 0
            radius = 0.0122 + 0.0019 * (1 if i % 4 < 2 else -1)
            if i < 5 or i > len(path) - 6:
                radius = 0.0172
            for k in range(SIDES):
                q = k / SIDES * 2 * math.pi
                points.append(np.array(at + (normal * math.cos(q) + other * math.sin(q)) * radius))
                shares.append(run / total)
            if i:
                faces += [((i - 1) * SIDES + k, (i - 1) * SIDES + (k + 1) % SIDES, i * SIDES + (k + 1) % SIDES, i * SIDES + k) for k in range(SIDES)]
        points, shares = np.array(points), np.array(shares)
        skin = rigid(points, head=1.0) * (1 - shares)[:, None] + rigid(points, **CHEST) * shares[:, None]
        piece('hose', points, faces, skin, TRIM, 0)

# ── the stormtrooper's armour ────────────────────────────────────────────────
if KIND == 'trooper':
    WHITE = material('armour', (0.72, 0.73, 0.74), 0.3)
    GREY = material('pale', (0.16, 0.17, 0.19), 0.5)
    LENS = material('lens', (0.004, 0.005, 0.005), 0.08)
    HEAD = dict(head=1.0)
    deg = math.radians
    bump = lambda x, at, wide: np.exp(-((x - at) / wide) ** 2)
    used, faces = cut(TIGHTS, ARM < 0.45)
    trunk = BVHTree.FromPolygons([tuple(CO[i]) for i in used], faces)
    used, faces = cut(TIGHTS, CO[:, 2] > -9)
    limbs = BVHTree.FromPolygons([tuple(CO[i]) for i in used], faces)

    def plate(name, grid, out, weights, mat=WHITE, thick=0.007, round_=False, smooth=1):
        """a shell from rows of points, its edges turned in by `thick`; `out(row, col)` which way is off it"""
        rows, cols = len(grid), len(grid[0])
        ways = [[Vector(out(i, j)).normalized() for j in range(cols)] for i in range(rows)]
        edge = [[Vector(grid[i][j]) for j in range(cols)] for i in range(rows)]
        points = [np.array(p) for line in edge for p in line] + [np.array(edge[i][j] - ways[i][j] * thick) for i in range(rows) for j in range(cols)]
        n, faces = rows * cols, []
        wrap = cols if round_ else cols - 1
        for i in range(rows - 1):
            for j in range(wrap):
                k = (j + 1) % cols
                f = (i * cols + j, i * cols + k, (i + 1) * cols + k, (i + 1) * cols + j)
                faces += [f, tuple(q + n for q in f[::-1])]
        for i in (0, rows - 1):
            faces += [(i * cols + j, i * cols + (j + 1) % cols, i * cols + (j + 1) % cols + n, i * cols + j + n) for j in range(wrap)]
        if not round_:
            for j in (0, cols - 1):
                faces += [(i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + n, i * cols + j + n) for i in range(rows - 1)]
        points = np.array(points)
        return piece(name, points, faces, rigid(points, **weights), mat, smooth)

    def filled(radii):
        """a round of distances, its gaps filled from either side and its bumps smoothed"""
        radii = np.array(radii, float)
        bad, n = np.isnan(radii), np.arange(len(radii))
        if bad.any():
            radii[bad] = np.interp(n[bad], n[~bad], radii[~bad], period=len(radii))
        for _ in range(3):
            radii = (np.roll(radii, 1) + radii * 2 + np.roll(radii, -1)) / 4
        return radii

    def round_body(z):
        """how far out the trunk is at a height, by angle"""
        found = []
        for k in range(72):
            a = k / 72 * 2 * math.pi
            hit = trunk.ray_cast(Vector((0, mid[1], z)), Vector((math.sin(a), -math.cos(a), 0)))
            found.append(hit[3] if hit[0] and hit[3] < 0.27 else np.nan)
        return filled(found)

    def panel(name, low, high, half, middle, off, weights, rows=12, cols=25, shape=None, **more):
        """a piece of the trunk's armour: between heights, `half(v)` round either side of `middle`"""
        levels = [round_body(low(0) + (high(0) - low(0)) * i / (rows - 1)) for i in range(rows)]
        grid, ways = [], []
        for i in range(rows):
            v, line, face = i / (rows - 1), [], []
            for j in range(cols):
                u = j / (cols - 1) * 2 - 1
                a = middle + u * half(v)
                z = low(u) + (high(u) - low(u)) * v
                # (the trunk at that very height)
                at = np.clip((z - low(0)) / (high(0) - low(0)) * (rows - 1), 0, rows - 1)
                lo = int(min(rows - 2, at))
                k = (a / (2 * math.pi) * 72) % 72
                k0 = int(k) % 72
                r = sum(levels[lo + d][(k0 + e) % 72] * (at - lo if d else 1 - at + lo) * (k - int(k) if e else 1 - k + int(k)) for d in (0, 1) for e in (0, 1))
                r += off + (shape(u, v) if shape else 0)
                way = Vector((math.sin(a), -math.cos(a), 0))
                line.append(Vector((0, mid[1], z)) + way * r)
                face.append(way)
            grid.append(line)
            ways.append(face)
        return plate(name, grid, lambda i, j: ways[i][j], weights, **more)

    def tube(name, a, b, start, end, off, weights, rows=9, shape=None, **more):
        """round a limb, from one share of the way from `a` to `b` to another"""
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        side = along.cross(Vector((0, 1, 0))).normalized()
        front_ = side.cross(along)
        grid, ways = [], []
        for i in range(rows):
            v = i / (rows - 1)
            c = a.lerp(b, start + (end - start) * v)
            dirs = [side * math.sin(q) + front_ * math.cos(q) for q in (k / 32 * 2 * math.pi for k in range(32))]
            hits = [limbs.ray_cast(c, d) for d in dirs]
            radii = filled([h[3] if h[0] and h[3] < 0.125 else np.nan for h in hits])
            grid.append([c + d * (r + off + (shape(v) if shape else 0)) for d, r in zip(dirs, radii)])
            ways.append(dirs)
        return plate(name, grid, lambda i, j: ways[i][j], weights, round_=True, **more)

    # chest and back, the belly, the hips
    RIBS = SHOULDERS - 0.255
    chest = lambda v: deg(98) - deg(52) * step(0.35, 1.0, v)
    ridge = lambda u, v: 0.010 * bump(v, 0.62, 0.22) * bump(abs(u), 0.36, 0.24) + 0.006 * step(0.16, 0.0, v) - 0.004 * bump(u, 0, 0.05)
    panel('chest', lambda u: RIBS - 0.012 * (1 - u * u), lambda u: SHOULDERS + 0.046 - 0.030 * (1 - u * u), chest, 0, 0.022, CHEST, 16, 33, ridge)
    panel('back', lambda u: RIBS, lambda u: SHOULDERS + 0.050, lambda v: deg(80) - deg(36) * step(0.4, 1, v), math.pi, 0.020, CHEST, 14, 27, lambda u, v: 0.008 * bump(v, 0.45, 0.12) * (abs(u) < 0.6))
    panel('belly', lambda u: WAIST + 0.018, lambda u: RIBS + 0.012, lambda v: math.pi * 0.998, 0, 0.035, dict(spine_01=0.5, spine_02=0.5), 10, 61)
    panel('hips', lambda u: CROTCH - 0.006 + 0.085 * abs(u) ** 1.4, lambda u: WAIST + 0.006, lambda v: deg(89), 0, 0.034, dict(pelvis=1.0), 10, 33)
    panel('seat', lambda u: CROTCH + 0.022 + 0.070 * abs(u) ** 1.6, lambda u: WAIST + 0.006, lambda v: deg(89), math.pi, 0.032, dict(pelvis=1.0), 10, 33)
    band('belt', WAIST - 0.026, WAIST + 0.026, 0.034, WHITE, 0.012, sides=72, tree=trunk, weights=dict(pelvis=0.5, spine_01=0.5))
    body = lambda a, z, off: Vector((0, mid[1], z)) + Vector((math.sin(a), -math.cos(a), 0)) * (round_body(z)[int(round(a / (2 * math.pi) * 72)) % 72] + off)
    for a in (-62, -40, -18, 18, 40, 62):
        way = Vector((math.sin(deg(a)), -math.cos(deg(a)), 0))
        box('pouch', body(deg(a), WAIST - 0.006, 0.053), facing(way), (0.050, 0.058, 0.022), WHITE, dict(pelvis=0.6, spine_01=0.4), 0.004)
    for x in (-0.016, 0.0, 0.016):
        disc('stud', body(0, WAIST, 0.050) + Vector((x, 0, 0)), (0, -1, 0), 0.0055, 0.006, GREY, dict(pelvis=0.5, spine_01=0.5))
    # the row of buttons down the belly
    for i in range(5):
        z = WAIST + 0.045 + i * 0.019
        box('tile', body(0, z, 0.033), facing((0, -1, 0)), (0.030, 0.014, 0.006), (GREY, BLACK, BLUE, GREY, BLACK)[i], dict(spine_01=0.5, spine_02=0.5), 0.0015)
    # the detonator across the small of his back
    at = body(math.pi, WAIST - 0.002, 0.068)
    rod('detonator', at - Vector((0.085, 0, 0)), at + Vector((0.085, 0, 0)), 0.026, GREY, dict(pelvis=0.5, spine_01=0.5), 20)
    for x in (-0.078, 0.078):
        rod('detonator-end', at + Vector((x - 0.012, 0, 0)), at + Vector((x + 0.012, 0, 0)), 0.029, WHITE, dict(pelvis=0.5, spine_01=0.5), 20)
    box('detonator-face', at + Vector((0, 0.018, 0)), Matrix.Rotation(math.pi / 2, 3, 'X'), (0.070, 0.036, 0.022), WHITE, dict(pelvis=0.5, spine_01=0.5), 0.003)

    for side, s in (('l', 1), ('r', -1)):
        shoulder, elbow, wrist = (head_of(f'{b}_{side}') for b in ('upperarm', 'lowerarm', 'hand'))
        hip, knee, ankle = (head_of(f'{b}_{side}') for b in ('thigh', 'calf', 'foot'))
        # the strap over the shoulder, and the bell on it
        hub = lambda x: Vector((s * (0.118 + x * 0.006), mid[1] + 0.01, SHOULDERS - 0.07))
        ribbon('strap', [(q, 0) for q in np.linspace(0.25, math.pi * 0.86, 30)], 0.056, WHITE, 0.018,
               cast=lambda q, _: surface.ray_cast(hub(math.sin(q)), Vector((0, -math.cos(q), math.sin(q)))))
        along = Vector(elbow - shoulder).normalized()
        out = (Vector((s, 0, 0)) - along * along.x * s).normalized()
        fore = along.cross(out) if along.cross(out).y < 0 else -along.cross(out)
        c = Vector(shoulder) + along * 0.045
        grid, ways = [], []
        for i in range(9):
            line = []
            for j in range(25):
                q = (j / 24 * 2 - 1) * deg(112)                     # round the arm
                up = deg(64) - deg(128) * i / 8                     # over the top to below
                d = ((out * math.cos(q) + fore * math.sin(q)) * math.cos(up) - along * math.sin(up)).normalized()
                hit = limbs.ray_cast(c, d)
                line.append((d, hit[3] if hit[0] and hit[3] < 0.11 else 0.075))
            grid.append(line)
        r = np.array([[x[1] for x in line] for line in grid])
        for _ in range(8):
            big = np.pad(r, 1, mode='edge')
            r = (big[:-2, 1:-1] + big[2:, 1:-1] + big[1:-1, :-2] + big[1:-1, 2:] + 2 * r) / 6
        plate('bell', [[c + grid[i][j][0] * (r[i, j] + 0.021) for j in range(25)] for i in range(9)], lambda i, j: grid[i][j][0], {f'upperarm_{side}': 0.7, f'clavicle_{side}': 0.3})
        tube('bicep', shoulder, elbow, 0.40, 0.83, 0.016, {f'upperarm_{side}': 1.0}, shape=lambda v: 0.004 * abs(v * 2 - 1) ** 3)
        tube('forearm', elbow, wrist, 0.10, 0.93, 0.015, {f'lowerarm_{side}': 1.0}, shape=lambda v: 0.007 * (1 - v) ** 3 + 0.005 * v ** 4)
        tube('thigh', hip, knee, 0.20, 0.86, 0.030, {f'thigh_{side}': 1.0}, 12, shape=lambda v: 0.006 * v ** 5 + 0.003 * (1 - v) ** 4)
        tube('greave', knee, ankle, 0.10, 0.84, 0.026, {f'calf_{side}': 1.0}, 12, shape=lambda v: 0.008 * (1 - v) ** 4 + 0.004 * v ** 5)
        # a ridge down each, and the knee
        for a, b, t0, t1, off, bone in ((hip, knee, 0.26, 0.80, 0.034, 'thigh'), (knee, ankle, 0.16, 0.80, 0.030, 'calf')):
            line = []
            for i in range(12):
                c2 = Vector(a).lerp(Vector(b), t0 + (t1 - t0) * i / 11)
                hit = limbs.ray_cast(c2, Vector((0, -1, 0)))
                line.append(hit[0] + Vector((0, -off, 0)))
            plate('ridge', [[q + Vector((x, 0, 0)) for x in (-0.011, -0.006, 0.006, 0.011)] for q in line], lambda i, j: (0, -1, 0), {f'{bone}_{side}': 1.0}, smooth=0)
        hit = limbs.ray_cast(Vector(knee) + Vector((0, 0, -0.03)), Vector((0, -1, 0)))
        box('knee', hit[0] + Vector((0, -0.032, 0.0)), facing((0, -1, 0)), (0.090, 0.070, 0.018), WHITE, {f'calf_{side}': 1.0}, 0.006)
        # the back of the hand
        knuckles = head_of(f'middle_01_{side}')
        m = Vector(wrist).lerp(Vector(knuckles), 0.55)
        across = (Vector(head_of(f'index_01_{side}')) - Vector(head_of(f'pinky_01_{side}'))).normalized()
        long = (Vector(knuckles) - Vector(wrist)).normalized()
        off = across.cross(long).normalized()
        off = off if off.x * s > 0 else -off
        box('hand-plate', m + off * 0.021, Matrix((across, off.cross(across), off)).transposed(), (0.062, 0.060, 0.007), WHITE, {f'hand_{side}': 1.0}, 0.003)

    # the helmet: one sculpted surface, its parts told by colour. `h` is the height from the eyes, `a` from the front
    EYE = float(CO[14598:14742, 2].mean())
    skull_ = CO[:13380][(CO[:13380, 2] > EYE - 0.06)]
    CY = float((skull_[:, 1].min() + skull_[:, 1].max()) / 2) + 0.002
    TOP = float(CO[:13380, 2].max()) + 0.044 - EYE
    RX, RY, BROW_H = 0.121, 0.139, 0.038
    foot = lambda b: -0.128 + 0.022 * step(deg(28), deg(60), b) - 0.016 * step(deg(95), deg(150), b)
    COLS, ROWS = 144, 110

    def head_at(a, h):
        b = abs(a)
        if h > BROW_H:
            up = (h - BROW_H) / (TOP - BROW_H)
            r = max(0.0, 1 - up ** 2.25) ** (1 / 2.15)
            over = 0.005 * math.exp(-up / 0.05) + 0.002
        else:
            under = (BROW_H - h) / 0.165
            r, over = 1 - 0.06 * step(0.2, 1.0, under) * (1 - step(deg(60), deg(110), b)) + 0.10 * step(0.55, 1.05, under) * step(deg(85), deg(130), b), 0.0
            k = min(1.0, max(0.0, (-0.018 - h) / 0.09))
            half = deg(13 + 23 * k ** 0.8)
            over += 0.021 * (1 - step(half * 0.72, half * 1.15, b)) * step(-0.010, -0.050, h) * (1 - 0.35 * step(-0.09, -0.128, h))
            over += 0.017 * bump(h, -0.082, 0.020) * step(deg(34), deg(44), b) * (1 - step(deg(66), deg(80), b))       # the tubes
            over += 0.006 * bump(h, -0.030, 0.018) * bump(b, deg(36), deg(22))
            # the eyes lie a little in, the strip under the brow more
            over -= 0.005 * step(0.030, 0.018, h) * step(-0.040, -0.026, h) * step(deg(5), deg(11), b) * (1 - step(deg(50), deg(58), b))
            over -= 0.005 * step(BROW_H - 0.016, BROW_H - 0.011, h)
        return r, over

    def on_helmet(a, h, off=0.0):
        r, over = head_at(a, h)
        return np.array([math.sin(a) * (RX * r + over + off), CY - math.cos(a) * (RY * r + over + off), EYE + h])

    def mark(name, outline, mat, rows=8, cols=14, off=0.0011):
        """a shape laid on the helmet: `outline(u)` gives (angle in degrees, its foot, its head) across it"""
        for s in (-1, 1):
            points = []
            for i in range(cols):
                q, low, high = outline(i / (cols - 1))
                points += [on_helmet(s * deg(q), low + (high - low) * k / (rows - 1), off) for k in range(rows)]
            faces = [(i * rows + k, (i + 1) * rows + k, (i + 1) * rows + k + 1, i * rows + k + 1)[::s] for i in range(cols - 1) for k in range(rows - 1)]
            made = piece(name, np.array(points), faces, rigid(points, **HEAD), mat, 0)
            # (an open piece's outside has to be told)
            if sum(f.normal.dot(f.center - Vector((0, CY, EYE))) for f in made.data.polygons) < 0:
                made.data.flip_normals()
    points, faces, which = [], [], []
    for j in range(ROWS + 1):
        t = j / ROWS
        for i in range(COLS):
            a = (i / COLS * 2 - 1) * math.pi
            low = foot(abs(a))
            # (rows close together down the face, further apart over the crown)
            h = low + (BROW_H + 0.004 - low) * t / 0.68 if t <= 0.68 else BROW_H + 0.004 + (TOP - BROW_H - 0.004) * math.sin((t - 0.68) / 0.32 * math.pi / 2)
            points.append(on_helmet(a, h))
            if j:
                m = (i + 1) % COLS
                p0 = (j - 1) * COLS
                faces.append((p0 + i, p0 + m, j * COLS + m, j * COLS + i))
                which.append(0)
    # its thickness at the neck, and the dark inside
    first = len(points)
    points += [np.array([q[0] * 0.80, CY + (q[1] - CY) * 0.80, q[2] + 0.012]) for q in points[:COLS]]
    faces += [(i, first + i, first + (i + 1) % COLS, (i + 1) % COLS) for i in range(COLS)]
    which += [1] * COLS
    points = np.array(points)
    piece('helmet', points, faces, rigid(points, **HEAD), [WHITE, BLACK], 0, which=which)
    # the eyes, turned down at their outer ends; the strip; the frown and its teeth; the slots under it
    mark('lens', lambda u: (8 + 46 * u, -0.010 - 0.022 * math.sin(math.pi * min(1, u * 1.15) * 0.5) + 0.020 * max(0, u - 0.6) ** 2 / 0.16, 0.022 - 0.003 * u - 0.017 * u ** 4), LENS, 10, 24)
    mark('strip', lambda u: (104 * u, BROW_H - 0.0105, BROW_H - 0.0005), BLACK, 4, 30)
    arch = lambda q: -0.060 - 0.027 * (q / 34) ** 2
    mark('frown', lambda u: (33 * u, arch(33 * u) - 0.009, arch(33 * u) + 0.009), GREY, 5, 22)
    for k in range(4):
        mark('tooth', lambda u: (k * 8.4 + 1.2 + 5.6 * u, arch(k * 8.4 + 4) - 0.0070, arch(k * 8.4 + 4) + 0.0070), BLACK, 4, 4, 0.0019)
    mark('slots', lambda u: (9 * u, -0.113, -0.083), GREY, 8, 6)
    for k in range(4):
        mark('slot', lambda u: (8 * u, -0.1105 + k * 0.0072, -0.1070 + k * 0.0072), BLACK, 2, 5, 0.0018)
    # the marks on cheek and crown, the tubes' stripes
    mark('tear', lambda u: (57 + 12 * u, -0.046 + 0.004 * u, -0.022 - 0.002 * u), GREY, 5, 6)
    mark('trap', lambda u: (50 + 26 * u, 0.056 - 0.003 * u, 0.074 + 0.005 * u), GREY, 5, 10)
    for k in range(5):
        mark('stripe', lambda u: (41 + k * 4.6 + 1.5 * u, -0.097, -0.068), BLUE, 7, 2)
    for s in (-1, 1):
        # the two tips at the chin, the ears with their screws
        a = s * deg(25)
        way = Vector((math.sin(a), -math.cos(a), -0.10)).normalized()
        at = Vector((math.sin(a) * (RX + 0.012), CY - math.cos(a) * (RY + 0.012), EYE - 0.106))
        rod('tip', at, at + way * 0.020, 0.0120, WHITE, HEAD, 18)
        rod('tip-dark', at + way * 0.018, at + way * 0.0215, 0.0088, BLACK, HEAD, 18)
        x = s * (RX + 0.004)
        box('ear', Vector((x, CY - 0.002, EYE - 0.022)), Matrix.Rotation(0, 3, 'X'), (0.016, 0.034, 0.112), WHITE, HEAD, 0.006)
        box('ear-cap', Vector((x + s * 0.006, CY - 0.002, EYE - 0.020)), Matrix.Rotation(0, 3, 'X'), (0.012, 0.026, 0.060), GREY, HEAD, 0.004)
        for z in (-0.040, -0.020, 0.0):
            disc('screw', Vector((x + s * 0.0125, CY - 0.002, EYE + z)), (s, 0, 0), 0.0072, 0.005, WHITE, HEAD)

    # the rifle, along its bone: the grip in his hand, the barrel forward
    G, GUN = Vector(rig.data.bones['gun'].head_local), dict(gun=1.0)
    STOCK = material('shell', (0.020, 0.021, 0.024), 0.35)
    on = lambda y, z, x=0.0: G + Vector((x, -y, z))
    rod('barrel', on(-0.055, 0.052), on(0.265, 0.052), 0.0185, STOCK, GUN, 20)
    rod('muzzle', on(0.265, 0.052), on(0.330, 0.052), 0.0120, STOCK, GUN, 16)
    rod('muzzle-dark', on(0.326, 0.052), on(0.332, 0.052), 0.0085, BLACK, GUN, 16)
    for k in range(6):
        rod('rib', on(0.115 + k * 0.024, 0.052), on(0.125 + k * 0.024, 0.052), 0.0215, TRIM, GUN, 16)
    box('body', on(-0.010, 0.040), Matrix.Identity(3), (0.032, 0.120, 0.044), STOCK, GUN, 0.004)
    box('grip', on(-0.012, -0.018), Matrix.Rotation(0.28, 3, 'X'), (0.024, 0.034, 0.092), STOCK, GUN, 0.005)
    box('guard', on(0.030, 0.004), Matrix.Identity(3), (0.008, 0.050, 0.006), STOCK, GUN, 0.002)
    box('clip', on(0.060, 0.050, 0.045), Matrix.Identity(3), (0.062, 0.026, 0.020), STOCK, GUN, 0.003)
    rod('scope', on(-0.050, 0.098), on(0.075, 0.098), 0.0125, STOCK, GUN, 16)
    rod('scope-eye', on(0.072, 0.098), on(0.080, 0.098), 0.0150, TRIM, GUN, 16)
    for y in (-0.030, 0.050):
        box('mount', on(y, 0.078), Matrix.Identity(3), (0.012, 0.014, 0.026), STOCK, GUN, 0.002)
    box('stock', on(0.090, 0.024), Matrix.Identity(3), (0.010, 0.230, 0.010), TRIM, GUN, 0.002)

# ── put together ─────────────────────────────────────────────────────────────
bpy.data.objects.remove(human, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in MADE:
    obj.select_set(True)
bpy.context.view_layer.objects.active = MADE[0]
# (a new layer gives every face the whole picture: nothing of ours has one, and it would split every point)
plain_uv = MADE[0].data.uv_layers.new(name='UVMap')
plain_uv.data.foreach_set('uv', np.zeros(len(plain_uv.data) * 2, np.float32))
for obj in MADE:
    # the pack's pieces bring normals of their own, which would split every point of the whole
    for name in ('custom_normal', 'sharp_edge'):
        if name in obj.data.attributes:
            obj.data.attributes.remove(obj.data.attributes[name])
    if obj.data.uv_layers:
        obj.data.uv_layers[0].name = 'UVMap'
bpy.ops.object.join()
person = bpy.context.view_layer.objects.active
person.name = person.data.name = WHO
if 'crowd' in LOOK or 'keep' in LOOK:
    # (parted where the colour changes, or the edges between them are torn)
    parts = bmesh.new()
    parts.from_mesh(person.data)
    bmesh.ops.split_edges(parts, edges=[e for e in parts.edges if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index])
    parts.to_mesh(person.data)
    parts.free()
    fewer = person.modifiers.new('fewer', 'DECIMATE')
    fewer.ratio = LOOK.get('crowd') or LOOK['keep']
    bpy.ops.object.modifier_apply(modifier='fewer')
person.data.transform(Matrix.Translation((0, 0, SOLE)))
rig.data.transform(Matrix.Translation((0, 0, SOLE)))

# where it is hidden from the light, in the vertex colours
colours = person.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
person.data.color_attributes.active_color = colours
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.world = scene.world or bpy.data.worlds.new('w')
scene.world.light_settings.distance = 0.25
scene.render.bake.target = 'VERTEX_COLORS'
bpy.ops.object.bake(type='AO')
shade = np.zeros(len(colours.data) * 4, np.float32)
colours.data.foreach_get('color', shade)
shade = shade.reshape(-1, 4)
# (one shade a point, or every point would be written once for each face at it)
corner_of = np.zeros(len(person.data.loops), np.int32)
person.data.loops.foreach_get('vertex_index', corner_of)
light = np.bincount(corner_of, shade[:, 0], len(person.data.vertices)) / np.maximum(np.bincount(corner_of, minlength=len(person.data.vertices)), 1)
light = 0.35 + 0.65 * np.clip(light * 1.15, 0, 1)
if 'lids' in person.vertex_groups:
    # (a lid is folded away while it is baked, and would come out of there dark)
    lid = person.vertex_groups['lids'].index
    for v in person.data.vertices:
        light[v.index] = max(light[v.index], 0.9 * min(1, sum(g.weight for g in v.groups if g.group == lid) * 4))
person.data.color_attributes.remove(colours)
colours = person.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
person.data.color_attributes.active_color = colours
colours.data.foreach_set('color', np.column_stack([light, light, light, np.ones_like(light)]).astype(np.float32).ravel())

mod = person.modifiers.new('rig', 'ARMATURE')
mod.object = rig
person.parent = rig

# ── how they stand ───────────────────────────────────────────────────────────
pose = rig.pose.bones
for b in pose:
    b.rotation_mode = 'QUATERNION'
update = bpy.context.view_layer.update


def point(bone, way, twist=0.0):
    """turns a bone the short way to lie along `way`, then about itself"""
    b = pose[bone]
    update()
    at = b.matrix.copy()
    now, way = (b.tail - b.head).normalized(), Vector(way).normalized()
    turn = Quaternion(way, twist) @ now.rotation_difference(way)
    b.matrix = Matrix.Translation(at.translation) @ (turn @ at.to_quaternion()).to_matrix().to_4x4()
    update()


def palm(side, edge, share=0.5):
    """rolls a hand so that its forefinger's edge is toward `edge`, the forearm taking part of it"""
    update()
    way = (pose[f'hand_{side}'].tail - pose[f'hand_{side}'].head).normalized()
    flat = lambda v: (v - way * v.dot(way)).normalized()
    now, want = flat(pose[f'index_01_{side}'].head - pose[f'pinky_01_{side}'].head), flat(Vector(edge))
    angle = math.atan2(way.dot(now.cross(want)), now.dot(want))
    fore = pose[f'lowerarm_{side}']
    point(f'lowerarm_{side}', fore.tail - fore.head, angle * share)
    point(f'hand_{side}', way)
    now = flat(pose[f'index_01_{side}'].head - pose[f'pinky_01_{side}'].head)
    point(f'hand_{side}', way, math.atan2(way.dot(now.cross(want)), now.dot(want)))


def together(side, way, thumb):
    for finger in ('index', 'middle', 'ring', 'pinky'):
        for joint in (1, 2, 3):
            point(f'{finger}_0{joint}_{side}', way)
    for joint in (2, 3):
        point(f'thumb_0{joint}_{side}', thumb)


def curl(side, amount):
    for finger in ('index', 'middle', 'ring', 'pinky'):
        for joint in (1, 2, 3):
            b = pose[f'{finger}_0{joint}_{side}']
            b.rotation_quaternion = Quaternion((1, 0, 0), amount * (0.7 if joint == 1 else 1.0))


def attention():
    for b in pose:
        b.rotation_quaternion = (1, 0, 0, 0)
    for side, s in (('l', 1), ('r', -1)):
        point(f'clavicle_{side}', (s * 0.97, 0.04, -0.17))
        point(f'thigh_{side}', (s * 0.0, -0.02, -1))
        point(f'calf_{side}', (s * -0.03, 0.05, -1))
        point(f'foot_{side}', (s * 0.28, -0.87, -0.43))
        point(f'upperarm_{side}', (s * 0.17, 0.05, -1))
        point(f'lowerarm_{side}', (s * 0.02, -0.16, -1))
        point(f'hand_{side}', (s * 0.0, -0.1, -1))
        palm(side, (s * -0.2, -1, 0))
        curl(side, 0.55)


def shrug(side, lift):
    """the shoulder goes up with the arm, as a real one does (the collarbone and the blade
    turn about a third of the way): without it an arm held up hangs from the armpit"""
    point(f'clavicle_{side}', ((1 if side == 'l' else -1) * 0.97, 0.04, lift))


def arm(side, wrist, way, edge, bend, thumb, flat=True):
    """a hand at `wrist`, pointing `way`, its forefinger's edge toward `edge`, the elbow out toward `bend`"""
    shoulder = pose[f'upperarm_{side}'].head.copy()
    upper, fore = pose[f'upperarm_{side}'].length, pose[f'lowerarm_{side}'].length
    reach = wrist - shoulder
    d = min(reach.length, upper + fore - 0.01)
    along = (upper ** 2 - fore ** 2 + d ** 2) / (2 * d)
    off = math.sqrt(max(upper ** 2 - along ** 2, 0))
    axis = reach.normalized()
    bend = Vector(bend)
    elbow = shoulder + axis * along + (bend - axis * bend.dot(axis)).normalized() * off
    point(f'upperarm_{side}', elbow - shoulder)
    point(f'lowerarm_{side}', wrist - elbow)
    point(f'hand_{side}', way)
    palm(side, edge)
    if flat:
        together(side, way, way + Vector(thumb))


def rising():
    """half way: the hand comes up the front of the chest"""
    attention()
    update()
    curl('r', 0.0)
    shrug('r', 0.02)
    arm('r', Vector((-0.20, -0.25, pose['upperarm_r'].head.z - 0.09)), Vector((0.30, -0.22, 0.93)).normalized(), (-0.9, 0.35, 0.2), (-0.75, 0.15, -1), (0, 0.1, 0))


def saluting():
    """palm down, the back of the hand up and outward, the forefinger at the brow"""
    attention()
    update()
    curl('r', 0.0)
    shrug('r', 0.22)
    brow = Vector((-0.098, -0.125, pose['head'].head.z + (0.085 if KIND == 'officer' else 0.078)))
    if KIND == 'pilot':
        brow = Vector((-0.118, -0.150, pose['head'].head.z + 0.088))
    way = Vector((0.74, -0.16, 0.60)).normalized()
    arm('r', brow - way * 0.185, way, (-0.06, 0.9, 0.3), (-1, -0.12, 0.02), (0, 0.1, -0.05))


PIN = Vector((-0.085, -0.600, SHOULDERS - 0.062 + SOLE))      # a badge on the breast of someone 0.75 m in front


def pinning(share):
    """both hands forward to `PIN`, the fingers bent to a thing held between them"""
    def stand():
        attention()
        update()
        at = PIN + Vector((0, 0.16, -0.10)) * (1 - share)
        for side, s in (('r', -1), ('l', 1)):
            way = Vector((-s * 0.52, -0.84, 0.16)).normalized()
            curl(side, 0.0)
            arm(side, at + Vector((s * 0.036, 0.004, -0.004)) - way * 0.150, way, (-s * 0.25, 0.1, 1), (s * 0.8, 0.1, -0.8), (0, 0, 0), flat=False)
            curl(side, 0.38)
    return stand


def guard(lift=0.0):
    """a stormtrooper at his post: feet apart, the rifle across him, its muzzle up to his left"""
    def stand():
        attention()
        for side, s in (('l', 1), ('r', -1)):
            point(f'thigh_{side}', (s * 0.13, -0.03, -1))
            point(f'calf_{side}', (s * 0.07, 0.06, -1))
            point(f'foot_{side}', (s * 0.36, -0.84, -0.43))
        update()
        high = pose['upperarm_r'].head.z
        grip = Vector((-0.105, -0.255, high - 0.315 + lift * 0.05))
        way = Vector((0.80, -0.30 + lift * 0.1, 0.52 + lift * 0.5)).normalized()
        # (each wrist is a palm's length behind what the hand holds)
        fore = grip + way * 0.205 + Vector((0, 0, 0.005))
        holds = (('r', grip + Vector((-0.012, 0.026, -0.012)), Vector((0.72, -0.60, 0.30)).normalized(), (-0.3, 0.1, 1), (-0.9, 0.5, -0.5)),
                 ('l', fore + Vector((0.006, 0.030, -0.030)), Vector((-0.66, -0.60, 0.42)).normalized(), (0.55, -0.2, 0.9), (0.9, 0.35, -0.6)))
        for side, palm_, hand, edge, bend in holds:
            at = palm_ - hand * 0.088
            curl(side, 0.0)
            arm(side, at, hand.normalized(), edge, bend, (0, 0, 0), flat=False)
            curl(side, 0.85)
        update()
        gun = pose['gun']
        up = Vector((0, 0, 1))
        side_ = way.cross(up).normalized()
        frame = lambda a, b, c: Matrix((a, b, c)).transposed()
        turn = frame(way, side_, side_.cross(way)) @ frame(Vector((0, -1, 0)), Vector((0, -1, 0)).cross(up), up).inverted()
        gun.matrix = Matrix.Translation(gun.head) @ (turn @ rig.data.bones['gun'].matrix_local.to_3x3()).to_4x4()
        update()
    return stand


# clips, each from attention: the game sets how far through one they are
CLIPS = {'salute': ((1, attention), (9, rising), (17, saluting))}
if KIND == 'officer':
    CLIPS['pin'] = ((1, attention), (13, pinning(0)), (21, pinning(1)))
if KIND == 'trooper':
    # (he salutes with his rifle: it comes up)
    CLIPS['salute'] = ((1, guard()), (9, guard(0.5)), (17, guard(1)))
rig.animation_data_create()
ACTIONS = {}
for clip, stands in CLIPS.items():
    action = rig.animation_data.action = ACTIONS[clip] = bpy.data.actions.new(clip)
    action.use_fake_user = True
    last = {}
    for frame, stand in stands:
        scene.frame_set(frame)
        stand()
        for b in pose:
            if b.name in ('jaw', 'lids'):
                continue            # (the game's own to move)
            # (the short way round from the key before)
            q = b.rotation_quaternion.copy()
            if b.name in last and q.dot(last[b.name]) < 0:
                q.negate()
            b.rotation_quaternion = last[b.name] = q
            b.keyframe_insert('rotation_quaternion', frame=frame)
rig.animation_data.action = ACTIONS['salute']

# ── pictures to check it by ──────────────────────────────────────────────────
if PICTURES:
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in {i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items} else scene.render.engine
    for place, energy, colour, size in (((-2.2, -3.2, 3.2), 190, (1, 0.93, 0.85), 1.2), ((2.8, -1.2, 2.0), 60, (0.55, 0.7, 1), 1.5), ((1.0, 2.8, 2.8), 190, (0.6, 0.75, 1), 1.0)):
        lamp = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA'))
        lamp.data.energy, lamp.data.color, lamp.data.size = energy, colour, size
        lamp.location = place
        lamp.rotation_euler = (Vector((0, 0, 1.1)) - Vector(place)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(lamp)
    scene.world.use_nodes = True
    next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.05, 0.055, 0.07, 1)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 560, 840
    LOOKS = (('full', 1, (-1.1, -4.6, 1.35), (0, 0, 0.93), 70), ('back', 1, (2.2, 4.1, 1.5), (0, 0, 0.93), 70),
                                        ('salute', 17, (-0.9, -2.3, 1.55), (-0.05, 0, 1.35), 70), ('face', 1, (-0.42, -1.15, 1.68), (0, 0, 1.63), 75),
                                        ('rise1', 5, (-0.9, -2.3, 1.55), (-0.05, 0, 1.25), 60), ('rise2', 9, (-0.9, -2.3, 1.55), (-0.05, 0, 1.25), 60), ('rise3', 13, (-0.9, -2.3, 1.55), (-0.05, 0, 1.25), 60),
                                        ('hand', 17, (-0.15, -1.2, 1.66), (-0.13, 0, 1.63), 75), ('under', 17, (-1.0, -0.75, 1.35), (-0.13, 0, 1.63), 75), ('above', 17, (-0.75, -0.8, 2.15), (-0.13, 0, 1.63), 75))
    if KIND == 'officer':
        LOOKS += (('pin1', 13, (-1.9, -1.9, 1.5), (-0.05, -0.25, 1.25), 60), ('pin2', 21, (-1.9, -1.9, 1.5), (-0.05, -0.25, 1.25), 60), ('pin3', 21, (0.9, -1.4, 1.75), (-0.05, -0.5, 1.35), 60), ('speak', 1, (-0.42, -1.15, 1.68), (0, 0, 1.63), 75))
    if MASKED:
        LOOKS += (('helmet', 1, (-0.75, -1.35, 1.72), (0, 0, 1.58), 75), ('side', 1, (-1.5, -0.1, 1.72), (0, 0, 1.58), 75), ('front', 1, (0.0, -1.6, 1.66), (0, 0, 1.56), 75))
    if 'crowd' in LOOK:
        LOOKS = LOOKS[:4]
    if not MASKED:
        LOOKS += tuple((name, 1, (-0.16, -0.62, EYES[2] + 0.04), (0, 0, EYES[2] + SOLE), 75) for name in ('awake', 'blink'))
    for name, frame, eye, to, lens in LOOKS:
        if name == 'speak':
            pose['jaw'].rotation_quaternion = Quaternion((1, 0, 0), 0.0)
        rig.animation_data.action = ACTIONS['pin' if name.startswith('pin') else 'salute']
        scene.frame_set(frame)
        if name == 'speak':
            point('jaw', Vector((0, -0.08, -0.05 - 0.011)))
        if name == 'blink':
            point('lids', Vector((0, -math.cos(LIDS), -math.sin(LIDS))))
        camera.location, camera.data.lens = eye, lens
        camera.rotation_euler = (Vector(to) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(PICTURES, f'{WHO}-{name}.png')
        bpy.ops.render.render(write_still=True)

bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
person.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, WHO + '.glb'), export_format='GLB', use_selection=True, export_image_format='AUTO', export_jpeg_quality=90, export_vertex_color='ACTIVE',
                          export_animation_mode='ACTIONS', export_force_sampling=False, export_optimize_animation_size=False)
print('PERSON', WHO, len(person.data.vertices), 'points', sum(len(f.vertices) - 2 for f in person.data.polygons), 'triangles')

"""The Lambda shuttle's landing legs and boarding ramp, which its model hasn't:
ours, after Return of the Jedi's (a strut under the front of the hull, two heavy
legs aft with splayed feet, a ramp down from under the neck), in headless Blender:

  blender -b --factory-startup --python tools/shuttle-gear.py -- webGL/models/shuttle/shuttle-gear.glb

In the shuttle model's own units (U of ours to a metre, its nose to -Y here), so it
goes straight into it. Each moving part is a node on its own hinge: backdropModels.js
#landingGear moves them, and dresses them in the shuttle's own materials, by name.
"""
import math, sys
import bpy, bmesh
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
U = 1 / 9.3                     # a metre
BELLY, GROUND = -0.487, -0.79    # the hull's underside, and the deck it stands on
DROP = (BELLY - GROUND) / U      # how far its feet are below the hull, in metres
MATERIALS = {}
for name, glow in (('metal', None), ('dark', None), ('glow', (0.85, 0.93, 1.0))):
    m = MATERIALS[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
    if glow:
        shader.inputs['Emission Color'].default_value = (*glow, 1)
        shader.inputs['Emission Strength'].default_value = 1


class Part:
    """things in metres about a hinge, joined into one node"""
    def __init__(self, name, hinge):
        self.name, self.hinge, self.bm = name, hinge, bmesh.new()

    def add(self, points, faces, material='metal', bevel=0.02):
        bm = bmesh.new()
        v = [bm.verts.new(p) for p in points]
        for f in faces:
            bm.faces.new([v[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bevel:
            bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6], offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
        index = list(MATERIALS).index(material)
        for f in bm.faces:
            f.material_index = index
        mesh = bpy.data.meshes.new('part')
        bm.to_mesh(mesh)
        self.bm.from_mesh(mesh)
        bm.free()

    def loft(self, rings, material='metal', bevel=0.02):
        n = len(rings[0])
        points = [p for ring in rings for p in ring]
        faces = [[k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i] for k in range(len(rings) - 1) for i in range(n)]
        self.add(points, faces + [list(range(n))[::-1], [(len(rings) - 1) * n + i for i in range(n)]], material, bevel)

    def box(self, at, size, material='metal', bevel=0.02, top=(1, 1), turn=None):
        (x, y, z), (w, d, h) = at, size
        ring = lambda s, t, k: [Vector((sx * w / 2 * s, sy * d / 2 * t, k)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        rings = [ring(1, 1, -h / 2), ring(*top, h / 2)]
        move = Matrix.Translation(Vector((x, y, z))) @ (turn or Matrix()).to_4x4()
        self.loft([[move @ p for p in r] for r in rings], material, bevel)

    def rod(self, a, b, r, material='metal', sides=12, r2=None, bevel=0.0):
        a, b = Vector(a), Vector(b)
        way = (b - a).normalized()
        side = way.cross(Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0))).normalized()
        up = way.cross(side)
        ring = lambda at, k: [at + side * math.cos(math.tau * i / sides) * k + up * math.sin(math.tau * i / sides) * k for i in range(sides)]
        self.loft([ring(a, r), ring(b, r2 or r)], material, bevel)

    def done(self):
        mesh = bpy.data.meshes.new(self.name)
        self.bm.transform(Matrix.Scale(U, 4))
        self.bm.to_mesh(mesh)
        for m in MATERIALS.values():
            mesh.materials.append(m)
        # laid on from whichever side a face looks to, at about the shuttle's own scale
        uv = mesh.uv_layers.new(name='UVMap')
        for p in mesh.polygons:
            a = max(range(3), key=lambda i: abs(p.normal[i]))
            u, v = {0: (1, 2), 1: (0, 2), 2: (0, 1)}[a]
            for l in p.loop_indices:
                c = mesh.vertices[mesh.loops[l].vertex_index].co
                uv.data[l].uv = c[u] * 1.1 + 0.5, c[v] * 1.1 + 0.5
        thing = bpy.data.objects.new(self.name, mesh)
        thing.location = self.hinge
        scene.collection.objects.link(thing)


# ── the legs aft: a broad knee, a piston, and a foot of four toes ─────────────
for side, name in ((-1, 'right'), (1, 'left')):          # (the nose is to -Y: +X is its left)
    leg = Part(f'leg_{name}', (side * 0.335, 0.43, BELLY))
    sole = -DROP
    out = side * 0.22          # the foot stands a little further out than the hip
    leg.box((0, 0, 0.1), (1.5, 1.9, 0.5), 'dark')
    slab = lambda x, y, z, w, d: [(x - w / 2, y - d / 2, z), (x + w / 2, y - d / 2, z), (x + w / 2, y + d / 2, z), (x - w / 2, y + d / 2, z)]
    leg.loft([slab(0, 0.05, 0.1, 0.95, 1.35), slab(out * 0.25, 0.1, -0.5, 0.86, 1.25), slab(out * 0.7, 0.02, -1.25, 0.62, 0.78), slab(out * 0.8, 0, -1.5, 0.56, 0.62)], 'metal', 0.05)
    # plates and a groove on its outer and inner faces
    for s in (-1, 1):
        leg.box((out * 0.3 + s * 0.44, 0.08, -0.45), (0.1, 0.78, 0.62), 'metal', 0.03)
        leg.box((out * 0.3 + s * 0.48, 0.08, -0.45), (0.08, 0.16, 0.5), 'dark', 0.01)
        leg.rod((out * 0.2 + s * 0.3, -0.72, -0.05), (out * 0.9 + s * 0.16, -0.36, sole + 0.55), 0.055)
        leg.rod((out * 0.2 + s * 0.3, -0.72, -0.05), (out * 0.55 + s * 0.23, -0.54, sole * 0.5), 0.085, 'dark')
        leg.rod((out * 0.2 + s * 0.24, 0.72, -0.1), (out * 0.9 + s * 0.14, 0.34, sole + 0.52), 0.05)
    leg.rod((out * 0.8, 0, -1.4), (out, 0, sole + 0.5), 0.2, 'metal', 16)
    leg.rod((out * 0.8, 0, -1.44), (out * 0.84, 0, -1.6), 0.27, 'dark', 16)
    # the ankle, and the foot
    leg.rod((out - 0.42, 0, sole + 0.48), (out + 0.42, 0, sole + 0.48), 0.19, 'dark', 16, bevel=0.03)
    leg.box((out, 0, sole + 0.34), (0.62, 0.95, 0.34), 'metal', 0.05, (0.75, 0.6))
    for sx in (-1, 1):
        for sy in (-1, 1):
            way = Vector((sx * 0.55, sy * 0.84, 0)).normalized()
            wide = Vector((-way.y, way.x, 0))
            at = Vector((out, 0, 0)) + Vector((sx * 0.14, sy * 0.2, 0))
            ring = lambda far, w, low, high: [at + way * far + wide * s * w + Vector((0, 0, sole + z)) for s, z in ((-1, low), (1, low), (1, high), (-1, high))]
            leg.loft([ring(0, 0.24, 0.10, 0.46), ring(0.5, 0.27, 0.06, 0.34), ring(1.0, 0.24, 0.05, 0.17), ring(1.12, 0.2, 0.05, 0.12)], 'metal', 0.03)
            leg.loft([ring(0.45, 0.31, 0, 0.07), ring(1.2, 0.27, 0, 0.07)], 'dark', 0.015)
            leg.loft([ring(0.1, 0.05, 0.3, 0.52), ring(0.72, 0.05, 0.2, 0.31)], 'dark', 0.01)
    leg.done()
    # its doors, hinged on either side of it
    for s, which in ((-1, 'a'), (1, 'b')):
        door = Part(f'door_{name}_{which}', (side * 0.335 + s * 0.98 * U, 0.43, BELLY - 0.03 * U))
        door.box((-s * 0.48, 0, 0), (0.95, 2.5, 0.07), 'metal', 0.02)
        door.box((-s * 0.48, 0, 0.05), (0.7, 2.1, 0.05), 'dark', 0.01)
        for y in (-0.8, 0, 0.8):
            door.box((-s * 0.45, y, 0.09), (0.75, 0.09, 0.07), 'metal', 0.01)
        door.done()

# ── the strut in front: a piston, its scissor link, and a round foot ──────────
leg = Part('leg_front', (0, -0.115, BELLY))
sole = -DROP
leg.box((0, 0, 0.1), (0.95, 1.0, 0.4), 'dark')
leg.box((0, 0, -0.28), (0.6, 0.66, 0.6), 'metal', 0.05, (1.25, 1.25))
leg.rod((0, 0, -0.4), (0, 0, -1.35), 0.22, 'metal', 16)
leg.rod((0, 0, -1.25), (0, 0, -1.42), 0.28, 'dark', 16)
leg.rod((0, 0, -1.3), (0, 0, sole + 0.2), 0.15, 'metal', 16)
for s in (-1, 1):
    leg.rod((s * 0.13, 0.26, -1.3), (s * 0.1, 0.62, -1.72), 0.05, 'metal', 8)
    leg.rod((s * 0.1, 0.62, -1.72), (s * 0.13, 0.2, sole + 0.32), 0.05, 'metal', 8)
    leg.rod((s * 0.3, -0.2, -0.45), (s * 0.24, -0.16, sole + 0.24), 0.045, 'dark', 8)
leg.rod((-0.2, 0.62, -1.72), (0.2, 0.62, -1.72), 0.07, 'dark', 10)
leg.rod((-0.3, 0, sole + 0.3), (0.3, 0, sole + 0.3), 0.14, 'dark', 14)
ring = lambda r, z: [(math.cos(math.tau * i / 16) * r * 0.9, math.sin(math.tau * i / 16) * r * 1.15, sole + z) for i in range(16)]
leg.loft([ring(0.62, 0), ring(0.62, 0.07)], 'dark', 0)
leg.loft([ring(0.56, 0.07), ring(0.5, 0.15), ring(0.24, 0.32)], 'metal', 0.01)
leg.done()
for s, which in ((-1, 'a'), (1, 'b')):
    door = Part(f'door_front_{which}', (s * 0.56 * U, -0.115, BELLY - 0.03 * U))
    door.box((-s * 0.27, 0, 0), (0.53, 1.3, 0.06), 'metal', 0.02)
    door.box((-s * 0.27, 0, 0.045), (0.36, 1.0, 0.04), 'dark', 0.01)
    door.done()

# ── the ramp: as it lies shut, flat under the neck; its hinge at the hull ─────
LONG, WIDE = 5.5, 1.66
ramp = Part('ramp', (0, -0.245, BELLY + 0.012))
ramp.box((0, -LONG / 2, 0), (WIDE, LONG, 0.13), 'metal', 0.02)
ramp.add([(x, y, z) for x in (-WIDE / 2, WIDE / 2) for y, z in ((-LONG, -0.065), (-LONG - 0.28, 0.0), (-LONG, 0.065))], [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]], 'dark', 0)
ramp.box((0, -LONG / 2, 0.075), (WIDE - 0.42, LONG - 0.3, 0.03), 'dark', 0)
for i in range(17):
    ramp.box((0, -0.35 - i * 0.3, 0.10), (WIDE - 0.5, 0.06, 0.04), 'metal', 0.006)
for s in (-1, 1):
    ramp.box((s * (WIDE / 2 - 0.05), -LONG / 2, 0.13), (0.1, LONG, 0.2), 'metal', 0.02)
    ramp.box((s * (WIDE / 2 - 0.155), -LONG / 2, 0.09), (0.05, LONG - 0.5, 0.05), 'glow', 0)
    ramp.rod((s * (WIDE / 2 - 0.25), 0.02, 0), (s * (WIDE / 2 + 0.05), 0.02, 0), 0.14, 'dark', 12)
    for i in range(4):           # ribs on its underside
        ramp.box((s * 0.42, -0.9 - i * 1.25, -0.09), (0.5, 0.8, 0.07), 'dark', 0.02)
ramp.done()
# and what it uncovers: the way in, lit
way = Part('hatch', (0, -0.245, BELLY + 0.026))
way.box((0, -2.35, 0), (WIDE - 0.1, 4.5, 0.04), 'dark', 0)
for s in (-1, 1):
    way.box((s * 0.6, -2.35, -0.03), (0.12, 4.1, 0.04), 'glow', 0)
for i in range(5):
    way.box((0, -0.5 - i * 0.92, -0.03), (0.95, 0.5, 0.05), 'metal', 0.01)
way.done()

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False)
print('GEAR', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects}, 'stands at', GROUND)

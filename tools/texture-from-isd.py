"""Texture a ship model with the ISD's own plating, baked into one set of maps.

For models that come untextured (an STL converted to .glb, say): the ISD's
deck plating goes on faces that look up or down, and its trench machinery,
with the lit windows, on the walls. Both are box projected from the model's
own space, so they follow its surfaces without a UV layout of their own, then
baked, with short-range ambient occlusion, into colour, normal and emissive
maps on a fresh UV layout, as three.js r119 can't box project. The result is
a GLB with one material and three JPEG textures.

Run it with Blender (4.2 or later; made on 5.0) from the repo root:

    blender -b --factory-startup --python tools/texture-from-isd.py -- \
        IN.glb OUT.glb --tile 4 [--res 4096] [--isd webGL/models/destroyer/isd.glb] \
        [--preview path/prefix]

  IN.glb     the model: one mesh, nose to -Z as the game's files are
  OUT.glb    where to write the textured model
  --tile     how many of the model's units one tile of plating covers: the
             panels' size. Keep the panels about the same real size on every
             ship: the VSD (900 m, 10.2 units long) used 4.08 and the escort
             carrier (500 m, 20 long) 12.
  --res      the baked maps' size in pixels (4096: at 2048 the panels blur)
  --isd      the model the plating comes from
  --preview  also render two views of the result, to PREFIX-wide.png and
             PREFIX-close.png

It prints UVFILL (the share of the maps the model covers) and PX_PER_UNIT;
a panel needs about 10 pixels to read as one (tile / 68 * PX_PER_UNIT).
Baking takes a minute or two on the CPU.
"""
import argparse
import json
import math
import os
import struct
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ap = argparse.ArgumentParser(prog="texture-from-isd.py")
ap.add_argument("src")
ap.add_argument("out")
ap.add_argument("--tile", type=float, required=True)
ap.add_argument("--res", type=int, default=4096)
ap.add_argument("--isd", default="webGL/models/destroyer/isd.glb")
ap.add_argument("--preview")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
tile, res = args.tile, args.res
work = tempfile.mkdtemp(prefix="isd-plating-")

# --- the ISD's maps, straight out of its GLB (named Mat_<part>_<kind>)
with open(args.isd, "rb") as f:
    data = f.read()
json_len = struct.unpack_from("<I", data, 12)[0]
gltf = json.loads(data[20:20 + json_len])
bin_start = 20 + json_len + 8
isd_images = {}
for im in gltf["images"]:
    view = gltf["bufferViews"][im["bufferView"]]
    start = bin_start + view.get("byteOffset", 0)
    isd_images[im["name"]] = data[start:start + view["byteLength"]]


def crop(part, kind, x0, y0, w, h, name):
    """A piece of one of the ISD's maps (x0, y0 from its top left)."""
    raw = os.path.join(work, "Mat_%s_%s.png" % (part, kind))
    with open(raw, "wb") as f:
        f.write(isd_images["Mat_%s_%s" % (part, kind)])
    im = bpy.data.images.load(raw)
    W, H = im.size
    a = np.array(im.pixels[:], np.float32).reshape(H, W, 4)[::-1][y0:y0 + h, x0:x0 + w][::-1].copy()
    bpy.data.images.remove(im)
    img = bpy.data.images.new(name, w, h)
    img.pixels = a.ravel()
    path = os.path.join(work, name + ".png")
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path)
    if kind == "normal":
        out.colorspace_settings.name = 'Non-Color'
    return out


bpy.ops.wm.read_factory_settings(use_empty=True)
# clean squares from inside the atlases' islands, clear of their padding
deck_c = crop("Top_Deck_Final", "baseColor", 256, 256, 1024, 1024, "deck_color")
deck_n = crop("Top_Deck_Final", "normal", 256, 256, 1024, 1024, "deck_normal")
tr_c = crop("Trench_Side", "baseColor", 0, 0, 1536, 768, "trench_color")
tr_n = crop("Trench_Side", "normal", 0, 0, 1536, 768, "trench_normal")
tr_e = crop("Trench_Side", "emissive", 0, 0, 1536, 768, "trench_emissive")

# --- the model, with a fresh UV layout packed tight
bpy.ops.import_scene.gltf(filepath=args.src)
o = next(x for x in bpy.data.objects if x.type == 'MESH')
for x in list(bpy.data.objects):
    if x is not o:
        bpy.data.objects.remove(x)
bpy.context.view_layer.objects.active = o
o.select_set(True)
o.data.materials.clear()
while o.data.uv_layers:
    o.data.uv_layers.remove(o.data.uv_layers[0])
o.data.uv_layers.new(name="UVMap")
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0)
bpy.ops.uv.select_all(action="SELECT")
try:
    bpy.ops.uv.pack_islands(margin=0.0015, rotate=True, shape_method="CONCAVE")
except TypeError:
    bpy.ops.uv.pack_islands(margin=0.0015, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

bm = bmesh.new()
bm.from_mesh(o.data)
uvl = bm.loops.layers.uv.active
uv_area = sum(abs(sum(l[uvl].uv.x * l.link_loop_next[uvl].uv.y - l.link_loop_next[uvl].uv.x * l[uvl].uv.y
                      for l in f.loops)) / 2 for f in bm.faces)
area = sum(f.calc_area() for f in bm.faces)
bm.free()
print("UVFILL %.3f  PX_PER_UNIT %.0f" % (uv_area, res * math.sqrt(uv_area / area)))

# --- the projected material: deck up and down, trench on the walls
m = bpy.data.materials.new("Hull")
m.use_nodes = True
N, L = m.node_tree.nodes, m.node_tree.links
bsdf = next(n for n in N if n.type == "BSDF_PRINCIPLED")
coords = N.new("ShaderNodeTexCoord")


def mapping(sx, sy, sz):
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (sx, sy, sz)
    L.new(coords.outputs["Object"], mp.inputs["Vector"])
    return mp


def projected(img, mp):
    t = N.new("ShaderNodeTexImage")
    t.image, t.projection, t.projection_blend, t.extension = img, 'BOX', 0.25, 'MIRROR'
    L.new(mp.outputs["Vector"], t.inputs["Vector"])
    return t


mp_deck = mapping(1 / tile, 1 / tile, 1 / tile)
mp_trench = mapping(1 / tile, 1 / tile, 2 / tile)   # the trench strip is 2:1, long along the ship
dc, dn = projected(deck_c, mp_deck), projected(deck_n, mp_deck)
tc, tn, te = projected(tr_c, mp_trench), projected(tr_n, mp_trench), projected(tr_e, mp_trench)

# wall: 1 on faces that look sideways, 0 on those that look up or down
geo = N.new("ShaderNodeNewGeometry")
sep = N.new("ShaderNodeSeparateXYZ")
L.new(geo.outputs["Normal"], sep.inputs[0])
up = N.new("ShaderNodeMath")
up.operation = 'ABSOLUTE'
L.new(sep.outputs["Z"], up.inputs[0])
wall_map = N.new("ShaderNodeMapRange")
wall_map.inputs["From Min"].default_value = 0.75
wall_map.inputs["From Max"].default_value = 0.55
L.new(up.outputs[0], wall_map.inputs["Value"])
wall = wall_map.outputs["Result"]

contrast = N.new("ShaderNodeBrightContrast")   # the deck's panels, a little bolder
contrast.inputs["Contrast"].default_value = 0.45
L.new(dc.outputs["Color"], contrast.inputs["Color"])


def mix(a, b):
    mx = N.new("ShaderNodeMix")
    mx.data_type = 'RGBA'
    L.new(wall, mx.inputs["Factor"])
    L.new(a, mx.inputs[6])
    L.new(b, mx.inputs[7])
    return mx.outputs[2]


L.new(mix(contrast.outputs["Color"], tc.outputs["Color"]), bsdf.inputs["Base Color"])
nmap = N.new("ShaderNodeNormalMap")
nmap.uv_map = "UVMap"
L.new(mix(dn.outputs["Color"], tn.outputs["Color"]), nmap.inputs["Color"])
L.new(nmap.outputs[0], bsdf.inputs["Normal"])
glow = N.new("ShaderNodeMath")
glow.operation = 'MULTIPLY'
L.new(wall, glow.inputs[0])
L.new(te.outputs["Color"], glow.inputs[1])
L.new(glow.outputs[0], bsdf.inputs["Emission Strength"])
bsdf.inputs["Emission Color"].default_value = (1.0, 0.93, 0.8, 1)
o.data.materials.append(m)

# --- bake
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 4
sc.render.bake.margin = 8


def bake(kind, name, non_color, **kw):
    img = bpy.data.images.new(name, res, res, alpha=False)
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    t = N.new("ShaderNodeTexImage")
    t.image = img
    for n in N:
        n.select = False
    t.select = True
    N.active = t
    bpy.ops.object.bake(type=kind, **kw)
    N.remove(t)
    return img


color = bake('DIFFUSE', "hull_color", False, pass_filter={'COLOR'})
sc.cycles.samples = 48
if not sc.world:
    sc.world = bpy.data.worlds.new("AOWorld")
sc.world.light_settings.distance = 0.12 * tile   # occlusion from nearby parts only
ao = bake('AO', "hull_ao", True)
sc.cycles.samples = 4
px = np.array(color.pixels[:], np.float32).reshape(-1, 4)
px[:, :3] *= 0.35 + 0.65 * np.array(ao.pixels[:], np.float32).reshape(-1, 4)[:, :1]
color.pixels = px.ravel()
normal = bake('NORMAL', "hull_normal", True, normal_space='TANGENT')
emissive = bake('EMIT', "hull_emissive", False)
print("BAKED")

# --- the final material: the baked maps only
f = bpy.data.materials.new("Hull")
f.use_nodes = True
FN, FL = f.node_tree.nodes, f.node_tree.links
pb = next(n for n in FN if n.type == "BSDF_PRINCIPLED")


def texture(img):
    t = FN.new("ShaderNodeTexImage")
    t.image = img
    return t.outputs["Color"]


FL.new(texture(color), pb.inputs["Base Color"])
nm = FN.new("ShaderNodeNormalMap")
FL.new(texture(normal), nm.inputs["Color"])
FL.new(nm.outputs[0], pb.inputs["Normal"])
FL.new(texture(emissive), pb.inputs["Emission Color"])
pb.inputs["Emission Strength"].default_value = 1.0
pb.inputs["Metallic"].default_value = 0.3
pb.inputs["Roughness"].default_value = 0.6
o.data.materials.clear()
o.data.materials.append(f)
bpy.ops.export_scene.gltf(filepath=args.out, export_format='GLB', export_yup=True,
                          export_image_format='JPEG', export_jpeg_quality=90)
print("EXPORTED", args.out)

# --- optional preview renders
if args.preview:
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    size = max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3))
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", 'SUN'))
    sun.rotation_euler = (0.9, 0.2, 0.7)
    sun.data.energy = 3.5
    sc.collection.objects.link(sun)
    sc.world.use_nodes = True
    next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.03, 0.03, 0.04, 1)
    sc.render.resolution_x, sc.render.resolution_y = 1200, 700
    for tag, at, aim in (("wide", (0.85, 0.85, 0.55), (0, 0, 0)), ("close", (0.35, -0.05, 0.12), (0, -0.25, 0.05))):
        cam.location = Vector(at) * size
        cam.rotation_euler = (Vector(aim) * size - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = "%s-%s.png" % (args.preview, tag)
        bpy.ops.render.render(write_still=True)

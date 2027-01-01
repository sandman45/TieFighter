# The assault transport (webGL/models/assault-transport) from Daniel's Gamma-class
# Assault Shuttle on Sketchfab (CC BY 4.0; README's credits): flat faces merged, the
# guns and engine bells thinned, nose to +Z, less metallic. In headless Blender:
#   blender -b --python tools/assault-transport.py -- <download>/scene.gltf <out>.glb
import bpy,sys,math
from mathutils import Vector
src,out=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
ms=[o for o in bpy.data.objects if o.type=='MESH']
for o in ms:
    mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
    if o.data.materials[0].name=='BlueEngineGlow':
        import collections
        V=[mw@v.co for v in o.data.vertices]
        g=collections.defaultdict(list)
        for v in V: g[-1 if v.x<-3 else 1 if v.x>3 else 0].append(v)
        for k,l in g.items():
            lo=Vector(map(min,zip(*l)));hi=Vector(map(max,zip(*l))); print('GLOW',k,(lo+hi)/2,hi-lo)
for m in bpy.data.materials:
    n=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if n: print('MAT',m.name,[round(x,3) for x in n.inputs['Base Color'].default_value],'metal',n.inputs['Metallic'].default_value,'rough',n.inputs['Roughness'].default_value,'emit',n.inputs['Emission Color'].default_value[:],n.inputs['Emission Strength'].default_value)
bpy.ops.object.select_all(action='DESELECT')
for o in [o for o in bpy.data.objects if o.type!='MESH']: bpy.data.objects.remove(o)
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active=ms[0]; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for o in ms:
    n=sum(len(p.vertices)-2 for p in o.data.polygons)
    bpy.context.view_layer.objects.active=o
    if n>1000:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0005); bpy.ops.object.mode_set(mode='OBJECT')
        d=o.modifiers.new('flat','DECIMATE'); d.decimate_type='DISSOLVE'; d.angle_limit=math.radians(1); bpy.ops.object.modifier_apply(modifier='flat')
        bb=[o.matrix_world@Vector(c) for c in o.bound_box]; ext=[max(q)-min(q) for q in zip(*bb)]; print('P',o.name,n,[round(e,1) for e in ext],[round((max(q)+min(q))/2,1) for q in zip(*bb)])
        if max(ext)<12 or o.name=='Object_6':
            d=o.modifiers.new('c','DECIMATE'); d.ratio=.3 if max(ext)<12 else .35; bpy.ops.object.modifier_apply(modifier='c')
        d=o.modifiers.new('tri','TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='tri')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(25))
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=ms[0]; bpy.ops.object.join()
o=bpy.context.object; o.name='AssaultTransport'
o.rotation_mode='XYZ'; o.rotation_euler=(0,0,math.pi); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.transform_apply(location=False,rotation=True,scale=False)   # nose to +Z in the file, as the other models'
for m in o.data.materials:   # nothing in the game for bare metal to reflect
    n=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); n.inputs['Metallic'].default_value=min(.25,n.inputs['Metallic'].default_value)
while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
print('TRIS',sum(len(p.vertices)-2 for p in o.data.polygons),o.dimensions)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_animations=False)

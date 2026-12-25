"""Makes public/data/body.glb, the player's body, from Male_Adult_04 of the Microsoft Rocketbox avatars (MIT).

Source: https://github.com/microsoft/Microsoft-Rocketbox, folder Assets/Avatars/Adults/Male_Adult_04.
Run inside Blender with BODY_SRC set to that folder. The mesh is made four times finer. The head becomes a separate mesh
that casts a shadow and shows in mirrors, and the bones of the face are folded into it.
"""
import bpy, os, bmesh
SRC = os.environ['BODY_SRC']; OUT = os.environ.get('BODY_OUT', 'public/data/body.glb')
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.fbx(filepath=f'{SRC}/Export/Male_Adult_04.fbx')
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); ob = next(o for o in bpy.data.objects if o.type == 'MESH')
KEEP = {'Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'} | {f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0', *(f'Finger{f}{j}' for f in range(5) for j in ('', 1, 2)))}
bone = {b.name: b for b in arm.data.bones}; short = lambda n: n.replace('Bip01 ', '')
def target(n):
    b = bone[n]
    while short(b.name) not in KEEP: b = b.parent
    return b.name
names = [g.name for g in ob.vertex_groups]; to = {i: names.index(target(n)) if target(n) in names else ob.vertex_groups.new(name=target(n)).index for i, n in enumerate(names) if n in bone}; names = [g.name for g in ob.vertex_groups]
bm = bmesh.new(); bm.from_mesh(ob.data); dl = bm.verts.layers.deform.verify()
for v in bm.verts:
    w = {}
    for g, x in v[dl].items(): w[to.get(g, g)] = w.get(to.get(g, g), 0) + x
    v[dl].clear()
    for g, x in w.items(): v[dl][g] = x
mats = [m.name for m in ob.data.materials]; body = next(i for i, m in enumerate(mats) if 'body' in m)
hb = bm.copy(); bmesh.ops.delete(hb, geom=[f for f in hb.faces if f.material_index == body], context='FACES'); hm = ob.data.copy(); hm.name = 'head'; hb.to_mesh(hm); hb.free()
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != body], context='FACES'); bm.to_mesh(ob.data); bm.free()
head = ob.copy(); head.data = hm; head.name = 'head'; bpy.context.collection.objects.link(head); ob.name = 'body'
mat = bpy.data.materials.new('body'); mat.use_nodes = True; nt = mat.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = 0.8
for f, col in (('color', True), ('normal', False)):
    im = bpy.data.images.load(f'{SRC}/Textures/m006_body_{f}.tga'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im
    if col: nt.links.new(t.outputs[0], b.inputs['Base Color'])
    else: im.colorspace_settings.name = 'Non-Color'; n = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], n.inputs['Color']); nt.links.new(n.outputs[0], b.inputs['Normal'])
def skin(name, file, size, hair=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = 0.6
    im = bpy.data.images.load(f'{SRC}/Textures/{file}.tga'); im.scale(size, size); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.links.new(t.outputs[0], b.inputs['Base Color'])
    if hair: nt.links.new(t.outputs[1], b.inputs['Alpha'])
    return m
faces = [0 if 'head' in mats[p.material_index] else 1 for p in head.data.polygons]
ob.data.materials.clear(); ob.data.materials.append(mat); head.data.materials.clear(); head.data.materials.append(skin('face', 'm006_head_color', 1024)); head.data.materials.append(skin('hair', 'm006_opacity_color', 512, True))
for p in ob.data.polygons: p.material_index = 0; p.use_smooth = True
for p, i in zip(head.data.polygons, faces): p.material_index = i; p.use_smooth = True
s = ob.modifiers.new('fine', 'SUBSURF'); s.levels = 1; s.boundary_smooth = 'PRESERVE_CORNERS'; bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_move_to_index(modifier='fine', index=0); bpy.ops.object.modifier_apply(modifier='fine')
# two extra bones down each forearm and one in each upper arm, so a turn of the hand spreads along the sleeve instead of wringing it
TWIST = {'Forearm': ('Hand', [('ForeTwist', 0.5), ('ForeTwist1', 1.0)]), 'UpperArm': ('Forearm', [('UpTwist', 0.0)])}
for side in 'LR':
    for limb, (end, parts) in TWIST.items():
        src = ob.vertex_groups[f'Bip01 {side} {limb}']; W = arm.matrix_world; a0 = W @ bone[f'Bip01 {side} {limb}'].head_local; a1 = W @ bone[f'Bip01 {side} {end}'].head_local; ax = a1 - a0; made = [ob.vertex_groups.new(name=f'Bip01 {side} {n}') for n, _ in parts]
        for v in ob.data.vertices:
            w = next((g.weight for g in v.groups if g.group == src.index), 0)
            if w < 1e-4: continue
            t = max(0, min(1, (ob.matrix_world @ v.co - a0).dot(ax) / ax.dot(ax)))
            if limb == 'Forearm': k = min(1, t * 2); m = max(0, t * 2 - 1); share = [(src, 1 - k), (made[0], k - m), (made[1], m)]
            else: k = max(0, 1 - t * 1.6); share = [(src, 1 - k), (made[0], k)]
            for g, x in share: g.add([v.index], w * x, 'REPLACE')
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for e in list(arm.data.edit_bones):
    if short(e.name) not in KEEP: arm.data.edit_bones.remove(e)
for side in 'LR':
    for limb, (end, parts) in TWIST.items():
        e = arm.data.edit_bones[f'Bip01 {side} {limb}']; tip = arm.data.edit_bones[f'Bip01 {side} {end}'].head.copy()
        for n, t in parts: x = arm.data.edit_bones.new(f'Bip01 {side} {n}'); x.matrix = e.matrix.copy(); x.length = e.length * 0.3; x.translate((tip - e.head) * t); x.parent = e; x.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
bpy.ops.object.select_all(action='DESELECT')
for o in list(bpy.data.objects):
    if o.type == 'EMPTY': bpy.data.objects.remove(o)
for o in (arm, ob, head): o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_image_format='WEBP', export_image_quality=88, export_animations=False, export_tangents=False, export_yup=True)
result = {'body': len(ob.data.vertices), 'head': len(head.data.vertices), 'kb': os.path.getsize(OUT) // 1024, 'scale': [round(x, 4) for x in arm.matrix_world.to_scale()]}

"""Blender inspection helpers. Render only in a scratch scene."""

from mathutils.bvhtree import BVHTree


def pose(name, t):
    p, axis, limit = moves[name]
    ob = bpy.data.objects[name]
    v = V(blender([int(c == axis) for c in "XYZ"]))
    ob.location = blender(p)
    if abs(limit) < 1:
        ob.location += v * limit * t
    else:
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = Matrix.Rotation(radians(limit * t), 3, v).to_quaternion()


def collisions(n=36):
    scene = bpy.context.scene

    def tree(o):
        return BVHTree.FromPolygons(
            [o.matrix_world @ v.co for v in o.data.vertices],
            [list(t.vertices) for t in o.data.loop_triangles],
            all_triangles=True,
        )

    bpy.context.view_layer.update()
    closed = {o.name: tree(o) for o in scene.objects}
    hits = {}
    for step in range(n + 1):
        for name in moves:
            if moves[name][1] != "-":
                pose(name, step / n)
        bpy.context.view_layer.update()
        trees = {}
        for o in scene.objects:
            if moves[o.name][1] == "-":
                continue
            b = tree(o)
            for k, v in list(closed.items()) + list(trees.items()):
                if k == o.name or (k == "toilet_lid" and o.name == "toilet_seat"):
                    continue
                pairs = b.overlap(v)
                if pairs:
                    pos = o.matrix_world @ o.data.vertices[o.data.loop_triangles[pairs[0][0]].vertices[0]].co
                    hits.setdefault(o.name + "/" + k, []).append(
                        (step, len(pairs), tuple(round(c, 3) for c in pos))
                    )
            trees[o.name] = b
    return {k: (v[0], v[-1]) for k, v in hits.items()}


def previews(folder):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 5
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 424
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("studio")
    scene.world.color = (0.052, 0.07, 0.124)
    bpy.ops.object.camera_add()
    cam = bpy.context.object
    scene.camera = cam

    def light(p, w, size, color):
        bpy.ops.object.light_add(type="AREA", location=blender(p))
        ob = bpy.context.object
        ob.data.energy = w
        ob.data.size = size
        ob.data.color = color

    def shot(label, p, target, lens, opened=()):
        for name in moves:
            if moves[name][1] != "-":
                pose(name, int(name in opened))
        cam.location = blender(p)
        cam.rotation_euler = (V(blender(target)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        scene.render.filepath = str(folder) + "/" + label + ".png"
        bpy.ops.render.render(write_still=True)

    def backdrop(x, z, w, d, h, y):
        bpy.ops.mesh.primitive_cube_add(size=1, location=blender((x, y, z)))
        ob = bpy.context.object
        ob.dimensions = (w, d, h)
        ob.data.materials.append(mats[L])

    backdrop(0, -14, 20, 12, 0.1, 0.31)
    if room == "kitchen":
        light((4.18, 2.98, -11.33), 92, 1.55, (1, 0.83, 0.64))
        light((2.48, 2.83, -12.92), 72, 1.1, (0.62, 0.8, 1))
        light((5.24, 2.62, -13.2), 36, 1, (1, 0.8, 0.65))
        backdrop(4, -10.11, 7, 0.1, 4, 2)
        backdrop(6.29, -12, 0.1, 5, 4, 2)
        shot("kitchen", (1.4, 1.94, -13.82), (4.21, 1.34, -11.48), 19)
        shot("sink", (2.53, 1.94, -11.15), (2.875, 1.32, -10.46), 29)
        shot("drawer", (1.89, 1.89, -11.64), (2.12, 1.1, -10.895), 36, ["drawer_south_1"])
        shot("oven", (4.55, 1.4, -11.89), (5.65, 0.868, -12.16), 31, ["door_oven"])
        shot("fridge", (4.131, 1.74, -12.635), (5.46, 1.29, -13.487), 21, ["door_fridge", "door_freezer"])
        shot("range", (4.315, 1.94, -12.61), (5.909, 1.53, -11.898), 22, ["door_upper_2"])
        shot("shelves", (4.92, 1.94, -10.71), (6.036, 2.36, -10.99), 27, ["door_upper_2", "door_upper_3"])
    else:
        light((-1.53, 2.61, -15.77), 62, 0.7, (1, 0.86, 0.74))
        light((0.19, 2.68, -17.31), 18, 0.65, (0.68, 0.84, 1))
        backdrop(0.79, -16, 0.1, 5, 4, 2)
        backdrop(-2.19, -16, 0.1, 5, 4, 2)
        backdrop(-0.7, -17.89, 4, 0.1, 4, 2)
        shot("bath", (-0.413, 1.94, -14.18), (-0.74, 1.033, -16.22), 16)
        shot("tub", (0.016, 1.94, -16.578), (-0.07, 0.737, -17.424), 24)
        shot("toilet", (-0.51, 1.94, -15.265), (0.335, 0.86, -15.9), 36, ["toilet_lid"])
        shot("vanity", (-0.737, 1.94, -15.86), (-1.86, 1.17, -15.6), 32)
        shot("rail", (-0.62, 1.94, -15.53), (0.61, 1.23, -14.98), 35)

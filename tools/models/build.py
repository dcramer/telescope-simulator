"""Run in a fresh Blender scene. Geometry is specified in game metres."""

import bpy, json
from pathlib import Path
from mathutils import Vector as V, Matrix
from math import sin, cos, pi, radians
from collections import defaultdict

here = Path(__file__).resolve().parent
out = here.parents[1] / "public/models"
out.mkdir(exist_ok=True, parents=True)
N, S, C, P, G, B, A, W, D, O, T, L, H, R, U = (
    "navy_paint brushed_steel stone_counter china glass black_enamel brass oak rubber orange teal linen amber red water".split()
)
mats = {}


def material(name, color, rough=0.4, metal=0, alpha=1):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    rgb = tuple((c / 255) ** 2.2 for c in bytes.fromhex(color))
    m.diffuse_color = (*rgb, alpha)
    for k, val in [("Base Color", (*rgb, 1)), ("Metallic", metal), ("Roughness", rough), ("Alpha", alpha)]:
        bs.inputs[k].default_value = val
    mats[name] = m


def palette():
    for args in [
        (N, "23394b", 0.32),
        (S, "c3c9cc", 0.27, 0.86),
        (C, "dedbd2", 0.29),
        (P, "faf9f4", 0.18),
        (G, "89adb4", 0.1, 0.12, 0.24),
        (B, "212629", 0.25, 0.32),
        (A, "e6b573", 0.3, 0.83),
        (W, "bb8457", 0.45),
        (D, "232223", 0.7),
        (O, "ff9014", 0.54),
        (T, "387474"),
        (L, "e1dacf", 0.92),
        (H, "884522"),
        (R, "b33b26"),
        (U, "81babc", 0.08, 0.05, 0.62),
    ]:
        material(*args)


def frame(x=0, y=0, z=0, angle=0):
    global origin, rot
    origin = V((x, y, z))
    rot = Matrix.Rotation(radians(angle), 3, "Y")


def world(p):
    return origin + rot @ V(p)


def node(name=None, p=(0, 0, 0), axis="-", limit=0):
    global current
    current = name or room + "_static"
    if name:
        moves[name] = ([round(v, 5) for v in world(p)], axis, limit)


def mesh(m, verts, faces):
    vs, fs, ms = parts[current]
    n = len(vs)
    vs.extend(world(p) for p in verts)
    fs.extend(tuple(n + i for i in f) for f in faces)
    ms.extend([m] * len(faces))


def loft(m, rows, cap=True, loop=False):
    n = len(rows[0])
    fs = []
    for j in range(len(rows) - 1 + loop):
        a = j * n
        b = (a + n) % (n * len(rows))
        for i in range(n):
            k = (i + 1) % n
            fs.append((a + i, b + i, b + k, a + k))
    if cap and not loop:
        fs.extend([tuple(range(n)), tuple(range(n * len(rows) - 1, n * (len(rows) - 1) - 1, -1))])
    mesh(m, [v for row in rows for v in row], fs)


def rect(x, y, z, w, d, r, k):
    if r == 0:
        return [(x + i * w / 2, y, z + j * d / 2) for i, j in [(1, 1), (-1, 1), (-1, -1), (1, -1)]]
    return [
        (x + i * (w / 2 - r) + r * cos(a), y, z + j * (d / 2 - r) + r * sin(a))
        for q, (i, j) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
        for t in range(k + 1)
        for a in [(q + t / k) * pi / 2]
    ]


def shell(m, x, z, profile, k=5, loop=False):
    loft(m, [rect(x, y, z, w, d, r, k) for y, w, d, r in profile], loop=loop)


def box(m, x, y, z, w, h, d, b=0.001, k=1, r=None):
    b = min(b, min(w, h, d) * 0.45)
    if not b:
        return shell(m, x, z, [(y - h / 2, w, d, 0), (y + h / 2, w, d, 0)])
    r = min(r or b * 1.2, min(w, d) * 0.49)
    shell(
        m,
        x,
        z,
        [(y + s * (h / 2 - t), w - 2 * t, d - 2 * t, r - t) for s, t in [(-1, b), (-1, 0), (1, 0), (1, b)]],
        k,
    )


def circle(p, u, v, n):
    return [V(p) + u * cos(i * 2 * pi / n) + v * sin(i * 2 * pi / n) for i in range(n)]


def basis(a):
    a = V(a).normalized()
    u = V((1, 0, 0)) if abs(a.x) < 0.9 else V((0, 0, 1))
    v = u.cross(a).normalized()
    return a, a.cross(v), v


def turn(m, p, profile, n=24, axis=(0, 1, 0), scale=(1, 1), loop=False):
    a, u, v = basis(axis)
    loft(m, [circle(V(p) + a * h, u * r * scale[0], v * r * scale[1], n) for h, r in profile], loop=loop)


def rod(m, p, q, r, n=12):
    a = V(q) - V(p)
    turn(m, p, [(0, r), (a.length, r)], n, a)


def tube(m, path, r, n=10):
    rows = []
    for i, p in enumerate(path):
        a = V(path[min(i + 1, len(path) - 1)]) - V(path[max(i - 1, 0)])
        if not i:
            a, u, v = basis(a)
        else:
            a.normalize()
            v = u.cross(a).normalized()
            u = a.cross(v)
        rows.append(circle(p, u * r, v * r, n))
    loft(m, rows)


def ball(m, p, r, scale=(1, 1, 1), n=16):
    turn(
        m,
        p,
        [(r * sin(a) * scale[1], r * cos(a)) for i in range(11) for a in [(i - 5) * 0.308]],
        n,
        scale=(scale[0], scale[2]),
    )


def screw(x, y, z):
    rod(S, (x, y, z), (x, y, z - 0.002), 0.004, 10)
    box(D, x, y, z - 0.0021, 0.005, 0.001, 0.0003, 0)


def drain(x, y, z, r):
    turn(S, (x, y, z), [(0, r), (0.002, r), (0.003, r * 0.93), (0.002, r * 0.78), (0.001, r * 0.7)], 32)
    for i in range(12):
        a = i * pi / 6
        p = (x + r * 0.53 * cos(a), y + 0.001, z + r * 0.53 * sin(a))
        rod(D, p, (p[0], y + 0.0015, p[2]), r * 0.09, 8)
    turn(S, (x, y, z), [(0.001, r * 0.21), (0.005, r * 0.2), (0.006, r * 0.16)], 12)


def tap(name, x, y, z, sign=1):
    turn(
        S,
        (x, y, z),
        [
            (0, 0.033),
            (0.005, 0.033),
            (0.008, 0.026),
            (0.116, 0.026),
            (0.119, 0.019),
            (0.13, 0.019),
            (0.132, 0.014),
        ],
    )
    tube(
        S,
        [(x, y + 0.13, z)]
        + [(x, y + 0.259 + 0.087 * sin(i * pi / 16), z - 0.087 + 0.087 * cos(i * pi / 16)) for i in range(17)]
        + [(x, y + 0.215, z - 0.174)],
        0.013,
        16,
    )
    turn(S, (x, y + 0.202, z - 0.174), [(0, 0.014), (0.002, 0.015), (0.014, 0.015), (0.016, 0.013)])
    rod(D, (x, y + 0.201, z - 0.174), (x, y + 0.202, z - 0.174), 0.011)
    rod(S, (x, y + 0.08, z), (x + 0.044, y + 0.08, z), 0.022)
    node("tap_" + name + "_lever", (x + 0.044, y + 0.08, z), "X" if name == "kitchen" else "Z", -40 * sign)
    turn(S, (x + 0.045, y + 0.08, z), [(0, 0.022), (0.018, 0.022), (0.02, 0.02)], 20, (1, 0, 0))
    rod(S, (x + 0.055, y + 0.095, z), (x + 0.055, y + 0.188, z), 0.006)
    node()


def blender(p):
    return (p[0], -p[2], p[1])


def assemble():
    for name, (vs, fs, ms) in parts.items():
        pivot = V(moves[name][0])
        data = bpy.data.meshes.new(name)
        data.from_pydata([blender(v - pivot) for v in vs], [], fs)
        used = list(dict.fromkeys(ms))
        for m in used:
            data.materials.append(mats[m])
        uv = data.uv_layers.new()
        data.update()
        for f, m in zip(data.polygons, ms):
            f.material_index = used.index(m)
            f.use_smooth = True
            if m in (N, W, C, L, S, T):
                a = max(range(3), key=lambda i: abs(f.normal[i]))
                for i in f.loop_indices:
                    p = data.vertices[data.loops[i].vertex_index].co
                    uv.data[i].uv = (p[1 if a == 0 else 0], p[1 if a == 2 else 2])
        data.set_sharp_from_angle(angle=radians(56))
        ob = bpy.data.objects.new(name, data)
        ob.location = blender(pivot)
        bpy.context.collection.objects.link(ob)
        ob.select_set(True)


def clear():
    for ob in list(bpy.context.scene.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for data in list(bpy.data.meshes):
        if not data.users:
            bpy.data.meshes.remove(data)
    for m in list(bpy.data.materials):
        if not m.users:
            bpy.data.materials.remove(m)


def build(which, save=True):
    global parts, moves, room
    clear()
    palette()
    room = which
    parts = defaultdict(lambda: ([], [], []))
    moves = {room + "_static": ([0, 0, 0], "-", 0)}
    frame()
    node()
    exec(compile((here / (room + ".py")).read_text(), room + ".py", "exec"), globals())
    assemble()
    if save:
        bpy.ops.export_scene.gltf(
            filepath=str(out / (room + ".glb")),
            export_format="GLB",
            export_yup=True,
            use_selection=True,
            export_cameras=False,
            export_extras=False,
        )
    return moves


if __name__ == "__main__":
    tables = {s: build(s) for s in ("kitchen", "bath")}
    exec((here / "manifest.py").read_text())
    import sys, tempfile

    exec((here / "inspect_models.py").read_text())
    for model in tables:
        if "--check" in sys.argv:
            moves = build(model, False)
            hits = collisions(90)
            assert not hits, hits
        if "--preview" in sys.argv:
            moves = build(model, False)
            previews(tempfile.gettempdir())

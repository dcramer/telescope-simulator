"""Makes public/data/moves.bin and moves.json, the recorded movements of the player's body, from the Microsoft Rocketbox avatars (MIT).

Source: https://github.com/microsoft/Microsoft-Rocketbox, folder Assets/Animations. Run inside Blender with BODY_SRC set to
the avatar's folder and MOVES_SRC to a folder with the .max.fbx files named below. For every frame and bone it keeps how far the
bone has turned from the avatar's own rest pose, in glTF axes, and where the hips are. Forward travel is taken out and kept as a speed.
"""
import bpy, os, json, struct
from mathutils import Quaternion, Vector
B = os.environ['BODY_SRC']; M = os.environ['MOVES_SRC']; OUT = os.environ.get('MOVES_OUT', 'public/data'); FPS = 30
CLIPS = {'idle': ('m_idle_neutral_01', 8), 'walk': ('m_walk_neutral', 0), 'run': ('m_run_slow_01', 0), 'crouch': ('m_crouch_idle', 5), 'sit': ('m_sit_chair_idle_neutral_01', 8)}
BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0', *(f'Finger{f}{j}' for f in range(5) for j in ('', 1, 2)))]
def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
def load(p): clear(); bpy.ops.import_scene.fbx(filepath=p); return next(o for o in bpy.data.objects if o.type == 'ARMATURE')
arm = load(f'{B}/Export/Male_Adult_04.fbx'); W = arm.matrix_world; rest = {b: (W @ arm.data.bones['Bip01 ' + b].matrix_local).to_quaternion() for b in BONES}; hip = (W @ arm.data.bones['Bip01 Pelvis'].matrix_local).to_translation()
yup = lambda q: Quaternion((q.w, q.x, q.z, -q.y)); info = {'fps': FPS, 'bones': [b.replace(' ', '') for b in BONES], 'clips': {}}; data = bytearray(); start = 0; report = {}
for name, (file, secs) in CLIPS.items():
    arm = load(f'{M}/{file}.max.fbx'); act = arm.animation_data.action; f0, f1 = act.frame_range; rate = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base; n = int((f1 - f0) / rate * FPS); loop = not secs
    over = 0 if loop else FPS; n = n if loop else min(n, secs * FPS + over); rows = []
    for i in range(n + (1 if loop else 0)):
        f = f0 + i * rate / FPS; bpy.context.scene.frame_set(int(f), subframe=f - int(f)); W = arm.matrix_world
        rows.append(((W @ arm.pose.bones['Bip01 Pelvis'].matrix).to_translation(), [(W @ arm.pose.bones['Bip01 ' + b].matrix).to_quaternion() @ rest[b].inverted() for b in BONES]))
    d = rows[-1][0] - rows[0][0] if loop else Vector((0, 0, 0)); speed = Vector((d.x, d.y)).length / (n / FPS) if loop else 0
    mean = sum((r[0] for r in rows), Vector((0, 0, 0))) / len(rows); keep = n if loop else n - over
    for i in range(keep):
        p, q = rows[i]; p = p - d * (i / n) if loop else p.copy(); q = [x.copy() for x in q]
        if not loop and i < over: # the end runs into the start, so the loop has no jump
            k = i / over; k = k * k * (3 - 2 * k); p2, q2 = rows[keep + i]; p = p2.lerp(p, k); q = [b.slerp(a, k) if a.dot(b) >= 0 else b.slerp(-a, k) for a, b in zip(q, q2)]
        c = rows[0][0] if loop else mean; v = (p.x - c.x, p.z, -(p.y - c.y)); data += struct.pack('<3h', *(int(max(-3, min(3, x)) * 10000) for x in v))
        for x in q: x = yup(x.normalized()); data += struct.pack('<4h', *(int(round(t * 32767)) for t in (x.x, x.y, x.z, x.w)))
    info['clips'][name] = {'from': start, 'frames': keep, 'speed': round(speed, 4)}; start += keep; report[name] = [keep, round(speed, 2), [round(x, 2) for x in rows[0][0]], [round(x, 2) for x in d]]
open(f'{OUT}/moves.bin', 'wb').write(data); json.dump(info, open(f'{OUT}/moves.json', 'w'), separators=(',', ':')); result = {'kb': len(data) // 1024, 'hip': [round(x, 3) for x in hip], **report}

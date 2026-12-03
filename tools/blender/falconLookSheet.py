"""THE FALCON LOOK SHEET (claude/falconB2, rule falcon-look): Cycles renders (OptiX) of one or more raw falcon_v2 glbs
(Blender cannot read the shipped meshopt / KTX2 ones) from the SAME cameras, so their silhouettes, proportions and
plumage compare side by side: perched side / front / above / three-quarter back, the glide from below and above, the
stoop from the side. Every mesh of the glb is kept (body, eyes, flight feathers).

    blender --factory-startup -b -P tools/blender/falconLookSheet.py -- --glb <a.raw.glb> [--glb <b.raw.glb>]
        --out <dir> [--names old,new] [--plumage adult|juvenile] [--views perch_side,...] [--samples 48] [--px 720]

  writes <out>/<name>_<plumage>_<view>.png and <out>/measure_<name>.json (the proportions: tools/falconLookMeasure)
  --plumage juvenile: the glb's <raw>.juvenile*.png variants (textures.json "variant_of") on the images they replace
"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(k, d=None): return argv[argv.index(k) + 1] if k in argv else d
GLBS = [argv[i + 1] for i, a in enumerate(argv) if a == "--glb"]
OUT = arg("--out"); PLUM = arg("--plumage", "adult"); PX = int(arg("--px", "720"))
NAMES = (arg("--names") or ",".join(f"m{i}" for i in range(len(GLBS)))).split(",")
VIEWS = arg("--views", "perch_side,perch_front,perch_above,perch_back,perch_face,glide_below,glide_above,stoop_side").split(",")
assert GLBS and OUT
os.makedirs(OUT, exist_ok=True)

# view: clip, frame, direction from the bird to the camera (Blender: nose -Y, left wing +X, up +Z), ortho size (m), aim
VIEW = {
    "perch_side": ("Perch", 1, (1, 0, 0.04), 0.42, "body"),
    "perch_front": ("Perch", 1, (0.0, -1, 0.06), 0.42, "body"),
    "perch_above": ("Perch", 1, (0.0, 0.02, 1), 0.42, "body"),
    "perch_back": ("Perch", 1, (0.45, 1, 0.35), 0.42, "body"),
    "perch_face": ("Perch", 1, (0.55, -1, 0.10), 0.16, "head"),
    "face_side": ("Perch", 1, (1, 0, 0.05), 0.13, "head"),
    "face_front": ("Perch", 1, (0, -1, 0.05), 0.13, "head"),
    "glide_below": ("Glide", 1, (0.0, 0.0, -1), 1.15, "body"),
    "glide_above": ("Glide", 1, (0.0, 0.0, 1), 1.15, "body"),
    "glide_front": ("Glide", 1, (0.0, -1, 0.0), 1.15, "body"),
    "stoop_side": ("Stoop", 1, (1, 0, 0.02), 0.55, "body"),
    "flap_below": ("Flap", 3, (0.0, 0.15, -1), 1.15, "body"),
    "chase": ("Glide", 1, (0.0, 1, 0.42), 1.15, "body"),
    "chase_flap": ("Flap", 6, (0.0, 1, 0.42), 1.15, "body"),
    "glide_side": ("Glide", 1, (1, 0, 0.05), 0.6, "body"),
}

def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"; prefs.get_devices()
        for d in prefs.devices: d.use = d.type != "CPU"
        sc.cycles.device = "GPU"
    except Exception as e: print(f"[sheet] OPTIX unavailable ({e}): CPU")
    sc.cycles.samples = int(arg("--samples", "48")); sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = PX
    sc.view_settings.view_transform = "AgX"
    sc.render.film_transparent = False
    sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (0.62, 0.68, 0.76, 1); bg.inputs["Strength"].default_value = 0.9
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
    sun.data.energy = 3.2; sun.data.angle = math.radians(3); sun.rotation_euler = (math.radians(40), 0, math.radians(-30))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"
    return sc, cam

def load(glb):
    bpy.ops.import_scene.gltf(filepath=glb)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    meshes = [o for o in sc.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
    for o in list(sc.objects):
        if o.type == "MESH" and o not in meshes: bpy.data.objects.remove(o)
    if PLUM != "adult":
        tj = glb + ".tex/textures.json"
        meta = json.load(open(tj)) if os.path.exists(tj) else {}
        for key, T in meta.items():
            if not key.startswith(PLUM) or not T.get("variant_of"): continue
            p = glb + f".{key}.png"
            if not os.path.exists(p): print(f"[sheet] no {p}"); continue
            img = bpy.data.images.load(p)
            for o in meshes:
                for slot in o.material_slots:
                    for n in slot.material.node_tree.nodes:
                        if n.type == "TEX_IMAGE" and n.image and (n.image.name == T["variant_of"] or n.image.name.startswith(T["variant_of"] + ".")): n.image = img
    return arm, meshes

def pose(arm, clip, frame):
    acts = {a.name: a for a in bpy.data.actions}
    a = next((x for n, x in acts.items() if n == clip or n.startswith(clip + "_") or n.endswith("|" + clip)), None)
    if a is None: print(f"[sheet] no clip {clip}"); return False
    arm.animation_data_create(); arm.animation_data.action = a
    if a.slots: arm.animation_data.action_slot = a.slots[0]
    bpy.context.scene.frame_set(frame); bpy.context.view_layer.update(); return True

def verts(meshes):
    dg = bpy.context.evaluated_depsgraph_get(); out = []
    for o in meshes:
        ev = o.evaluated_get(dg); m = ev.to_mesh()
        X = np.empty(len(m.vertices) * 3); m.vertices.foreach_get("co", X); X = X.reshape(-1, 3)
        M = np.array(ev.matrix_world); X = X @ M[:3, :3].T + M[:3, 3]; out.append(X); ev.to_mesh_clear()
    return np.vstack(out)

def bone_w(arm, name):
    pb = arm.pose.bones.get(name)
    return np.array(arm.matrix_world @ pb.head) if pb else None

def measure(arm, meshes):
    """the proportions that tell a falcon from a pigeon (bind-independent: read in the poses)"""
    R = {}
    pose(arm, "Glide", 1); G = verts(meshes)
    span = G[:, 0].max() - G[:, 0].min()
    R["span"] = span
    R["length_glide"] = G[:, 1].max() - G[:, 1].min()
    # the wing's chord at the shoulder vs at 75 % of the half span: a falcon's wing tapers to a point
    def chord(xc, w=0.02):
        s = G[(G[:, 0] > xc - w) & (G[:, 0] < xc + w)]
        return float(s[:, 1].max() - s[:, 1].min()) if len(s) else 0.0
    hs = span / 2
    R["chord_root"] = chord(0.11 * hs / 0.525 + 0.06); R["chord_75"] = chord(0.75 * hs); R["chord_90"] = chord(0.90 * hs)
    R["taper_75"] = R["chord_75"] / max(R["chord_root"], 1e-6); R["taper_90"] = R["chord_90"] / max(R["chord_root"], 1e-6)
    pose(arm, "Perch", 1); P = verts(meshes)
    hz = bone_w(arm, "head"); hips = bone_w(arm, "hips"); tail3 = bone_w(arm, "tail_3")
    R["perch_height"] = float(P[:, 2].max() - P[:, 2].min())
    R["perch_depth"] = float(P[:, 1].max() - P[:, 1].min())
    R["perch_width"] = float(P[:, 0].max() - P[:, 0].min())
    # the head: the vertices nearest the head joint (weights not read here: a radius round the skull)
    if hz is not None:
        top = P[:, 2].max()
        head = P[(P[:, 2] > hz[2] - 0.02)]
        R["head_width"] = float(head[:, 0].max() - head[:, 0].min()) if len(head) else 0
        R["head_top_minus_joint"] = float(top - hz[2])
    # the chest: width at the widest body slice vs the head width
    body = P[(P[:, 2] > 0.06) & (P[:, 2] < (hz[2] - 0.03 if hz is not None else 1))]
    if len(body):
        zs = np.linspace(body[:, 2].min(), body[:, 2].max(), 30)
        wid = [(float(np.ptp(body[(body[:, 2] >= a) & (body[:, 2] < b)][:, 0])) if ((body[:, 2] >= a) & (body[:, 2] < b)).sum() > 3 else 0) for a, b in zip(zs[:-1], zs[1:])]
        R["chest_width"] = max(wid)
        R["head_chest_ratio"] = R.get("head_width", 0) / max(R["chest_width"], 1e-6)
    # the body's axis in the perch (deg from horizontal), hips to the neck base
    sp = bone_w(arm, "spine_2")
    if sp is not None and hips is not None:
        d = sp - hips; R["perch_body_angle"] = math.degrees(math.atan2(d[2], math.hypot(d[0], d[1])))
    # the folded wing tip vs the tail tip: the vertices furthest back (+Y) of the wing tip bone / the tail
    R["perch_tail_lowest_z"] = float(P[:, 2][P[:, 1] > np.percentile(P[:, 1], 97)].min())
    return R

sc, cam = setup_scene()
for gi, glb in enumerate(GLBS):
    if gi:
        for o in list(sc.objects):
            if o.type in ("MESH", "ARMATURE", "EMPTY"): bpy.data.objects.remove(o)
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    arm, meshes = load(glb)
    name = NAMES[gi]
    try:
        M = measure(arm, meshes); json.dump(M, open(os.path.join(OUT, f"measure_{name}.json"), "w"), indent=1)
        print(f"[sheet] {name} measure " + json.dumps({k: round(v, 4) for k, v in M.items()}))
    except Exception as e: print(f"[sheet] measure failed {e}")
    for v in VIEWS:
        clip, frame, d, size, aim = VIEW[v]
        if not pose(arm, clip, frame): continue
        X = verts(meshes)
        if aim == "head":
            hz = bone_w(arm, "head"); c = Vector(hz) + Vector((0, -0.02, 0.01))
        else:
            lo, hi = X.min(0), X.max(0); c = Vector(((lo + hi) / 2).tolist())
        cam.data.ortho_scale = size
        cam.location = c + Vector(d).normalized() * 3.0
        if abs(d[2]) < 0.9: cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        else: cam.rotation_euler = (0, 0, math.pi) if d[2] > 0 else (math.pi, 0, 0)     # (above: nose up the frame; below: nose up)
        sc.render.filepath = os.path.join(OUT, f"{name}_{PLUM}_{v}.png"); bpy.ops.render.render(write_still=True)
        print(f"[sheet] {sc.render.filepath}")

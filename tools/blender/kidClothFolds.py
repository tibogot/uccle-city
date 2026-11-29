"""KID LOOK ROUND 3 (docs/KIDCHAR.md phase 9, rule kid-not-plastic "real folds"): a CLOTH-SIM fold bake for kid A's
jacket and shorts. Exec'd by tools/blender/kidLookBake.py (its globals in scope: P / N / slot_v / SI / me / J / TP /
TS / H / W / is_ / arg) when it is given --poses DIR (tools/kid/kidPoseDump.mjs: LOD0 skinned from the bind to the
Idle, seated pedalling and standing on the pedals, in the pelvis's bind frame).

Per garment and pose:
  1. the garment's OUTER surface (the faces whose normal points away from their nearest bone: the solidified jacket's
     inner shell and rims left out), subdivided once (the folds need ~6 mm between vertices; LOD0 has ~12 mm);
  2. Blender cloth (stiff in tension AND compression, soft in bending: where the skinned surface shortens - inside the
     elbow, under the arm, over the waist hem, behind the knee - the cloth cannot shrink, so it BUCKLES into folds),
     its goal the skinned surface through absolute shape keys (bind -> pose), pinned hard at the elastic hem, the cuffs,
     the collar and the shorts' waistband / turn-ups (they grip the body), loosely everywhere else; gravity in the
     pose's frame; it collides with a copy of itself 4 mm inward (the body under it: the skin under the clothes is
     hidden in the mesh, so it cannot be the collider);
  3. the fold height = the settled cloth's offset along the skinned surface's normal, high-passed (a ~2.5 cm smooth
     taken off: only folds, no overall sag), clamped;
then the poses are blended (Idle 0.5, seated 0.25, standing 0.25) and looked up per atlas texel through the
subdivided bind surface (barycentric), mirrored in x (the shorts' legs and the sleeves share their cells).
Result: FOLD (H x W, mm, + = out) for the jacket and shorts texels.
"""
import bmesh
from mathutils import Vector, kdtree as _kd
from mathutils.bvhtree import BVHTree

POSES_DIR = arg("--poses")
PJ = json.load(open(os.path.join(POSES_DIR, "poses.json")))
NVD = PJ["nv"]; STEPS = PJ["steps"]
FPS_STEP = int(arg("--cloth-frames", "10"))           # frames per stage
SETTLE = int(arg("--cloth-settle", "16"))
WEIGHTS = {"idle": 0.5, "seated": 0.25, "standing": 0.25}
bind_d = np.fromfile(os.path.join(POSES_DIR, PJ["bind"]), np.float32).reshape(-1, 3)
# Blender LOD0 vertex -> the dump's vertex (the importer may reorder; same bind position = same skinning)
kdd = _kd.KDTree(NVD)
for i, p in enumerate(bind_d): kdd.insert(p, i)
kdd.balance()
VMAP = np.empty(len(P), np.int64); worst_m = 0.0
for i, p in enumerate(P):
    _, j, d = kdd.find(p); VMAP[i] = j; worst_m = max(worst_m, d)
print(f"cloth: {len(P)} LOD0 vertices mapped onto the pose dump ({NVD}), worst {worst_m * 1000:.3f} mm")
assert worst_m < 1e-4, "the pose dump is not of this kidA.glb (re-run tools/kid/kidPoseDump.mjs)"
STAGES = {p["name"]: np.fromfile(os.path.join(POSES_DIR, p["file"]), np.float32).reshape(STEPS + 1, NVD, 3)[:, VMAP] for p in PJ["poses"]}
GRAV = {p["name"]: np.array(p["gravity"]) for p in PJ["poses"]}
b2 = lambda a: np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)          # glTF -> Blender

tris = np.array([list(p.vertices) for p in me.polygons if len(p.vertices) == 3])
fslot = slot_v[tris[:, 0]]
def seg_dist(c, A, B):
    ab = B - A; t = np.clip(((c - A) @ ab) / max(1e-9, ab @ ab), 0, 1)
    q = A + t[:, None] * ab; return np.linalg.norm(c - q, axis=1), q
CHAINS = [["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"]] + \
         [[f"clavicle_{s}", f"upperarm_{s}", f"lowerarm_{s}", f"hand_{s}"] for s in "lr"] + [[f"thigh_{s}", f"calf_{s}", f"foot_{s}"] for s in "lr"]
SEGS = [(J[a], J[b]) for ch in CHAINS for a, b in zip(ch, ch[1:]) if a in J and b in J]

def outer_faces(slot):
    F = tris[fslot == SI[slot]]
    c = P[F].mean(1); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    best = np.full(len(F), 9.0); bq = np.zeros_like(c)
    for A, B in SEGS:
        d, q = seg_dist(c, A, B); m = d < best; best[m] = d[m]; bq[m] = q[m]
    r = c - bq; r /= np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-9)
    return F[(n * r).sum(1) > 0.25]

def vnormals(X, F):
    fn = np.cross(X[F[:, 1]] - X[F[:, 0]], X[F[:, 2]] - X[F[:, 0]])
    vn = np.zeros_like(X)
    for k in range(3): np.add.at(vn, F[:, k], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)

def build_sim(slot):
    """the outer surface subdivided once; per vertex its bind position and every pose's stages (glTF coords)"""
    F = outer_faces(slot)
    used = np.unique(F); loc = {v: i for i, v in enumerate(used)}
    bm = bmesh.new()
    lay = [bm.verts.layers.shape.new(f"k{k}") for k in range(len(STAGES) * (STEPS + 1))]
    names = list(STAGES)
    for v in used:
        bv = bm.verts.new(Vector(P[v]))
        for pi, nm in enumerate(names):
            for k in range(STEPS + 1): bv[lay[pi * (STEPS + 1) + k]] = Vector(STAGES[nm][k, v])
    bm.verts.ensure_lookup_table()
    for f in F:
        try: bm.faces.new([bm.verts[loc[v]] for v in f])
        except ValueError: pass
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.ensure_lookup_table()
    X0 = np.array([v.co[:] for v in bm.verts])
    ST = {nm: np.array([[v[lay[pi * (STEPS + 1) + k]][:] for v in bm.verts] for k in range(STEPS + 1)]) for pi, nm in enumerate(names)}
    FF = np.array([[v.index for v in f.verts] for f in bm.faces])
    E = np.array([[e.verts[0].index, e.verts[1].index] for e in bm.edges])
    # (check: the subdivision interpolated the shape layers: a new vertex sits at its stage's mid-edge)
    err = float(np.abs(ST[names[0]][0] - X0).max())
    bm.free()
    print(f"cloth {slot}: {len(F)} outer faces -> {len(X0)} vertices / {len(FF)} tris (stage 0 = bind within {err * 1000:.3f} mm)")
    return X0, ST, FF, E

def pin_weights(slot, X):
    y, ax = X[:, 1], np.abs(X[:, 0])
    w = np.full(len(X), float(arg("--cloth-pin", "0.25")))     # (a soft goal everywhere: 0.06 let the riding poses' arm swing drag panels 60 cm off)
    if slot == "jacket":
        hem = J["pelvis"][1] - 0.005; neck0 = J["neck_01"][1]
        wx = abs(J["hand_l"][0])
        w = np.maximum(w, np.clip(1 - (y - hem - 0.03) / 0.03, 0, 1) * (ax < 0.25))        # the elastic hem band
        w = np.maximum(w, np.clip((ax - (wx - 0.06)) / 0.025, 0, 1))                         # the cuffs
        w = np.maximum(w, np.clip((y - (neck0 - 0.03)) / 0.03, 0, 1) * (ax < 0.12))         # the collar
    else:
        top = np.percentile(y, 99.5); knee = J["calf_l"][1]
        w = np.maximum(w, np.clip((y - (top - 0.05)) / 0.025, 0, 1))                         # the waistband
        w = np.maximum(w, np.clip(1 - (y - (knee + 0.02 + 0.045)) / 0.03, 0, 1))             # the hem + turn-up
    return np.clip(w, 0, 1)

def make_obj(name, Xb, FF):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(p) for p in Xb], [], [tuple(f) for f in FF]); m.update()
    o = bpy.data.objects.new(name, m); scn.collection.objects.link(o); return o

def add_stages(o, STb):
    o.shape_key_add(name="Basis")
    for k in range(1, len(STb)):
        kb = o.shape_key_add(name=f"s{k}"); kb.data.foreach_set("co", STb[k].astype(np.float32).ravel())
    sk = o.data.shape_keys; sk.use_relative = False
    sk.eval_time = 0; sk.keyframe_insert("eval_time", frame=1)
    sk.eval_time = 10 * (len(STb) - 1); sk.keyframe_insert("eval_time", frame=1 + (len(STb) - 1) * FPS_STEP)
    for fc in sk.animation_data.action.fcurves if hasattr(sk.animation_data.action, "fcurves") else []:
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"

def simulate(slot, X0, ST, FF, E, pose):
    for o in [o for o in scn.objects if o.name.startswith("_cl")]: bpy.data.objects.remove(o)
    Xb0 = b2(X0); STb = b2(ST[pose])
    cl = make_obj("_cloth", Xb0, FF); co = make_obj("_clcol", Xb0, FF); cl.name = "_clcloth"
    add_stages(cl, STb); add_stages(co, STb)
    vg = cl.vertex_groups.new(name="pin"); w = pin_weights(slot, X0)
    for i, wi in enumerate(w): vg.add([i], float(wi), "REPLACE")
    d = co.modifiers.new("in", "DISPLACE"); d.direction = "NORMAL"; d.strength = -0.004; d.mid_level = 0.0
    col = co.modifiers.new("col", "COLLISION"); cs_ = co.collision
    cs_.thickness_outer = 0.0015; cs_.cloth_friction = 8.0; cs_.damping = 0.5
    m = cl.modifiers.new("cloth", "CLOTH"); c = m.settings
    c.quality = 10; c.mass = 0.12; c.air_damping = 2.0
    c.tension_stiffness = 25; c.compression_stiffness = 25; c.shear_stiffness = 6; c.bending_stiffness = 0.06
    c.tension_damping = 5; c.compression_damping = 5; c.bending_damping = 0.3
    c.vertex_group_mass = "pin"; c.pin_stiffness = float(arg("--cloth-pinstiff", "3"))
    c.rest_shape_key = cl.data.shape_keys.key_blocks["Basis"]
    cc = m.collision_settings; cc.use_collision = True; cc.distance_min = 0.0015; cc.collision_quality = 4; cc.use_self_collision = False
    end = 1 + STEPS * FPS_STEP + SETTLE
    m.point_cache.frame_start = 1; m.point_cache.frame_end = end
    g = GRAV[pose]; scn.use_gravity = True; scn.gravity = Vector(b2(g * 9.81))
    import time; t0 = time.time()
    for f in range(1, end + 1): scn.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = cl.evaluated_get(dg)
    Xs = np.empty(len(ev.data.vertices) * 3); ev.data.vertices.foreach_get("co", Xs); Xs = Xs.reshape(-1, 3)
    Xs = np.stack([Xs[:, 0], Xs[:, 2], -Xs[:, 1]], 1)                  # Blender -> glTF
    goal = ST[pose][STEPS]; n = vnormals(goal, FF)
    off = Xs - goal
    h = (off * n).sum(1)
    # (where the sim lost the body - slid along it or passed through it - the result is no fold: dropped)
    drift = np.linalg.norm(off - n * h[:, None], axis=1)
    ok = (drift < 0.012) & (np.abs(h) < 0.012)
    h = np.where(ok, h, 0.0)
    # high-pass over the surface (~2.5 cm): folds only
    nb = [[] for _ in range(len(X0))]
    for a, b_ in E: nb[a].append(b_); nb[b_].append(a)
    deg = np.array([max(1, len(x)) for x in nb]); flat = np.concatenate([np.array(x, np.int64) for x in nb]); own = np.repeat(np.arange(len(X0)), [len(x) for x in nb])
    hs = h.copy()
    for _ in range(14):
        acc = np.zeros(len(X0)); np.add.at(acc, own, hs[flat]); hs = 0.5 * hs + 0.5 * acc / deg
    hf = np.clip(h - hs, -0.004, 0.004) * ok
    FOLD_STATS[f"{slot}_{pose}_ok"] = round(float(ok.mean()), 4)
    print(f"cloth {slot} {pose}: {end} frames in {time.time() - t0:.1f} s; kept {ok.mean() * 100:.1f} %; offset mean {np.abs(off).mean() * 1000:.1f} mm, "
          f"folds p5 / p95 {np.percentile(hf, 5) * 1000:.2f} / {np.percentile(hf, 95) * 1000:.2f} mm, lateral drift p95 {np.percentile(drift, 95) * 1000:.1f} mm")
    for o in [cl, co]: bpy.data.objects.remove(o)
    return hf

FOLD = np.zeros((H, W), np.float32)
FOLD_STATS = {}
scn.frame_start = 1
for slot in ("jacket", "shorts"):
    X0, ST, FF, E = build_sim(slot)
    hv = np.zeros(len(X0))
    for pose, wgt in WEIGHTS.items():
        if pose not in ST: continue
        hp_ = simulate(slot, X0, ST, FF, E, pose); hv += wgt * hp_
        FOLD_STATS[f"{slot}_{pose}_p95mm"] = round(float(np.percentile(np.abs(hp_), 95) * 1000), 2)
    # per texel: through the subdivided BIND surface (barycentric), mirrored in x and averaged
    bvh = BVHTree.FromPolygons([tuple(p) for p in X0], [tuple(f) for f in FF])
    m = is_(slot); idx = np.argwhere(m)
    def at(p):
        loc, _, fi, d = bvh.find_nearest(Vector(p))
        if loc is None or d > 0.02: return None
        a, b_, c_ = (X0[k] for k in FF[fi]); q = np.array(loc)
        v0, v1, v2 = b_ - a, c_ - a, q - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-18: return hv[FF[fi][0]]
        bv = (d11 * d20 - d01 * d21) / den; bw = (d00 * d21 - d01 * d20) / den
        return (1 - bv - bw) * hv[FF[fi][0]] + bv * hv[FF[fi][1]] + bw * hv[FF[fi][2]]
    n_ok = 0
    for r_, c_ in idx:
        p = TP[r_, c_]; h1 = at(p); h2 = at(p * np.array([-1, 1, 1]))
        vals = [x for x in (h1, h2) if x is not None]
        if vals: FOLD[r_, c_] = 1000 * float(np.mean(vals)); n_ok += 1
    FOLD_STATS[f"{slot}_texels"] = int(n_ok)
    FOLD_STATS[f"{slot}_p95mm"] = round(float(np.percentile(np.abs(FOLD[m]), 95)), 2) if m.any() else 0
    print(f"cloth {slot}: folds on {n_ok} of {len(idx)} texels, |fold| p95 {FOLD_STATS[f'{slot}_p95mm']} mm")
scn.use_gravity = True; scn.gravity = Vector((0, 0, -9.81))

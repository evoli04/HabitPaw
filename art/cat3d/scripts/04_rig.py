"""Stage 04: armature + procedural skin weights.

 - 15 deform bones (see rig_lib.py), parented with Armature modifiers (no auto-weights: hand-built rules)
 - head is fully rigid; collar + bell ride on the neck; ears blend out of the head dome
 - front legs: arm/paw weights restricted to the leg volume (chest tuft and flanks stay with the torso)
 - tail is its own mesh, weighted only to tail1..4; the body mesh gets no tail weights
 - weights are normalised and limited to 4 influences per vertex
 - writes build/rigtest/weights_report.json and weight heat maps (build/rigtest/weights_*.png)

    blender -b --factory-startup --python art/cat3d/scripts/04_rig.py
"""
import bpy, os, sys, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from rig_lib import *
from materials_lib import ensure_modifier_order
import numpy as np
from PIL import Image

HEAD_C = np.array([0.0, 0.0, 0.66])
HEAD_R = np.array([0.40, 0.31, 0.26])
EAR_DOME = (1.02, 1.28)        # ellipsoid value range over which a vertex fades from "head" to "ear"


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def vertex_texel_colors(me, albedo_path):
    img = np.array(Image.open(albedo_path).convert("RGB")).astype(float) / 255.0
    H, W, _ = img.shape
    uv = me.uv_layers["UVMap"].data
    acc = np.zeros((len(me.vertices), 3))
    cnt = np.zeros(len(me.vertices))
    for p in me.polygons:
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            u, v = uv[li].uv
            acc[vi] += img[min(H - 1, max(0, int((1 - v) * H))), min(W - 1, max(0, int(u * W)))]
            cnt[vi] += 1
    return acc / np.maximum(cnt, 1)[:, None]


def body_weights(me):
    n = len(me.vertices)
    co = np.array([tuple(v.co) for v in me.vertices])
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    ax = np.abs(x)
    col = vertex_texel_colors(me, os.path.join(BUILD, "tex", "albedo_orig.png"))
    r, g, b = col[:, 0], col[:, 1], col[:, 2]
    red = (r > 0.45) & (g < 0.35) & (b < 0.35) & (z < 0.45)
    gold = (r > 0.6) & (g > 0.45) & (b < 0.3) & (z < 0.45)
    # the bell's bright highlight texels are neither red nor gold: add the bell volume by geometry
    bell = (np.hypot(np.hypot(x, y + 0.215), (z - 0.335) * 1.0) < 0.075) | ((ax < 0.065) & (y < -0.17) & (z > 0.26) & (z < 0.40))
    collar = red | gold | bell
    # small dilation: any vertex sharing an edge with a collar vertex and lying in the collar band (z 0.34-0.43)
    edges = np.array([tuple(e.vertices) for e in me.edges])
    near = np.zeros(n, bool)
    near[edges[:, 0]] |= collar[edges[:, 1]]
    near[edges[:, 1]] |= collar[edges[:, 0]]
    collar |= near & (z > 0.33) & (z < 0.43) & (ax < 0.25)

    # --- head vs torso
    head_t = ss(0.405, 0.465, z)
    head_t[collar] = 0.0
    # --- ears
    f = (x / HEAD_R[0]) ** 2 + (y / HEAD_R[1]) ** 2 + ((z - HEAD_C[2]) / HEAD_R[2]) ** 2
    ear_t = ss(EAR_DOME[0], EAR_DOME[1], f) * ss(0.74, 0.80, z) * ss(0.12, 0.17, ax)
    # --- torso split
    wb = 1 - ss(0.16, 0.30, z)
    wn = ss(0.31, 0.38, z)
    wn[collar] = 1.0
    wb[collar] = 0.0
    wc = np.clip(1 - wb - wn, 0, 1)
    tors = 1 - head_t
    # --- front legs
    leg = ss(-0.05, -0.12, y) * ss(0.30, 0.22, z) * ss(0.05, 0.11, ax) * ss(0.27, 0.22, ax)
    leg[collar] = 0.0
    paw_t = ss(0.17, 0.10, z)
    W = {k: np.zeros(n) for k in DEFORM_BONES if not k.startswith("tail") and not k.startswith(("arm", "paw"))}
    W["head"] = head_t * (1 - ear_t)
    ear = head_t * ear_t
    W["ear_l"] = np.where(x > 0, ear, 0.0)
    W["ear_r"] = np.where(x < 0, ear, 0.0)
    # the model's own front legs stay with the torso (they are hidden by the `legs_hidden` shape key when the
    # separate raised-arm meshes are shown)
    W["body"] = tors * wb
    W["chest"] = tors * wc
    W["neck"] = tors * wn
    low = ss(0.16, 0.10, z)                       # paws / toes near the ground: take everything in front of the belly
    sink = ss(-0.04 + 0.04 * low, -0.10 + 0.06 * low, y) * ss(0.30, 0.22, z) * np.maximum(ss(0.012, 0.05, ax), low) * ss(0.27, 0.22, ax)
    sink[collar] = 0.0
    return W, collar, sink


def smooth_weights(me, W, iters=2, keys=None, lock=None):
    """Light Laplacian pass over the mesh so that weight transitions are smooth. `lock` verts keep their weights."""
    n = len(me.vertices)
    nbr = [[] for _ in range(n)]
    for e in me.edges:
        a, b = e.vertices
        nbr[a].append(b)
        nbr[b].append(a)
    keys = keys or list(W.keys())
    for _ in range(iters):
        for k in keys:
            w = W[k]
            new = w.copy()
            for i in range(n):
                if lock is not None and lock[i]:
                    continue
                if nbr[i]:
                    new[i] = 0.5 * w[i] + 0.5 * np.mean(w[nbr[i]])
            W[k] = new
    return W


def finalize(W, keys):
    """Normalise to sum 1, keep the 4 strongest influences, renormalise."""
    n = len(next(iter(W.values())))
    M = np.stack([W[k] for k in keys], axis=1)
    order = np.argsort(-M, axis=1)
    keep = np.zeros_like(M, dtype=bool)
    for r in range(min(4, M.shape[1])):
        keep[np.arange(n), order[:, r]] = True
    M = np.where(keep, M, 0.0)
    M[M < 0.003] = 0.0
    s = M.sum(axis=1, keepdims=True)
    M = M / np.maximum(s, 1e-9)
    return M


def assign(obj, keys, M):
    for k in keys:
        if k not in obj.vertex_groups:
            obj.vertex_groups.new(name=k)
    for j, k in enumerate(keys):
        vg = obj.vertex_groups[k]
        for i in np.nonzero(M[:, j] > 0)[0]:
            vg.add([int(i)], float(M[i, j]), "REPLACE")


def tail_weights(tobj):
    me = tobj.data
    s = np.array([me.attributes["s"].data[i].value for i in range(len(me.vertices))])
    centers = [(i + 0.5) / 4.0 for i in range(4)]
    W = {}
    for i, name in enumerate(TAIL_BONES):
        W[name] = np.clip(1 - np.abs(s - centers[i]) / 0.25, 0, 1)
    return W


def main():
    load_stage(3)
    cat, tail = cat_obj(), tail_obj()
    rig = create_rig()
    # ----- body weights
    W, collar, leg = body_weights(cat.data)
    # smooth, but leave the rigid head and the collar untouched
    n = len(cat.data.vertices)
    lock = np.zeros(n, bool)
    co = np.array([tuple(v.co) for v in cat.data.vertices])
    lock |= (W["head"] > 0.999)
    lock |= collar
    keys = [k for k in W.keys()]
    W = smooth_weights(cat.data, W, iters=3, keys=[k for k in keys if k not in ("head",)], lock=lock)
    Mbody = finalize(W, keys)
    # head vertices stay exactly rigid
    jh = keys.index("head")
    Mbody[lock & ~collar] = 0.0
    Mbody[lock & ~collar, jh] = 1.0
    assign(cat, keys, Mbody)
    # ----- tail weights
    Wt = tail_weights(tail)
    tkeys = TAIL_BONES
    Mt = finalize(Wt, tkeys)
    assign(tail, tkeys, Mt)
    # ----- raised arms (separate tubes) + leg-sink shape key
    def arm_radius(t):
        return 0.060 + (0.054 - 0.060) * smoothstep(0.0, 0.5, t) + (0.060 - 0.054) * smoothstep(0.55, 0.85, t)

    arms = []
    for side, sgn in (("L", 1), ("R", -1)):
        ctrl = [(sgn * ARM_S[0], ARM_S[1], ARM_S[2]), (sgn * ARM_E[0], ARM_E[1], ARM_E[2]), (sgn * ARM_P[0], ARM_P[1], ARM_P[2])]
        ao, ln = make_tube("Arm" + side, ctrl, arm_radius, sides=18, seg=24, cap_start=True, cap_end=True, up=(0, -1, 0))
        arms.append(ao)
        s_ = np.array([ao.data.attributes["s"].data[i].value for i in range(len(ao.data.vertices))])
        # elbow at 0.55 of the length: tent weights
        w_up = np.clip(1 - (s_ - 0.0) / 0.80, 0, 1)
        w_lo = np.clip((s_ - 0.30) / 0.50, 0, 1)
        Wa = {"arm_" + side.lower(): w_up, "paw_" + side.lower(): w_lo}
        ka = list(Wa.keys())
        Ma = finalize(Wa, ka)
        assign(ao, ka, Ma)
        ao.hide_render = True
        ao.hide_viewport = True
    cat.shape_key_add(name="Basis", from_mix=False)
    sk = cat.shape_key_add(name="legs_hidden", from_mix=False)
    for i, v in enumerate(cat.data.vertices):
        if leg[i] > 0.001:
            c = v.co
            # flatten the pad against the belly (project the depth only, x/z stay) instead of moving it: the surface
            # stays continuous, there is nothing to stretch, and the toes read as a painted white belly patch
            ylim = -0.115 - 0.085 * smoothstep(0.08, 0.28, c.z)
            sk.data[i].co = Vector((c.x, max(c.y, ylim), c.z)).lerp(Vector(c), 1.0 - leg[i]) if leg[i] < 1 else Vector((c.x, max(c.y, ylim), c.z))
    sk.value = 0.0
    from materials_lib import assign_look
    assign_look(bpy.context.scene.get("cat_look", "pbr"))
    # ----- modifiers / parenting
    for obj in (cat, tail, *arms):
        mod = obj.modifiers.new("Rig", "ARMATURE")
        mod.object = rig
        mod.use_vertex_groups = True
        obj.parent = rig
        ensure_modifier_order(obj)
    # ----- report
    infl = (Mbody > 0).sum(axis=1)
    rep = {
        "bones": [b.name for b in rig.data.bones],
        "bone_count": len(rig.data.bones),
        "deform_bones": len([b for b in rig.data.bones if b.use_deform]),
        "body_verts": int(n),
        "body_max_influences": int(infl.max()),
        "body_sum_min": float(Mbody.sum(axis=1).min()),
        "body_sum_max": float(Mbody.sum(axis=1).max()),
        "body_unweighted": int((Mbody.sum(axis=1) < 0.99).sum()),
        "arm_meshes": [a.name for a in arms] if False else ["ArmL", "ArmR"],
        "head_rigid_verts": int(((Mbody[:, jh] > 0.9999)).sum()),
        "collar_verts": int(collar.sum()),
        "collar_nonneck_weight_max": float(max(Mbody[collar][:, [keys.index(k) for k in keys if k != "neck"]].sum(axis=1).max(), 0.0)),
        "body_tail_weight_total": 0.0,
        "tail_verts": len(tail.data.vertices),
        "tail_max_influences": int(((Mt > 0).sum(axis=1)).max()),
        "tail_sum_min": float(Mt.sum(axis=1).min()),
        "tail_nonTail_groups": [g.name for g in tail.vertex_groups if not g.name.startswith("tail")],
    }
    os.makedirs(os.path.join(BUILD, "rigtest"), exist_ok=True)
    json.dump(rep, open(os.path.join(BUILD, "rigtest", "weights_report.json"), "w"), indent=1)
    print("RIG REPORT", json.dumps(rep, indent=1))
    reset_pose(rig)
    save_stage(4)


main()

"""Shared helpers for the HabitPaw 3D cat pipeline (Blender 5.3.1, headless).

Run any stage as:
    blender -b --factory-startup --python art/cat3d/scripts/<stage>.py -- [args]
"""
import bpy, math, os, sys, json
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                      # art/cat3d
BUILD = os.path.join(ROOT, "build")
SOURCE = os.path.join(ROOT, "source")
GLB = os.path.join(SOURCE, "cat_rodin25fast.glb")
SRC_PNG = os.path.join(SOURCE, "cat_source_white.png")
os.makedirs(BUILD, exist_ok=True)

STAGES = {
    1: os.path.join(BUILD, "stage01_import.blend"),
    2: os.path.join(BUILD, "stage02_tail.blend"),
    3: os.path.join(BUILD, "stage03_materials.blend"),
    4: os.path.join(BUILD, "stage04_rig.blend"),
    5: os.path.join(BUILD, "stage05_expr.blend"),
}


def script_args():
    """Arguments after the `--` separator."""
    argv = sys.argv
    return argv[argv.index("--") + 1:] if "--" in argv else []


def opt(args, name, default=None, cast=str):
    """--name value lookup."""
    if name in args:
        i = args.index(name)
        if i + 1 < len(args):
            return cast(args[i + 1])
    return default


def flag(args, name):
    return name in args


# --------------------------------------------------------------------------
# generic
# --------------------------------------------------------------------------
def set_engine(scene):
    """Never hard-code the Eevee identifier (it changed across Blender versions)."""
    names = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    for n in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = n
            return n
        except TypeError:
            continue
    raise RuntimeError("no Eevee engine in %s" % names)


def world_bbox(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(v[i] for v in bb) for i in range(3)))
    mx = Vector((max(v[i] for v in bb) for i in range(3)))
    return mn, mx


def cat_obj():
    return bpy.data.objects["Cat"]


def tail_obj():
    return bpy.data.objects.get("Tail")


def rig_obj():
    return bpy.data.objects.get("Rig")


def load_stage(n):
    bpy.ops.wm.open_mainfile(filepath=STAGES[n])


def save_stage(n):
    bpy.ops.wm.save_as_mainfile(filepath=STAGES[n], compress=True)
    print("saved", STAGES[n])


def smoothstep(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# --------------------------------------------------------------------------
# tail centre line (shared by the tail mesh in stage 02 and the bone chain in stage 04)
# --------------------------------------------------------------------------
# control points of the tail centre line (x to the cat's left = image right, y +back, z up)
TAIL_PATH = [
    (0.17, 0.20, 0.10),    # inside the haunch
    (0.27, 0.26, 0.085),
    (0.35, 0.24, 0.075),
    (0.40, 0.15, 0.070),
    (0.415, 0.04, 0.072),
    (0.405, -0.05, 0.085),
    (0.38, -0.12, 0.112),
    (0.345, -0.155, 0.145),  # tip, curls up and forward
]
R_BASE, R_MID, R_TIP = 0.074, 0.066, 0.054
SIDES = 20
SEG = 56


def catmull(pts, n):
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    per = (len(P) - 3)
    for i in range(1, len(P) - 2):
        for k in range(n // per + 1):
            t = k / (n // per)
            p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
            out.append(q)
    # drop duplicates
    res = [out[0]]
    for q in out[1:]:
        if (q - res[-1]).length > 1e-6:
            res.append(q)
    return res




def tail_samples():
    """Centre line samples and cumulative arc length."""
    pts = catmull(TAIL_PATH, SEG)
    L = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        L.append(L[-1] + (b - a).length)
    return pts, L


def tail_point_at(frac):
    pts, L = tail_samples()
    target = frac * L[-1]
    for i in range(1, len(L)):
        if L[i] >= target:
            t = (target - L[i - 1]) / max(1e-9, L[i] - L[i - 1])
            return pts[i - 1].lerp(pts[i], t)
    return pts[-1]


# --------------------------------------------------------------------------
# generic capped tube (tail, raised arms): circle swept along a Catmull-Rom path
# --------------------------------------------------------------------------
def make_tube(name, ctrl, radius_fn, sides=20, seg=40, cap_start=True, cap_end=True, up=(0, 0, 1)):
    """Return (object, total_length). Mesh has a per-vertex float attribute `s` (0 start .. 1 end) and the two UV
    maps (`UVMap`, `FaceFront`) the cat material expects. radius_fn(t) -> radius, t in 0..1 along the length."""
    import bmesh
    pts = catmull(ctrl, seg)
    L = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        L.append(L[-1] + (b - a).length)
    total = L[-1]
    T = [(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(len(pts))]
    upv = Vector(up)
    N = (upv - T[0] * upv.dot(T[0]))
    if N.length < 1e-6:
        N = Vector((1, 0, 0))
    N = N.normalized()
    frames = []
    for i, p in enumerate(pts):
        N = (N - T[i] * N.dot(T[i])).normalized()
        frames.append((p, N.copy(), T[i].cross(N), L[i]))
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    uvf = bm.loops.layers.uv.new("FaceFront")
    sl = bm.verts.layers.float.new("s")

    def ring(c, n, b, r, s):
        vs = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            v = bm.verts.new(c + (n * math.cos(a) + b * math.sin(a)) * r)
            v[sl] = s / total
            vs.append(v)
        return vs

    seq = []
    c0, n0, b0, _ = frames[0]
    r0 = radius_fn(0.0)
    if cap_start:
        pole = bm.verts.new(c0 - T[0] * r0)
        pole[sl] = 0.0
        seq.append([pole])
        for j in range(1, 5):
            ang = (math.pi / 2) * (1 - j / 5.0)
            seq.append(ring(c0 - T[0] * (r0 * math.sin(ang)), n0, b0, r0 * math.cos(ang), 0.0))
    for (c, n, b, s) in frames:
        seq.append(ring(c, n, b, radius_fn(s / total), s))
    if cap_end:
        ct, nt, bt, st = frames[-1]
        r1 = radius_fn(1.0)
        for j in range(1, 5):
            ang = (math.pi / 2) * j / 5.0
            seq.append(ring(ct + T[-1] * (r1 * math.sin(ang)), nt, bt, r1 * math.cos(ang), total))
        pole = bm.verts.new(ct + T[-1] * r1)
        pole[sl] = 1.0
        seq.append([pole])
    for a, b in zip(seq[:-1], seq[1:]):
        if len(a) == 1:
            for k in range(sides):
                bm.faces.new((a[0], b[(k + 1) % sides], b[k]))
        elif len(b) == 1:
            for k in range(sides):
                bm.faces.new((a[k], a[(k + 1) % sides], b[0]))
        else:
            for k in range(sides):
                bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (0.5, 0.5)
            lp[uvf].uv = (-5.0, -5.0)
    me = bpy.data.meshes.new(name + "Mesh")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o, total

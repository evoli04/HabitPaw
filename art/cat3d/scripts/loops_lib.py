"""State animation loops (design 2.1): one function per state, frame -> pose.

A pose is a plain dict (rotations / locations / scales per bone + discrete eyes / mouth / raised arms), so a state is
"base pose (the approved poster in poses_lib) + periodic or key-framed motion". `apply_pose` pushes a pose to the rig.

Conventions (see poses_lib / rig_lib): angles in degrees, world-axis rotations; cat faces -Y; `_l` = cat's left = +X.
Every periodic state uses only sin/cos of 2*pi*t*k (k integer) so frame N == frame 0 and the loop is seamless; ease in /
out comes from the sinusoids. `cheer` is a one-shot built from key poses (monotone cubic Hermite, no overshoot between
equal keys) plus an analytic parabola for the jump.
"""
import math
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig_lib import reset_pose, set_rot, set_loc, set_scale, set_raised_arms
from materials_lib import set_expression
from poses_lib import pose_neutral_loop, PEEK_ROOT

TAU = 2.0 * math.pi
TAIL = ("tail1", "tail2", "tail3", "tail4")


# ---------------------------------------------------------------------------------------------------------------------
# pose dict helpers
# ---------------------------------------------------------------------------------------------------------------------
def new_pose():
    return {"rot": {}, "loc": {}, "scl": {}, "eyes": "open", "mouth": "smile", "raised": False}


def rot(p, bone, rx=0.0, ry=0.0, rz=0.0):
    p["rot"][bone] = (rx, ry, rz)


def add_rot(p, bone, drx=0.0, dry=0.0, drz=0.0):
    rx, ry, rz = p["rot"].get(bone, (0.0, 0.0, 0.0))
    p["rot"][bone] = (rx + drx, ry + dry, rz + drz)


def loc(p, bone, x=0.0, y=0.0, z=0.0):
    p["loc"][bone] = (x, y, z)


def add_loc(p, bone, dx=0.0, dy=0.0, dz=0.0):
    x, y, z = p["loc"].get(bone, (0.0, 0.0, 0.0))
    p["loc"][bone] = (x + dx, y + dy, z + dz)


def scl(p, bone, sx=1.0, sy=1.0, sz=1.0):
    p["scl"][bone] = (sx, sy, sz)


def mul_scl(p, bone, fx=1.0, fy=1.0, fz=1.0):
    sx, sy, sz = p["scl"].get(bone, (1.0, 1.0, 1.0))
    p["scl"][bone] = (sx * fx, sy * fy, sz * fz)


def set_tail(p, rx=(0, 0, 0, 0), rz=(0, 0, 0, 0)):
    for i, b in enumerate(TAIL):
        rot(p, b, rx[i], 0.0, rz[i])


def apply_pose(p):
    reset_pose()
    set_raised_arms(p["raised"])
    for b, v in p["rot"].items():
        set_rot(b, *v)
    for b, v in p["loc"].items():
        set_loc(b, *v)
    for b, v in p["scl"].items():
        set_scale(b, *v)
    set_expression(p["eyes"], p["mouth"])


def pulse(f, table):
    """table {frame: weight}: weight of a short flick at that frame (0 elsewhere)."""
    return table.get(f, 0.0)


# ---------------------------------------------------------------------------------------------------------------------
# interpolation for key-framed (non periodic) motion
# ---------------------------------------------------------------------------------------------------------------------
def _slope(keys, j):
    if j <= 0 or j >= len(keys) - 1:
        return 0.0
    d0 = (keys[j][1] - keys[j - 1][1]) / (keys[j][0] - keys[j - 1][0])
    d1 = (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0])
    if d0 * d1 <= 0.0:
        return 0.0
    return 2.0 * d0 * d1 / (d0 + d1)          # harmonic mean: monotone, no overshoot


def hermite(keys, f):
    """keys: [(frame, value)] ascending. Monotone cubic Hermite (PCHIP-like), flat outside the range."""
    if f <= keys[0][0]:
        return keys[0][1]
    if f >= keys[-1][0]:
        return keys[-1][1]
    i = 0
    while not (keys[i][0] <= f <= keys[i + 1][0]):
        i += 1
    (x0, y0), (x1, y1) = keys[i], keys[i + 1]
    h = x1 - x0
    m0, m1 = _slope(keys, i) * h, _slope(keys, i + 1) * h
    u = (f - x0) / h
    return ((2 * u ** 3 - 3 * u ** 2 + 1) * y0 + (u ** 3 - 2 * u ** 2 + u) * m0
            + (-2 * u ** 3 + 3 * u ** 2) * y1 + (u ** 3 - u ** 2) * m1)


def periodic_hermite(keys, f, n):
    """Same on a cycle of n frames: keys are tiled (-n, 0, +n) so the curve is C1 across the seam."""
    tiled = [(x - n, y) for x, y in keys] + list(keys) + [(x + n, y) for x, y in keys]
    return hermite(tiled, f % n)


def blend_poses(a, b, w):
    """Channel-wise lerp of two poses (discrete fields come from `a` while w < 0.5, else from `b`)."""
    out = new_pose()
    for kind, default in (("rot", (0.0, 0.0, 0.0)), ("loc", (0.0, 0.0, 0.0)), ("scl", (1.0, 1.0, 1.0))):
        for bone in set(a[kind]) | set(b[kind]):
            va, vb = a[kind].get(bone, default), b[kind].get(bone, default)
            out[kind][bone] = tuple(x + (y - x) * w for x, y in zip(va, vb))
    src = a if w < 0.5 else b
    out["eyes"], out["mouth"], out["raised"] = src["eyes"], src["mouth"], src["raised"]
    return out


def keyed_poses(keys, f):
    """keys: [(frame, pose)] ascending. Per-channel monotone Hermite; discrete fields: last key with frame <= f."""
    out = new_pose()
    for kind, default in (("rot", (0.0, 0.0, 0.0)), ("loc", (0.0, 0.0, 0.0)), ("scl", (1.0, 1.0, 1.0))):
        bones = set()
        for _, p in keys:
            bones |= set(p[kind])
        for bone in bones:
            comps = []
            for c in range(3):
                comps.append(hermite([(fr, p[kind].get(bone, default)[c]) for fr, p in keys], f))
            out[kind][bone] = tuple(comps)
    cur = keys[0][1]
    for fr, p in keys:
        if fr <= f:
            cur = p
    out["eyes"], out["mouth"], out["raised"] = cur["eyes"], cur["mouth"], cur["raised"]
    return out


# ---------------------------------------------------------------------------------------------------------------------
# sad (10 fps, 16 frames, loop): slow breath, head slowly bobs, ears droop with one small twitch, low slow tail,
# half-lidded sad eyes with one slow blink
# ---------------------------------------------------------------------------------------------------------------------
SAD_BLINK = {12: "half", 13: "closed", 14: "half"}
SAD_EAR_TWITCH = {9: 0.45, 10: 1.0, 11: 0.4}


def sad_loop(f, n=16):
    t = f / float(n)
    s = math.sin(TAU * t)
    p = new_pose()
    # base = approved poster pose (poses_lib.pose_sad)
    rot(p, "neck", 4.0 + 0.7 * math.sin(TAU * t - 0.5), 0, 0)
    rot(p, "head", 15.0 + 2.4 * math.sin(TAU * t - 0.5), -6.0 + 1.6 * math.sin(TAU * t + 0.9), 1.6 * math.sin(TAU * t - 1.2))
    tw = pulse(f, SAD_EAR_TWITCH)
    rot(p, "ear_l", 0, -14.0 + 1.2 * s, 0)
    rot(p, "ear_r", 0, 14.0 - 11.0 * tw - 1.0 * s, 0)
    for i, (a, ph) in enumerate(((1.5, 0.0), (3.0, 0.5), (4.5, 1.0), (6.0, 1.5))):
        rot(p, TAIL[i], (2, 3, 4, 3)[i] + 0.25 * a * math.sin(TAU * t - ph - 0.7),
            0, (-6, -12, -14, -12)[i] + a * math.sin(TAU * t - ph))
    # slow breath (belly follows the chest with a lag), body slightly lowered
    scl(p, "body", 1.02, 1.02, 0.96 + 0.006 * math.sin(TAU * t - 0.6))
    scl(p, "chest", 1.0 + 0.008 * s, 1.0 + 0.008 * s, 0.97 + 0.02 * s)
    loc(p, "neck", 0, 0, 0.004 * s)
    p["eyes"] = SAD_BLINK.get(f, "sad")
    p["mouth"] = "smile"
    return p


# ---------------------------------------------------------------------------------------------------------------------
# sleepy (10 fps, 16 frames, loop): eyes closed, the head slowly sinks, snaps back up a bit and settles; deep slow breath
# ---------------------------------------------------------------------------------------------------------------------
SLEEPY_NOD = [(0, 24.0), (9, 32.0), (12, 19.5), (14, 22.5)]       # head pitch keys (degrees, + = down), periodic


def sleepy_loop(f, n=16):
    t = f / float(n)
    s = math.sin(TAU * t)
    pitch = periodic_hermite(SLEEPY_NOD, f, n)
    snap = max(0.0, min(1.0, (32.0 - pitch) / 12.5)) * (1.0 if 9 <= f % n <= 14 else 0.0)   # 0..1 while the head is recovering
    p = new_pose()
    rot(p, "neck", 6.0 + 0.28 * (pitch - 24.0), 6.0, 0)
    rot(p, "head", pitch, -10.0 + 1.4 * math.sin(TAU * t + 0.4), 1.5 * math.sin(TAU * t - 0.8))
    rot(p, "ear_l", 0, -8.0 - 5.0 * snap, 0)
    rot(p, "ear_r", 0, 8.0 + 5.0 * snap, 0)
    for i, (a, ph) in enumerate(((1.0, 0.0), (2.0, 0.5), (3.0, 1.0), (4.0, 1.5))):
        rot(p, TAIL[i], (6, 10, 12, 10)[i], 0, (-8, -14, -16, -12)[i] + a * math.sin(TAU * t - ph))
    # "belirgin yavaş nefes": bigger swell than neutral; exhale as the head sinks
    b = math.sin(TAU * t - 1.3)
    scl(p, "body", 1.03, 1.03, 0.95 + 0.012 * math.sin(TAU * t - 1.9))
    scl(p, "chest", 1.0 + 0.016 * b, 1.0 + 0.016 * b, 0.96 + 0.036 * b)
    loc(p, "neck", 0, 0, 0.007 * b)
    p["eyes"] = "closed"
    p["mouth"] = "smile"
    return p


# ---------------------------------------------------------------------------------------------------------------------
# happy (10 fps, 16 frames, loop): ^ ^ eyes + open mouth, head tilts side to side, tail wags, small bouncy breath
# ---------------------------------------------------------------------------------------------------------------------
def happy_loop(f, n=16):
    t = f / float(n)
    c1, s1 = math.cos(TAU * t), math.sin(TAU * t)
    b = 0.5 - 0.5 * math.cos(2 * TAU * t)            # two small bounces per loop (0 at frame 0)
    p = new_pose()
    rot(p, "neck", 0.0, 3.0 * c1, 0)
    rot(p, "head", -5.0 + 2.0 * math.sin(2 * TAU * t - 0.8), 11.0 * c1, 4.0 * s1)
    ew = math.sin(2 * TAU * t - 1.0)
    rot(p, "ear_l", 0, 6.0 + 4.0 * ew - 2.0 * c1, 0)
    rot(p, "ear_r", 0, -6.0 + 4.0 * ew - 2.0 * c1, 0)
    for i, (a, ph) in enumerate(((3.0, 0.0), (6.0, 0.55), (9.0, 1.1), (12.0, 1.65))):
        w = math.sin(2 * TAU * t - ph)
        rot(p, TAIL[i], (-14, -26, -30, -30)[i] + 0.25 * a * math.sin(2 * TAU * t - ph - 0.9), 0,
            (4, 10, 14, 16)[i] + a * w)
    loc(p, "root", 0, 0, 0.022 * b)
    scl(p, "root", 1.0 - 0.006 * (b - 0.5), 1.0 - 0.006 * (b - 0.5), 1.0 + 0.016 * (b - 0.5))
    scl(p, "chest", 1.0, 1.0, 1.0 + 0.016 * math.sin(2 * TAU * t - 0.6))
    p["eyes"] = "happy"
    p["mouth"] = "open"
    return p


# ---------------------------------------------------------------------------------------------------------------------
# excited (12 fps, 16 frames, loop): paws up (raised-arm meshes), light bounce, paws pump, ears upright, fast tail wag
# ---------------------------------------------------------------------------------------------------------------------
def excited_loop(f, n=16):
    t = f / float(n)
    c1, s1 = math.cos(TAU * t), math.sin(TAU * t)
    b = 0.5 + 0.5 * math.sin(2 * TAU * t)           # two hops per loop, frame 0 half way up
    p = new_pose()
    p["raised"] = True
    pump = math.sin(2 * TAU * t - 0.7)
    rot(p, "arm_l", -62.0 + 8.0 * pump, -14.0 + 4.0 * pump, 0)
    rot(p, "arm_r", -62.0 + 8.0 * pump, 14.0 - 4.0 * pump, 0)
    rot(p, "paw_l", -45.0 + 9.0 * math.sin(2 * TAU * t - 1.4), 0, 0)
    rot(p, "paw_r", -45.0 + 9.0 * math.sin(2 * TAU * t - 1.4), 0, 0)
    loc(p, "root", 0, 0, 0.008 + 0.078 * b)
    scl(p, "root", 1.0 - 0.016 * (b - 0.5) * 2, 1.0 - 0.016 * (b - 0.5) * 2, 1.0 + 0.032 * (b - 0.5) * 2 + 0.008)
    rot(p, "head", -8.0 + 2.5 * math.sin(2 * TAU * t - 1.0), 9.0 * c1, 3.0 * s1)
    lag = math.sin(2 * TAU * t - 1.9)
    rot(p, "ear_l", 0, 4.0 + 5.0 * lag, 0)           # upright, a little overshoot on every landing
    rot(p, "ear_r", 0, -4.0 + 5.0 * lag, 0)
    for i, (a, ph) in enumerate(((3.0, 0.0), (6.0, 0.55), (9.0, 1.1), (12.0, 1.65))):
        rot(p, TAIL[i], (-18, -30, -36, -36)[i] + 0.25 * a * math.sin(2 * TAU * t - ph - 0.9), 0,
            (5, 12, 16, 18)[i] + a * math.sin(2 * TAU * t - ph))
    scl(p, "chest", 1.0, 1.0, 1.0 + 0.012 * math.sin(2 * TAU * t - 0.5))
    p["eyes"] = "happy"
    p["mouth"] = "open"
    return p


# ---------------------------------------------------------------------------------------------------------------------
# cheer (12 fps, 16 frames, ONE SHOT): sit -> crouch -> jump (peak inside the frame) -> land -> sit like `happy` frame 0
#   f0 ready, f1 anticipation, f2 crouch (arms folded at the chest), f3 take-off, f4..f8 air (peak f5-f7), f9 touch-down,
#   f10 squash, f11 rebound with arms folded again, f12 the model's own legs are back (settle), f13, f14 overshoot,
#   f15 == happy_loop(0).
# The separate arm meshes never hang down: they only exist while they are raised or folded at the chest (hanging, they
# look like long white sticks), so the swap leg-pads <-> arm meshes happens at f2 and f12, inside the squash frames.
# ---------------------------------------------------------------------------------------------------------------------
CHEER_PEAK = 0.165
CHEER_PEAK_FRAME = 6
FOLD = dict(arm=(-62.0, 14.0), paw=-45.0)      # excited pose: paws held in front of the chest


def _ck(raised=False, eyes="open", mouth="smile", **kw):
    p = new_pose()
    p["raised"], p["eyes"], p["mouth"] = raised, eyes, mouth
    for key, val in kw.items():
        kind, bone = key.split("__")
        p[kind][bone] = val
    return p


def _arms(p, rx, ry, paw):
    rot(p, "arm_l", rx, -ry, 0)
    rot(p, "arm_r", rx, ry, 0)
    rot(p, "paw_l", paw, 0, 0)
    rot(p, "paw_r", paw, 0, 0)
    return p


def _tail(p, rx, rz):
    set_tail(p, rx, rz)
    return p


def cheer_keys():
    keys = []
    # f0: ready sit, relaxed
    keys.append((0, _ck()))
    # f1: anticipation, a tiny dip, head nods down
    k = _ck(rot__head=(4.0, 0, 0), rot__neck=(2.0, 0, 0), scl__root=(1.01, 1.01, 0.97))
    keys.append((1, k))
    # f2: crouch, eyes squeezed shut, ears back, arms pulled to the chest (arm meshes appear)
    k = _ck(raised=True, eyes="happy", rot__head=(10.0, 0, 0), rot__neck=(4.0, 0, 0), scl__root=(1.05, 1.05, 0.88),
            scl__chest=(1.0, 1.0, 0.97), rot__ear_l=(0, -8.0, 0), rot__ear_r=(0, 8.0, 0))
    _arms(k, -62.0, 14.0, -45.0)
    _tail(k, (-2, -4, -6, -4), (0, 0, 0, 0))
    keys.append((2, k))
    # f3: push-off, body stretches, arms swing up and out
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(-8.0, 2.0, 0), rot__neck=(-3.0, 0, 0),
            scl__root=(0.97, 0.97, 1.08), rot__ear_l=(0, -12.0, 0), rot__ear_r=(0, 12.0, 0))
    _arms(k, -50.0, 72.0, -22.0)
    _tail(k, (-8, -14, -16, -14), (2, 5, 7, 8))
    keys.append((3, k))
    # f4: rising, arms nearly in the V
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(-11.0, 4.0, 0), rot__neck=(-4.0, 0, 0),
            scl__root=(0.965, 0.965, 1.07), rot__ear_l=(0, -14.0, 0), rot__ear_r=(0, 14.0, 0))
    _arms(k, -34.0, 118.0, -12.0)
    _tail(k, (-18, -28, -32, -32), (4, 10, 14, 16))
    keys.append((4, k))
    # f5..f7: peak = the approved cheer poster pose (poses_lib.pose_cheer)
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(-12.0, 6.0, 0), rot__neck=(-4.0, 0, 0),
            scl__root=(0.96, 0.96, 1.06), rot__ear_l=(0, -10.0, 0), rot__ear_r=(0, 10.0, 0))
    _arms(k, -22.0, 152.0, -8.0)
    _tail(k, (-24, -34, -40, -40), (6, 14, 18, 20))
    keys.append((5, k))
    keys.append((6, k))
    keys.append((7, k))
    # f8: starting to fall, arms swing in front of the head, ears lift
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(-8.0, 6.0, 0), rot__neck=(-2.0, 0, 0),
            scl__root=(0.98, 0.98, 1.04), rot__ear_l=(0, -4.0, 0), rot__ear_r=(0, 4.0, 0))
    _arms(k, -34.0, 120.0, -14.0)
    _tail(k, (-20, -30, -34, -34), (6, 12, 16, 18))
    keys.append((8, k))
    # f9: touch-down, squash, arms swinging in toward the chest
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(5.0, 6.0, 0), rot__neck=(3.0, 0, 0),
            scl__root=(1.04, 1.04, 0.92), scl__chest=(1.0, 1.0, 0.98), rot__ear_l=(0, 4.0, 0), rot__ear_r=(0, -4.0, 0))
    _arms(k, -48.0, 78.0, -30.0)
    _tail(k, (-6, -12, -14, -12), (4, 8, 10, 10))
    keys.append((9, k))
    # f10: deepest squash, paws at the chest
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(7.0, 7.0, 0), rot__neck=(4.0, 0, 0),
            scl__root=(1.05, 1.05, 0.90), scl__chest=(1.0, 1.0, 0.97), rot__ear_l=(0, 8.0, 0), rot__ear_r=(0, -8.0, 0))
    _arms(k, -58.0, 30.0, -42.0)
    _tail(k, (-8, -14, -16, -14), (4, 9, 12, 12))
    keys.append((10, k))
    # f11: rebound, slight stretch, paws held at the chest
    k = _ck(raised=True, eyes="happy", mouth="open", rot__head=(-2.0, 9.0, 0), rot__neck=(-1.0, 0, 0),
            scl__root=(0.99, 0.99, 1.02), rot__ear_l=(0, 8.0, 0), rot__ear_r=(0, -8.0, 0))
    _arms(k, -62.0, 14.0, -45.0)
    _tail(k, (-16, -26, -30, -30), (4, 10, 14, 16))
    keys.append((11, k))
    return keys


def cheer_loop(f, n=16):
    keys = cheer_keys()
    last = happy_loop(0)                         # final frame == happy's first frame
    if f <= 11:
        p = keyed_poses(keys, float(f))
    else:
        # 12..14: the model's own legs are back, head tilt overshoots a hair, then exactly happy frame 0
        k11 = keys[-1][1]
        w = {12: 0.55, 13: 0.82, 14: 0.96, 15: 1.0}[f]
        p = blend_poses(k11, last, w)
        if f == 14:
            add_rot(p, "head", 0, 1.2, 0)
        p["raised"] = False
        p["eyes"], p["mouth"] = "happy", "open"
    # jump arc (parabola) between take-off f3 and touch-down f9
    z = 0.0
    if 3 < f < 9:
        u = (f - CHEER_PEAK_FRAME) / 3.0
        z = CHEER_PEAK * (1.0 - u * u)
    loc(p, "root", 0, 0, z)
    return p


# ---------------------------------------------------------------------------------------------------------------------
# peek (10 fps, 16 frames, loop): corner peek (head + one paw), creeps a little in and out, ears twitch alternately,
# one blink, the paw waves slightly
# ---------------------------------------------------------------------------------------------------------------------
PEEK_BLINK = {7: "half", 8: "closed", 9: "half"}
PEEK_EAR_R = {2: 0.5, 3: 1.0, 4: 0.45}
PEEK_EAR_L = {11: 0.5, 12: 1.0, 13: 0.45}


def peek_loop(f, n=16):
    t = f / float(n)
    s, c = math.sin(TAU * t), math.cos(TAU * t)
    p = new_pose()
    p["raised"] = True
    # the camera never moves: the whole cat sits at PEEK_ROOT and creeps a hair along x / z
    loc(p, "root", PEEK_ROOT[0] + 0.022 * s, PEEK_ROOT[1], PEEK_ROOT[2] + 0.012 * math.sin(TAU * t - 0.6))
    rot(p, "neck", 0, -6.0 + 1.0 * s, -8.0)
    rot(p, "head", -4.0 + 1.6 * math.sin(TAU * t - 0.9), -12.0 + 2.0 * math.sin(TAU * t + 0.8), -14.0 + 3.0 * s)
    rot(p, "arm_r", -95.0 + 3.0 * math.sin(TAU * t - 0.4), 55.0, 0)
    rot(p, "paw_r", -20.0 + 9.0 * math.sin(2 * TAU * t - 0.3), 0, 0)
    rot(p, "ear_r", 0, -6.0 - 20.0 * pulse(f, PEEK_EAR_R), 0)
    rot(p, "ear_l", 0, 6.0 + 20.0 * pulse(f, PEEK_EAR_L), 0)
    scl(p, "chest", 1.0, 1.0, 1.0 + 0.012 * s)
    p["eyes"] = PEEK_BLINK.get(f, "open")
    p["mouth"] = "smile"
    return p


# ---------------------------------------------------------------------------------------------------------------------
# registry: state -> (fps, frames, loop, posterFrame, pose function, motion summary)
# ---------------------------------------------------------------------------------------------------------------------
def neutral_loop(f, n=16):
    """Unchanged idle (poses_lib.pose_neutral_loop); it applies the pose itself, so return None."""
    pose_neutral_loop(f)
    return None


SPECS = {
    "neutral": dict(fps=10, frames=16, loop=True, posterFrame=0, fn=neutral_loop),
    "sad": dict(fps=10, frames=16, loop=True, posterFrame=0, fn=sad_loop),
    "sleepy": dict(fps=10, frames=16, loop=True, posterFrame=0, fn=sleepy_loop),
    "happy": dict(fps=10, frames=16, loop=True, posterFrame=0, fn=happy_loop),
    "excited": dict(fps=12, frames=16, loop=True, posterFrame=0, fn=excited_loop),
    "cheer": dict(fps=12, frames=16, loop=False, posterFrame=CHEER_PEAK_FRAME, fn=cheer_loop),
    "peek": dict(fps=10, frames=16, loop=True, posterFrame=0, fn=peek_loop),
}
ORDER = ("neutral", "sad", "sleepy", "happy", "excited", "cheer", "peek")


def pose_frame(state, f):
    """Pose the rig for frame f of `state` (applies it)."""
    spec = SPECS[state]
    p = spec["fn"](f, spec["frames"])
    if p is not None:
        apply_pose(p)

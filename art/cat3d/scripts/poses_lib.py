"""State key poses (rig + expression). Angles in degrees, world-axis rotations in the parent's frame (see rig_lib).

Cat faces -Y; cat's left (suffix _l) = +X = image right.
head: rx>0 pitch down, ry roll (tilt), rz yaw. ear_x ry: +/- tilts the ear sideways. arm: rx<0 swings forward,
ry<0 (arm_l) / ry>0 (arm_r) swings outward. tail: rx<0 lifts, rx>0 lowers, rz curls sideways.
"""
import math
from rig_lib import *
from materials_lib import set_expression

STATES = ("neutral", "sad", "sleepy", "happy", "excited", "cheer", "peek")


def _ears(l, r):
    set_rot("ear_l", ry=l)
    set_rot("ear_r", ry=r)


def _tail(rx=(0, 0, 0, 0), rz=(0, 0, 0, 0)):
    for i in range(4):
        set_rot("tail%d" % (i + 1), rx=rx[i], rz=rz[i])


def pose_neutral(t=0.0):
    pass


def pose_sad():
    set_rot("neck", rx=4)
    set_rot("head", rx=15, ry=-6)
    _ears(-14, 14)                           # drooping outward
    _tail(rx=(2, 3, 4, 3), rz=(-6, -12, -14, -12))
    set_scale("body", 1.02, 1.02, 0.96)
    set_scale("chest", 1.0, 1.0, 0.97)
    set_expression("sad", "smile")


def pose_sleepy():
    set_rot("neck", rx=6, ry=6)
    set_rot("head", rx=24, ry=-10)
    _ears(-8, 8)
    _tail(rx=(6, 10, 12, 10), rz=(-8, -14, -16, -12))
    set_scale("body", 1.03, 1.03, 0.95)
    set_scale("chest", 1.0, 1.0, 0.96)
    set_expression("closed", "smile")


def pose_happy():
    set_rot("head", rx=-5, ry=11)
    _ears(6, -6)
    _tail(rx=(-14, -26, -30, -30), rz=(4, 10, 14, 16))
    set_expression("happy", "open")


def pose_excited():
    set_raised_arms(True)
    set_rot("arm_l", rx=-62, ry=-14)
    set_rot("arm_r", rx=-62, ry=14)
    set_rot("paw_l", rx=-45)
    set_rot("paw_r", rx=-45)
    set_loc("root", z=0.05)
    set_scale("root", 0.985, 0.985, 1.025)
    set_rot("head", rx=-8, ry=9)
    _ears(8, -8)
    _tail(rx=(-18, -30, -36, -36), rz=(5, 12, 16, 18))
    set_expression("happy", "open")


def pose_cheer():
    set_raised_arms(True)
    # world-axis Euler XYZ = X first, then Y: a small forward tilt, then the spread about the cat's front axis
    set_rot("arm_l", rx=-22, ry=-152)
    set_rot("arm_r", rx=-22, ry=152)
    set_rot("paw_l", rx=-8)
    set_rot("paw_r", rx=-8)
    set_loc("root", z=0.16)
    set_scale("root", 0.96, 0.96, 1.06)
    set_rot("neck", rx=-4)
    set_rot("head", rx=-12, ry=6)
    _ears(-10, 10)
    _tail(rx=(-24, -34, -40, -40), rz=(6, 14, 18, 20))
    set_expression("happy", "open")


# peek: the camera never moves, so the cat is shifted so that only head + one paw enter the frame from the bottom right
PEEK_ROOT = (0.50, 0.0, -0.40)


def pose_peek():
    set_raised_arms(True)
    set_loc("root", x=PEEK_ROOT[0], y=PEEK_ROOT[1], z=PEEK_ROOT[2])
    set_rot("root", ry=0, rz=0)
    set_rot("neck", ry=-6, rz=-8)
    set_rot("head", rx=-4, ry=-12, rz=-14)
    set_rot("arm_r", rx=-95, ry=55)          # the cat's right paw (image left) reaches up beside the chin
    set_rot("paw_r", rx=-20)
    _ears(6, -6)
    set_expression("open", "smile")


POSES = {"neutral": pose_neutral, "sad": pose_sad, "sleepy": pose_sleepy, "happy": pose_happy,
         "excited": pose_excited, "cheer": pose_cheer, "peek": pose_peek}


def apply_state(name):
    """Reset everything and apply the state's key pose + expression."""
    reset_pose()
    set_raised_arms(False)
    set_expression("open", "smile")
    POSES[name]()


# ----- neutral idle loop (periodic: frame n == frame 0). Written for LOOP_N = 16 frames; every frame-based table is
# expressed in that 16-frame "reference" coordinate u = f * 16 / n, so the loop can be sampled with any n (stage 9: 32).
LOOP_N = 16
BLINK = {6: "half", 7: "closed", 8: "half"}     # reference frames at 10 fps = 0.3 s (u in [6, 9))
EAR_TWITCH = {10: 0.55, 11: 1.0, 12: 0.45}      # the ear_r flicks once per loop


def _slope(keys, j):
    if j <= 0 or j >= len(keys) - 1:
        return 0.0
    d0 = (keys[j][1] - keys[j - 1][1]) / (keys[j][0] - keys[j - 1][0])
    d1 = (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0])
    if d0 * d1 <= 0.0:
        return 0.0
    return 2.0 * d0 * d1 / (d0 + d1)          # harmonic mean: monotone, no overshoot


def hermite(keys, f):
    """keys: [(x, value)] ascending. Monotone cubic Hermite (PCHIP-like), flat outside the range."""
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


def pulse_curve(u, table):
    """Smooth version of a per-frame pulse table {reference frame: weight}: monotone Hermite through the table
    (0 one frame before the first and one after the last entry). At integer u it returns exactly the table value."""
    ks = sorted(table)
    keys = [(ks[0] - 1, 0.0)] + [(k, table[k]) for k in ks] + [(ks[-1] + 1, 0.0)]
    return hermite(keys, u)


def table_state(u, table, default="open"):
    """Discrete state table {reference frame: state}: the state of the reference frame that contains u."""
    return table.get(int(math.floor(u + 1e-9)), default)


def pose_neutral_loop(f, n=LOOP_N):
    """Pose + expression of idle frame f (0..n-1). Returns the eye state."""
    reset_pose()
    set_raised_arms(False)
    t = f / float(n)
    u = f * LOOP_N / float(n)
    s = math.sin(2 * math.pi * t)
    c = math.cos(2 * math.pi * t)
    # breathing: chest swells, head rides up a hair, belly follows with a lag
    set_scale("chest", 1.0 + 0.012 * s, 1.0 + 0.012 * s, 1.0 + 0.022 * s)
    set_scale("body", 1.0, 1.0, 1.0 + 0.008 * math.sin(2 * math.pi * t - 0.5))
    set_loc("neck", z=0.004 * s)
    set_rot("head", rx=1.0 * s, rz=1.6 * c)          # tiny nod + slow look-around
    # tail: travelling wave, stronger toward the tip
    for i, (a, ph) in enumerate(((2.0, 0.0), (5.0, 0.6), (9.0, 1.2), (13.0, 1.8))):
        set_rot("tail%d" % (i + 1), rx=0.35 * a * math.sin(2 * math.pi * t - ph - 0.8), rz=a * math.sin(2 * math.pi * t - ph))
    # ear twitch (one ear, short)
    set_rot("ear_r", ry=-16.0 * pulse_curve(u, EAR_TWITCH))
    set_rot("ear_l", ry=1.2 * s)
    eyes = table_state(u, BLINK)
    set_expression(eyes, "smile")
    return eyes

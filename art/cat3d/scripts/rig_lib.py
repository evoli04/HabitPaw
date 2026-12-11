"""Bone layout and pose helpers for the sitting-cat rig.

Names: `_l` = the cat's LEFT = +X = right side of the image when the cat faces the camera (-Y).

 root                      ground pivot, translation / hop
  body                     hips + haunches (squash, sway)
   chest                   torso, breathing
    neck                   collar + bell ride on this bone (the collar must not slide when the head turns)
     head                  skull, eyes, jaw, cheeks (rigid)
      ear_l  ear_r
    arm_l  arm_r           front leg (upper)
     paw_l  paw_r          front paw (lower)
   tail1..tail4            4-bone chain along the tail centre line
"""
import bpy, math, os, sys
from mathutils import Vector, Matrix, Euler, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *

HEAD_PIVOT_Z = 0.455
# raised-arm mesh path (cat's left); the model's own front legs are thin fused pads that tear when rotated, so the
# arms used for "paws up" poses are separate tube meshes (ArmL / ArmR) and the pads sink into the chest (shape key).
ARM_S = (0.17, -0.12, 0.29)
ARM_E = (0.19, -0.19, 0.14)
ARM_P = (0.19, -0.255, 0.025)


def _mx(p):
    return (-p[0], p[1], p[2])


BONES = [
    # name, parent, head, tail, deform
    ("root", None, (0.0, 0.0, 0.0), (0.0, 0.12, 0.0), False),
    ("body", "root", (0.0, 0.05, 0.10), (0.0, 0.04, 0.27), True),
    ("chest", "body", (0.0, 0.0, 0.27), (0.0, -0.01, 0.39), True),
    ("neck", "chest", (0.0, -0.01, 0.36), (0.0, -0.01, HEAD_PIVOT_Z), True),
    ("head", "neck", (0.0, -0.01, HEAD_PIVOT_Z), (0.0, 0.0, 0.93), True),
    ("ear_l", "head", (0.22, 0.0, 0.80), (0.335, 0.0, 0.995), True),
    ("ear_r", "head", (-0.22, 0.0, 0.80), (-0.335, 0.0, 0.995), True),
    ("arm_l", "chest", ARM_S, ARM_E, True),
    ("paw_l", "arm_l", ARM_E, ARM_P, True),
    ("arm_r", "chest", _mx(ARM_S), _mx(ARM_E), True),
    ("paw_r", "arm_r", _mx(ARM_E), _mx(ARM_P), True),
]
TAIL_BONES = ["tail1", "tail2", "tail3", "tail4"]
DEFORM_BONES = [b[0] for b in BONES if b[4]] + TAIL_BONES


def create_rig():
    arm = bpy.data.armatures.new("RigArm")
    arm.display_type = "STICK"
    rig = bpy.data.objects.new("Rig", arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones
    made = {}
    for name, parent, head, tail, deform in BONES:
        b = eb.new(name)
        b.head, b.tail = Vector(head), Vector(tail)
        b.use_deform = deform
        made[name] = b
    for name, parent, *_ in BONES:
        if parent:
            made[name].parent = made[parent]
    # tail chain along the mesh centre line
    pts = [tail_point_at(f) for f in (0.0, 0.25, 0.5, 0.75, 1.0)]
    prev = made["body"]
    for i, n in enumerate(TAIL_BONES):
        b = eb.new(n)
        b.head, b.tail = pts[i], pts[i + 1]
        b.parent = prev
        b.use_deform = True
        prev = b
    bpy.ops.object.mode_set(mode="OBJECT")
    for pbn in rig.pose.bones:
        pbn.rotation_mode = "QUATERNION"
    return rig


# ----------------------------------------------------------------------------
# pose helpers (world-axis rotations expressed in the bone's rest frame)
# ----------------------------------------------------------------------------
def _Rb(rig, name):
    return rig.data.bones[name].matrix_local.to_3x3()


def reset_pose(rig=None):
    rig = rig or rig_obj()
    for pbn in rig.pose.bones:
        pbn.rotation_mode = "QUATERNION"
        pbn.location = (0, 0, 0)
        pbn.rotation_quaternion = (1, 0, 0, 0)
        pbn.scale = (1, 1, 1)


def set_rot(name, rx=0.0, ry=0.0, rz=0.0, rig=None):
    """Rotation about the world X/Y/Z axes (degrees), evaluated in the parent's frame."""
    rig = rig or rig_obj()
    Rb = _Rb(rig, name)
    W = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_matrix()
    L = Rb.inverted() @ W @ Rb
    rig.pose.bones[name].rotation_quaternion = L.to_quaternion()


def set_loc(name, x=0.0, y=0.0, z=0.0, rig=None):
    rig = rig or rig_obj()
    Rb = _Rb(rig, name)
    rig.pose.bones[name].location = Rb.inverted() @ Vector((x, y, z))


def set_scale(name, sx=1.0, sy=1.0, sz=1.0, rig=None):
    """World-axis scale for axis-aligned bones (root, body, chest, neck, head)."""
    rig = rig or rig_obj()
    Rb = _Rb(rig, name)
    w = (sx, sy, sz)
    out = []
    for i in range(3):
        col = Vector((Rb[0][i], Rb[1][i], Rb[2][i]))
        a = max(range(3), key=lambda j: abs(col[j]))
        out.append(w[a])
    rig.pose.bones[name].scale = out


def key_pose(frame, rig=None, only=None):
    rig = rig or rig_obj()
    for pbn in rig.pose.bones:
        if only and pbn.name not in only:
            continue
        pbn.keyframe_insert("rotation_quaternion", frame=frame)
        pbn.keyframe_insert("location", frame=frame)
        pbn.keyframe_insert("scale", frame=frame)


def set_raised_arms(raised, rig=None):
    """Show the separate arm meshes and sink the model's own front-leg pads into the chest (or the opposite)."""
    for n in ("ArmL", "ArmR"):
        o = bpy.data.objects.get(n)
        if o:
            o.hide_render = not raised
            o.hide_viewport = not raised
    cat = cat_obj()
    if cat.data.shape_keys and "legs_hidden" in cat.data.shape_keys.key_blocks:
        cat.data.shape_keys.key_blocks["legs_hidden"].value = 1.0 if raised else 0.0

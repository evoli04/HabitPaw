"""Stage 02: build the new tail as a separate mesh.

The generator's tail was a short flat stub (removed in stage 01). The 2D character has a thick, round-tipped
tail that leaves the back-left haunch (image right) and curls forward on the ground. We sweep a circle along
a Catmull-Rom path (cat_lib.TAIL_PATH) with a radius profile and hemispherical end caps (watertight), embedded in
the haunch so that it grows out of the body. The mesh carries a float attribute `s` (0 = base, 1 = tip) that
stage 04 turns into 4-bone skin weights.

    blender -b --factory-startup --python art/cat3d/scripts/02_tail.py
"""
import bpy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *


def radius(t):
    return R_BASE + (R_MID - R_BASE) * smoothstep(0.0, 0.55, t) + (R_TIP - R_MID) * smoothstep(0.55, 1.0, t)


def build():
    load_stage(1)
    o, total = make_tube("Tail", TAIL_PATH, radius, sides=SIDES, seg=SEG, cap_start=True, cap_end=True)
    print("TAIL verts", len(o.data.vertices), "faces", len(o.data.polygons), "length %.3f" % total)
    save_stage(2)


build()

"""Rig test: head yaw/pitch/roll, ears, paw lift, tail curl, body hop/squash -> build/rigtest/contact_rig.png

Two rows per pose group: the fixed sprite camera and a 3/4 camera that exposes tearing / spikes / sliding textures.

    blender -b --factory-startup --python art/cat3d/scripts/08_rig_test.py -- [--stage 5]
"""
import bpy, os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from PIL import Image, ImageDraw, ImageFont

TESTS = [
    ("rest", lambda: None),
    ("head yaw +25", lambda: set_rot("head", rz=25)),
    ("head yaw -25", lambda: set_rot("head", rz=-25)),
    ("head pitch +20 (down)", lambda: set_rot("head", rx=20)),
    ("head pitch -20 (up)", lambda: set_rot("head", rx=-20)),
    ("head roll +15", lambda: set_rot("head", ry=15)),
    ("head roll -15", lambda: set_rot("head", ry=-15)),
    ("ear_l +20 / ear_r -20", lambda: (set_rot("ear_l", ry=20), set_rot("ear_r", ry=-20))),
    ("ear_l -20 / ear_r +20", lambda: (set_rot("ear_l", ry=-20), set_rot("ear_r", ry=20))),
    ("paw_l lift 70 (out)", lambda: (set_raised_arms(True), set_rot("arm_l", ry=-70))),
    ("paws 80 out + 25 fwd", lambda: (set_raised_arms(True), set_rot("arm_l", rx=-25, ry=-80), set_rot("arm_r", rx=-25, ry=80))),
    ("paws 70 fwd, elbow bent", lambda: (set_raised_arms(True), set_rot("arm_l", rx=-70, ry=-12), set_rot("arm_r", rx=-70, ry=12), set_rot("paw_l", rx=-35), set_rot("paw_r", rx=-35))),
    ("paws up (cheer V)", lambda: (set_raised_arms(True), set_rot("arm_l", rx=-22, ry=-152), set_rot("arm_r", rx=-22, ry=152))),
    ("tail curl", lambda: (set_rot("tail1", rz=-18), set_rot("tail2", rz=-28), set_rot("tail3", rz=-35), set_rot("tail4", rz=-40))),
    ("tail up / lift", lambda: (set_rot("tail1", rx=-20), set_rot("tail2", rx=-30), set_rot("tail3", rx=-35), set_rot("tail4", rx=-35))),
    ("hop +0.12 stretch", lambda: (set_loc("root", z=0.12), set_scale("root", 0.97, 0.97, 1.05))),
    ("squash 0.9", lambda: (set_scale("body", 1.05, 1.05, 0.9), set_scale("chest", 1.0, 1.0, 0.95))),
    ("neck+head combo", lambda: (set_rot("neck", rz=10, rx=5), set_rot("head", rz=20, rx=-12, ry=8))),
]


def main():
    args = script_args()
    load_stage(opt(args, "--stage", 5 if os.path.exists(STAGES[5]) else 4, int))
    look = bpy.context.scene.get("cat_look", "pbr")
    sc = bpy.context.scene
    setup_render(512, 16)
    rig = rig_obj()
    cam = sc.camera
    cam34 = bpy.data.objects.new("cam34", bpy.data.cameras.new("cam34"))
    sc.collection.objects.link(cam34)
    cam34.data.lens = 50
    tgt = Vector((0.05, 0, 0.45))
    az, el, d = math.radians(-38), math.radians(16), 2.4
    cam34.location = tgt + Vector((d * math.cos(el) * math.sin(az), -d * math.cos(el) * math.cos(az), d * math.sin(el)))
    cam34.rotation_euler = (tgt - cam34.location).to_track_quat("-Z", "Y").to_euler()
    outdir = os.path.join(BUILD, "rigtest")
    os.makedirs(outdir, exist_ok=True)
    cells = []
    for name, fn in TESTS:
        reset_pose(rig)
        set_raised_arms(False)
        fn()
        bpy.context.view_layer.update()
        row = []
        for tag, c in (("front", cam), ("34", cam34)):
            sc.camera = c
            p = os.path.join(outdir, "t_%s_%s.png" % (name.split()[0] + str(len(cells)), tag))
            render_to(p)
            row.append(p)
        cells.append((name, row))
    reset_pose(rig)
    sc.camera = cam
    cols = 9
    W = 340
    groups = [cells[i:i + cols] for i in range(0, len(cells), cols)]
    sheet = Image.new("RGB", (W * cols, W * 2 * len(groups)), (242, 241, 250))
    try:
        f = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf", 17)
    except Exception:
        f = ImageFont.load_default()
    dr = ImageDraw.Draw(sheet)
    for gi, grp in enumerate(groups):
        for ci, (name, row) in enumerate(grp):
            for ri, p in enumerate(row):
                im = Image.open(p).convert("RGBA").resize((W, W), Image.LANCZOS)
                sheet.paste(im, (ci * W, (gi * 2 + ri) * W), im)
            dr.text((ci * W + 8, gi * 2 * W + 6), name, fill=(30, 30, 60), font=f)
    path = os.path.join(outdir, "contact_rig.png")
    sheet.save(path)
    print("saved", path, sheet.size)


main()

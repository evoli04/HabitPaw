"""Stage 06: state key poses -> build/posters/<state>.png (512, transparent) + contact_light.png / contact_dark.png.

Render 1024 with the shared sprite camera, Lanczos downscale to 512 in premultiplied space with colour bleed.

    blender -b --factory-startup --python art/cat3d/scripts/06_poses.py -- [--only happy] [--look toon]
"""
import bpy, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from poses_lib import *
from img_lib import *
from PIL import Image


def main():
    args = script_args()
    load_stage(5)
    look = opt(args, "--look", None) or bpy.context.scene.get("cat_look", "pbr")
    if look != bpy.context.scene.get("cat_look"):
        assign_look(look)
    only = opt(args, "--only", None)
    out = os.path.join(BUILD, "posters")
    raw = os.path.join(out, "raw1024")
    os.makedirs(raw, exist_ok=True)
    setup_render(1024, 24)
    times = {}
    posters = []
    names = [only] if only else list(STATES)
    for st in names:
        apply_state(st)
        bpy.context.view_layer.update()
        times[st] = render_to(os.path.join(raw, st + ".png"))
        im = downscale(Image.open(os.path.join(raw, st + ".png")), 512)
        im.save(os.path.join(out, st + ".png"))
    print("render s:", {k: round(v, 2) for k, v in times.items()})
    if not only:
        imgs = [Image.open(os.path.join(out, s + ".png")) for s in STATES]
        sz = contact_sheet(imgs, list(STATES), "#F7F6FC", os.path.join(out, "contact_light.png"), 512, gap=0, label_col=(90, 90, 120, 255))
        contact_sheet(imgs, list(STATES), "#0F1120", os.path.join(out, "contact_dark.png"), 512, gap=0, label_col=(170, 170, 200, 255))
        print("contact size", sz)
    json.dump(times, open(os.path.join(out, "render_times.json"), "w"), indent=1)


main()

"""Debug: render skin weights of each deform bone as a heat map -> build/rigtest/weights_sheet.png

    blender -b --factory-startup --python art/cat3d/scripts/rig_weights_view.py -- [--stage 4]
"""
import bpy, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from PIL import Image, ImageDraw, ImageFont


def heat_mat(group):
    m = bpy.data.materials.new("heat_" + group)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    a = nt.nodes.new("ShaderNodeAttribute")
    a.attribute_name = group
    a.attribute_type = "GEOMETRY"
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.04, 0.04, 0.12, 1)
    ramp.color_ramp.elements[1].color = (1.0, 0.2, 0.05, 1)
    mid = ramp.color_ramp.elements.new(0.5)
    mid.color = (0.1, 0.8, 0.9, 1)
    e = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(a.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], e.inputs["Color"])
    nt.links.new(e.outputs["Emission"], out.inputs["Surface"])
    return m


def main():
    args = script_args()
    load_stage(opt(args, "--stage", 4, int))
    sc = bpy.context.scene
    setup_render(512, 1)
    sc.eevee.taa_render_samples = 1
    cat, tail = cat_obj(), tail_obj()
    for o in (cat, tail):
        for md in list(o.modifiers):
            if md.name == "Outline":
                o.modifiers.remove(md)
    groups = ["head", "neck", "chest", "body", "ear_l", "arm_l", "paw_l", "tail1", "tail2", "tail3", "tail4"]
    cells = []
    outdir = os.path.join(BUILD, "rigtest")
    os.makedirs(outdir, exist_ok=True)
    cam = sc.camera
    for g in groups:
        m = heat_mat(g)
        for o in (cat, tail):
            o.data.materials.clear()
            o.data.materials.append(m)
        p = os.path.join(outdir, "w_%s.png" % g)
        render_to(p)
        cells.append((g, p))
    cols = 6
    W = 360
    rows = (len(cells) + cols - 1) // cols
    sheet = Image.new("RGB", (W * cols, W * rows), (230, 230, 240))
    d = ImageDraw.Draw(sheet)
    for i, (g, p) in enumerate(cells):
        im = Image.open(p).convert("RGBA").resize((W, W), Image.LANCZOS)
        bg = Image.new("RGBA", (W, W), (235, 235, 245, 255))
        bg.alpha_composite(im)
        sheet.paste(bg.convert("RGB"), ((i % cols) * W, (i // cols) * W))
        d.text(((i % cols) * W + 8, (i // cols) * W + 6), g, fill=(0, 0, 0))
    sheet.save(os.path.join(outdir, "weights_sheet.png"))
    print("saved weights_sheet.png")


main()

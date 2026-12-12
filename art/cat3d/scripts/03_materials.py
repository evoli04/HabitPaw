"""Stage 03: albedo clean-up (palette snap), eye mask, the two selectable looks, fixed sprite camera.

    blender -b --factory-startup --python art/cat3d/scripts/03_materials.py -- [--look pbr|toon] [--compare]

The chosen look is read from art/cat3d/config.json ({"look": "pbr"}); `--look` overrides it for this run.
`--compare` renders build/material_compare.png (source | PBR | toon, same camera and pose).
"""
import bpy, bmesh, os, sys, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from materials_lib import *
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEX = os.path.join(BUILD, "tex")
FACE_PX = 2048.0
EYE_UV = ((694 / FACE_PX, 1 - 1441 / FACE_PX), (1354 / FACE_PX, 1 - 1436 / FACE_PX))   # (u, v) of the eye centres
EYE_UV_R = (172 + 16) / FACE_PX

# palette (sRGB 0..1) from design 5.2
BLACK = np.array([0x17, 0x16, 0x1F]) / 255.0   # design palette black #1B1B24, one notch deeper for the lit render
WHITE = np.array([0xF6, 0xF3, 0xFA]) / 255.0


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def make_eye_mask(me, size=2048):
    """Rasterise the faces whose FaceFront UVs fall inside an eye disc into the main UV layout."""
    img = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(img)
    uv0 = me.uv_layers["UVMap"].data
    uvf = me.uv_layers["FaceFront"].data
    n = 0
    for poly in me.polygons:
        inside = 0
        for li in poly.loop_indices:
            fu, fv = uvf[li].uv
            for (cu, cv) in EYE_UV:
                if math.hypot(fu - cu, fv - cv) < EYE_UV_R:
                    inside += 1
                    break
        if inside >= 2:
            pts = [(uv0[li].uv[0] * size, (1 - uv0[li].uv[1]) * size) for li in poly.loop_indices]
            d.polygon(pts, fill=255)
            n += 1
    img = img.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2.0))
    path = os.path.join(TEX, "eye_mask.png")
    img.save(path)
    print("eye mask polygons:", n)
    return path


def palette_clean(mask_path, strength_black=0.65, strength_white=0.5):
    """Snap near-black fur and near-white fur towards the design palette. Colours (green iris, pink, red,
    gold) and everything inside the eye mask are left untouched, so the eyes keep their brightness."""
    src = np.array(Image.open(os.path.join(TEX, "albedo_orig.png")).convert("RGB")).astype(np.float64) / 255.0
    eye = np.array(Image.open(mask_path).convert("L")).astype(np.float64) / 255.0
    lum = src @ np.array([0.2126, 0.7152, 0.0722])
    sat = src.max(axis=2) - src.min(axis=2)
    wb = (1 - smooth(0.13, 0.25, lum)) * (1 - smooth(0.12, 0.30, sat))
    ww = smooth(0.66, 0.82, lum) * (1 - smooth(0.06, 0.16, sat))
    keep = 1.0 - eye
    out = src.copy()
    out = out * (1 - (wb * strength_black * keep)[..., None]) + BLACK * (wb * strength_black * keep)[..., None]
    out = out * (1 - (ww * strength_white * keep)[..., None]) + WHITE * (ww * strength_white * keep)[..., None]
    img = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8))
    path = os.path.join(TEX, "albedo_clean.png")
    img.save(path)
    # mean fur black (for the tail): average of strongly black texels outside the eyes
    blk = (wb > 0.9) & (keep > 0.9)
    mean = out[blk].mean(axis=0)
    print("fur black mean (sRGB):", np.round(mean * 255, 1), "pixels:", int(blk.sum()))
    return path, tuple(float(c) for c in mean)


def srgb_to_linear(c):
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def label(img, text):
    d = ImageDraw.Draw(img)
    try:
        f = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf", 26)
    except Exception:
        f = ImageFont.load_default()
    d.text((12, 8), text, fill=(30, 30, 50, 255), font=f)


def source_2d():
    """The 2D reference (source/cat_source_white.png: the old 2D cat on opaque white; the app's mobile/assets/cats/cat.png no longer
    exists). The white background is flood-filled from the corners to transparent (comparison image only)."""
    im = Image.open(SRC_PNG).convert("RGB")
    key = (255, 0, 255)
    for corner in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)):
        ImageDraw.floodfill(im, corner, key, thresh=14)
    out = im.convert("RGBA")
    px = np.asarray(out).copy()
    px[(px[..., 0] == 255) & (px[..., 1] == 0) & (px[..., 2] == 255), 3] = 0
    return Image.fromarray(px, "RGBA")


def compare(look_dir=BUILD):
    """Render the same rest pose with both looks and compose build/material_compare.png."""
    sc = bpy.context.scene
    setup_render(1024, 32)
    cat, tail = cat_obj(), tail_obj()
    res = {}
    for look in ("pbr", "toon"):
        assign_look(look)
        setup_world(0.22 if look == "pbr" else 0.35)
        setup_lights(look)
        p = os.path.join(look_dir, "compare_%s.png" % look)
        t = render_to(p)
        res[look] = p
        print("compare render", look, "%.2fs" % t)
    # assemble: source | pbr | toon on the light and dark UI backgrounds
    W = 640
    rows = []
    for bg in ((0xF7, 0xF6, 0xFC), (0x0F, 0x11, 0x20)):
        sheet = Image.new("RGB", (W * 3, W), bg)
        src = source_2d()
        # fit the 2D art to the sprite framing: alpha bbox height = 68% of the frame, feet at 92%
        bb = src.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
        src = src.crop(bb)
        k = 0.68 * W / src.height
        src2 = src.resize((int(src.width * k), int(src.height * k)), Image.LANCZOS)
        sheet.paste(src2, ((W - src2.width) // 2, int(W * 0.92 - src2.height)), src2)
        for i, look in enumerate(("pbr", "toon")):
            im = Image.open(res[look]).convert("RGBA").resize((W, W), Image.LANCZOS)
            sheet.paste(im, ((i + 1) * W, 0), im)
        col = (190, 190, 220) if bg[0] < 100 else (30, 30, 50)
        try:
            f = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf", 26)
        except Exception:
            f = ImageFont.load_default()
        dd = ImageDraw.Draw(sheet)
        dd.text((12, 8), "2D source (cat.png)", fill=col, font=f)
        dd.text((W + 12, 8), "A: soft PBR + violet rim", fill=col, font=f)
        dd.text((2 * W + 12, 8), "B: toon ramp + rim + outline", fill=col, font=f)
        rows.append(sheet)
    out = Image.new("RGB", (W * 3, W * 2))
    out.paste(rows[0], (0, 0))
    out.paste(rows[1], (0, W))
    out.save(os.path.join(BUILD, "material_compare.png"))
    print("saved build/material_compare.png")
    return res


def main():
    args = script_args()
    load_stage(2)
    cat, tail = cat_obj(), tail_obj()
    me = cat.data
    mask = make_eye_mask(me)
    albedo, fur = palette_clean(mask)
    fur_lin = tuple(c * 0.75 for c in srgb_to_linear(fur))   # tail: slightly deeper than the body average
    normal = os.path.join(TEX, "normal_orig.png")
    for look in ("pbr", "toon"):
        build_material("Cat_cat_" + look, look, albedo=albedo, eye_mask=mask, normal=normal)
        build_material("Cat_tail_" + look, look, solid=fur_lin)
        build_material("Cat_arm_" + look, look, solid=fur_lin, white_tip=(0.60, 0.70))
    cfg = os.path.join(ROOT, "config.json")
    look = opt(args, "--look", None)
    if look is None:
        look = json.load(open(cfg)).get("look", "pbr") if os.path.exists(cfg) else "pbr"
    assign_look(look)
    # world + fixed camera (all states share it)
    setup_render(1024, 32)
    setup_world(0.22 if look == "pbr" else 0.35)
    setup_lights(look)
    setup_camera()
    if flag(args, "--compare"):
        compare()
        # compare() leaves the last look assigned: restore the configured one (materials, world, lights)
        assign_look(look)
        setup_world(0.22 if look == "pbr" else 0.35)
        setup_lights(look)
    save_stage(3)


main()

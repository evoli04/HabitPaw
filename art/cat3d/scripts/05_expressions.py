"""Stage 05: facial expressions as projected decals.

Method (why): eyes, nose and mouth of the generated model are painted into the albedo, split over several
rotated UV islands, so editing the atlas directly is fragile. Instead we use the `FaceFront` UV map added in
stage 01 (planar projection of the face from the front, fixed to the head in rest pose) and paint RGBA decals in
that space with Pillow. The material mixes each decal over the albedo with a keyable Value node
(`expr_<name>`; 0/1), so a pose can switch expressions per frame (blink = half -> closed -> half).
The geometry is not touched: the decals follow the head bone exactly like the baked texture.

Decals: eye_half (sleepy / blink), eye_closed (blink, sleep), eye_happy (^ ^), eye_sad (droopy lids),
mouth_open (open smile with a small pink tongue). "Open eyes" and the closed smile are the baked defaults.

    blender -b --factory-startup --python art/cat3d/scripts/05_expressions.py
"""
import bpy, os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from materials_lib import *
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEX = os.path.join(BUILD, "tex")
N = 2048
SS = 2                                   # supersampling for the decal canvas
EYES = {"l_img": (694, 1441), "r_img": (1354, 1436)}   # centres in face-front pixels (image left / right)
EYE_R = 172
NOSE_BOTTOM = (1022, 1609)
MOUTH_C = (1022, 1650)

FUR = (24, 23, 31)
FUR_LID = (46, 43, 58)        # slightly lighter dark-grey lid so it reads against the black fur
LILAC = (214, 207, 240)       # closed-eye line (readable on black fur)
CREAM = (246, 243, 255)
WHITE = (250, 248, 253)
MOUTH_IN = (40, 20, 30)
TONGUE = (245, 138, 160)
TONGUE_HI = (255, 182, 196)


def render_face_flat():
    """Orthographic front render of the unlit albedo -> face-front pixel space (used to verify the constants)."""
    sc = bpy.context.scene
    cat = cat_obj()
    old = [m for m in cat.data.materials]
    flat = bpy.data.materials.new("flat_albedo")
    flat.use_nodes = True
    nt = flat.node_tree
    nt.nodes.clear()
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX, "albedo_orig.png"))
    e = nt.nodes.new("ShaderNodeEmission")
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    hidden = []
    for ob in bpy.data.objects:
        if ob.name != "Cat" and ob.type == "MESH":
            hidden.append((ob, ob.hide_render))
            ob.hide_render = True
    for md in cat.modifiers:
        md.show_render = False
    cat.data.materials.clear()
    cat.data.materials.append(flat)
    cd = bpy.data.cameras.new("ortho")
    oc = bpy.data.objects.new("ortho", cd)
    sc.collection.objects.link(oc)
    cd.type = "ORTHO"
    cd.ortho_scale = 1.0
    oc.location = (0, -5, 0.85)
    oc.rotation_euler = (math.radians(90), 0, 0)
    prev_cam = sc.camera
    sc.camera = oc
    r0 = (sc.render.resolution_x, sc.render.resolution_y)
    sc.render.resolution_x = sc.render.resolution_y = N
    sc.eevee.taa_render_samples = 1
    path = os.path.join(TEX, "face_front_flat.png")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    sc.render.resolution_x, sc.render.resolution_y = r0
    sc.camera = prev_cam
    bpy.data.objects.remove(oc)
    for md in cat.modifiers:
        md.show_render = True
    for ob, hr in hidden:
        ob.hide_render = hr
    cat.data.materials.clear()
    for m in old:
        cat.data.materials.append(m)
    return path


def verify_constants(flat_path):
    im = np.array(Image.open(flat_path).convert("RGBA")).astype(int)
    r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
    green = (g > r + 30) & (g > b + 25) & (g > 80) & (a > 200)
    ys, xs = np.nonzero(green)
    out = {}
    for name, sel in (("l_img", xs < 1024), ("r_img", xs >= 1024)):
        out[name] = (float(xs[sel].mean()), float(ys[sel].mean()))
    print("iris centroids (face px):", {k: (round(v[0]), round(v[1])) for k, v in out.items()},
          "(eye centres used:", EYES, ")")
    return im


def sample_outside(flat, c, radius=196, n=72):
    """Is the fur just outside the eye white (muzzle) or black? -> list of (angle, is_white)."""
    cx, cy = c
    res = []
    for k in range(n):
        a = 2 * math.pi * k / n
        px, py = int(cx + radius * math.cos(a)), int(cy + radius * math.sin(a))
        px = min(max(px, 0), N - 1)
        py = min(max(py, 0), N - 1)
        col = flat[py - 3:py + 4, px - 3:px + 4, :3].mean(axis=(0, 1))
        res.append((a, col.mean() > 150))
    return res


class Canvas:
    """RGBA drawing canvas in face-front pixel space, supersampled."""

    def __init__(self):
        self.im = Image.new("RGBA", (N * SS, N * SS), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def P(self, pts):
        return [(x * SS, y * SS) for x, y in pts]

    def poly(self, pts, fill):
        self.d.polygon(self.P(pts), fill=fill)

    def ellipse(self, c, rx, ry, fill):
        self.d.ellipse((self.P([(c[0] - rx, c[1] - ry)])[0], self.P([(c[0] + rx, c[1] + ry)])[0]), fill=fill)

    def stroke(self, pts, width, fill):
        """Round-capped polyline."""
        ptsS = self.P(pts)
        self.d.line(ptsS, fill=fill, width=int(width * SS), joint="curve")
        r = width * SS / 2
        for (x, y) in (ptsS[0], ptsS[-1]):
            self.d.ellipse((x - r, y - r, x + r, y + r), fill=fill)

    def finish(self, blur=1.2):
        """Premultiplied downsample + normalised-convolution feather (no dark fringes)."""
        arr = np.asarray(self.im).astype(np.float32) / 255.0
        a = arr[..., 3]
        P = arr[..., :3] * a[..., None]

        def down(x):
            return x.reshape(N, SS, N, SS, *x.shape[2:]).mean(axis=(1, 3))
        return _feather(down(P), down(a), blur)


def _box1d(x, r, axis):
    """Box blur of radius r along axis (edge-replicated), O(n) with cumsum."""
    if r < 1:
        return x
    x = np.moveaxis(x, axis, 0)
    pad = np.concatenate([np.repeat(x[:1], r + 1, axis=0), x, np.repeat(x[-1:], r, axis=0)], axis=0)
    cs = np.cumsum(pad, axis=0, dtype=np.float64)
    out = (cs[2 * r + 1:] - cs[:-2 * r - 1]) / (2 * r + 1)
    out = out[:x.shape[0]]
    return np.moveaxis(out.astype(np.float32), 0, axis)


def _gauss(img_f, sigma):
    """~Gaussian via three box passes per axis."""
    if sigma < 0.5:
        return img_f
    r = max(1, int(round(sigma * 0.95)))
    out = img_f.astype(np.float32)
    for _ in range(3):
        out = _box1d(out, r, 0)
        out = _box1d(out, r, 1)
    return out


def _feather(P, a, blur):
    if blur and blur > 0:
        Pb = np.stack([_gauss(P[..., i], blur) for i in range(3)], axis=-1)
        ab = _gauss(a, blur)
    else:
        Pb, ab = P, a
    rgb = np.clip(Pb / np.maximum(ab, 1e-4)[..., None], 0, 1)
    out = np.dstack([rgb, np.clip(ab, 0, 1)])
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA")


def layered(cover, art, feather=9.0, soft=None, cover_rgb=None, wedge=None, flat=None):
    """cover (soft feathered edge, hides the baked feature) < soft (lid volume) < art (crisp strokes)."""
    c = cover.finish(blur=feather)
    if cover_rgb is not None:
        arr = np.asarray(c).copy()
        arr[..., :3] = (cover_rgb * 255 + 0.5).astype(np.uint8)
        c = Image.fromarray(arr, "RGBA")
    out = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    out.alpha_composite(c)
    if wedge is not None:
        w = wedge.finish(blur=2.6)
        arr = np.asarray(w).copy()
        arr[..., :3] = (inpaint_light(flat) * 255 + 0.5).astype(np.uint8)
        out.alpha_composite(Image.fromarray(arr, "RGBA"))
    if soft is not None:
        out.alpha_composite(soft.finish(blur=7.0))
    out.alpha_composite(art.finish(blur=0.9))
    return out


_INPAINT_CACHE = []


def inpaint_light(flat, thresh=185, sigma=20):
    """Local average of the light (muzzle) pixels around each pixel: erases the baked mouth line seamlessly."""
    if _INPAINT_CACHE:
        return _INPAINT_CACHE[0]
    rgb = flat[..., :3].astype(np.float32) / 255.0
    valid = (rgb.mean(axis=2) * 255 > thresh).astype(np.float32)
    num = np.stack([_gauss(rgb[..., i] * valid, sigma) for i in range(3)], axis=-1)
    den = np.maximum(_gauss(valid, sigma), 1e-4)[..., None]
    out = np.clip(num / den, 0, 1)
    _INPAINT_CACHE.append(out)
    return out


def fur_colour(flat, c):
    """Median colour of the dark fur in a ring around the eye (matches the baked fur next to the decal)."""
    cx, cy = c
    yy, xx = np.mgrid[0:N, 0:N]
    box = flat[cy - 260:cy + 260, cx - 260:cx + 260, :3]
    by, bx = np.mgrid[cy - 260:cy + 260, cx - 260:cx + 260]
    d = np.hypot(bx - cx, by - cy)
    m = (d > 195) & (d < 255) & (box.mean(axis=2) < 70)
    return tuple(int(v) for v in np.median(box[m], axis=0))


def eye_frame(c, outward):
    """Local->face-pixel mapper: x along the outward direction (away from the nose), y down."""
    def f(x, y):
        return (c[0] + outward * x * EYE_R, c[1] + y * EYE_R)
    return f


def disc_clip_poly(F, y_of_x, side="above", R=1.07, steps=64):
    """Polygon of the eye disc part above/below a curve y = y_of_x(x) (local units, disc radius R)."""
    pts = []
    xs = np.linspace(-R, R, steps)
    for x in xs:
        ymax = math.sqrt(max(R * R - x * x, 0))
        y = y_of_x(x)
        y = min(max(y, -ymax), ymax)
        pts.append((x, y))
    if side == "above":
        arc = [(R * math.cos(t), -R * math.sin(t)) for t in np.linspace(0, math.pi, 64)]   # top half, right->left
        poly = pts[::-1] + arc[::-1][::-1]
        # build explicitly: curve left->right then back along the top arc
        poly = [(x, y) for x, y in pts] + [(R * math.cos(t), -R * math.sin(t)) for t in np.linspace(0, math.pi, 64)]
    else:
        poly = [(x, y) for x, y in pts] + [(R * math.cos(t), R * math.sin(t)) for t in np.linspace(0, math.pi, 64)][::-1]
    return [F(x, y) for x, y in poly]


def cover_eye(cv, wedge, c, F, white_mask, fur):
    """Hide the open eye: fur colour over the disc, muzzle white where the muzzle touches the eye."""
    R = 1.17
    cv.ellipse(c, EYE_R * R, EYE_R * R, fur + (255,))
    wa = np.array([w for _, w in white_mask])
    n = len(wa)
    start = None
    for k in range(n):
        if wa[k] and not wa[k - 1]:
            start = k
    if start is None:
        return
    idx = []
    k = start
    while wa[k % n] and len(idx) < n:
        idx.append(k % n)
        k += 1
    a0 = white_mask[idx[0]][0]
    a1 = white_mask[idx[-1]][0]
    if a1 < a0:
        a1 += 2 * math.pi
    r = EYE_R * R * 1.02
    arcp = [(c[0] + r * math.cos(t), c[1] + r * math.sin(t)) for t in np.linspace(a0, a1, 40)]
    wedge.poly(arcp, WHITE + (255,))


def paint_eye_decals(flat):
    names = ("eye_half", "eye_closed", "eye_happy", "eye_sad")
    cover = {k: Canvas() for k in names}
    art = {k: Canvas() for k in names}
    soft = {k: Canvas() for k in names}
    wedge = {k: Canvas() for k in names}
    for key, c, outward in (("l_img", EYES["l_img"], -1), ("r_img", EYES["r_img"], +1)):
        F = eye_frame(c, outward)
        wm = sample_outside(flat, c)
        fur = fur_colour(flat, c)
        lid_col = tuple(min(255, int(v * 1.9 + 8)) for v in fur)
        # ---- closed (sleep / blink): fur cover + soft lid volume + lilac line + small lashes
        cover_eye(cover["eye_closed"], wedge["eye_closed"], c, F, wm, fur)
        line_y = lambda x: 0.02 + 0.30 * (1 - (x / 0.86) ** 2)
        soft["eye_closed"].poly([F(x, line_y(x)) for x in np.linspace(-0.86, 0.86, 40)]
                                + [F(x, line_y(x) - 0.62 * max(0.0, 1 - (x / 0.9) ** 2) ** 0.75) for x in np.linspace(0.86, -0.86, 40)], lid_col + (150,))
        cv = art["eye_closed"]
        cv.stroke([F(x, 0.02 + 0.30 * (1 - (x / 0.86) ** 2)) for x in np.linspace(-0.86, 0.86, 40)], 0.105 * EYE_R, LILAC + (255,))
        cv.stroke([F(0.86, 0.04), F(1.02, 0.14)], 0.07 * EYE_R, LILAC + (255,))
        cv.stroke([F(0.70, 0.17), F(0.82, 0.30)], 0.07 * EYE_R, LILAC + (255,))
        # ---- happy ^ ^
        cover_eye(cover["eye_happy"], wedge["eye_happy"], c, F, wm, fur)
        arc = [F(x, 0.24 - 0.52 * (1 - (x / 0.80) ** 2)) for x in np.linspace(-0.80, 0.80, 40)]
        art["eye_happy"].stroke(arc, 0.125 * EYE_R, CREAM + (255,))
        # ---- half closed: upper lid covers the top ~55 %
        yl = lambda x: -0.06 + 0.20 * (1 - min(abs(x), 1.0) ** 2)
        cover["eye_half"].poly(disc_clip_poly(F, yl, "above", R=1.17), fur + (255,))
        edge = [F(x, yl(x)) for x in np.linspace(-0.98, 0.98, 40)]
        soft["eye_half"].poly(edge + [F(x, yl(x) - 0.30) for x in np.linspace(0.98, -0.98, 40)], lid_col + (210,))
        cv = art["eye_half"]
        cv.stroke(edge, 0.060 * EYE_R, (166, 158, 196, 255))
        # ---- sad: slanted upper lid (inner corner high, outer corner low)
        ys = lambda x: -0.58 + 0.95 * ((x + 1.0) / 2.0)
        cover["eye_sad"].poly(disc_clip_poly(F, ys, "above", R=1.17), fur + (255,))
        edge = [F(x, ys(x)) for x in np.linspace(-0.98, 0.98, 40)]
        soft["eye_sad"].poly(edge + [F(x, ys(x) - 0.30) for x in np.linspace(0.98, -0.98, 40)], lid_col + (210,))
        cv = art["eye_sad"]
        cv.stroke(edge, 0.060 * EYE_R, (160, 152, 192, 255))
    return {k: layered(cover[k], art[k], soft=soft[k], wedge=wedge[k], flat=flat) for k in names}


def paint_mouth_open(flat):
    cover = Canvas()
    art = Canvas()
    mx, my = MOUTH_C
    # clear the baked omega smile + philtrum with the local muzzle white
    cover.ellipse((mx, my + 22), 196, 60, (255, 255, 255, 255))
    W, H = 122, 108
    top = [(mx + x, my - 24 - 7 * (1 - (x / W) ** 2) + 9 * abs(math.sin(math.pi * x / W / 2)) ** 2 * 0) for x in np.linspace(-W, W, 60)]
    bottom = [(mx + W * math.cos(t), my - 24 + H * math.sin(t)) for t in np.linspace(0, math.pi, 60)]
    art.poly(top + bottom, MOUTH_IN + (255,))
    art.ellipse((mx + 2, my - 24 + H * 0.80), 62, 34, TONGUE + (255,))
    art.ellipse((mx + 2, my - 24 + H * 0.72), 26, 11, TONGUE_HI + (255,))
    ink = (14, 12, 18, 255)
    art.stroke(top, 15, ink)
    art.stroke(bottom, 15, ink)
    art.stroke([(NOSE_BOTTOM[0], NOSE_BOTTOM[1] - 4), (mx, my - 32)], 13, ink)
    return layered(cover, art, feather=7.0, cover_rgb=inpaint_light(flat))


def main():
    load_stage(4)
    look = bpy.context.scene.get("cat_look", "pbr")
    flat_path = render_face_flat()
    flat = verify_constants(flat_path)
    decals = paint_eye_decals(flat)
    decals["mouth_open"] = paint_mouth_open(flat)
    paths = {}
    for k, im in decals.items():
        p = os.path.join(TEX, "decal_%s.png" % k)
        im.save(p)
        paths[k] = p
    # preview: all decals composited on the flat albedo
    prev = Image.fromarray(flat.astype(np.uint8)).convert("RGBA")
    bgc = Image.new("RGBA", prev.size, (120, 120, 140, 255))
    bgc.alpha_composite(prev)
    tiles = []
    box = (430, 1160, 1620, 1800)
    for name in (None, "eye_half", "eye_closed", "eye_happy", "eye_sad", "mouth_open", "all_happy"):
        im = bgc.copy()
        if name == "all_happy":
            im.alpha_composite(decals["eye_happy"])
            im.alpha_composite(decals["mouth_open"])
        elif name:
            im.alpha_composite(decals[name])
        tiles.append(im.crop(box).convert("RGB"))
    W, H = tiles[0].size
    sheet = Image.new("RGB", (W * 2, H * 4), (30, 30, 40))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % 2) * W, (i // 2) * H))
    os.makedirs(os.path.join(BUILD, "expressions"), exist_ok=True)
    sheet.resize((sheet.width // 2, sheet.height // 2), Image.LANCZOS).save(os.path.join(BUILD, "expressions", "decal_preview.png"))

    # ---- rebuild the cat materials with the decal mixers
    mask = os.path.join(TEX, "eye_mask.png")
    albedo = os.path.join(TEX, "albedo_clean.png")
    normal = os.path.join(TEX, "normal_orig.png")
    for lk in ("pbr", "toon"):
        build_material("Cat_cat_" + lk, lk, albedo=albedo, eye_mask=mask, normal=normal, decals=paths)
    assign_look(look)
    set_expression("open", "smile")
    json.dump({"decals": {k: os.path.relpath(v, ROOT) for k, v in paths.items()}, "eye_centres_face_px": EYES, "eye_radius_px": EYE_R},
              open(os.path.join(BUILD, "expressions", "expressions.json"), "w"), indent=1)
    save_stage(5)


main()

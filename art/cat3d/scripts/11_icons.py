"""Stage 11: app icon set from the 3D cat (design 5.9): head + collar + bell close-up on the theme violet gradient.

One close-up bust is rendered (2048, transparent, 85 mm, almost frontal, soft fade of the chest at the bottom) for the
chosen expression (`neutral` or `happy`, both are rendered and compared in build/icons/compare_neutral_happy.png), then
composed with Pillow into every icon the app needs. Nothing outside art/cat3d/build/icons/ is written (mobile/ is NOT touched).

    blender -b --factory-startup --python art/cat3d/scripts/11_icons.py -- [--expr neutral|happy] [--samples 48]

Outputs (art/cat3d/build/icons/):
    icon.png                       1024, RGB, no alpha (iOS: the system rounds the corners)
    android-icon-foreground.png    1024, transparent; the whole bust sits inside the central 66 % circle (safe zone)
    android-icon-background.png    1024, violet gradient (opaque)
    android-icon-monochrome.png    432 (same size as the app's current one), alpha mask only, single colour
    splash-icon.png                1024, transparent, bust with a violet halo (reads on #F7F6FC and on #0F1120)
    favicon.png                    48
    existing-size/                 the same Android layers / splash at the sizes the app has today (512 / 512 / 432 / 1024)
    contact.png                    check page: iOS mask + 120/60 px, Android circle + squircle masks, monochrome, splash on both backgrounds
    compare_neutral_happy.png      the expression comparison used for the choice
"""
import bpy, os, sys, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from loops_lib import pose_frame
from img_lib import *
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

OUTD = os.path.join(BUILD, "icons")
RES = 2048
VIOLET_LIGHT, VIOLET, VIOLET_DARK = (0x7C, 0x6C, 0xF2), (0x6C, 0x5C, 0xE7), (0x5E, 0x4D, 0xE0)
BG_LIGHT, BG_DARK = (0xF7, 0xF6, 0xFC), (0x0F, 0x11, 0x20)
FADE_Z0, FADE_Z1 = 0.262, 0.185           # the chest fades out between these heights (below the bell)


# ---------------------------------------------------------------------------------------------------------------------
# render the bust
# ---------------------------------------------------------------------------------------------------------------------
def render_bust(expr, samples):
    """Returns the 2048 RGBA bust (premultiplied-safe, colour bled) and the pixel rows of the fade heights."""
    sc = bpy.context.scene
    for o in bpy.data.objects:
        if o.name.startswith("Acc_"):
            o.hide_render = True
    tail = bpy.data.objects.get("Tail")
    if tail is not None:
        tail.hide_render = True          # the tail curl is a dark blob beside the chest in a head-and-shoulders crop
    pose_frame("neutral" if expr == "neutral" else "happy", 0)
    if expr == "neutral":
        # frame 0 of the idle loop is the plain rest pose with open eyes; nothing else to do
        pass
    bpy.context.view_layer.update()
    cd = bpy.data.cameras.get("IconBustCam") or bpy.data.cameras.new("IconBustCam")
    cd.lens, cd.sensor_width = 85.0, 36.0
    cd.clip_start, cd.clip_end = 0.05, 50.0
    cam = bpy.data.objects.get("IconBustCam")
    if cam is None:
        cam = bpy.data.objects.new("IconBustCam", cd)
        sc.collection.objects.link(cam)
    sc.camera = cam
    tgt = Vector((0.0, -0.01, 0.585))
    el = math.radians(6.0)
    dist = 2.50
    cam.location = tgt + Vector((0.0, -dist * math.cos(el), dist * math.sin(el)))
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    setup_render(RES, samples)
    p = os.path.join(OUTD, "_bust_%s.png" % expr)
    render_to(p)
    rows = []
    for z in (FADE_Z0, FADE_Z1):
        v = world_to_camera_view(sc, cam, Vector((0.0, -0.20, z)))
        rows.append((1.0 - v.y) * RES)
    im = Image.open(p).convert("RGBA")
    os.remove(p)
    return im, rows


def fade_bottom(im, y0, y1):
    """Soft fade of the alpha between pixel rows y0 (opaque) and y1 (transparent), smoothstep."""
    a = np.asarray(im).astype(np.float32)
    ys = np.arange(a.shape[0], dtype=np.float32)
    t = np.clip((ys - y0) / (y1 - y0), 0.0, 1.0)
    f = 1.0 - t * t * (3 - 2 * t)
    a[..., 3] *= f[:, None]
    return Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8), "RGBA")


def tidy(im):
    return downscale_keep(im)


def downscale_keep(im):
    """Keep the size, only bleed colour into alpha-0 pixels (so later resizes have no dark fringes)."""
    from img_lib import bleed_rgb
    return Image.fromarray(bleed_rgb(np.asarray(im.convert("RGBA"))), "RGBA")


# ---------------------------------------------------------------------------------------------------------------------
# composing
# ---------------------------------------------------------------------------------------------------------------------
def gradient_bg(size, glow=True, glow_center=(0.5, 0.40), glow_strength=0.34):
    """Violet gradient: light top-left -> dark bottom-right, plus a soft glow behind the head."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    t = np.clip(0.62 * y + 0.38 * x, 0, 1)
    c0, c1 = np.array(VIOLET_LIGHT, np.float32), np.array(VIOLET_DARK, np.float32)
    rgb = c0[None, None, :] * (1 - t[..., None]) + c1[None, None, :] * t[..., None]
    if glow:
        r = np.sqrt((x - glow_center[0]) ** 2 + (y - glow_center[1]) ** 2)
        g = np.clip(1.0 - r / 0.62, 0, 1) ** 2 * glow_strength
        rgb = rgb * (1 - g[..., None]) + np.array((0xB4, 0xAA, 0xFF), np.float32)[None, None, :] * g[..., None]
    out = np.dstack([np.clip(rgb + 0.5, 0, 255), np.full((size, size), 255)]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def alpha_np(im):
    return np.asarray(im.convert("RGBA"))[..., 3].astype(np.float32) / 255.0


def bbox_of(im, thr=0.5):
    a = alpha_np(im) > thr
    ys, xs = np.where(a)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def min_circle(im, thr=0.25, iters=3000):
    """Badoiu-Clarkson approximation of the smallest circle enclosing every pixel with alpha > thr."""
    a = alpha_np(im) > thr
    # keep only boundary pixels (cheap): a pixel with a transparent 4-neighbour
    e = a & ~(np.roll(a, 1, 0) & np.roll(a, -1, 0) & np.roll(a, 1, 1) & np.roll(a, -1, 1))
    ys, xs = np.where(e)
    pts = np.stack([xs, ys], 1).astype(np.float64)
    c = pts.mean(0)
    for i in range(1, iters + 1):
        d = np.hypot(*(pts - c).T)
        far = pts[int(d.argmax())]
        c = c + (far - c) / (i + 1.0)
    r = float(np.hypot(*(pts - c).T).max())
    return c, r


def place(bust, size, scale, center_xy, at=(0.5, 0.5)):
    """Scale `bust` and paste it so that the point `center_xy` (pixel in the bust) lands on `at` * size."""
    w, h = bust.size
    nw, nh = int(round(w * scale)), int(round(h * scale))
    small = bust.convert("RGBa").resize((nw, nh), Image.LANCZOS).convert("RGBA")
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = int(round(at[0] * size - center_xy[0] * scale))
    oy = int(round(at[1] * size - center_xy[1] * scale))
    paste_clipped(canvas, small, ox, oy)
    return canvas


def paste_clipped(canvas, im, ox, oy):
    W, H = canvas.size
    x0, y0 = max(0, ox), max(0, oy)
    x1, y1 = min(W, ox + im.size[0]), min(H, oy + im.size[1])
    if x1 <= x0 or y1 <= y0:
        return
    canvas.alpha_composite(im.crop((x0 - ox, y0 - oy, x1 - ox, y1 - oy)), (x0, y0))


def ios_mask(size, ratio=0.2237, ss=4):
    m = Image.new("L", (size * ss, size * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size * ss - 1, size * ss - 1), radius=int(size * ss * ratio), fill=255)
    return m.resize((size, size), Image.LANCZOS)


def circle_mask(size, ss=3):
    m = Image.new("L", (size * ss, size * ss), 0)
    ImageDraw.Draw(m).ellipse((0, 0, size * ss - 1, size * ss - 1), fill=255)
    return m.resize((size, size), Image.LANCZOS)


def squircle_mask(size, n=4.0, ss=2):
    S = size * ss
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    u = (x + 0.5) / S * 2 - 1
    v = (y + 0.5) / S * 2 - 1
    inside = (np.abs(u) ** n + np.abs(v) ** n) <= 1.0
    m = Image.fromarray((inside * 255).astype(np.uint8), "L")
    return m.resize((size, size), Image.LANCZOS)


def masked(im, mask):
    out = im.convert("RGBA").copy()
    a = np.asarray(out).copy()
    a[..., 3] = (a[..., 3].astype(np.float32) * np.asarray(mask).astype(np.float32) / 255.0).astype(np.uint8)
    return Image.fromarray(a, "RGBA")


def lum01(im):
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255.0
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def mono_from(fg, size, carve=True):
    """Android themed icon: only alpha counts. Silhouette of the foreground; with `carve` the bright parts (white fur,
    eye whites, bell) are cut out so that the face still reads as a cat."""
    big = fg.convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")
    a = alpha_np(big)
    if carve:
        l = lum01(big)
        k = np.clip((l - 0.50) / 0.18, 0, 1)
        k = np.asarray(Image.fromarray((k * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(0.6, size / 700.0)))).astype(np.float32) / 255.0
        a = a * (1.0 - 0.96 * k)
    out = np.zeros((size, size, 4), np.uint8)
    out[..., 3] = np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def halo(size, center=(0.5, 0.48), radius=0.50, strength=0.62, color=VIOLET):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    r = np.sqrt((x - center[0]) ** 2 + (y - center[1]) ** 2) / radius
    a = np.clip(1.0 - r, 0, 1)
    a = (a * a * (3 - 2 * a)) * strength
    out = np.zeros((size, size, 4), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = color
    out[..., 3] = np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def compose_set(bust):
    """All icon images for one bust."""
    x0, y0, x1, y1 = bbox_of(bust, 0.5)
    cx = (x0 + x1) / 2.0
    out = {}
    # iOS: ears-to-ears 76 % of the canvas width, ear tips at 9 % from the top, chest fades out at the bottom edge
    s_ios = 0.76 * 1024 / (x1 - x0)
    icon = gradient_bg(1024)
    icon.alpha_composite(place(bust, 1024, s_ios, (cx, y0), (0.5, 0.115)))
    out["icon"] = icon.convert("RGB")
    # Android foreground: the whole bust inside the central 66 % circle
    c, r = min_circle(bust)
    s_fg = (0.33 * 1024) / r
    out["fg"] = place(bust, 1024, s_fg, (c[0], c[1]), (0.5, 0.5))
    out["bg"] = gradient_bg(1024, glow=True, glow_center=(0.5, 0.5), glow_strength=0.30)
    out["mono"] = mono_from(out["fg"], 432)
    # splash: head + shoulders, a bit smaller than the icon, with a violet halo
    s_sp = 0.70 * 1024 / (x1 - x0)
    sp = halo(1024, (0.5, 0.50), 0.52, 0.66)
    sp.alpha_composite(place(bust, 1024, s_sp, (cx, y0), (0.5, 0.15)))
    out["splash"] = sp
    out["info"] = {"ios_scale": s_ios, "fg_scale": s_fg, "fg_circle_r_px_1024": float(r * s_fg), "splash_scale": s_sp}
    return out


# ---------------------------------------------------------------------------------------------------------------------
# check pages
# ---------------------------------------------------------------------------------------------------------------------
def checker(size, cell=16, a=(226, 226, 232), b=(244, 244, 248)):
    y, x = np.mgrid[0:size, 0:size]
    m = ((x // cell + y // cell) % 2).astype(bool)
    img = np.where(m[..., None], np.array(b, np.uint8), np.array(a, np.uint8)).astype(np.uint8)
    return Image.fromarray(img, "RGB").convert("RGBA")


def contact_page(s, path):
    fnt, small = font(22), font(14)
    W, H = 2100, 1180
    page = Image.new("RGBA", (W, H), (240, 239, 246, 255))
    d = ImageDraw.Draw(page)
    ink, sub = (50, 50, 80, 255), (105, 105, 135, 255)

    def tile(im, x, y, size, mask=None, bg=None):
        t = im.convert("RGBA").resize((size, size), Image.LANCZOS)
        if mask is not None:
            t = masked(t, mask.resize((size, size), Image.LANCZOS))
        if bg is not None:
            b = Image.new("RGBA", (size, size), bg)
            b.alpha_composite(t)
            t = b
        page.alpha_composite(t, (x, y))

    # ---- iOS: 1024 with rounded-corner mask (shown 420), plus 120 and 60 px at 1:1
    d.text((20, 10), "iOS icon.png 1024 (rounded mask) + 120/60/29 px", fill=ink, font=small)
    ios = s["icon"].convert("RGBA")
    tile(ios, 20, 44, 420, ios_mask(420))
    tile(ios, 470, 44, 120, ios_mask(120))
    tile(ios, 470, 190, 60, ios_mask(60))
    tile(ios, 560, 190, 29, ios_mask(29))
    d.text((470, 260), "120 / 60 / 29 px", fill=sub, font=small)
    # on a dark home screen too
    for i, (bgc, nm) in enumerate(((BG_LIGHT, "light"), (BG_DARK, "dark"))):
        b = Image.new("RGBA", (180, 120), bgc + (255,))
        page.alpha_composite(b, (470 + 0 * i, 300 + i * 130))
        t = masked(ios.resize((96, 96), Image.LANCZOS), ios_mask(96))
        page.alpha_composite(t, (470 + 42, 300 + i * 130 + 12))
    # ---- Android: adaptive masks. The visible window is the central 72/108 of the 1024 layers.
    d.text((650, 10), "Android adaptive (foreground + background, visible window = central 66.7 %): circle, squircle, rounded", fill=ink, font=small)
    comp = s["bg"].convert("RGBA").copy()
    comp.alpha_composite(s["fg"])
    win = int(round(1024 * 72 / 108))
    o = (1024 - win) // 2
    win_img = comp.crop((o, o, o + win, o + win))
    tile(win_img, 650, 44, 300, circle_mask(300))
    tile(win_img, 970, 44, 300, squircle_mask(300))
    tile(win_img, 1290, 44, 300, ios_mask(300, 0.18))
    tile(win_img, 650, 360, 96, circle_mask(96))
    tile(win_img, 770, 360, 96, squircle_mask(96))
    tile(win_img, 890, 360, 48, circle_mask(48))
    # unmasked layers with the 66 % safe circle
    full = comp.copy().resize((300, 300), Image.LANCZOS)
    dd = ImageDraw.Draw(full)
    r0 = 0.33 * 300
    dd.ellipse((150 - r0, 150 - r0, 150 + r0, 150 + r0), outline=(255, 255, 255, 200), width=2)
    dd.rectangle((150 - 100, 150 - 100, 150 + 100, 150 + 100), outline=(255, 255, 255, 90), width=1)
    page.alpha_composite(full, (1610, 44))
    d.text((1610, 350), "full 108 dp layer + 66 % circle", fill=sub, font=small)
    # ---- monochrome (themed icon): tinted alpha mask on a pale circle, plus the raw mask
    d.text((650, 480), "Android monochrome 432 (themed icon: the system tints the alpha mask)", fill=ink, font=small)
    mono = s["mono"]
    for i, (bgc, tint) in enumerate((((214, 208, 250), (60, 40, 150)), ((50, 44, 84), (214, 208, 250)))):
        b = Image.new("RGBA", (260, 260), (0, 0, 0, 0))
        circ = circle_mask(260)
        base = Image.new("RGBA", (260, 260), bgc + (255,))
        base = masked(base, circ)
        m_rgba = np.zeros((432, 432, 4), np.uint8)
        m_rgba[..., 0], m_rgba[..., 1], m_rgba[..., 2] = tint
        m_rgba[..., 3] = np.asarray(mono)[..., 3]
        t = Image.fromarray(m_rgba, "RGBA")
        # visible window of the monochrome layer too (432 -> central 66.7 %)
        wv = int(round(432 * 72 / 108))
        ov = (432 - wv) // 2
        t = t.crop((ov, ov, ov + wv, ov + wv)).resize((260, 260), Image.LANCZOS)
        base.alpha_composite(masked(t, circ))
        page.alpha_composite(base, (650 + i * 280, 514))
    raw = Image.new("RGBA", (260, 260), (255, 255, 255, 255))
    raw.alpha_composite(checker(260))
    bl = np.zeros((432, 432, 4), np.uint8)
    bl[..., 3] = np.asarray(mono)[..., 3]
    raw.alpha_composite(Image.fromarray(bl, "RGBA").resize((260, 260), Image.LANCZOS))
    page.alpha_composite(raw, (650 + 2 * 280, 514))
    d.text((650 + 2 * 280, 780), "raw alpha (black on checker)", fill=sub, font=small)
    # ---- splash on both backgrounds (the app shows it 200 dp wide)
    d.text((20, 800), "Splash splash-icon.png 1024 on #F7F6FC and #0F1120 (320 px and 200 px)", fill=ink, font=small)
    sp = s["splash"].convert("RGBA")
    tile(sp, 20, 836, 320, None, BG_LIGHT + (255,))
    tile(sp, 360, 836, 320, None, BG_DARK + (255,))
    tile(sp, 700, 836, 200, None, BG_LIGHT + (255,))
    tile(sp, 920, 836, 200, None, BG_DARK + (255,))
    # ---- favicon + small versions of the fg alone on both backgrounds
    d.text((1160, 800), "favicon.png 48 (shown 48 and 144)", fill=ink, font=small)
    fav = s["favicon"].convert("RGBA")
    page.alpha_composite(fav, (1160, 836))
    page.alpha_composite(fav.resize((144, 144), Image.NEAREST), (1240, 836))
    d.text((1160, 1000), "foreground alone (transparent)", fill=ink, font=small)
    tile(s["fg"], 1160, 1030, 130, None, BG_LIGHT + (255,))
    tile(s["fg"], 1310, 1030, 130, None, BG_DARK + (255,))
    page.convert("RGB").save(path)


def compare_page(a, b, path):
    """neutral vs happy: iOS icon (masked) at 400, 120, 60 px each."""
    page = Image.new("RGBA", (1040, 520), (240, 239, 246, 255))
    d = ImageDraw.Draw(page)
    fnt = font(22)
    for i, (nm, s) in enumerate((("neutral", a), ("happy", b))):
        x = 20 + i * 520
        d.text((x, 8), nm, fill=(50, 50, 80, 255), font=fnt)
        ic = s["icon"].convert("RGBA")
        page.alpha_composite(masked(ic.resize((400, 400), Image.LANCZOS), ios_mask(400)), (x, 44))
        page.alpha_composite(masked(ic.resize((120, 120), Image.LANCZOS), ios_mask(120)), (x + 410, 44))
        page.alpha_composite(masked(ic.resize((60, 60), Image.LANCZOS), ios_mask(60)), (x + 410, 190))
        page.alpha_composite(masked(ic.resize((29, 29), Image.LANCZOS), ios_mask(29)), (x + 480, 190))
    page.convert("RGB").save(path)


def main():
    args = script_args()
    expr = opt(args, "--expr", "neutral")
    samples = opt(args, "--samples", 48, int)
    os.makedirs(OUTD, exist_ok=True)
    os.makedirs(os.path.join(OUTD, "existing-size"), exist_ok=True)
    load_stage(5)
    sc = bpy.context.scene
    sets = {}
    t0 = time.time()
    for ex in ("neutral", "happy"):
        bust, rows = render_bust(ex, samples)
        bust = fade_bottom(bust, rows[0], rows[1])
        bust = downscale_keep(bust)
        sets[ex] = compose_set(bust)
        sets[ex]["bust"] = bust
    compare_page(sets["neutral"], sets["happy"], os.path.join(OUTD, "compare_neutral_happy.png"))
    s = sets[expr]
    s["favicon"] = masked(s["icon"].convert("RGBA").resize((48, 48), Image.LANCZOS), ios_mask(48, 0.2237))
    # ---- write the files
    s["icon"].convert("RGB").save(os.path.join(OUTD, "icon.png"), optimize=True)
    s["fg"].save(os.path.join(OUTD, "android-icon-foreground.png"), optimize=True)
    s["bg"].convert("RGBA").save(os.path.join(OUTD, "android-icon-background.png"), optimize=True)
    s["mono"].save(os.path.join(OUTD, "android-icon-monochrome.png"), optimize=True)
    s["splash"].save(os.path.join(OUTD, "splash-icon.png"), optimize=True)
    s["favicon"].save(os.path.join(OUTD, "favicon.png"), optimize=True)
    ex = os.path.join(OUTD, "existing-size")
    s["fg"].convert("RGBa").resize((512, 512), Image.LANCZOS).convert("RGBA").save(os.path.join(ex, "android-icon-foreground.png"), optimize=True)
    s["bg"].convert("RGBA").resize((512, 512), Image.LANCZOS).save(os.path.join(ex, "android-icon-background.png"), optimize=True)
    s["mono"].save(os.path.join(ex, "android-icon-monochrome.png"), optimize=True)
    s["splash"].save(os.path.join(ex, "splash-icon.png"), optimize=True)
    contact_page(s, os.path.join(OUTD, "contact.png"))
    rep = {"expr": expr, "info": s["info"], "files": {}}
    for fn in ("icon.png", "android-icon-foreground.png", "android-icon-background.png", "android-icon-monochrome.png",
               "splash-icon.png", "favicon.png"):
        im = Image.open(os.path.join(OUTD, fn))
        rep["files"][fn] = {"size": im.size, "mode": im.mode, "bytes": os.path.getsize(os.path.join(OUTD, fn))}
    rep["run_s"] = round(time.time() - t0, 1)
    json.dump(rep, open(os.path.join(OUTD, "report.json"), "w"), indent=1)
    print(json.dumps(rep, indent=1))


main()

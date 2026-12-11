"""Render helpers: fixed sprite camera, three-light rig, Eevee settings.

The camera is shared by ALL states (accessory layers later depend on it):
 - perspective, 50 mm (35 mm film equivalent), 9 deg look-down, centred on x=0
 - cat height (ear tip -> lowest paw pixel) = 68 % of the frame
 - ground line (lowest paw pixel) at 92 % of the frame height
"""
import bpy, math, os, sys, time
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *

CAM_LENS = 50.0
CAM_ELEV = 9.0          # degrees looking down
CAT_HEIGHT_FRAC = 0.68
GROUND_FRAC = 0.92      # from the top of the frame


def setup_render(res=1024, samples=24):
    sc = bpy.context.scene
    eng = set_engine(sc)
    sc.render.resolution_x = res
    sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.display_settings.display_device = "sRGB"
    for attr in ("taa_render_samples",):
        try:
            setattr(sc.eevee, attr, samples)
        except Exception as e:
            print("eevee", attr, e)
    for attr, val in (("use_raytracing", False), ("use_shadows", True), ("use_gtao", False),
                      ("use_volumetric_shadows", False), ("use_fast_gi", False)):
        try:
            setattr(sc.eevee, attr, val)
        except Exception:
            pass
    try:
        sc.render.filter_size = 1.0
    except Exception:
        pass
    return eng


def _cam_params(d, shift_y, cat_pts):
    """Return (frac_top, frac_bottom) of the projection of the cat points."""
    sc = bpy.context.scene
    cam = sc.camera
    e = math.radians(CAM_ELEV)
    tgt = Vector((0, 0, 0.45))
    cam.location = tgt + Vector((0, -d * math.cos(e), d * math.sin(e)))
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_y = shift_y
    bpy.context.view_layer.update()
    ys = [world_to_camera_view(sc, cam, p).y for p in cat_pts]
    return 1.0 - max(ys), 1.0 - min(ys)    # frac from top


def setup_camera(rest_pts=None):
    """Create the fixed camera. rest_pts: world points of the sitting rest pose."""
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("SpriteCam")
    cam = bpy.data.objects.new("SpriteCam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cd.lens = CAM_LENS
    cd.sensor_width = 36.0
    cd.sensor_fit = "AUTO"
    cd.clip_start, cd.clip_end = 0.05, 50.0
    if rest_pts is None:
        o = cat_obj()
        step = max(1, len(o.data.vertices) // 6000)
        rest_pts = [o.matrix_world @ v.co for v in o.data.vertices][::step]
        t = tail_obj()
        if t:
            rest_pts += [t.matrix_world @ v.co for v in t.data.vertices][::8]
    lo, hi = 1.0, 8.0
    shift = 0.0
    d = 3.0
    for _ in range(40):
        d = (lo + hi) / 2
        # solve shift so that the lowest point sits at GROUND_FRAC
        shift = 0.0
        for _k in range(6):
            top, bot = _cam_params(d, shift, rest_pts)
            shift += (GROUND_FRAC - bot)   # +shift_y moves the frame up, i.e. objects down
        top, bot = _cam_params(d, shift, rest_pts)
        h = bot - top
        if h > CAT_HEIGHT_FRAC:
            lo = d
        else:
            hi = d
    top, bot = _cam_params(d, shift, rest_pts)
    print("CAMERA d=%.3f shift_y=%.4f  top=%.3f bottom=%.3f height=%.3f" % (d, shift, top, bot, bot - top))
    return cam


def clear_lights():
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)


def add_area(name, loc, target, energy, size, color=(1, 1, 1), shape="RECTANGLE"):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.size = size
    ld.shape = "SQUARE"
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return lo


def setup_lights(mode="pbr"):
    """key from upper-left-front, soft fill, cool-purple rim from behind (design 2.4)."""
    clear_lights()
    c = Vector((0, 0, 0.5))
    if mode == "toon":
        add_area("key", (-1.6, -2.2, 2.6), c, 300, 2.2, (1.0, 0.97, 0.93))
        add_area("fill", (2.2, -2.2, 0.9), c, 45, 3.0, (0.92, 0.95, 1.0))
        add_area("rim", (1.5, 2.2, 1.7), c, 160, 2.0, (0.56, 0.52, 0.95))
        add_area("rim2", (-1.8, 2.0, 1.6), c, 100, 2.0, (0.56, 0.52, 0.95))
    else:
        add_area("key", (-1.6, -2.2, 2.6), c, 150, 3.0, (1.0, 0.97, 0.93))
        add_area("fill", (2.4, -2.4, 0.8), c, 45, 4.0, (0.92, 0.95, 1.0))
        add_area("rim", (1.5, 2.2, 1.7), c, 140, 2.0, (0.56, 0.52, 0.95))
        add_area("rim2", (-1.8, 2.0, 1.6), c, 85, 2.0, (0.56, 0.52, 0.95))


def setup_world(strength=0.4, color=(0.93, 0.92, 1.0)):
    w = bpy.data.worlds.get("SpriteWorld") or bpy.data.worlds.new("SpriteWorld")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength
    bpy.context.scene.world = w


def render_to(path, scene=None):
    sc = scene or bpy.context.scene
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0


def frame_points(objs, sample=True):
    pts = []
    for o in objs:
        step = max(1, len(o.data.vertices) // 6000) if sample else 1
        pts += [o.matrix_world @ v.co for v in o.data.vertices][::step]
    return pts

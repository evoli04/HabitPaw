"""Accessory models (design 4.2 / 5.5): bow, medal, party hat, gold necklace, built from primitives with bmesh.

Everything is modelled in the cat's REST pose world space (cat faces -Y, z up, `_l` = +X), so the objects sit at the
origin with an identity transform and follow the cat through an Armature modifier on the same `Rig` (vertex groups =
bone weights): bow -> neck, hat -> head, medal and necklace -> neck/chest blended by height.
No shadows are cast onto the cat (the cat is a holdout in the layer render, see 10_accessories.py).

Surface placement uses radial rays from the neck axis against the rest-pose cat mesh (`Surface`), so ribbons and chains
lie on the real collar / chest instead of floating at a guessed radius.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from rig_lib import reset_pose, set_raised_arms

ACC_IDS = ("bow", "medal", "party_hat", "gold_necklace")
AXIS_XY = (0.0, -0.01)               # neck axis (x, y)
RIM = (0.561, 0.525, 0.941)          # #8F86F0, same violet as the cat material


def spow(x, e):
    return math.copysign(abs(x) ** e, x)


def srgb(hexstr):
    """'#RRGGBB' -> linear RGB tuple."""
    h = hexstr.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# ---------------------------------------------------------------------------------------------------------------------
# materials: soft PBR like the cat (+ the same faint violet fresnel rim)
# ---------------------------------------------------------------------------------------------------------------------
def _n(nt, typ, x=0, y=0, name=None):
    n = nt.nodes.new(typ)
    n.location = (x, y)
    if name:
        n.name = n.label = name
    return n


def _set(bsdf, key, val):
    if key in bsdf.inputs:
        bsdf.inputs[key].default_value = val


def acc_material(name, color, rough=0.5, metallic=0.0, coat=0.0, sheen=0.0, rim=0.30, base_node=None, spec=0.35):
    """Principled + violet rim. base_node: optional callable(nt) -> color output socket (procedural base colour)."""
    mat = bpy.data.materials.get(name)
    if mat:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = _n(nt, "ShaderNodeOutputMaterial", 1300, 0)
    bsdf = _n(nt, "ShaderNodeBsdfPrincipled", 700, 0, "principled")
    if base_node:
        nt.links.new(base_node(nt), bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*srgb(color), 1.0)
    _set(bsdf, "Roughness", rough)
    _set(bsdf, "Metallic", metallic)
    _set(bsdf, "Specular IOR Level", spec)
    _set(bsdf, "Coat Weight", coat)
    _set(bsdf, "Coat Roughness", 0.18)
    _set(bsdf, "Sheen Weight", sheen)
    _set(bsdf, "Sheen Roughness", 0.5)
    lw = _n(nt, "ShaderNodeLayerWeight", 300, -400)
    lw.inputs["Blend"].default_value = 0.45
    ramp = _n(nt, "ShaderNodeValToRGB", 500, -400)
    ramp.color_ramp.elements[0].position = 0.72
    ramp.color_ramp.elements[1].position = 0.95
    nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
    em = _n(nt, "ShaderNodeEmission", 800, -400)
    em.inputs["Color"].default_value = (*RIM, 1.0)
    ms = _n(nt, "ShaderNodeMath", 800, -550)
    ms.operation = "MULTIPLY"
    ms.inputs[1].default_value = rim
    nt.links.new(ramp.outputs["Color"], ms.inputs[0])
    nt.links.new(ms.outputs[0], em.inputs["Strength"])
    add = _n(nt, "ShaderNodeAddShader", 1050, 0)
    nt.links.new(bsdf.outputs["BSDF"], add.inputs[0])
    nt.links.new(em.outputs["Emission"], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs["Surface"])
    return mat


def stripe_lat_base(c_edge, c_mid, width):
    """Base colour from the per-vertex float attribute `lat` (-1..1 across the ribbon): centre stripe |lat| < width."""
    def build(nt):
        at = _n(nt, "ShaderNodeAttribute", -500, 300)
        at.attribute_name = "lat"
        at.attribute_type = "GEOMETRY"
        ab = _n(nt, "ShaderNodeMath", -300, 300)
        ab.operation = "ABSOLUTE"
        nt.links.new(at.outputs["Fac"], ab.inputs[0])
        ramp = _n(nt, "ShaderNodeValToRGB", -100, 300)
        cr = ramp.color_ramp
        cr.interpolation = "CONSTANT"
        cr.elements[0].position = 0.0
        cr.elements[0].color = (*srgb(c_mid), 1.0)
        cr.elements[1].position = width
        cr.elements[1].color = (*srgb(c_edge), 1.0)
        nt.links.new(ab.outputs[0], ramp.inputs["Fac"])
        return ramp.outputs["Color"]
    return build


def stripe_uv_base(c_a, c_b, k, m, duty=0.5):
    """Spiral stripes from the UV map: fract(k*u + m*v) < duty -> c_a else c_b (k integer: seamless around)."""
    def build(nt):
        uv = _n(nt, "ShaderNodeUVMap", -900, 300)
        uv.uv_map = "UVMap"
        sp = _n(nt, "ShaderNodeSeparateXYZ", -700, 300)
        nt.links.new(uv.outputs[0], sp.inputs[0])
        mu = _n(nt, "ShaderNodeMath", -500, 400)
        mu.operation = "MULTIPLY"
        mu.inputs[1].default_value = k
        nt.links.new(sp.outputs["X"], mu.inputs[0])
        mv = _n(nt, "ShaderNodeMath", -500, 200)
        mv.operation = "MULTIPLY"
        mv.inputs[1].default_value = m
        nt.links.new(sp.outputs["Y"], mv.inputs[0])
        ad = _n(nt, "ShaderNodeMath", -300, 300)
        ad.operation = "ADD"
        nt.links.new(mu.outputs[0], ad.inputs[0])
        nt.links.new(mv.outputs[0], ad.inputs[1])
        fr = _n(nt, "ShaderNodeMath", -150, 300)
        fr.operation = "FRACT"
        nt.links.new(ad.outputs[0], fr.inputs[0])
        ramp = _n(nt, "ShaderNodeValToRGB", 30, 300)
        cr = ramp.color_ramp
        cr.interpolation = "CONSTANT"
        cr.elements[0].position = 0.0
        cr.elements[0].color = (*srgb(c_a), 1.0)
        cr.elements[1].position = duty
        cr.elements[1].color = (*srgb(c_b), 1.0)
        nt.links.new(fr.outputs[0], ramp.inputs["Fac"])
        return ramp.outputs["Color"]
    return build


# palette (2D reference images: coral red, cream white, sunny yellow, aqua dot, gold)
RED = "#EE4B58"
RED_DEEP = "#D8404F"
CREAM = "#FFF1E6"
YELLOW = "#FFCB3D"
AQUA = "#6FCBEA"
GOLD = "#F5B91F"
GOLD_LIGHT = "#FFD960"
GOLD_DEEP = "#E39A12"
SLOT = "#6B3B0B"


def make_materials():
    m = {}
    m["red"] = acc_material("Acc_red", RED, rough=0.36, coat=0.35, sheen=0.1)
    m["red_deep"] = acc_material("Acc_red_deep", RED_DEEP, rough=0.40, coat=0.25)
    m["ribbon"] = acc_material("Acc_ribbon", RED, rough=0.45, coat=0.2, sheen=0.25,
                               base_node=stripe_lat_base(RED, CREAM, 0.34))
    m["cream"] = acc_material("Acc_cream", CREAM, rough=0.62, sheen=0.35)
    m["yellow"] = acc_material("Acc_yellow", YELLOW, rough=0.42, coat=0.3)
    m["aqua"] = acc_material("Acc_aqua", AQUA, rough=0.42, coat=0.3)
    m["gold"] = acc_material("Acc_gold", GOLD, rough=0.26, metallic=0.55, coat=0.4, spec=0.5)
    m["gold_light"] = acc_material("Acc_gold_light", GOLD_LIGHT, rough=0.24, metallic=0.5, coat=0.4, spec=0.5)
    m["gold_deep"] = acc_material("Acc_gold_deep", GOLD_DEEP, rough=0.3, metallic=0.55, coat=0.3, spec=0.5)
    m["slot"] = acc_material("Acc_slot", SLOT, rough=0.6, rim=0.1)
    m["hat"] = acc_material("Acc_hat", RED, rough=0.4, coat=0.35, sheen=0.1,
                            base_node=stripe_uv_base(RED, CREAM, 3, 1.6, 0.5))
    return m


# ---------------------------------------------------------------------------------------------------------------------
# geometry builder
# ---------------------------------------------------------------------------------------------------------------------
class Part:
    """One bmesh with several material slots; parametric grids, lathes, sweeps. Coordinates are final world (rest)."""

    def __init__(self, mats):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.lat = self.bm.verts.layers.float.new("lat")
        self.slots = []
        self.mats = mats

    def slot(self, key):
        if key not in self.slots:
            self.slots.append(key)
        return self.slots.index(key)

    def grid(self, fn, nu, nv, closed_u, closed_v, mat, smooth=True, xf=None, uvfn=None, latfn=None):
        """fn(u, v) -> Vector with u, v in 0..1. Quad grid; closed_* wrap that direction (no duplicate seam vertices)."""
        bm, uvl = self.bm, self.uv
        si = self.slot(mat)
        du = nu if closed_u else nu - 1
        dv = nv if closed_v else nv - 1
        vs = []
        for i in range(nu):
            row = []
            for j in range(nv):
                p = fn(i / du, j / dv)
                if xf is not None:
                    p = xf @ p
                v = bm.verts.new(p)
                if latfn:
                    v[self.lat] = latfn(i / du, j / dv)
                row.append(v)
            vs.append(row)
        ni = nu if closed_u else nu - 1
        nj = nv if closed_v else nv - 1
        for i in range(ni):
            for j in range(nj):
                i2, j2 = (i + 1) % nu, (j + 1) % nv
                try:
                    f = bm.faces.new((vs[i][j], vs[i2][j], vs[i2][j2], vs[i][j2]))
                except ValueError:
                    continue
                f.material_index = si
                f.smooth = smooth
                for lp, (ui, vj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                    lp[uvl].uv = (ui / du, vj / dv) if uvfn is None else uvfn(ui / du, vj / dv)
        return vs

    def lathe(self, profile, nseg, mat, xf=None, smooth=True):
        """Revolve [(r, z)] about the local z axis."""
        n = len(profile)

        def fn(u, v):
            r, z = profile[min(n - 1, int(round(v * (n - 1))))]
            a = 2 * math.pi * u
            return Vector((r * math.cos(a), r * math.sin(a), z))
        return self.grid(fn, nseg, n, True, False, mat, smooth, xf)

    def ellipsoid(self, c, rx, ry, rz, mat, nu=16, nv=10, xf=None, e1=1.0, e2=1.0, smooth=True):
        def fn(u, v):
            th, ph = 2 * math.pi * u, math.pi * (v - 0.5)
            cp, sp = spow(math.cos(ph), e1), spow(math.sin(ph), e1)
            return Vector((c[0] + rx * cp * spow(math.cos(th), e2), c[1] + ry * cp * spow(math.sin(th), e2), c[2] + rz * sp))
        return self.grid(fn, nu, nv, True, False, mat, smooth, xf)

    def tube_loop(self, curve, r, mat, nseg, nsides=8, xf=None):
        """Circle of radius r swept along a closed PLANAR curve curve(t) -> (x, z) in the local xz plane (y = 0)."""
        def pt(t):
            x, z = curve(t)
            return Vector((x, 0.0, z))

        def fn(u, v):
            c = pt(u)
            e = 1e-3
            T = (pt(u + e) - pt(u - e)).normalized()
            Nn = Vector((-T.z, 0.0, T.x))
            a = 2 * math.pi * v
            p = c + Nn * (r * math.cos(a)) + Vector((0, 1, 0)) * (r * math.sin(a))
            return p
        return self.grid(fn, nseg, nsides, True, True, mat, True, xf)

    def sweep(self, path, normals, width, thick, mat, lat=True, round_exp=0.5, nsides=12, cap=True):
        """Ribbon: rounded-rectangle cross-section (width along B = T x N, thickness along N) swept along `path`.
        Per-vertex `lat` = lateral position -1..1 (stripes). Ends are closed with fans."""
        bm = self.bm
        si = self.slot(mat)
        n = len(path)
        Ts = []
        for i in range(n):
            a, b = path[max(i - 1, 0)], path[min(i + 1, n - 1)]
            Ts.append((b - a).normalized())
        rings = []
        for i in range(n):
            T = Ts[i]
            N = (normals[i] - T * normals[i].dot(T)).normalized()
            B = T.cross(N)
            ring = []
            for k in range(nsides):
                a = 2 * math.pi * k / nsides
                cx, sx = math.cos(a), math.sin(a)
                lw = spow(cx, round_exp)
                lt = spow(sx, round_exp)
                v = bm.verts.new(path[i] + B * (0.5 * width * lw) + N * (0.5 * thick * lt))
                v[self.lat] = lw if lat else 0.0
                ring.append(v)
            rings.append(ring)
        for i in range(n - 1):
            for k in range(nsides):
                k2 = (k + 1) % nsides
                try:
                    f = bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
                except ValueError:
                    continue
                f.material_index = si
                f.smooth = True
        if cap:
            for ring in (rings[0], rings[-1]):
                try:
                    f = bm.faces.new(ring if ring is rings[-1] else list(reversed(ring)))
                    f.material_index = si
                    f.smooth = False
                except ValueError:
                    pass
        return rings

    def finish(self, name, weights_fn, rig):
        """Merge poles, fix normals, create the object with vertex groups (bone weights) and the Armature modifier."""
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new(name + "Mesh")
        bm.to_mesh(me)
        latv = [v[self.lat] for v in bm.verts]
        bm.free()
        # lat is stored as a real mesh attribute (read by the Attribute node)
        if "lat" not in me.attributes:
            me.attributes.new("lat", "FLOAT", "POINT")
        me.attributes["lat"].data.foreach_set("value", latv)
        for key in self.slots:
            me.materials.append(self.mats[key])
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = rig
        for v in me.vertices:
            for bone, w in weights_fn(v.co).items():
                if w <= 1e-4:
                    continue
                g = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
                g.add([v.index], w, "REPLACE")
        mod = obj.modifiers.new("Rig", "ARMATURE")
        mod.object = rig
        mod.use_vertex_groups = True
        return obj


# ---------------------------------------------------------------------------------------------------------------------
# surface sampling on the rest-pose cat
# ---------------------------------------------------------------------------------------------------------------------
class Surface:
    def __init__(self):
        reset_pose()
        set_raised_arms(False)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        self.bvh = BVHTree.FromObject(cat_obj(), dg)

    def radial(self, theta_deg, z, window=0.0):
        """Distance from the neck axis to the cat surface along the horizontal ray at angle theta (0 = front, + = cat's
        left) and height z. window: max over z +- window (rides over the collar and bell instead of dipping)."""
        a = math.radians(theta_deg)
        d = Vector((math.sin(a), -math.cos(a), 0.0))
        best, nrm = 0.0, d
        steps = 1 if window <= 0 else 7
        for k in range(steps):
            zz = z + (0.0 if steps == 1 else window * (2.0 * k / (steps - 1) - 1.0))
            o = Vector((AXIS_XY[0], AXIS_XY[1], zz))
            h = self.bvh.ray_cast(o, d, 1.0)
            if h[0] is not None:
                r = (h[0] - o).length
                if r > best:
                    best, nrm = r, h[1]
        return best, nrm

    def top(self, x, y):
        h = self.bvh.ray_cast(Vector((x, y, 2.0)), Vector((0, 0, -1)))
        return h[0].z if h[0] else None


def polar(theta_deg, r, z):
    a = math.radians(theta_deg)
    return Vector((AXIS_XY[0] + r * math.sin(a), AXIS_XY[1] - r * math.cos(a), z))


def smooth_list(vals, passes=3):
    out = list(vals)
    for _ in range(passes):
        out = [out[0]] + [(out[i - 1] + 2 * out[i] + out[i + 1]) / 4.0 for i in range(1, len(out) - 1)] + [out[-1]]
    return out


def lerp_path(ctrl, n):
    """Polyline through control (x, z) points -> n samples evenly in arc length."""
    pts = [Vector((c[0], c[1], 0.0)) for c in ctrl]
    L = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        L.append(L[-1] + (b - a).length)
    out = []
    for i in range(n):
        s = L[-1] * i / (n - 1)
        j = max(k for k in range(len(L)) if L[k] <= s + 1e-12)
        j = min(j, len(pts) - 2)
        t = (s - L[j]) / max(1e-9, L[j + 1] - L[j])
        p = pts[j].lerp(pts[j + 1], t)
        out.append((p.x, p.y))
    return out


def surface_path(surf, xz_pts, offset, window=0.012, smooth_passes=4, zray_max=9.0):
    """Lift a front-view polyline [(x, z)] onto the cat: returns (points, outward normals). x is mapped to an angle with
    asin(x / r), r from the surface itself (two fixed-point iterations)."""
    rs, nrm, ths = [], [], []
    for (x, z) in xz_pts:
        r = 0.21
        for _ in range(2):
            th = math.degrees(math.asin(max(-0.98, min(0.98, x / r)))) if abs(x) > 1e-6 else 0.0
            r, nr = surf.radial(th, min(z, zray_max), window)
        ths.append(th)
        rs.append(r)
        nrm.append(nr)
    rs = smooth_list(rs, smooth_passes)
    pts, nn = [], []
    for i, (x, z) in enumerate(xz_pts):
        p = polar(ths[i], rs[i] + offset, z)
        pts.append(p)
        a = math.radians(ths[i])
        radial = Vector((math.sin(a), -math.cos(a), 0.0))
        nn.append(radial)
    return pts, nn


# ---------------------------------------------------------------------------------------------------------------------
# weights
# ---------------------------------------------------------------------------------------------------------------------
def w_neck(co):
    return {"neck": 1.0}


def w_head(co):
    return {"head": 1.0}


def w_chest(co):
    return {"chest": 1.0}


def w_neck_chest(z0=0.30, z1=0.37):
    """neck above z1, chest below z0, smooth blend in between."""
    def fn(co):
        t = smoothstep(z0, z1, co.z)
        return {"neck": t, "chest": 1.0 - t}
    return fn


def frame_matrix(origin, ex, ey, ez):
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0], m[i][1], m[i][2], m[i][3] = ex[i], ey[i], ez[i], origin[i]
    return m


# ---------------------------------------------------------------------------------------------------------------------
# bow (papyon): knot + two puffy wings wrapped on the collar front; the cat's own bell hangs below the knot
# ---------------------------------------------------------------------------------------------------------------------
BOW_Z = 0.390


def build_bow(surf, mats, rig):
    P = Part(mats)
    R0, _ = surf.radial(0, BOW_Z, 0.01)
    R0 = max(R0, 0.20)
    zc = BOW_Z
    # local bow coordinates: x = arc length along the collar, y = depth outwards (+), z = up
    def wrap(p):
        al = p.x / R0
        rr = R0 + p.y
        return Vector((AXIS_XY[0] + rr * math.sin(al), AXIS_XY[1] - rr * math.cos(al), zc + p.z))

    class Wrapped:
        def __matmul__(self, p):
            return wrap(p)
    W = Wrapped()
    base = 0.012                                # depth of the bow centre plane above the collar surface
    # wings: closed "spindle" with elliptic cross-section, wider and rounded outwards, slightly lifted outwards,
    # with a shallow crease along the middle of the front face (like the 2D bow)
    for side in (-1, 1):
        L = 0.124
        x0 = 0.014

        def prof(u):
            e = 1.0 if u < 0.62 else math.sqrt(max(0.0, 1.0 - ((u - 0.62) / 0.38) ** 2))
            h = (0.0125 + 0.0455 * math.sin(0.5 * math.pi * min(1.0, u * 1.2)) ** 1.0) * e
            d = (0.0085 + 0.0105 * math.sin(math.pi * min(1.0, u) * 0.9 + 0.30)) * e
            return h, max(d, 0.0)

        tilt = math.radians(10.0)

        def fn(u, v):
            h, d = prof(u)
            a = 2 * math.pi * v
            x = x0 + L * u
            lz = h * math.cos(a) + math.sin(tilt) * L * u * 0.55
            sa = math.sin(a)
            crease = 0.0042 * (max(0.0, sa) ** 4) * math.sin(math.pi * min(1.0, u * 1.1)) * (1.0 if u < 0.9 else 0.0)
            ly = base + d * sa - crease
            return Vector((side * x, ly, lz))
        P.grid(fn, 30, 24, False, True, "red", True, W)
    # knot: rounded cube
    def knot(u, v):
        th, ph = 2 * math.pi * u, math.pi * (v - 0.5)
        cp, sp = spow(math.cos(ph), 0.55), spow(math.sin(ph), 0.55)
        return Vector((0.0265 * cp * spow(math.cos(th), 0.55), base + 0.0045 + 0.0200 * cp * spow(math.sin(th), 0.55), 0.0285 * sp))
    P.grid(knot, 20, 14, True, False, "red_deep", True, W)
    return P.finish("Acc_bow", w_neck, rig)


# ---------------------------------------------------------------------------------------------------------------------
# medal: red/white striped ribbon V on the chest + gold disc with a raised paw print
# ---------------------------------------------------------------------------------------------------------------------
MEDAL_TOP = 0.292          # z of the V tip (bail)
MEDAL_R = 0.056


def build_medal(surf, mats, rig):
    P = Part(mats)
    # ribbon: two straps, each from behind the head down to the bail. Front-view polyline, then lifted onto the cat.
    for side in (-1, 1):
        ctrl = [(side * 0.205, 0.452), (side * 0.185, 0.425), (side * 0.095, 0.332), (side * 0.008, 0.297)]
        xz = lerp_path(ctrl, 44)
        pts, nn = surface_path(surf, xz, 0.0105 + 0.0018 * (side > 0), window=0.01, smooth_passes=14, zray_max=0.405)
        P.sweep(pts, nn, 0.040, 0.0075, "ribbon", lat=True, round_exp=0.45, nsides=12)
    # bail + disc, hanging in front of the chest
    zc = MEDAL_TOP - 0.020 - MEDAL_R
    r_front, _ = surf.radial(0, zc, 0.03)
    y0 = AXIS_XY[1] - r_front - 0.020
    # a small tilt toward the cat's chest (the chest slopes back a little below the collar)
    X = Matrix.Translation(Vector((0.0, y0, zc))) @ Matrix.Rotation(math.radians(-8), 4, "X")
    # the coin is a lathe about local z with its front at +z; +90 deg about X maps local +z to world -Y (the camera)
    face = Matrix.Rotation(math.radians(90), 4, "X")
    t = 0.0085
    R = MEDAL_R
    prof = [(0.0, -t), (R * 0.88, -t), (R * 0.965, -t * 0.82), (R, -t * 0.35), (R, t * 0.35), (R * 0.965, t * 0.82), (R * 0.88, t), (0.0, t)]
    XF = X @ face
    P.lathe(prof, 40, "gold", XF)
    # raised rim ring on the front
    def ring(u, v):
        a = 2 * math.pi * u
        b = 2 * math.pi * v
        rr = R * 0.80 + 0.0042 * math.cos(b)
        return Vector((rr * math.cos(a), rr * math.sin(a), t + 0.0036 * math.sin(b)))
    P.grid(ring, 40, 8, True, True, "gold_light", True, XF)
    # recessed field: slightly darker disc just inside the ring
    P.lathe([(0.0, t + 0.0006), (R * 0.775, t + 0.0006), (R * 0.775, t - 0.0002), (0.0, t - 0.0002)], 40, "gold_deep", XF)
    # paw print (pad + 4 toes), raised
    zf = t + 0.0012
    P.ellipsoid((0.0, -0.008, zf), 0.0185, 0.0150, 0.0050, "gold_light", 20, 10, XF)
    for (tx, ty, rx, ry) in ((-0.0275, 0.0100, 0.0090, 0.0108), (-0.0105, 0.0262, 0.0090, 0.0112),
                             (0.0105, 0.0262, 0.0090, 0.0112), (0.0275, 0.0100, 0.0090, 0.0108)):
        P.ellipsoid((tx, ty, zf), rx, ry, 0.0046, "gold_light", 14, 8, XF)
    # bail (rounded tab) + ring
    bz = zc + R + 0.002
    P.ellipsoid((0.0, 0.0, 0.0), 0.0128, 0.0075, 0.0195, "gold", 16, 10,
                Matrix.Translation(Vector((0.0, y0, bz + 0.013))) @ Matrix.Rotation(math.radians(-8), 4, "X"), e1=0.6, e2=0.6)
    def hook(u, v):
        a = 2 * math.pi * u
        b = 2 * math.pi * v
        rr = 0.0105 + 0.0028 * math.cos(b)
        return Vector((rr * math.cos(a), 0.0028 * math.sin(b), rr * math.sin(a)))
    P.grid(hook, 20, 8, True, True, "gold", True, Matrix.Translation(Vector((0.0, y0 + 0.0, bz - 0.004))) @ Matrix.Rotation(math.radians(-8), 4, "X"))
    return P.finish("Acc_medal", w_neck_chest(0.30, 0.37), rig), (y0, zc)


# ---------------------------------------------------------------------------------------------------------------------
# party hat: striped cone with stars and dots, white scalloped brim, yellow pompom; tilted, between the ears
# ---------------------------------------------------------------------------------------------------------------------
HAT_R, HAT_H = 0.094, 0.168


def star_points(n, r_out, r_in):
    pts = []
    for i in range(2 * n):
        a = math.pi * i / n + math.pi / 2
        r = r_out if i % 2 == 0 else r_in
        pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def build_hat(surf, mats, rig, base_pos=None, lean_x=-10.0, lean_y=0.0):
    P = Part(mats)
    R0, H = HAT_R, HAT_H
    HAT_Y = -0.05
    ztop = surf.top(0.0, HAT_Y) or 0.9
    pos = Vector(base_pos) if base_pos is not None else Vector((0.0, HAT_Y, ztop))
    # tilt: lean the apex towards the cat's right (-x, image left) and slightly back
    TILT = Matrix.Rotation(math.radians(lean_x), 4, "Y") @ Matrix.Rotation(math.radians(-lean_y), 4, "X")
    # fit: lower the hat until the brim touches the skull at its closest point, then sink it a little (the scalloped brim
    # covers the small gaps elsewhere; the tilt otherwise leaves one side floating)
    gaps = []
    for k in range(24):
        a = 2 * math.pi * k / 24
        q = pos + TILT @ Vector((HAT_R * math.cos(a), HAT_R * math.sin(a), 0.0))
        zt = surf.top(q.x, q.y)
        if zt is not None:
            gaps.append(q.z - zt)
    pos = pos - Vector((0.0, 0.0, (min(gaps) if gaps else 0.0) + 0.005))
    XF = Matrix.Translation(pos) @ TILT
    # cone shell: slightly convex sides, rounded tip
    prof = [(R0, 0.0)]
    n = 22
    for i in range(1, n + 1):
        s = i / n
        r = R0 * (1.0 - s) ** 1.0
        r = max(r, 0.0035) if i < n else 0.0
        prof.append((r, H * s))
    P.lathe(prof, 36, "hat", XF)
    P.lathe([(0.0, 0.0), (R0, 0.0)], 36, "red_deep", XF)
    # brim: scalloped rolled band
    nl = 18
    for k in range(nl):
        a = 2 * math.pi * k / nl
        c = (R0 * 1.0 * math.cos(a), R0 * 1.0 * math.sin(a), 0.010)
        P.ellipsoid(c, 0.0215, 0.0215, 0.0185, "cream", 12, 8, XF)
    def band(u, v):
        a = 2 * math.pi * u
        b = 2 * math.pi * v
        rr = R0 * 1.0 + 0.0150 * math.cos(b)
        return Vector((rr * math.cos(a), rr * math.sin(a), 0.011 + 0.0150 * math.sin(b)))
    P.grid(band, 48, 10, True, True, "cream", True, XF)
    # dots and stars sit on the cone surface (angle a around, height s along the slant)
    def on_cone(a, s, lift=0.0006):
        r = R0 * (1.0 - s)
        p = Vector((r * math.cos(a), r * math.sin(a), H * s))
        # outward normal of the cone and the slant direction (down)
        slope = R0 / H
        nrm = Vector((math.cos(a), math.sin(a), slope)).normalized()
        up = Vector((-slope * math.cos(a), -slope * math.sin(a), 1.0)).normalized()
        tang = nrm.cross(up).normalized()
        return p + nrm * lift, tang, up, nrm
    def put_frame(a, s):
        p, tg, up, nr = on_cone(a, s)
        return XF @ frame_matrix(p, tg, nr, up)
    dots = [(0.55, 0.22, "yellow"), (2.55, 0.34, "aqua"), (3.55, 0.66, "yellow"), (5.45, 0.50, "aqua"), (1.50, 0.80, "yellow"),
            (4.30, 0.32, "yellow")]
    for (a, s, key) in dots:
        M = put_frame(a, s)
        P.ellipsoid((0, 0, 0), 0.0085, 0.0034, 0.0085, key, 12, 8, M)
    stars = [(0.20, 0.46), (4.75, 0.70), (2.0, 0.14)]
    outline = star_points(5, 0.0165, 0.0075)
    for (a, s) in stars:
        M = put_frame(a, s)
        P.star(outline, 0.0040, "yellow", M)
    # pompom: a ball covered with small bumps (Fibonacci points) so that it reads as a soft fluffy pompom
    top = Vector((0.0, 0.0, H + 0.008))
    RB = 0.0295
    P.ellipsoid(tuple(top), RB, RB, RB * 0.97, "yellow", 18, 12, XF)
    nb = 26
    for k in range(nb):
        zz = 1.0 - 2.0 * (k + 0.5) / nb
        rr_ = math.sqrt(max(0.0, 1.0 - zz * zz))
        ang = k * 2.399963
        d = Vector((rr_ * math.cos(ang), rr_ * math.sin(ang), zz))
        c = top + d * (RB * 0.90)
        P.ellipsoid((c.x, c.y, c.z), 0.0112, 0.0112, 0.0112, "yellow", 10, 6, XF)
    return P.finish("Acc_party_hat", w_head, rig)


def _star(self, outline, thick, mat, xf):
    """Puffy star: pyramid over the outline in the local (x, z) plane, raised along local +y by `thick`."""
    bm = self.bm
    si = self.slot(mat)
    ring = [bm.verts.new(xf @ Vector((x, 0.0, z))) for x, z in outline]
    for r in ring:
        r[self.lat] = 0.0
    apex = bm.verts.new(xf @ Vector((0.0, thick, 0.0)))
    apex[self.lat] = 0.0
    n = len(ring)
    back = bm.verts.new(xf @ Vector((0.0, -0.0004, 0.0)))
    back[self.lat] = 0.0
    for i in range(n):
        f = bm.faces.new((ring[i], ring[(i + 1) % n], apex))
        f.material_index = si
        f.smooth = False
        f = bm.faces.new((ring[(i + 1) % n], ring[i], back))
        f.material_index = si
        f.smooth = False


Part.star = _star


# ---------------------------------------------------------------------------------------------------------------------
# gold necklace: chain of interlocking links draped under the collar, with a small bell pendant
# ---------------------------------------------------------------------------------------------------------------------
LINK_A, LINK_B, LINK_R = 0.0165, 0.0105, 0.0042
CHAIN_PITCH = 0.0225


def build_necklace(surf, mats, rig):
    P = Part(mats)
    # front-view U: sides tucked under the collar, lowest point below the cat's own bell
    ctrl = [(-0.205, 0.375), (-0.17, 0.352), (-0.105, 0.300), (-0.045, 0.268), (0.0, 0.262),
            (0.045, 0.268), (0.105, 0.300), (0.17, 0.352), (0.205, 0.375)]
    xz = lerp_path(ctrl, 120)
    pts, nn = surface_path(surf, xz, 0.010, window=0.012, smooth_passes=5)
    # arc-length resampling at the chain pitch
    L = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        L.append(L[-1] + (b - a).length)
    total = L[-1]
    nlinks = int(total / CHAIN_PITCH)
    pitch = total / nlinks
    def at(s):
        j = 1
        while j < len(L) - 1 and L[j] < s:
            j += 1
        t = (s - L[j - 1]) / max(1e-9, L[j] - L[j - 1])
        return pts[j - 1].lerp(pts[j], t), nn[j - 1].lerp(nn[j], t).normalized()
    centres = []
    for i in range(nlinks + 1):
        p, nrm = at(min(total, i * pitch))
        q, _ = at(min(total, i * pitch + 0.004))
        o, _ = at(max(0.0, i * pitch - 0.004))
        T = (q - o).normalized()
        centres.append((p, T, nrm))
    skip = {nlinks // 2}                             # the pendant hangs from the middle link
    for i, (p, T, nrm) in enumerate(centres):
        N = (nrm - T * nrm.dot(T)).normalized()
        B = T.cross(N)
        # even links lie flat on the chest (plane spanned by T and B), odd ones stand on edge (plane T, N)
        if i % 2 == 0:
            M = frame_matrix(p, T, N, B)        # local x = T (long axis), local z = B, local y = N (plane normal)
        else:
            M = frame_matrix(p, T, -B, N)       # local z = N: link stands on edge
        a, b = LINK_A, LINK_B
        P.tube_loop(lambda t, a=a, b=b: (a * spow(math.cos(2 * math.pi * t), 0.75), b * spow(math.sin(2 * math.pi * t), 0.75)),
                    LINK_R, "gold", 28, 8, M)
    # pendant: bail + ring + small bell, hanging from the middle of the chain, in front of the chest
    mid = centres[nlinks // 2][0]
    pz = mid.z - 0.020
    br = 0.0225
    y0 = mid.y - 0.006
    PX = Matrix.Translation(Vector((mid.x, y0, pz)))
    P.ellipsoid((0.0, 0.0, 0.0), 0.0072, 0.0052, 0.0125, "gold", 14, 8, PX, e1=0.6, e2=0.6)
    def hook(u, v):
        a = 2 * math.pi * u
        b = 2 * math.pi * v
        rr = 0.0078 + 0.0026 * math.cos(b)
        return Vector((rr * math.cos(a), 0.0026 * math.sin(b), rr * math.sin(a)))
    P.grid(hook, 18, 8, True, True, "gold", True, PX @ Matrix.Translation(Vector((0, 0, -0.0145))))
    bz = -0.0215 - br
    BX = PX @ Matrix.Translation(Vector((0, 0, bz)))
    # bell: sphere lathe from the bottom pole up, plus a raised band and a dark slot at the front-bottom
    side = [(0.0, -br * 0.98 + 0.002)]
    for k in range(1, 12):
        ph = math.pi * 0.5 * k / 11
        side.append((br * math.sin(ph), -br * 0.98 * math.cos(ph) + 0.002))
    for k in range(1, 12):
        ph = math.pi * 0.5 * k / 11
        side.append((br * math.cos(ph), br * 0.98 * math.sin(ph) + 0.002))
    side.append((0.0, br * 0.98 + 0.002))
    P.lathe(side, 24, "gold", BX)
    def band(u, v):
        a = 2 * math.pi * u
        b = 2 * math.pi * v
        rr = br * 0.97 + 0.0038 * math.cos(b)
        return Vector((rr * math.cos(a), rr * math.sin(a), -br * 0.22 + 0.0038 * math.sin(b)))
    P.grid(band, 28, 8, True, True, "gold_light", True, BX)
    # slot (dark) on the front-bottom of the bell: a round hole and a short slit following the surface downwards
    cz = 0.002
    for ph_deg, rx, rz_ in ((36.0, 0.0046, 0.0046), (46.0, 0.0015, 0.0020), (53.0, 0.0014, 0.0020), (60.0, 0.0013, 0.0018)):
        ph = math.radians(ph_deg)
        dn = Vector((0.0, -math.cos(ph), -math.sin(ph)))
        tg = Vector((0.0, math.sin(ph), -math.cos(ph)))
        SX = BX @ frame_matrix(dn * (br * 0.99) + Vector((0, 0, cz)), Vector((1, 0, 0)), dn, tg)
        P.ellipsoid((0, 0, 0), rx, 0.0014, rz_, "slot", 10, 6, SX)
    return P.finish("Acc_gold_necklace", w_neck_chest(0.30, 0.36), rig)


BUILDERS = {"bow": build_bow, "medal": lambda s, m, r: build_medal(s, m, r)[0], "party_hat": build_hat,
            "gold_necklace": build_necklace}


def build_all(rig=None):
    rig = rig or rig_obj()
    mats = make_materials()
    surf = Surface()
    objs = {}
    for k in ACC_IDS:
        objs[k] = BUILDERS[k](surf, mats, rig)
    return objs


def show_only(objs, acc):
    for k, o in objs.items():
        o.hide_render = (k != acc)
        o.hide_viewport = (k != acc)


def cat_parts():
    return [o for o in (bpy.data.objects.get(n) for n in ("Cat", "Tail", "ArmL", "ArmR")) if o is not None]


def set_holdout(on):
    for o in cat_parts():
        o.is_holdout = bool(on)


def set_cat_render(visible):
    for o in cat_parts():
        if o.name in ("ArmL", "ArmR"):
            continue
        o.hide_render = not visible

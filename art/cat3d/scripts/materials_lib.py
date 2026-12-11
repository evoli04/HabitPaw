"""Cat materials: two selectable looks built from the same albedo.

 look = "pbr"  : soft Principled BSDF (rough, velvet sheen) + faint violet rim emission
 look = "toon" : Shader-to-RGB ramp (3 soft bands) + rim + thin inverted-hull outline

The expression decals (stage 05) are mixed over the albedo by Value nodes named
`expr_<name>` so that a keyframe on node_tree.nodes["expr_<name>"].outputs[0].default_value switches them.
"""
import bpy, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *

RIM = (0.561, 0.525, 0.941)          # #8F86F0
FUR_BLACK = (0.0105, 0.0105, 0.0176)  # linear of #1B1B24 (palette black)
OUTLINE = (0.012, 0.010, 0.022)
OUTLINE_THICKNESS = 0.0085            # object units (cat height = 1)

DECAL_NAMES = ("eye_half", "eye_closed", "eye_happy", "eye_sad", "mouth_open")


def _n(nt, typ, x, y, label=None, **kw):
    n = nt.nodes.new(typ)
    n.location = (x, y)
    if label:
        n.label = label
        n.name = label
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def _img(path, colorspace="sRGB", alpha_mode=None):
    key = os.path.basename(path)
    im = bpy.data.images.get(key)
    if im is None:
        im = bpy.data.images.load(path)
        im.name = key
    im.colorspace_settings.name = colorspace
    if alpha_mode:
        im.alpha_mode = alpha_mode
    return im


def _mix_sockets(node):
    ins = [s for s in node.inputs if s.type == "RGBA"]
    return node.inputs[0], ins[0], ins[1], [o for o in node.outputs if o.type == "RGBA"][0]


def _new_mix(nt, x, y):
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    n.blend_type = "MIX"
    n.location = (x, y)
    return n


def build_material(name, look="pbr", albedo=None, eye_mask=None, normal=None, decals=None, solid=None,
                   rim_strength=1.0, white_tip=None):
    """Return a fresh material. albedo/eye_mask/normal: paths. decals: {name: path}. solid: RGB(a) tuple (tail)."""
    mat = bpy.data.materials.get(name)
    if mat:
        bpy.data.materials.remove(mat)
    mat = bpy.data.materials.new(name)
    mat.use_fake_user = True      # keep materials that no object uses yet (arms are created in stage 04)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = _n(nt, "ShaderNodeOutputMaterial", 1700, 0)

    # ---------------- base colour: albedo (or solid) + expression decals ---------------
    x = -1500
    if solid is not None:
        base = _n(nt, "ShaderNodeRGB", x, 300, "solid")
        base.outputs[0].default_value = (*solid[:3], 1.0)
        base_col = base.outputs[0]
        if white_tip:
            # mesh attribute `s` (0..1 along the tube): fur colour -> palette white (the mitten)
            at = _n(nt, "ShaderNodeAttribute", x, 0, "attr_s")
            at.attribute_name = "s"
            at.attribute_type = "GEOMETRY"
            rr = _n(nt, "ShaderNodeMapRange", x + 250, 0)
            rr.inputs["From Min"].default_value = white_tip[0]
            rr.inputs["From Max"].default_value = white_tip[1]
            rr.clamp = True
            nt.links.new(at.outputs["Fac"], rr.inputs["Value"])
            mt = _new_mix(nt, x + 550, 200)
            f_, a_, b_, r_ = _mix_sockets(mt)
            nt.links.new(rr.outputs["Result"], f_)
            nt.links.new(base_col, a_)
            b_.default_value = (0.92, 0.90, 0.96, 1.0)    # linear of #F6F3FA-ish
            base_col = r_
    else:
        uv0 = _n(nt, "ShaderNodeUVMap", x - 200, 300, "uv_main")
        uv0.uv_map = "UVMap"
        t = _n(nt, "ShaderNodeTexImage", x, 300, "albedo")
        t.image = _img(albedo, "sRGB")
        t.interpolation = "Linear"
        t.extension = "EXTEND"
        nt.links.new(uv0.outputs[0], t.inputs[0])
        base_col = t.outputs["Color"]
        if decals:
            uvf = _n(nt, "ShaderNodeUVMap", x, 900, "uv_face")
            uvf.uv_map = "FaceFront"
            xx = x + 300
            for i, dn in enumerate(DECAL_NAMES):
                if dn not in decals:
                    continue
                v = _n(nt, "ShaderNodeValue", xx, 1200 - i * 200, "expr_" + dn)
                v.outputs[0].default_value = 0.0
                di = _n(nt, "ShaderNodeTexImage", xx, 900 - i * 300, "decal_" + dn)
                di.image = _img(decals[dn], "sRGB", alpha_mode="STRAIGHT")
                di.extension = "CLIP"
                di.interpolation = "Linear"
                nt.links.new(uvf.outputs[0], di.inputs[0])
                mulf = _n(nt, "ShaderNodeMath", xx + 300, 1000 - i * 250)
                mulf.operation = "MULTIPLY"
                nt.links.new(di.outputs["Alpha"], mulf.inputs[0])
                nt.links.new(v.outputs[0], mulf.inputs[1])
                mx = _new_mix(nt, xx + 550, 600 - i * 120)
                fac, a, b, res = _mix_sockets(mx)
                nt.links.new(mulf.outputs[0], fac)
                nt.links.new(base_col, a)
                nt.links.new(di.outputs["Color"], b)
                base_col = res
                xx += 0
        # eye mask (1 where the open eye textures are) keeps the eyes bright / unshaded
    eye_mask_out = None
    if eye_mask and solid is None:
        em = _n(nt, "ShaderNodeTexImage", x, -300, "eye_mask")
        em.image = _img(eye_mask, "Non-Color")
        uvm = _n(nt, "ShaderNodeUVMap", x - 200, -300)
        uvm.uv_map = "UVMap"
        nt.links.new(uvm.outputs[0], em.inputs[0])
        eye_mask_out = em.outputs["Color"]

    # ---------------- shading ------------------------------------------------------------
    if look == "pbr":
        bsdf = _n(nt, "ShaderNodeBsdfPrincipled", 800, 300, "principled")
        nt.links.new(base_col, bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.72
        bsdf.inputs["Metallic"].default_value = 0.0
        for k, vv in (("Specular IOR Level", 0.20), ("Sheen Weight", 0.22), ("Sheen Roughness", 0.5)):
            if k in bsdf.inputs:
                bsdf.inputs[k].default_value = vv
        if "Sheen Tint" in bsdf.inputs:
            bsdf.inputs["Sheen Tint"].default_value = (0.62, 0.58, 0.95, 1.0)
        if normal and solid is None:
            nm = _n(nt, "ShaderNodeNormalMap", 400, -200)
            nm.uv_map = "UVMap"
            nm.inputs["Strength"].default_value = 0.25
            nt_img = _n(nt, "ShaderNodeTexImage", 100, -200, "normal")
            nt_img.image = _img(normal, "Non-Color")
            uvn = _n(nt, "ShaderNodeUVMap", -150, -200)
            uvn.uv_map = "UVMap"
            nt.links.new(uvn.outputs[0], nt_img.inputs[0])
            nt.links.new(nt_img.outputs["Color"], nm.inputs["Color"])
            nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
        # eyes: a touch of self illumination so that iris and highlights stay crisp
        if eye_mask_out is not None:
            nt.links.new(base_col, bsdf.inputs["Emission Color"])
            es = _n(nt, "ShaderNodeMath", 500, 100)
            es.operation = "MULTIPLY"
            es.inputs[1].default_value = 0.55
            nt.links.new(eye_mask_out, es.inputs[0])
            nt.links.new(es.outputs[0], bsdf.inputs["Emission Strength"])
        # faint violet rim (fresnel emission)
        lw = _n(nt, "ShaderNodeLayerWeight", 500, -500)
        lw.inputs["Blend"].default_value = 0.45
        ramp = _n(nt, "ShaderNodeValToRGB", 750, -500)
        ramp.color_ramp.elements[0].position = 0.72
        ramp.color_ramp.elements[1].position = 0.95
        nt.links.new(lw.outputs["Fresnel"], ramp.inputs["Fac"])
        rim = _n(nt, "ShaderNodeEmission", 1000, -500, "rim")
        rim.inputs["Color"].default_value = (*RIM, 1.0)
        rs = _n(nt, "ShaderNodeMath", 1000, -700)
        rs.operation = "MULTIPLY"
        rs.inputs[1].default_value = 0.30 * rim_strength
        nt.links.new(ramp.outputs["Color"], rs.inputs[0])
        nt.links.new(rs.outputs[0], rim.inputs["Strength"])
        add = _n(nt, "ShaderNodeAddShader", 1300, 100)
        nt.links.new(bsdf.outputs["BSDF"], add.inputs[0])
        nt.links.new(rim.outputs["Emission"], add.inputs[1])
        nt.links.new(add.outputs[0], out.inputs["Surface"])
    else:  # toon
        diff = _n(nt, "ShaderNodeBsdfDiffuse", 200, 300)
        diff.inputs["Color"].default_value = (1, 1, 1, 1)
        s2r = _n(nt, "ShaderNodeShaderToRGB", 450, 300)
        nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
        bw = _n(nt, "ShaderNodeRGBToBW", 650, 300)
        nt.links.new(s2r.outputs["Color"], bw.inputs["Color"])
        ramp = _n(nt, "ShaderNodeValToRGB", 850, 300, "toon_ramp")
        cr = ramp.color_ramp
        cr.interpolation = "LINEAR"
        # 3 soft bands: shadow / mid / lit
        cr.elements[0].position = 0.08
        cr.elements[0].color = (0.66, 0.62, 0.84, 1)
        cr.elements[1].position = 0.14
        cr.elements[1].color = (0.90, 0.88, 0.97, 1)
        e3 = cr.elements.new(0.20)
        e3.color = (0.90, 0.88, 0.97, 1)
        e4 = cr.elements.new(0.27)
        e4.color = (1.0, 1.0, 1.0, 1)
        nt.links.new(bw.outputs["Val"], ramp.inputs["Fac"])
        shade = _n(nt, "ShaderNodeMix", 1100, 300)
        shade.data_type = "RGBA"
        shade.blend_type = "MULTIPLY"
        shade.inputs[0].default_value = 1.0
        fac, a, b, res = _mix_sockets(shade)
        nt.links.new(base_col, a)
        nt.links.new(ramp.outputs["Color"], b)
        # lift of dark fur in the lit band: a lavender sheen, scaled by (1 - fur luminance)
        lum = _n(nt, "ShaderNodeRGBToBW", 800, 600)
        nt.links.new(base_col, lum.inputs["Color"])
        inv = _n(nt, "ShaderNodeMath", 1000, 600)
        inv.operation = "SUBTRACT"
        inv.inputs[0].default_value = 1.0
        nt.links.new(lum.outputs["Val"], inv.inputs[1])
        inv.use_clamp = True
        litband = _n(nt, "ShaderNodeMath", 1000, 450)
        litband.operation = "SUBTRACT"
        litband.inputs[1].default_value = 0.30
        nt.links.new(bw.outputs["Val"], litband.inputs[0])
        litband.use_clamp = True
        lb2 = _n(nt, "ShaderNodeMath", 1200, 450)
        lb2.operation = "MULTIPLY"
        lb2.inputs[1].default_value = 4.0
        lb2.use_clamp = True
        nt.links.new(litband.outputs[0], lb2.inputs[0])
        lb3 = _n(nt, "ShaderNodeMath", 1350, 450)
        lb3.operation = "MULTIPLY"
        nt.links.new(lb2.outputs[0], lb3.inputs[0])
        nt.links.new(inv.outputs[0], lb3.inputs[1])
        sheen = _n(nt, "ShaderNodeMix", 1500, 300)
        sheen.data_type = "RGBA"
        sheen.blend_type = "ADD"
        fac2, a2, b2, res2 = _mix_sockets(sheen)
        nt.links.new(lb3.outputs[0], fac2)
        nt.links.new(res, a2)
        b2.default_value = (0.050, 0.046, 0.095, 1.0)
        # rim
        lw = _n(nt, "ShaderNodeLayerWeight", 1100, -300)
        lw.inputs["Blend"].default_value = 0.5
        rr = _n(nt, "ShaderNodeValToRGB", 1300, -300)
        rr.color_ramp.interpolation = "LINEAR"
        rr.color_ramp.elements[0].position = 0.78
        rr.color_ramp.elements[1].position = 0.88
        nt.links.new(lw.outputs["Fresnel"], rr.inputs["Fac"])
        rim = _n(nt, "ShaderNodeMix", 1650, 100)
        rim.data_type = "RGBA"
        rim.blend_type = "ADD"
        facr, ar, br, resr = _mix_sockets(rim)
        nt.links.new(rr.outputs["Color"], facr)
        nt.links.new(res2, ar)
        br.default_value = (RIM[0] * 0.30 * rim_strength, RIM[1] * 0.30 * rim_strength, RIM[2] * 0.30 * rim_strength, 1)
        final = resr
        # eyes stay unshaded: mix original base colour back in
        if eye_mask_out is not None:
            em2 = _n(nt, "ShaderNodeMix", 1850, 100)
            em2.data_type = "RGBA"
            f3, a3, b3, r3 = _mix_sockets(em2)
            nt.links.new(eye_mask_out, f3)
            nt.links.new(final, a3)
            nt.links.new(base_col, b3)
            final = r3
        emi = _n(nt, "ShaderNodeEmission", 2050, 100)
        nt.links.new(final, emi.inputs["Color"])
        nt.links.new(emi.outputs["Emission"], out.inputs["Surface"])
        out.location = (2300, 100)
    return mat


def outline_material():
    name = "CatOutline"
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*OUTLINE, 1.0)
    nt.links.new(e.outputs["Emission"], out.inputs["Surface"])
    mat.use_backface_culling = True
    return mat


def set_outline(obj, on, thickness=OUTLINE_THICKNESS):
    """Inverted-hull outline: second material slot + Solidify (after the Armature modifier)."""
    om = outline_material()
    if on:
        if om.name not in [m.name for m in obj.data.materials if m]:
            obj.data.materials.append(om)
        idx = [m.name if m else "" for m in obj.data.materials].index(om.name)
        mod = obj.modifiers.get("Outline") or obj.modifiers.new("Outline", "SOLIDIFY")
        mod.thickness = thickness
        mod.offset = 1.0
        mod.use_flip_normals = True
        mod.use_quality_normals = True
        mod.material_offset = idx
        mod.use_rim = False
        mod.show_viewport = True
        mod.show_render = True
    else:
        mod = obj.modifiers.get("Outline")
        if mod:
            obj.modifiers.remove(mod)
        for i, m in reversed(list(enumerate(obj.data.materials))):
            if m and m.name == om.name:
                obj.data.materials.pop(index=i)


def assign_look(look, cat=None, tail=None, cat_mats=None):
    """Swap the cat/tail materials to the given look and toggle the outline modifiers."""
    cat = cat or cat_obj()
    tail = tail or tail_obj()
    extra = [(bpy.data.objects.get(n), "arm") for n in ("ArmL", "ArmR")]
    for obj, key in [(cat, "cat"), (tail, "tail")] + extra:
        if obj is None:
            continue
        mat = bpy.data.materials.get("Cat_%s_%s" % (key, look))
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        set_outline(obj, look == "toon")
    for obj in [cat, tail] + [e[0] for e in extra]:
        if obj is not None:
            ensure_modifier_order(obj)
    bpy.context.scene["cat_look"] = look


def ensure_modifier_order(obj):
    """Armature must evaluate before the outline Solidify."""
    mods = obj.modifiers
    i = mods.find("Rig")
    if i > 0:
        mods.move(i, 0)


def expr_nodes(mat):
    return {n.name[5:]: n for n in mat.node_tree.nodes if n.name.startswith("expr_")}


def set_expression(eyes="open", mouth="smile"):
    """Set the expression selector values on every cat material (static, no keyframes)."""
    vals = {"eye_half": 0, "eye_closed": 0, "eye_happy": 0, "eye_sad": 0, "mouth_open": 0}
    if eyes != "open":
        vals["eye_" + eyes] = 1
    if mouth == "open":
        vals["mouth_open"] = 1
    for mat in bpy.data.materials:
        if mat.node_tree is None:
            continue
        for k, n in expr_nodes(mat).items():
            n.outputs[0].default_value = vals.get(k, 0)

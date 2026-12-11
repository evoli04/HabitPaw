"""Stage 01: import the Rodin GLB, clean it and normalise it.

 - merge by distance (loop UVs are per-loop in Blender, so UV seams survive)
 - clear imported custom split normals, recompute outward normals, smooth shading
 - normalise: height = 1, feet on z=0, torso/head centred on x=y=0, faces -Y
 - extract the 3 textures to build/tex/
 - add a second UV map `FaceFront` (planar front projection of the face, used
   later by the expression decals)
 - drop everything that is not needed (empty materials slots, extra data-blocks)

    blender -b --factory-startup --python art/cat3d/scripts/01_import_normalize.py
"""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *

# decal space of the face (x -0.5..0.5, z 0.35..1.35 -> uv 0..1)
FACE_UV_X0, FACE_UV_Z0, FACE_UV_SIZE = -0.5, 0.35, 1.0


# --- face geometry constants (measured on the normalised mesh, see README) -----------------
EYE_CENTERS = ((-0.1611, 0.6464), (0.1611, 0.6488))   # (x, z) of the two eyes
EYE_RADIUS = 0.084
OLD_TAIL_DIST = 0.02          # distance from the mirrored body that marks the old stub tail


def mirrored_bvh(bm):
    from mathutils.bvhtree import BVHTree
    bm2 = bm.copy()
    for v in bm2.verts:
        v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm2, faces=bm2.faces[:])
    bvh = BVHTree.FromBMesh(bm2)
    return bvh, bm2


def black_swatch_uv(me, albedo_path):
    """UV of a smooth near-black fur texel on the haunch (used for the patch that replaces the old tail)."""
    import numpy as np
    from PIL import Image
    img = np.array(Image.open(albedo_path).convert("RGB")).astype(float) / 255.0
    H, W, _ = img.shape
    lum = img.mean(axis=2)
    best, best_uv = 9, (0.5, 0.5)
    uv = me.uv_layers[0].data
    for poly in me.polygons:
        c = poly.center
        if not (c.x > 0.2 and 0.05 < c.z < 0.3 and c.y > 0.0):
            continue
        for li in poly.loop_indices:
            u, v = uv[li].uv
            x, y = int(u * (W - 1)), int((1 - v) * (H - 1))
            if 6 <= x < W - 6 and 6 <= y < H - 6:
                patch = lum[y - 5:y + 6, x - 5:x + 6]
                score = patch.mean() + 3 * patch.std()
                if score < best:
                    best, best_uv = score, (u, v)
    print("black swatch uv", best_uv, "score", round(best, 4))
    return best_uv


def remove_old_tail(bm, me, albedo_path):
    """Delete the short flat tail fused to the +X haunch and close the hole with a smooth patch that follows
    the mirrored (-X) haunch. No hole is left: boundary loops are filled, subdivided and projected."""
    bvh, bm2 = mirrored_bvh(bm)
    dist = {}
    for v in bm.verts:
        if v.co.x > 0.12 and v.co.z < 0.3:
            dist[v.index] = bvh.find_nearest(v.co)[3]
    tail = {v for v in bm.verts if dist.get(v.index, 0) > OLD_TAIL_DIST and v.co.x > 0.22 and v.co.z < 0.25}
    # grow by one ring so no fringe of the stub survives
    for _ in range(3):
        ring = set()
        for v in tail:
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in tail and dist.get(w.index, 0) > 0.002:
                    ring.add(w)
        tail |= ring
    print("old tail vertices removed:", len(tail))
    uvl = [bm.loops.layers.uv[name] for name in bm.loops.layers.uv.keys()]
    swatch = black_swatch_uv(me, albedo_path)
    bmesh.ops.delete(bm, geom=list(tail), context="VERTS")
    # boundary edges -> fill
    bm.edges.ensure_lookup_table()
    boundary = [e for e in bm.edges if e.is_boundary]
    print("boundary edges after delete:", len(boundary))
    res = bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
    newfaces = list(res["faces"])
    # densify the patch, then project it on the mirrored haunch
    for _ in range(2):
        geom = set(newfaces)
        edges = set()
        for f in newfaces:
            edges.update(f.edges)
        r = bmesh.ops.subdivide_edges(bm, edges=[e for e in edges if not e.is_boundary or True], cuts=1, use_grid_fill=True)
        newfaces = [g for g in r["geom"] if isinstance(g, bmesh.types.BMFace)] + [f for f in newfaces if f.is_valid]
        newfaces = list({f for f in newfaces if f.is_valid})
    patch_verts = set()
    for f in newfaces:
        patch_verts.update(f.verts)
    inner = [v for v in patch_verts if not v.is_boundary]
    # relax the patch with its rim pinned (a minimal-surface-like fill); the mirrored haunch is only used as a
    # soft guide so that the patch bulges like the other side instead of staying a flat disc
    guide = {v.index: bvh.find_nearest(v.co)[0] for v in inner}
    for it in range(60):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        if it % 10 == 9:
            for v in inner:
                v.co = v.co.lerp(bvh.find_nearest(v.co)[0], 0.35)
    # uv for the patch: flat fur black on the main map, off-face on the FaceFront map
    for f in newfaces:
        for loop in f.loops:
            for name in bm.loops.layers.uv.keys():
                layer = bm.loops.layers.uv[name]
                loop[layer].uv = swatch if name != "FaceFront" else (-5.0, -5.0)
    bm2.free()
    return len(tail)


def flatten_eye_sockets(bm):
    """The generator modelled both eyes as dented discs; with painted eyelids that reads as a dent in the
    face. Re-fit the surface inside each eye with a paraboloid taken from the surrounding ring."""
    import numpy as np
    for (cx, cz) in EYE_CENTERS:
        ring, inner = [], []
        for v in bm.verts:
            if v.co.y > 0.02:
                continue
            d = math.hypot(v.co.x - cx, v.co.z - cz)
            if 0.095 <= d <= 0.14:
                ring.append(v)
            elif d < 0.10:
                inner.append((d, v))
        A = np.array([[1, v.co.x - cx, v.co.z - cz, (v.co.x - cx) ** 2 + (v.co.z - cz) ** 2] for v in ring])
        b = np.array([v.co.y for v in ring])
        coef, *_ = np.linalg.lstsq(A, b, rcond=None)
        moved = 0
        for d, v in inner:
            fit = coef[0] + coef[1] * (v.co.x - cx) + coef[2] * (v.co.z - cz) + coef[3] * d * d
            w = 1.0 - smoothstep(EYE_RADIUS * 0.80, 0.100, d)   # 1 inside, 0 at the rim of the blend zone
            if fit < v.co.y:       # only push outward (towards -Y), never into the head
                v.co.y = lerp(v.co.y, fit, w)
                moved += 1
        print("eye socket flattened at", (cx, cz), "verts moved:", moved)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    assert len(meshes) == 1, meshes
    o = meshes[0]
    # glTF import may parent the mesh to an empty/armature; flatten
    o.parent = None
    for e in [x for x in bpy.context.scene.objects if x.type != "MESH"]:
        bpy.data.objects.remove(e)
    o.name = "Cat"
    o.data.name = "CatMesh"
    o.matrix_world = Matrix.Identity(4)

    # ---- textures to disk -------------------------------------------------
    texdir = os.path.join(BUILD, "tex")
    os.makedirs(texdir, exist_ok=True)
    mat = o.data.materials[0]
    names = {"BASE": "albedo", "MR": "mr", "NORMAL": "normal"}
    found = {}
    for n in mat.node_tree.nodes:
        if n.type != "TEX_IMAGE" or n.image is None:
            continue
        lab = n.image.name.lower()
        key = "normal" if "normal" in lab else ("mr" if "metallic" in lab or "rough" in lab else "albedo")
        found[key] = n.image
    for key, img in found.items():
        p = os.path.join(texdir, key + "_orig.png")
        img.filepath_raw = p
        img.file_format = "PNG"
        img.save()
        print("tex", key, img.size[:], p)

    # ---- geometry cleanup -------------------------------------------------
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    me = o.data
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except RuntimeError:
        pass
    bm = bmesh.new()
    bm.from_mesh(me)
    v0, f0 = len(bm.verts), len(bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-9, edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    print("merge by distance: verts %d -> %d, faces %d -> %d" % (v0, len(bm.verts), f0, len(bm.faces)))
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    # remove stray attributes (everything except position / uv)
    for a in list(me.attributes):
        if a.name in ("position", ".edge_verts", ".corner_vert", ".corner_edge", ".select_vert",
                      ".select_edge", ".select_poly", "sharp_face", "sharp_edge"):
            continue
        if a.domain == "CORNER" and a.data_type == "FLOAT2":
            continue
        try:
            me.attributes.remove(a)
        except Exception:
            pass
    me.update()

    # ---- normalise ---------------------------------------------------------
    # yaw 0: the model already faces -Y with Z up (checked in task 42)
    mn, mx = world_bbox(o)
    s = 1.0 / (mx.z - mn.z)
    pts = [Vector(v.co) * s for v in me.vertices]
    zmin = min(p.z for p in pts)
    sel = [p for p in pts if zmin + 0.25 <= p.z <= zmin + 0.95]   # head + torso, ignores the tail
    cx = (min(p.x for p in sel) + max(p.x for p in sel)) / 2
    cy = (min(p.y for p in sel) + max(p.y for p in sel)) / 2
    for v in me.vertices:
        v.co = Vector(((v.co.x * s) - cx, (v.co.y * s) - cy, (v.co.z * s) - zmin))
    me.update()
    xs = [v.co for v in me.vertices]
    print("normalised bbox", [round(min(c[i] for c in xs), 4) for i in range(3)],
          [round(max(c[i] for c in xs), 4) for i in range(3)])

    # ---- geometry fixes ------------------------------------------------------
    # (UV layers need to exist for the patch assignment, so FaceFront is created first from a pass later)
    uvl = me.uv_layers.new(name="FaceFront")
    base = me.uv_layers[0]
    base.name = "UVMap"
    me.uv_layers.active = base
    bm = bmesh.new()
    bm.from_mesh(me)
    flatten_eye_sockets(bm)
    remove_old_tail(bm, me, os.path.join(texdir, "albedo_orig.png"))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    me.update()
    for p in me.polygons:
        p.use_smooth = True

    # ---- FaceFront UV (planar, from rest pose) -----------------------------
    uvl = me.uv_layers["FaceFront"]
    me.calc_loop_triangles()
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            co = me.vertices[vi].co
            nrm = me.vertices[vi].normal
            front = (co.z > 0.36 and nrm.y < -0.10 and co.y < 0.10)
            if front:
                uvl.data[li].uv = ((co.x - FACE_UV_X0) / FACE_UV_SIZE, (co.z - FACE_UV_Z0) / FACE_UV_SIZE)
            else:
                uvl.data[li].uv = (-5.0, -5.0)

    # ---- fresh material slot (02 fills it) ---------------------------------
    me.materials.clear()
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        bpy.data.images.remove(im)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    stats = dict(verts=len(me.vertices), tris=sum(len(p.vertices) - 2 for p in me.polygons),
                 uv_layers=[u.name for u in me.uv_layers])
    print("STATS", stats)
    save_stage(1)


main()

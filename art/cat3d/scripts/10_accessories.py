"""Stage 10: 3D accessories -> transparent layer sheets (per accessory x state), posters, manifest, store icons, check pages.

Models: acc_lib.py (bow, medal, party hat, gold necklace; bone-weighted to neck / chest / head of the same rig).
Layer render (design 4.1): same SpriteCam and poses as the cat sheets (loops_lib.pose_frame), the cat meshes are HOLDOUT
(the part of an accessory that is behind the cat is cut away; the accessory is lit like the cat and may receive the cat's
shadow, but it casts none onto the cat because the cat is not in the layer). Each accessory x state: 32 frames (default,
`--frames`) rendered at 1024, Lanczos to 512 (premultiplied + colour bleed), cropped to the union alpha bbox of ALL frames
(4 px aligned, the same crop for every page), packed into 4x4 pages of w x h cells (frame f: page f // 16, cell f % 16,
row-major: col = i % 4, row = i // 4), WebP (quality 78, alpha_quality 90, method 6). A state where the accessory never
shows (peek) gets `null`.

    blender -b --factory-startup --python art/cat3d/scripts/10_accessories.py -- [--only bow,medal] [--states all|happy,...]
                                                                                 [--frames 32] [--samples 24] [--quality 78]
                                                                                 [--no-layers] [--no-icons] [--no-contact]
Outputs (art/cat3d/build/accessories/ ONLY; nothing else in build/ is read for writing):
    <id>/<state>_p0.webp, _p1.webp, <id>/<state>_poster.webp   cropped layer pages (null in the manifest when never visible)
    <id>/icon.png, <id>/icon.webp                  256 px store icon, 3/4 view, transparent
    manifest.json, report.json
    contact.png, contact_dark.png, contact_strips.png   check pages (cat from build/anim/frames + decoded WebP layers)
    _work/stage10_accessories.blend
"""
import bpy, os, sys, json, time, shutil, statistics, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from loops_lib import SPECS, ORDER, FRAMES, PAGE, get_spec, pose_frame
from img_lib import *
import acc_lib
import numpy as np
from PIL import Image, ImageDraw
from mathutils import Vector

CELL = 512
COLS = 4
ROWS = 4
ACC = os.path.join(BUILD, "accessories")
WORK = os.path.join(ACC, "_work")
ALPHA_THR = 2          # union bbox: any pixel with alpha >= this counts
VISIBLE_MIN_PX = 40    # fewer pixels than this with alpha > 16 over all frames = never visible (null; 40 px at 16 frames, scaled with --frames)
ICON = 256
ICON_YAW = {"bow": -26.0, "medal": -16.0, "party_hat": -28.0, "gold_necklace": -16.0}   # camera yaw (deg) for the 3/4 store icons
PEEK_MIN_RATIO = 0.40   # a layer counts as visible only if it shows >= 40 % of the pixels it shows in `neutral` (a ratio: independent of the frame count)
PNAMES = {"bow": "Papyon", "medal": "Madalya", "party_hat": "Parti sapkasi", "gold_necklace": "Altin kolye"}


def alpha_arr(im):
    return np.asarray(im.convert("RGBA"))[..., 3]


def union_bbox(frames):
    x0 = y0 = 10 ** 9
    x1 = y1 = -1
    for im in frames:
        a = alpha_arr(im) >= ALPHA_THR
        ys, xs = np.where(a)
        if len(ys):
            x0, x1 = min(x0, int(xs.min())), max(x1, int(xs.max()))
            y0, y1 = min(y0, int(ys.min())), max(y1, int(ys.max()))
    if x1 < 0:
        return None
    # 1 px margin, then align the box to 4 px (floor the origin, ceil the size)
    x0, y0, x1, y1 = max(0, x0 - 1), max(0, y0 - 1), min(CELL - 1, x1 + 1), min(CELL - 1, y1 + 1)
    x0, y0 = (x0 // 4) * 4, (y0 // 4) * 4
    w = ((x1 - x0 + 1) + 3) // 4 * 4
    h = ((y1 - y0 + 1) + 3) // 4 * 4
    w, h = min(w, CELL - x0), min(h, CELL - y0)
    return x0, y0, w, h


def visible_pixels(frames):
    return int(sum(int((alpha_arr(im) > 16).sum()) for im in frames))


# ---------------------------------------------------------------------------------------------------------------------
# layers
# ---------------------------------------------------------------------------------------------------------------------
def render_layers(objs, acc_ids, states, samples, quality, pquality, nframes=FRAMES):
    acc_lib.set_holdout(True)
    manifest_acc = {}
    report = {}
    old_report = json.load(open(os.path.join(ACC, "report.json"))) if os.path.exists(os.path.join(ACC, "report.json")) else {}
    raw = os.path.join(WORK, "raw1024")
    for aid in acc_ids:
        acc_lib.show_only(objs, aid)
        os.makedirs(os.path.join(ACC, aid), exist_ok=True)
        manifest_acc[aid] = {}
        report[aid] = {}
        report_ref = old_report.get(aid, {})
        for st in states:
            spec = get_spec(st, nframes)
            n = spec["frames"]
            npages = (n + PAGE - 1) // PAGE
            shutil.rmtree(raw, ignore_errors=True)
            os.makedirs(raw)
            times, small = [], []
            for f in range(n):
                pose_frame(st, f, n)
                bpy.context.view_layer.update()
                p = os.path.join(raw, "f%02d.png" % f)
                times.append(render_to(p))
                small.append(downscale(Image.open(p), CELL))
            shutil.rmtree(raw, ignore_errors=True)
            vis = visible_pixels(small)
            ref_rep = report[aid].get("neutral")
            if ref_rep is None and (report_ref.get("neutral") or {}).get("frames") == n:     # only a report with the same frame count
                ref_rep = report_ref["neutral"]
            ref = (ref_rep or {}).get("visible_px") if st != "neutral" else None
            ratio = (vis / float(ref)) if ref else None
            pp = os.path.join(ACC, aid, st + "_poster.webp")
            old_pages = [os.path.join(ACC, aid, st + ".webp")] + [os.path.join(ACC, aid, "%s_p%d.webp" % (st, k)) for k in range(8)]
            for q in old_pages:                                                   # old layout / stale pages
                if os.path.exists(q):
                    os.remove(q)
            if vis < max(1, int(round(VISIBLE_MIN_PX * n / float(PAGE)))) or (st == "peek" and ratio is not None and ratio < PEEK_MIN_RATIO):
                manifest_acc[aid][st] = None
                if os.path.exists(pp):
                    os.remove(pp)
                report[aid][st] = {"frames": n, "visible_px": vis, "visible_vs_neutral": None if ratio is None else round(ratio, 3), "null": True,
                                   "render_s": round(sum(times), 2)}
                print("LAYER %-14s %-8s null (visible px %d)" % (aid, st, vis))
                continue
            x, y, w, h = union_bbox(small)
            crops = [im.crop((x, y, x + w, y + h)) for im in small]
            pages, page_bytes, psnrs = [], [], []
            for pg in range(npages):
                sheet = Image.new("RGBA", (COLS * w, ROWS * h), (0, 0, 0, 0))
                for k, c in enumerate(crops[pg * PAGE:(pg + 1) * PAGE]):
                    sheet.alpha_composite(c, ((k % COLS) * w, (k // COLS) * h))
                rel = "%s/%s_p%d.webp" % (aid, st, pg)
                sp = os.path.join(ACC, rel)
                sheet.save(sp, "WEBP", quality=quality, alpha_quality=90, method=6)
                pages.append(rel)
                page_bytes.append(os.path.getsize(sp))
                back = Image.open(sp).convert("RGBA")
                a0 = np.asarray(sheet).astype(np.float32)
                b0 = np.asarray(back).astype(np.float32)
                mk = a0[..., 3] > 128
                mse = float(((a0[..., :3][mk] - b0[..., :3][mk]) ** 2).mean()) if mk.any() else 0.0
                psnrs.append(10 * np.log10(255.0 ** 2 / max(mse, 1e-9)))
            pf = spec["posterFrame"]
            crops[pf].save(pp, "WEBP", quality=pquality, alpha_quality=90, method=6)
            size, psize = sum(page_bytes), os.path.getsize(pp)
            psnr = min(psnrs)
            # measurements: framing against the 512 frame (does the accessory touch an edge of the frame?)
            boxes = []
            for im in small:
                a = alpha_arr(im) >= ALPHA_THR
                ys, xs = np.where(a)
                boxes.append((int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(ys) else None)
            bx = [b for b in boxes if b]
            edge = {"top_px_min": min(b[1] for b in bx), "left_px_min": min(b[0] for b in bx),
                    "right_px_max": max(b[2] for b in bx), "bottom_px_max": max(b[3] for b in bx)}
            manifest_acc[aid][st] = {
                "pages": pages, "poster": "%s/%s_poster.webp" % (aid, st),
                "frames": n, "cols": COLS, "rows": ROWS, "framesPerPage": PAGE,
                "cell": [w, h], "cellW": w, "cellH": h,
                "bbox": {"x": x, "y": y, "w": w, "h": h}, "space": CELL,
                "posterFrame": pf, "bytes": size, "pageBytes": page_bytes, "posterBytes": psize,
                "pageSize": [COLS * w, ROWS * h],
            }
            report[aid][st] = {"frames": n, "visible_px": vis, "visible_vs_neutral": None if ratio is None else round(ratio, 3), "render_s": round(sum(times), 2), "psnr_db": round(float(psnr), 1),
                               "frame_edges": edge, "touches_frame_edge": bool(edge["top_px_min"] <= 0 or edge["left_px_min"] <= 0
                                                                              or edge["right_px_max"] >= CELL - 1 or edge["bottom_px_max"] >= CELL - 1)}
            print("LAYER %-14s %-8s bbox %3d,%3d %3dx%3d  %d pages %6d B  poster %5d B  psnr %.1f  top %d px"
                  % (aid, st, x, y, w, h, npages, size, psize, psnr, edge["top_px_min"]))
    return manifest_acc, report


# ---------------------------------------------------------------------------------------------------------------------
# store icons (3/4 view, cat hidden)
# ---------------------------------------------------------------------------------------------------------------------
def acc_center_radius(obj):
    # rest-pose vertex data (bound_box of a deformed object would follow whatever pose was applied last)
    co = [v.co for v in obj.data.vertices]
    mn = Vector((min(v[i] for v in co) for i in range(3)))
    mx = Vector((max(v[i] for v in co) for i in range(3)))
    c = (mn + mx) * 0.5
    return c, (mx - mn).length * 0.5


def render_icons(objs, acc_ids, quality=90):
    sc = bpy.context.scene
    old_cam = sc.camera
    acc_lib.set_holdout(False)
    acc_lib.set_cat_render(False)
    for o in (bpy.data.objects.get("ArmL"), bpy.data.objects.get("ArmR")):
        if o:
            o.hide_render = True
    reset_pose()
    set_raised_arms(False)
    bpy.context.view_layer.update()
    cd = bpy.data.cameras.new("IconCam")
    cd.lens, cd.sensor_width = 60.0, 36.0
    cam = bpy.data.objects.new("IconCam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    setup_render(1024, 32)
    out = {}
    for aid in acc_ids:
        acc_lib.show_only(objs, aid)
        c, r = acc_center_radius(objs[aid])
        # camera: from the front, 28 deg to the cat's right, 16 deg above the accessory
        yaw, pitch = math.radians(ICON_YAW.get(aid, -24.0)), math.radians(14.0)
        d = r / math.tan(math.atan(18.0 / 60.0)) * 1.25
        direction = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
        cam.location = c + direction * d
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()
        p = os.path.join(WORK, "icon_%s.png" % aid)
        render_to(p)
        im = Image.open(p).convert("RGBA")
        a = np.asarray(im)[..., 3] > 8
        ys, xs = np.where(a)
        if not len(ys):
            raise SystemExit("icon render of %s is empty (camera %s -> %s, d=%.3f, r=%.3f)" % (aid, tuple(cam.location), tuple(c), d, r))
        box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        crop = im.crop(box)
        side = int(max(crop.size) / 0.84)           # 8 % margin all around
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.alpha_composite(crop, ((side - crop.size[0]) // 2, (side - crop.size[1]) // 2))
        icon = downscale(sq, ICON)
        os.makedirs(os.path.join(ACC, aid), exist_ok=True)
        pp, wp = os.path.join(ACC, aid, "icon.png"), os.path.join(ACC, aid, "icon.webp")
        icon.save(pp, optimize=True)
        icon.save(wp, "WEBP", quality=quality, alpha_quality=95, method=6)
        out[aid] = {"png": "%s/icon.png" % aid, "webp": "%s/icon.webp" % aid, "size": ICON,
                    "pngBytes": os.path.getsize(pp), "webpBytes": os.path.getsize(wp)}
        print("ICON %-14s png %d B  webp %d B" % (aid, out[aid]["pngBytes"], out[aid]["webpBytes"]))
    sc.camera = old_cam
    bpy.data.objects.remove(cam)
    for aid in acc_ids:
        q = os.path.join(WORK, "icon_%s.png" % aid)
        if os.path.exists(q):
            os.remove(q)
    return out


# ---------------------------------------------------------------------------------------------------------------------
# check pages
# ---------------------------------------------------------------------------------------------------------------------
def load_layer(manifest_acc, aid, st):
    """Decode the WebP layer pages back into full-size (512) frames, or None."""
    m = manifest_acc.get(aid, {}).get(st)
    if not m:
        return None
    pages = [Image.open(os.path.join(ACC, rel)).convert("RGBA") for rel in m["pages"]]
    w, h = m["cell"]
    x, y = m["bbox"]["x"], m["bbox"]["y"]
    per = m.get("framesPerPage", PAGE)
    frames = []
    for i in range(m["frames"]):
        pg, k = divmod(i, per)
        cell = pages[pg].crop(((k % COLS) * w, (k // COLS) * h, (k % COLS) * w + w, (k // COLS) * h + h))
        full = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        full.alpha_composite(cell, (x, y))
        frames.append(full)
    return frames


def cat_frame(st, i):
    return Image.open(os.path.join(BUILD, "anim", "frames", st, "f%02d.png" % i)).convert("RGBA")


def composite(st, i, layer):
    im = cat_frame(st, i)
    if layer is not None:
        im.alpha_composite(layer[i])
    return im


def roi_for(manifest_acc, aid, st, i, pad=1.0, minsize=190):
    """Zoom box (x0, y0, x1, y1) in 512 space around the accessory of that state and frame (union over states if None)."""
    m = manifest_acc[aid].get(st)
    layer = load_layer(manifest_acc, aid, st)
    if layer is None:
        return (0, 0, CELL, CELL)
    a = alpha_arr(layer[i]) >= ALPHA_THR
    ys, xs = np.where(a)
    if not len(ys):
        return (0, 0, CELL, CELL)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    half = max(minsize / 2.0, max(x1 - x0, y1 - y0) / 2.0 * (1 + pad * 0.6))
    cx = min(max(cx, half), CELL - half)
    cy = min(max(cy, half), CELL - half)
    return (int(cx - half), int(cy - half), int(cx + half), int(cy + half))


def contact_pages(manifest_acc, acc_ids, states, nframes=FRAMES):
    cell = 340
    lab = 130
    ch, hp = get_spec("cheer", nframes)["posterFrame"], 4 * nframes // 16
    extras = [("cheer", ch, "cheer peak (f%d) zoom" % ch), ("happy", hp, "happy f%d zoom" % hp)]
    ncol = len(states) + len(extras)
    for dark in (False, True):
        bg = "#0F1120" if dark else "#F7F6FC"
        fg = (230, 230, 250, 255) if dark else (60, 60, 90, 255)
        sub = (150, 150, 190, 255) if dark else (110, 110, 140, 255)
        page = Image.new("RGBA", (lab + ncol * cell + 8, 28 + len(acc_ids) * (cell + 8) + 8), bg)
        d = ImageDraw.Draw(page)
        f_big, f_small = font(22), font(14)
        for c, st in enumerate(states):
            d.text((lab + c * cell + 8, 6), st, fill=fg, font=f_big)
        for c, (st, i, t) in enumerate(extras):
            d.text((lab + (len(states) + c) * cell + 8, 6), t, fill=fg, font=f_big)
        for r, aid in enumerate(acc_ids):
            y = 28 + r * (cell + 8)
            d.text((8, y + 8), aid, fill=fg, font=f_big)
            d.text((8, y + 34), PNAMES[aid], fill=sub, font=f_small)
            for c, st in enumerate(states):
                layer = load_layer(manifest_acc, aid, st)
                pf = get_spec(st, nframes)["posterFrame"]
                im = composite(st, pf, layer)
                if layer is None:
                    d2 = ImageDraw.Draw(im)
                tile = im.resize((cell, cell), Image.LANCZOS)
                page.alpha_composite(tile, (lab + c * cell, y))
                if layer is None:
                    d.text((lab + c * cell + 8, y + cell - 22), "null layer", fill=sub, font=f_small)
            for c, (st, i, t) in enumerate(extras):
                layer = load_layer(manifest_acc, aid, st)
                box = roi_for(manifest_acc, aid, st, i)
                im = composite(st, i, layer).crop(box)
                tile = im.resize((cell, cell), Image.LANCZOS)
                page.alpha_composite(tile, (lab + (len(states) + c) * cell, y))
        page.convert("RGB").save(os.path.join(ACC, "contact_dark.png" if dark else "contact.png"))
    # strips: zoomed crops of all frames (happy, cheer, excited) to see jitter / edge shift frame by frame
    tile = 110
    rows = [(aid, st) for aid in acc_ids for st in ("happy", "cheer", "excited")]
    page = Image.new("RGBA", (lab + nframes * tile + 8, 24 + len(rows) * (tile + 4) + 4), "#F7F6FC")
    d = ImageDraw.Draw(page)
    f_small = font(13)
    for r, (aid, st) in enumerate(rows):
        y = 24 + r * (tile + 4)
        d.text((6, y + 6), "%s" % aid, fill=(60, 60, 90, 255), font=font(16))
        d.text((6, y + 28), st, fill=(110, 110, 140, 255), font=f_small)
        layer = load_layer(manifest_acc, aid, st)
        if layer is None:
            continue
        # one fixed zoom box per row: union of the accessory over all frames (so motion is visible, not hidden by a moving box)
        ys_all, xs_all = [], []
        for im in layer:
            a = alpha_arr(im) >= ALPHA_THR
            yy, xx = np.where(a)
            if len(yy):
                xs_all += [xx.min(), xx.max()]
                ys_all += [yy.min(), yy.max()]
        x0, x1, y0, y1 = min(xs_all), max(xs_all), min(ys_all), max(ys_all)
        half = max(100.0, max(x1 - x0, y1 - y0) / 2.0 * 1.35)
        cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
        cx, cy = min(max(cx, half), CELL - half), min(max(cy, half), CELL - half)
        box = (int(cx - half), int(cy - half), int(cx + half), int(cy + half))
        for i in range(nframes):
            im = composite(st, i, layer).crop(box).resize((tile, tile), Image.LANCZOS)
            page.alpha_composite(im, (lab + i * tile, y))
            d.text((lab + i * tile + 3, y + 1), str(i), fill=(110, 110, 140, 255), font=f_small)
    page.convert("RGB").save(os.path.join(ACC, "contact_strips.png"))


# ---------------------------------------------------------------------------------------------------------------------
def main():
    args = script_args()
    samples = opt(args, "--samples", 24, int)
    quality = opt(args, "--quality", 78, int)
    pquality = opt(args, "--poster-quality", 80, int)
    only = opt(args, "--only", "all")
    sel = opt(args, "--states", "all")
    nframes = opt(args, "--frames", FRAMES, int)
    acc_ids = list(acc_lib.ACC_IDS) if only == "all" else [s.strip() for s in only.split(",") if s.strip()]
    states = list(ORDER) if sel == "all" else [s.strip() for s in sel.split(",") if s.strip()]
    for a in acc_ids:
        if a not in acc_lib.ACC_IDS:
            raise SystemExit("unknown accessory %s" % a)
    os.makedirs(WORK, exist_ok=True)
    load_stage(5)
    sc = bpy.context.scene
    setup_render(1024, samples)
    objs = acc_lib.build_all()
    t0 = time.time()
    man_path, rep_path = os.path.join(ACC, "manifest.json"), os.path.join(ACC, "report.json")
    old = json.load(open(man_path)) if os.path.exists(man_path) else {}
    manifest_acc = old.get("accessories", {})
    icons = old.get("icons", {})
    report = json.load(open(rep_path)) if os.path.exists(rep_path) else {}
    if not flag(args, "--no-layers"):
        m, r = render_layers(objs, acc_ids, states, samples, quality, pquality, nframes)
        for aid in acc_ids:
            manifest_acc.setdefault(aid, {}).update(m[aid])
            report.setdefault(aid, {}).update(r[aid])
    if not flag(args, "--no-icons"):
        icons.update(render_icons(objs, acc_ids))
    # keep the ordering stable
    manifest_acc = {a: {s: manifest_acc[a].get(s) for s in ORDER if s in manifest_acc[a]} for a in acc_lib.ACC_IDS if a in manifest_acc}
    total = sum(v["bytes"] for a in manifest_acc.values() for v in a.values() if v)
    ptotal = sum(v["posterBytes"] for a in manifest_acc.values() for v in a.values() if v)
    itotal = sum(v["webpBytes"] for v in icons.values())
    ordered_icons = {a: icons[a] for a in acc_lib.ACC_IDS if a in icons}
    man = {"version": 2, "space": CELL, "cols": COLS, "rows": ROWS, "framesPerPage": PAGE, "frames": nframes, "order": list(ORDER), "accessories": manifest_acc, "icons": ordered_icons,
           "totals": {"sheetBytes": total, "posterBytes": ptotal, "iconWebpBytes": itotal,
                      "layers": sum(1 for a in manifest_acc.values() for v in a.values() if v),
                      "nullLayers": sum(1 for a in manifest_acc.values() for v in a.values() if v is None)}}
    json.dump(man, open(man_path, "w"), indent=1)
    report["_total"] = {"run_s": round(time.time() - t0, 1), "samples": samples, "quality": quality,
                        "look": sc.get("cat_look", "pbr")}
    json.dump(report, open(rep_path, "w"), indent=1)
    if not flag(args, "--no-contact") and os.path.isdir(os.path.join(BUILD, "anim", "frames")):
        have = [a for a in acc_lib.ACC_IDS if a in manifest_acc]
        contact_pages(manifest_acc, have, list(ORDER), nframes)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "stage10_accessories.blend"), compress=True)
    print(json.dumps(man["totals"], indent=1))


main()

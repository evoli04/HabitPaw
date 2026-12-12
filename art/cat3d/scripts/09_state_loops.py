"""Stage 09: every state's animation -> WebP sprite sheet PAGES, WebP posters, manifest.json and the check pages.

Generalises 07_neutral_loop.py. For each state (loops_lib) and each frame: pose the rig (+ expression selectors,
raised arms), render 1024 with the shared sprite camera, Lanczos downscale to 512 in premultiplied space + colour bleed,
pack 4x4 pages of 512 px cells (2048x2048) and save every page as WebP (quality 78, alpha_quality 90, method 6);
poster = `posterFrame` at quality 80. 32 frames (default) = 2 pages: frame f is in page f // 16, cell f % 16, row-major
(col = i % 4, row = i // 4). fps = 20 for the 10 fps states and 24 for the 12 fps states (same loop duration as the old 16
frames). `neutral` uses the idle of poses_lib (stage 7 uses the same function at 16 frames).

    blender -b --factory-startup --python art/cat3d/scripts/09_state_loops.py -- [--states all|neutral,happy,...]
                                                                                   [--frames 32] [--samples 24] [--quality 78]
                                                                                   [--poster-quality 80] [--look pbr|toon]
Outputs (art/cat3d/build/):
    sheets/<state>_p0.webp, _p1.webp   2048x2048 pages (4x4 of 512)   (the old single sheets/<state>.webp are deleted)
    posters/<state>.webp      512, transparent
    manifest.json             per state: fps, frames, cols, rows, cell, loop, posterFrame, pages[], bytes (all pages), ...
    anim/frames/<state>/fNN.png   512 px frames (check images)
    anim/all_strips32.png, anim/all_strips32_dark.png   one row per state, every frame small (check pages)
    anim/loops_report.json    render times, sizes, loop-seam and framing measurements
"""
import bpy, os, sys, json, time, statistics, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from loops_lib import SPECS, ORDER, FRAMES, PAGE, get_spec, pose_frame
from img_lib import *
import numpy as np
from PIL import Image, ImageDraw

CELL = 512
COLS = 4
ROWS = 4                # a page is 4 x 4 cells = 2048 x 2048, 16 frames


def alpha_bbox(arr, thr=16):
    a = arr[..., 3] > thr
    ys, xs = np.where(a)
    if len(ys) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def build_strips(manifest, light_path, dark_path, cell=100, label_w=170):
    """Check pages: one row per state, every frame small (32 frames in one row), state name at the start of each row."""
    names = [s for s in ORDER if s in manifest]
    pad = 6
    nmax = max(manifest[s]["frames"] for s in names)
    for bg, fg, sub, path in (("#E4E4EA", (40, 40, 60, 255), (110, 110, 135, 255), light_path),
                              ("#0F1120", (235, 235, 250, 255), (150, 150, 185, 255), dark_path)):
        width = label_w + nmax * cell + 2 * pad
        height = len(names) * (cell + pad) + pad
        page = Image.new("RGBA", (width, height), bg)
        d = ImageDraw.Draw(page)
        big, small, tiny = font(24), font(13), font(11)
        for r, st in enumerate(names):
            y = pad + r * (cell + pad)
            m = manifest[st]
            d.text((pad + 4, y + 4), st, fill=fg, font=big)
            d.text((pad + 4, y + 36), "%d fps, %d frames" % (m["fps"], m["frames"]), fill=sub, font=small)
            d.text((pad + 4, y + 54), "loop" if m["loop"] else "one-shot", fill=sub, font=small)
            d.text((pad + 4, y + 72), "poster = f%02d" % m["posterFrame"], fill=sub, font=small)
            for i in range(m["frames"]):
                p = os.path.join(BUILD, "anim", "frames", st, "f%02d.png" % i)
                im = Image.open(p).convert("RGBA").resize((cell, cell), Image.LANCZOS)
                x = label_w + pad + i * cell
                page.alpha_composite(im, (x, y))
                d.text((x + 2, y + 1), str(i), fill=sub, font=tiny)
                if i == PAGE and m["frames"] > PAGE:
                    d.line((x, y, x, y + cell), fill=(108, 92, 231, 255), width=1)       # page break (p0 | p1)
                if i == m["posterFrame"] and m["posterFrame"] != 0:
                    d.rectangle((x, y, x + cell - 1, y + cell - 1), outline=(108, 92, 231, 255), width=2)
        page.convert("RGB").save(path)
    return (width, height)


def main():
    args = script_args()
    samples = opt(args, "--samples", 24, int)
    quality = opt(args, "--quality", 78, int)
    pquality = opt(args, "--poster-quality", 80, int)
    sel = opt(args, "--states", "all")
    nframes = opt(args, "--frames", FRAMES, int)
    if nframes < 2:
        raise SystemExit("--frames must be >= 2")
    npages = (nframes + PAGE - 1) // PAGE
    states = list(ORDER) if sel == "all" else [s.strip() for s in sel.split(",") if s.strip()]
    for s in states:
        if s not in SPECS:
            raise SystemExit("unknown state %s (have %s)" % (s, ", ".join(ORDER)))
    load_stage(5)
    sc = bpy.context.scene
    look = opt(args, "--look", None) or sc.get("cat_look", "pbr")
    if look != sc.get("cat_look"):
        assign_look(look)
    setup_render(1024, samples)
    for d in ("sheets", "posters", os.path.join("anim", "frames")):
        os.makedirs(os.path.join(BUILD, d), exist_ok=True)
    for old in ("all_strips.png", "all_strips_dark.png"):                    # 16-frame check pages of task 44
        if os.path.exists(os.path.join(BUILD, "anim", old)):
            os.remove(os.path.join(BUILD, "anim", old))
    man_path = os.path.join(BUILD, "manifest.json")
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    rep_path = os.path.join(BUILD, "anim", "loops_report.json")
    report = json.load(open(rep_path)) if os.path.exists(rep_path) else {}
    t_all = time.time()
    for st in states:
        spec = get_spec(st, nframes)
        n = spec["frames"]
        fdir = os.path.join(BUILD, "anim", "frames", st)
        raw = os.path.join(BUILD, "anim", "raw1024", st)
        for d in (fdir, raw):
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(d)
        times, small = [], []
        for f in range(n):
            pose_frame(st, f, n)
            bpy.context.view_layer.update()
            p = os.path.join(raw, "f%02d.png" % f)
            times.append(render_to(p))
            im = downscale(Image.open(p), CELL)
            im.save(os.path.join(fdir, "f%02d.png" % f))
            small.append(im)
        shutil.rmtree(raw, ignore_errors=True)
        # ---- pages: 16 frames each (4 x 4 cells), frame f -> page f // 16, cell f % 16, row-major
        stale = os.path.join(BUILD, "sheets", st + ".webp")
        if os.path.exists(stale):
            os.remove(stale)                                                      # old single-sheet layout
        pages, page_bytes, psnrs = [], [], []
        for pg in range(npages):
            sheet = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
            for k, im in enumerate(small[pg * PAGE:(pg + 1) * PAGE]):
                sheet.alpha_composite(im, ((k % COLS) * CELL, (k // COLS) * CELL))
            rel = "sheets/%s_p%d.webp" % (st, pg)
            webp = os.path.join(BUILD, rel)
            sheet.save(webp, "WEBP", quality=quality, alpha_quality=90, method=6)
            pages.append(rel)
            page_bytes.append(os.path.getsize(webp))
            back = Image.open(webp).convert("RGBA")
            a0 = np.asarray(sheet).astype(np.float32)
            b0 = np.asarray(back).astype(np.float32)
            m = a0[..., 3] > 128
            mse = float(((a0[..., :3][m] - b0[..., :3][m]) ** 2).mean())
            psnrs.append(10 * np.log10(255.0 ** 2 / max(mse, 1e-9)))
        size = sum(page_bytes)
        psnr = min(psnrs)
        # ---- poster
        pwebp = os.path.join(BUILD, "posters", st + ".webp")
        small[spec["posterFrame"]].save(pwebp, "WEBP", quality=pquality, alpha_quality=90, method=6)
        psize = os.path.getsize(pwebp)
        # ---- measurements: decode PSNR (above), loop seam, consecutive differences, framing
        arr = [np.asarray(im).astype(np.float32)[..., :4] for im in small]
        diff = lambda x, y: float(np.abs(x - y).mean())
        cons = [diff(arr[i], arr[i + 1]) for i in range(n - 1)]
        seam = diff(arr[n - 1], arr[0])
        boxes = [alpha_bbox(x) for x in arr]
        rep = {
            "fps": spec["fps"], "frames": n, "loop": spec["loop"],
            "render_s_total": round(sum(times), 2), "render_s_first": round(times[0], 3),
            "render_s_median": round(statistics.median(times), 3),
            "sheet_bytes": size, "page_bytes": page_bytes, "poster_bytes": psize, "webp_quality": quality,
            "webp_psnr_db": round(float(psnr), 1),
            "consecutive_mean_abs_diff": [round(c, 2) for c in cons],
            "consecutive_mean": round(statistics.mean(cons), 3), "consecutive_max": round(max(cons), 3),
            "consecutive_max_at": int(np.argmax(cons)),
            "seam_f_last_to_f0": round(seam, 3), "seam_vs_mean": round(seam / max(statistics.mean(cons), 1e-9), 2),
            "bbox_top_pct_min": round(100.0 * min(bx[1] for bx in boxes) / CELL, 2),
            "bbox_bottom_pct_max": round(100.0 * max(bx[3] for bx in boxes) / CELL, 2),
            "bbox_left_px_min": min(bx[0] for bx in boxes), "bbox_right_px_max": max(bx[2] for bx in boxes),
        }
        if st == "cheer":
            hp = os.path.join(BUILD, "anim", "frames", "happy", "f00.png")
            if os.path.exists(hp):
                rep["last_frame_to_happy_f0_diff"] = round(diff(arr[n - 1], np.asarray(Image.open(hp).convert("RGBA")).astype(np.float32)), 3)
        report[st] = rep
        manifest[st] = {
            "fps": spec["fps"], "frames": n, "cols": COLS, "rows": ROWS, "cell": CELL, "loop": spec["loop"],
            "posterFrame": spec["posterFrame"], "pages": pages, "bytes": size, "pageBytes": page_bytes,
            "poster": "posters/%s.webp" % st, "posterBytes": psize,
            "pageSize": [COLS * CELL, ROWS * CELL], "framesPerPage": PAGE, "durationMs": round(1000.0 * n / spec["fps"]),
        }
        print("STATE %-8s frames %d (%d fps, %d pages)  render %.2fs  sheets %d B  poster %d B  psnr %.1f  seam %.2f vs cons %.2f (max %.2f)"
              % (st, n, spec["fps"], npages, sum(times), size, psize, psnr, seam, statistics.mean(cons), max(cons)))
        json.dump(manifest, open(man_path, "w"), indent=1)
    ordered = {s: manifest[s] for s in ORDER if s in manifest}
    json.dump(ordered, open(man_path, "w"), indent=1)
    report["_total"] = {
        "look": look, "samples": samples, "frames": nframes, "pages": npages, "run_s": round(time.time() - t_all, 1),
        "sheet_bytes_total": sum(v["bytes"] for v in ordered.values()),
        "poster_bytes_total": sum(v["posterBytes"] for v in ordered.values()),
    }
    json.dump(report, open(rep_path, "w"), indent=1)
    if all(s in ordered for s in ORDER) or sel != "all":
        have = {s: v for s, v in ordered.items() if os.path.isdir(os.path.join(BUILD, "anim", "frames", s))}
        print("strips", build_strips(have, os.path.join(BUILD, "anim", "all_strips32.png"),
                                     os.path.join(BUILD, "anim", "all_strips32_dark.png")))
    print(json.dumps(report["_total"], indent=1))


main()

"""Stage 09: every state's animation -> WebP sprite sheets, WebP posters, manifest.json and the check pages.

Generalises 07_neutral_loop.py. For each state (loops_lib.SPECS) and each frame: pose the rig (+ expression selectors,
raised arms), render 1024 with the shared sprite camera, Lanczos downscale to 512 in premultiplied space + colour bleed,
pack a 4xN sheet and save it as WebP (design 5.7: quality 78, alpha_quality 90, method 6); poster = `posterFrame` at
quality 80. `neutral` uses the unchanged idle of stage 7, so its sheet is the same as build/anim/neutral.webp.

    blender -b --factory-startup --python art/cat3d/scripts/09_state_loops.py -- [--states all|neutral,happy,...]
                                                                                   [--samples 24] [--quality 78]
                                                                                   [--poster-quality 80] [--look pbr|toon]
Outputs (art/cat3d/build/):
    sheets/<state>.webp       2048x2048 (4x4 of 512) -- 2048x1536 if a state has 12 frames
    posters/<state>.webp      512, transparent
    manifest.json             per state: fps, frames, cols, rows, cell, loop, posterFrame, bytes (+ extras)
    anim/frames/<state>/fNN.png   512 px frames (check images)
    anim/all_strips.png, anim/all_strips_dark.png   one row per state, 16 frames each
    anim/loops_report.json    render times, sizes, loop-seam and framing measurements
"""
import bpy, os, sys, json, time, statistics, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cat_lib import *
from render_lib import *
from rig_lib import *
from materials_lib import *
from loops_lib import SPECS, ORDER, pose_frame
from img_lib import *
import numpy as np
from PIL import Image, ImageDraw

CELL = 512
COLS = 4


def alpha_bbox(arr, thr=16):
    a = arr[..., 3] > thr
    ys, xs = np.where(a)
    if len(ys) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def build_strips(manifest, light_path, dark_path, cell=176, label_w=190):
    """Check pages: one row per state, every frame, state name at the start of each row."""
    names = [s for s in ORDER if s in manifest]
    pad = 8
    for bg, fg, sub, path in (("#E4E4EA", (40, 40, 60, 255), (110, 110, 135, 255), light_path),
                              ("#0F1120", (235, 235, 250, 255), (150, 150, 185, 255), dark_path)):
        width = label_w + 16 * cell + 2 * pad
        height = len(names) * (cell + pad) + pad
        page = Image.new("RGBA", (width, height), bg)
        d = ImageDraw.Draw(page)
        big, small = font(26), font(13)
        for r, st in enumerate(names):
            y = pad + r * (cell + pad)
            m = manifest[st]
            d.text((pad + 4, y + 8), st, fill=fg, font=big)
            d.text((pad + 4, y + 44), "%d fps, %d frames" % (m["fps"], m["frames"]), fill=sub, font=small)
            d.text((pad + 4, y + 62), "loop" if m["loop"] else "one-shot", fill=sub, font=small)
            d.text((pad + 4, y + 80), "poster = f%02d" % m["posterFrame"], fill=sub, font=small)
            for i in range(m["frames"]):
                p = os.path.join(BUILD, "anim", "frames", st, "f%02d.png" % i)
                im = Image.open(p).convert("RGBA").resize((cell, cell), Image.LANCZOS)
                x = label_w + pad + i * cell
                page.alpha_composite(im, (x, y))
                d.text((x + 3, y + 1), str(i), fill=sub, font=small)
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
    man_path = os.path.join(BUILD, "manifest.json")
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    rep_path = os.path.join(BUILD, "anim", "loops_report.json")
    report = json.load(open(rep_path)) if os.path.exists(rep_path) else {}
    t_all = time.time()
    for st in states:
        spec = SPECS[st]
        n = spec["frames"]
        rows = (n + COLS - 1) // COLS
        fdir = os.path.join(BUILD, "anim", "frames", st)
        raw = os.path.join(BUILD, "anim", "raw1024", st)
        for d in (fdir, raw):
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(d)
        times, small = [], []
        for f in range(n):
            pose_frame(st, f)
            bpy.context.view_layer.update()
            p = os.path.join(raw, "f%02d.png" % f)
            times.append(render_to(p))
            im = downscale(Image.open(p), CELL)
            im.save(os.path.join(fdir, "f%02d.png" % f))
            small.append(im)
        shutil.rmtree(raw, ignore_errors=True)
        # ---- sheet
        sheet = Image.new("RGBA", (COLS * CELL, rows * CELL), (0, 0, 0, 0))
        for i, im in enumerate(small):
            sheet.alpha_composite(im, ((i % COLS) * CELL, (i // COLS) * CELL))
        webp = os.path.join(BUILD, "sheets", st + ".webp")
        sheet.save(webp, "WEBP", quality=quality, alpha_quality=90, method=6)
        size = os.path.getsize(webp)
        # ---- poster
        pwebp = os.path.join(BUILD, "posters", st + ".webp")
        small[spec["posterFrame"]].save(pwebp, "WEBP", quality=pquality, alpha_quality=90, method=6)
        psize = os.path.getsize(pwebp)
        # ---- measurements: decode PSNR, loop seam, consecutive differences, framing
        back = Image.open(webp).convert("RGBA")
        a = np.asarray(sheet).astype(np.float32)
        b = np.asarray(back).astype(np.float32)
        m = a[..., 3] > 128
        mse = float(((a[..., :3][m] - b[..., :3][m]) ** 2).mean())
        psnr = 10 * np.log10(255.0 ** 2 / max(mse, 1e-9))
        arr = [np.asarray(im).astype(np.float32)[..., :4] for im in small]
        diff = lambda x, y: float(np.abs(x - y).mean())
        cons = [diff(arr[i], arr[i + 1]) for i in range(n - 1)]
        seam = diff(arr[n - 1], arr[0])
        boxes = [alpha_bbox(x) for x in arr]
        rep = {
            "fps": spec["fps"], "frames": n, "loop": spec["loop"],
            "render_s_total": round(sum(times), 2), "render_s_first": round(times[0], 3),
            "render_s_median": round(statistics.median(times), 3),
            "sheet_bytes": size, "poster_bytes": psize, "webp_quality": quality,
            "webp_psnr_db": round(float(psnr), 1),
            "consecutive_mean_abs_diff": [round(c, 2) for c in cons],
            "consecutive_mean": round(statistics.mean(cons), 3), "consecutive_max": round(max(cons), 3),
            "seam_f_last_to_f0": round(seam, 3),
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
            "fps": spec["fps"], "frames": n, "cols": COLS, "rows": rows, "cell": CELL, "loop": spec["loop"],
            "posterFrame": spec["posterFrame"], "bytes": size,
            "sheet": "sheets/%s.webp" % st, "poster": "posters/%s.webp" % st, "posterBytes": psize,
            "sheetSize": [COLS * CELL, rows * CELL], "durationMs": round(1000.0 * n / spec["fps"]),
        }
        print("STATE %-8s frames %d  render %.2fs  sheet %d B  poster %d B  psnr %.1f  seam %.2f vs cons %.2f"
              % (st, n, sum(times), size, psize, psnr, seam, statistics.mean(cons)))
        json.dump(manifest, open(man_path, "w"), indent=1)
    ordered = {s: manifest[s] for s in ORDER if s in manifest}
    json.dump(ordered, open(man_path, "w"), indent=1)
    report["_total"] = {
        "look": look, "samples": samples, "run_s": round(time.time() - t_all, 1),
        "sheet_bytes_total": sum(v["bytes"] for v in ordered.values()),
        "poster_bytes_total": sum(v["posterBytes"] for v in ordered.values()),
    }
    json.dump(report, open(rep_path, "w"), indent=1)
    if all(s in ordered for s in ORDER) or sel != "all":
        have = {s: v for s, v in ordered.items() if os.path.isdir(os.path.join(BUILD, "anim", "frames", s))}
        print("strips", build_strips(have, os.path.join(BUILD, "anim", "all_strips.png"),
                                     os.path.join(BUILD, "anim", "all_strips_dark.png")))
    print(json.dumps(report["_total"], indent=1))


main()

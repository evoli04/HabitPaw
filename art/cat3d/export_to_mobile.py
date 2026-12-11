#!/usr/bin/env python3
"""Export the 3D cat build outputs to the mobile app.

    python3 art/cat3d/export_to_mobile.py            # copy + regenerate the manifest
    python3 art/cat3d/export_to_mobile.py --check    # only list which sheets and posters exist

Reads (never writes) art/cat3d/build/:
  manifest.json              per state: fps, frames, cols, rows, cell, loop, posterFrame (optional; see below)
  sheets/<state>.webp        animation sheet (falls back to anim/<state>.webp, e.g. anim/neutral.webp)
  posters/<state>.webp|.png  512 px transparent poster (PNG is converted to WebP; with neither, frame
                             `posterFrame` is cut out of the sheet)

Writes:
  mobile/assets/cat3d/sheets/*.webp, posters/*.webp, accessories/*.webp, glow.png
  mobile/src/assets/catManifest.js   static require() calls + per-state metadata (the only file the app imports)

Without build/manifest.json it works from what exists (anim/neutral.webp + posters/*.png), so it can be re-run once
task 44 has produced the other sheets. A state without a sheet is exported as poster only (`sheet: null`).

Accessory layers (not produced yet): manifest.json may carry
  "accessories": { "<id>": { "<state>": { "sheet": "accessories/<id>_<state>.webp" (relative to build/),
                                         "bbox": [x, y, w, h]   (position and size in the 512 px cat frame),
                                         "frames", "cols", "rows", "fps", "loop" } } }
The accessory sheet is a cols x rows grid of w x h cells (one cropped transparent frame each), driven by the same frame
clock as the cat sheet. Without that key `accessories` stays `{}` and the app draws no accessory.
Needs Python 3 with Pillow (WebP support).
"""
import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "art" / "cat3d" / "build"
ASSETS = ROOT / "mobile" / "assets" / "cat3d"
MANIFEST_JS = ROOT / "mobile" / "src" / "assets" / "catManifest.js"

STATES = ["neutral", "sad", "sleepy", "happy", "excited", "cheer", "peek"]
DEFAULTS = {"fps": 10, "frames": 16, "cols": 4, "rows": 4, "cell": 512, "loop": True, "posterFrame": 0}
STATE_DEFAULTS = {"excited": {"fps": 12}, "cheer": {"fps": 12, "loop": False}}
POSTER_QUALITY = 88
GLOW_SIZE = 256


def log(msg):
    print(msg, flush=True)


def load_build_manifest():
    path = BUILD / "manifest.json"
    if not path.exists():
        return {}, {}
    data = json.loads(path.read_text())
    states = data.get("states") if isinstance(data.get("states"), dict) else data
    states = {k: v for k, v in states.items() if k in STATES and isinstance(v, dict)}
    accessories = data.get("accessories") if isinstance(data.get("accessories"), dict) else {}
    return states, accessories


def first_existing(*paths):
    for p in paths:
        if p.exists():
            return p
    return None


def save_webp(img, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "WEBP", quality=POSTER_QUALITY, alpha_quality=100, method=6)


def make_glow(dest):
    """White radial falloff (alpha only); the app tints it. Soft quadratic edge, fully transparent at the rim."""
    img = Image.new("RGBA", (GLOW_SIZE, GLOW_SIZE), (255, 255, 255, 0))
    px = img.load()
    c = (GLOW_SIZE - 1) / 2
    for y in range(GLOW_SIZE):
        for x in range(GLOW_SIZE):
            r = math.hypot(x - c, y - c) / c
            a = max(0.0, 1.0 - r)
            a = a * a * (3 - 2 * a)  # smoothstep
            px[x, y] = (255, 255, 255, int(round(a * 255)))
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG", optimize=True)


def export_state(state, meta, errors):
    sheet_src = first_existing(BUILD / "sheets" / f"{state}.webp", BUILD / "anim" / f"{state}.webp")
    poster_src = first_existing(BUILD / "posters" / f"{state}.webp", BUILD / "posters" / f"{state}.png")
    entry = {**DEFAULTS, **STATE_DEFAULTS.get(state, {}), **{k: v for k, v in meta.items() if k in DEFAULTS}}
    entry["bytes"] = 0

    sheet_img = None
    if sheet_src:
        sheet_img = Image.open(sheet_src)
        cell = int(entry["cell"])
        if "cols" not in meta:
            entry["cols"] = sheet_img.width // cell
        if "rows" not in meta:
            entry["rows"] = sheet_img.height // cell
        want = (entry["cols"] * cell, entry["rows"] * cell)
        if sheet_img.size != want:
            errors.append(f"{state}: sheet is {sheet_img.size}, manifest says {want}")
        if entry["frames"] > entry["cols"] * entry["rows"]:
            errors.append(f"{state}: {entry['frames']} frames do not fit a {entry['cols']}x{entry['rows']} grid")
        if max(sheet_img.size) > 2048:
            errors.append(f"{state}: sheet {sheet_img.size} exceeds the 2048 px texture budget")

    poster_dest = ASSETS / "posters" / f"{state}.webp"
    if poster_src and poster_src.suffix == ".webp":
        poster_dest.parent.mkdir(parents=True, exist_ok=True)
        poster_dest.write_bytes(poster_src.read_bytes())
    elif poster_src:
        save_webp(Image.open(poster_src).convert("RGBA"), poster_dest)
    elif sheet_img is not None:
        cell, f = int(entry["cell"]), int(entry["posterFrame"])
        col, row = f % entry["cols"], f // entry["cols"]
        save_webp(sheet_img.convert("RGBA").crop((col * cell, row * cell, (col + 1) * cell, (row + 1) * cell)), poster_dest)
        log(f"  {state}: no poster in build/, cut frame {f} out of the sheet")
    else:
        return None
    entry["bytes"] += poster_dest.stat().st_size

    if sheet_src:
        sheet_dest = ASSETS / "sheets" / f"{state}.webp"
        sheet_dest.parent.mkdir(parents=True, exist_ok=True)
        sheet_dest.write_bytes(sheet_src.read_bytes())
        entry["bytes"] += sheet_dest.stat().st_size
        entry["sheet"] = f"sheets/{state}.webp"
    else:
        entry["sheet"] = None
    entry["poster"] = f"posters/{state}.webp"
    return entry


def export_accessories(raw, errors):
    out = {}
    for acc_id, per_state in raw.items():
        for state, meta in (per_state or {}).items():
            src = BUILD / meta.get("sheet", "")
            if state not in STATES or not src.is_file():
                errors.append(f"accessory {acc_id}/{state}: sheet {meta.get('sheet')} missing")
                continue
            x, y, w, h = [int(v) for v in (meta["bbox"] if isinstance(meta["bbox"], list) else
                                           [meta["bbox"][k] for k in ("x", "y", "w", "h")])]
            cols, rows = int(meta.get("cols", 4)), int(meta.get("rows", 4))
            img = Image.open(src)
            if img.size != (cols * w, rows * h):
                errors.append(f"accessory {acc_id}/{state}: sheet {img.size} != {(cols * w, rows * h)} (cols*w, rows*h)")
            dest = ASSETS / "accessories" / f"{acc_id}_{state}.webp"
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(src.read_bytes())
            out.setdefault(acc_id, {})[state] = {
                "sheet": f"accessories/{dest.name}", "bbox": [x, y, w, h], "frames": int(meta.get("frames", 16)),
                "cols": cols, "rows": rows, "fps": meta.get("fps"), "loop": meta.get("loop"),
                "bytes": dest.stat().st_size,
            }
    return out


def js_value(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return json.dumps(v)


def write_manifest_js(states, accessories):
    lines = [
        "// Generated by art/cat3d/export_to_mobile.py. Do not edit by hand; re-run the script after a 3D cat build.",
        "// Metro needs static require() calls, which is why the file is generated instead of read from JSON.",
        "",
        "export const catManifest = {",
        "  version: 1,",
        "  cell: 512,",
        "  glow: require('../../assets/cat3d/glow.png'),",
        "  states: {",
    ]
    for state in STATES:
        e = states.get(state)
        if not e:
            continue
        lines.append(f"    {state}: {{")
        lines.append(f"      poster: require('../../assets/cat3d/{e['poster']}'),")
        lines.append(f"      sheet: {('require(' + repr('../../assets/cat3d/' + e['sheet']) + ')') if e['sheet'] else 'null'},")
        for key in ("fps", "frames", "cols", "rows", "cell", "loop", "posterFrame", "bytes"):
            lines.append(f"      {key}: {js_value(e[key])},")
        lines.append("    },")
    lines.append("  },")
    lines.append("  accessories: {")
    for acc_id, per_state in accessories.items():
        lines.append(f"    {acc_id}: {{")
        for state, a in per_state.items():
            lines.append(f"      {state}: {{")
            lines.append(f"        sheet: require('../../assets/cat3d/{a['sheet']}'),")
            for key in ("bbox", "frames", "cols", "rows", "fps", "loop", "bytes"):
                lines.append(f"        {key}: {js_value(a[key])},")
            lines.append("      },")
        lines.append("    },")
    lines.append("  },")
    lines.append("};")
    lines.append("")
    lines.append("export default catManifest;")
    lines.append("")
    MANIFEST_JS.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_JS.write_text("\n".join(lines))


def prune(keep):
    """Remove stale exported files (the directory is owned by this script)."""
    for sub in ("sheets", "posters", "accessories"):
        d = ASSETS / sub
        if d.is_dir():
            for f in d.iterdir():
                if f.is_file() and f.relative_to(ASSETS).as_posix() not in keep:
                    f.unlink()
                    log(f"  removed stale {f.relative_to(ROOT)}")


def main():
    global BUILD
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="only list which sheets and posters exist, write nothing")
    parser.add_argument("--build-dir", type=Path, default=BUILD, help="read from this directory instead of art/cat3d/build "
                        "(used to test the app with synthetic sheets)")
    args = parser.parse_args()
    BUILD = args.build_dir.resolve()
    if not BUILD.is_dir():
        sys.exit(f"missing {BUILD}")

    meta_by_state, acc_raw = load_build_manifest()
    log(f"build manifest: {'found' if (BUILD / 'manifest.json').exists() else 'absent (using defaults + files on disk)'}")

    errors, states = [], {}
    if args.check:
        log("--check: nothing is written; run without it to export")
        for state in STATES:
            sheet = first_existing(BUILD / "sheets" / f"{state}.webp", BUILD / "anim" / f"{state}.webp")
            poster = first_existing(BUILD / "posters" / f"{state}.webp", BUILD / "posters" / f"{state}.png")
            log(f"  {state:8s} sheet={'yes' if sheet else 'no ':3s} poster={'yes' if poster else 'no'}")
        return

    for state in STATES:
        entry = export_state(state, meta_by_state.get(state, {}), errors)
        if entry is None:
            log(f"  {state:8s} skipped (no poster, no sheet)")
            continue
        states[state] = entry
        log(f"  {state:8s} sheet={'yes' if entry['sheet'] else 'NO (poster only)':16s} {entry['bytes'] / 1024:7.1f} KB  "
            f"{entry['frames']}f @ {entry['fps']} fps {'loop' if entry['loop'] else 'once'}")
    accessories = export_accessories(acc_raw, errors)
    if "neutral" not in states:
        errors.append("neutral state missing: the app falls back to it")

    make_glow(ASSETS / "glow.png")
    keep = {f"posters/{s}.webp" for s in states}
    keep |= {e["sheet"] for e in states.values() if e["sheet"]}
    keep |= {a["sheet"] for per in accessories.values() for a in per.values()}
    prune(keep)
    write_manifest_js(states, accessories)

    total = sum(e["bytes"] for e in states.values()) + sum(a["bytes"] for per in accessories.values() for a in per.values())
    log(f"wrote {MANIFEST_JS.relative_to(ROOT)}: {len(states)} states, "
        f"{sum(1 for e in states.values() if e['sheet'])} sheets, {sum(len(p) for p in accessories.values())} accessory layers, "
        f"{total / 1024 / 1024:.2f} MB")
    if errors:
        log("PROBLEMS:")
        for e in errors:
            log(f"  - {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Export the 3D cat build outputs to the mobile app.

    python3 art/cat3d/export_to_mobile.py            # copy + regenerate the manifest
    python3 art/cat3d/export_to_mobile.py --check    # only list which sheets and posters exist

Reads (never writes) art/cat3d/build/:
  manifest.json              per state: fps, frames, cols, rows, cell, loop, posterFrame, pages (optional; see below)
  sheets/<state>_p<i>.webp   animation sheet pages: `cols` x `rows` cells of `cell` px each, frame f on page
                             floor(f / (cols * rows)), cell f % (cols * rows), row-major. 32 frames = 2 pages (p0, p1).
                             The manifest lists them in `pages`; without it the files are found by name. The old one-sheet
                             layout (`sheet`, sheets/<state>.webp or anim/<state>.webp) still exports, as one page.
  posters/<state>.webp|.png  512 px transparent poster (PNG is converted to WebP; with neither, frame
                             `posterFrame` is cut out of the pages)

Accessory layers (build/accessories/, written by scripts/10_accessories.py):
  accessories/manifest.json  "accessories": { "<id>": { "<state>": { pages, poster, frames, cols, rows, posterFrame,
                                                    bbox: {x, y, w, h} (position and size in the 512 px cat frame),
                                                    ... } or null } },  "icons": { "<id>": { webp, png, size } }
  accessories/<id>/<state>_p<i>.webp    cols x rows grid of w x h cells (one cropped transparent frame each), one file per
                                        page, same page layout as the cat (`pages` lists them; old `sheet` = one page)
  accessories/<id>/<state>_poster.webp  the `posterFrame` cell, same w x h
  accessories/<id>/icon.webp            256 px shop card icon
A `null` layer (accessory hidden in that state, e.g. `peek`) stays `null` in the app manifest. The pages are driven by the
same frame clock as the cat pages; the poster is used in poster mode (small, reduced motion).

App icon set (build/icons/): icon.png, android-icon-{foreground,background,monochrome}.png, splash-icon.png, favicon.png are
copied over mobile/assets/ at the sizes the app already uses (existing-size/ for the Android layers). `--no-app-icons` skips it.

Writes:
  mobile/assets/cat3d/sheets/<state>_p<i>.webp, posters/*.webp, accessories/<id>/<state>_p<i>.webp (+ posters, icons), glow.png
  mobile/src/assets/catManifest.js   static `pages: [require(), ...]` arrays + per-state metadata (the only file the app imports)
  Files the manifest no longer lists (e.g. the old one-sheet <state>.webp) are deleted from mobile/assets/cat3d.
  mobile/assets/{icon,favicon,splash-icon,android-icon-*}.png   (app icon set)

Without build/manifest.json it works from what exists (sheets/<state>_p*.webp or anim/neutral.webp + posters/*.png), so it
can be re-run while the build is incomplete. A state without a sheet is exported as poster only (`pages: []`).
`--out-dir DIR` writes the assets and manifest under DIR instead of the app (a dry run for testing a build).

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
APP_ASSETS = ROOT / "mobile" / "assets"
CAT_SPACE = 512  # accessory bbox coordinates live in the 512 px cat frame
# build/icons file -> mobile/assets file. The Android layers use existing-size/ (512 px), the rest are the 1024 / 48 px masters.
APP_ICONS = {
    "icon.png": "icon.png",
    "existing-size/android-icon-foreground.png": "android-icon-foreground.png",
    "existing-size/android-icon-background.png": "android-icon-background.png",
    "existing-size/android-icon-monochrome.png": "android-icon-monochrome.png",
    "existing-size/splash-icon.png": "splash-icon.png",
    "favicon.png": "favicon.png",
}

STATES = ["neutral", "sad", "sleepy", "happy", "excited", "cheer", "peek"]
# Used only for fields a build manifest leaves out: 32 frames on 2 pages of 4x4 cells (20 fps, 24 for excited and cheer).
DEFAULTS = {"fps": 20, "frames": 32, "cols": 4, "rows": 4, "cell": 512, "loop": True, "posterFrame": 0}
STATE_DEFAULTS = {"excited": {"fps": 24}, "cheer": {"fps": 24, "loop": False, "posterFrame": 12}}
MAX_TEXTURE = 2048
POSTER_QUALITY = 88
GLOW_SIZE = 256


def log(msg):
    print(msg, flush=True)


def rel(path):
    """Path relative to the repo for log lines (an --out-dir outside the repo is shown in full)."""
    try:
        return path.relative_to(ROOT)
    except ValueError:
        return path


def load_build_manifest():
    path = BUILD / "manifest.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    states = data.get("states") if isinstance(data.get("states"), dict) else data
    return {k: v for k, v in states.items() if k in STATES and isinstance(v, dict)}


def load_accessory_manifest():
    """(layers, icons) from build/accessories/manifest.json; ({}, {}) when the accessory stage has not run."""
    path = BUILD / "accessories" / "manifest.json"
    if not path.exists():
        return {}, {}
    data = json.loads(path.read_text())
    layers = data.get("accessories") if isinstance(data.get("accessories"), dict) else {}
    icons = data.get("icons") if isinstance(data.get("icons"), dict) else {}
    return layers, icons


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


def numbered_pages(directory, stem):
    """<stem>_p0.webp, <stem>_p1.webp ... found in `directory`, in page order."""
    found = [p for p in directory.glob(f"{stem}_p[0-9]*.webp") if p.stem[len(stem) + 2:].isdigit()]
    return sorted(found, key=lambda p: int(p.stem[len(stem) + 2:]))


def page_sources(meta, base, directory, stem, *legacy):
    """Page files of one sheet: the manifest `pages`, else its old single `sheet`, else <stem>_p<i>.webp on disk, else a legacy file."""
    if isinstance(meta.get("pages"), list) and meta["pages"]:
        return [base / p for p in meta["pages"]]
    if meta.get("sheet"):
        return [base / meta["sheet"]]
    found = numbered_pages(directory, stem)
    if found:
        return found
    old = first_existing(*legacy)
    return [old] if old else []


def check_pages(label, pages, cell_w, cell_h, cols, rows, frames, errors):
    """Every page is a cols x rows grid of cell_w x cell_h cells and there are exactly enough pages for `frames`."""
    per_page = cols * rows
    need = -(-frames // per_page)
    if len(pages) != need:
        errors.append(f"{label}: {frames} frames on a {cols}x{rows} grid need {need} page(s), found {len(pages)}")
    for src in pages:
        size = Image.open(src).size
        if size != (cols * cell_w, rows * cell_h):
            errors.append(f"{label}: page {src.name} is {size}, expected {(cols * cell_w, rows * cell_h)}")
        if max(size) > MAX_TEXTURE:
            errors.append(f"{label}: page {src.name} {size} exceeds the {MAX_TEXTURE} px texture budget")


def export_state(state, meta, errors):
    sources = page_sources(meta, BUILD, BUILD / "sheets", state, BUILD / "sheets" / f"{state}.webp", BUILD / "anim" / f"{state}.webp")
    missing = [p for p in sources if not p.is_file()]
    if missing:
        errors.append(f"{state}: sheet page(s) missing: {', '.join(str(p.relative_to(BUILD)) for p in missing)}")
        sources = [p for p in sources if p.is_file()]
    poster_src = first_existing(BUILD / "posters" / f"{state}.webp", BUILD / "posters" / f"{state}.png")
    entry = {**DEFAULTS, **STATE_DEFAULTS.get(state, {}), **{k: v for k, v in meta.items() if k in DEFAULTS}}
    entry["bytes"] = 0

    cell = int(entry["cell"])
    if sources:
        first = Image.open(sources[0])
        if "cols" not in meta:
            entry["cols"] = first.width // cell
        if "rows" not in meta:
            entry["rows"] = first.height // cell
        if "frames" not in meta:  # no manifest: every cell of every page
            entry["frames"] = entry["cols"] * entry["rows"] * len(sources)
        check_pages(state, sources, cell, cell, entry["cols"], entry["rows"], entry["frames"], errors)
        if not 0 <= entry["posterFrame"] < entry["frames"]:
            errors.append(f"{state}: posterFrame {entry['posterFrame']} is outside 0..{entry['frames'] - 1}")

    poster_dest = ASSETS / "posters" / f"{state}.webp"
    if poster_src and poster_src.suffix == ".webp":
        poster_dest.parent.mkdir(parents=True, exist_ok=True)
        poster_dest.write_bytes(poster_src.read_bytes())
    elif poster_src:
        save_webp(Image.open(poster_src).convert("RGBA"), poster_dest)
    elif sources:
        f, per_page = int(entry["posterFrame"]), entry["cols"] * entry["rows"]
        page, local = min(f // per_page, len(sources) - 1), f % per_page
        col, row = local % entry["cols"], local // entry["cols"]
        save_webp(Image.open(sources[page]).convert("RGBA").crop((col * cell, row * cell, (col + 1) * cell, (row + 1) * cell)), poster_dest)
        log(f"  {state}: no poster in build/, cut frame {f} out of the sheet")
    else:
        return None
    entry["bytes"] += poster_dest.stat().st_size

    entry["pages"] = []
    for i, src in enumerate(sources):
        dest = ASSETS / "sheets" / f"{state}_p{i}.webp"
        entry["bytes"] += copy_file(src, dest)
        entry["pages"].append(f"sheets/{state}_p{i}.webp")
    entry["poster"] = f"posters/{state}.webp"
    return entry


def copy_file(src, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(src.read_bytes())
    return dest.stat().st_size


def read_bbox(meta):
    box = meta["bbox"]
    if isinstance(box, dict):
        box = [box[k] for k in ("x", "y", "w", "h")]
    return [int(v) for v in box]


def export_accessories(raw, errors):
    """Copy accessory pages / posters; returns {id: {state: entry | None}}. `None` layers are kept as None."""
    out = {}
    acc_dir = BUILD / "accessories"
    for acc_id, per_state in raw.items():
        for state, meta in (per_state or {}).items():
            if state not in STATES:
                errors.append(f"accessory {acc_id}/{state}: unknown state")
                continue
            if meta is None:
                out.setdefault(acc_id, {})[state] = None
                continue
            sources = page_sources(meta, acc_dir, acc_dir / acc_id, state)
            missing = [p for p in sources if not p.is_file()]
            if not sources or missing:
                errors.append(f"accessory {acc_id}/{state}: sheet page(s) missing "
                              f"({', '.join(str(p.relative_to(acc_dir)) for p in missing) or 'none listed'})")
                continue
            x, y, w, h = read_bbox(meta)
            cols, rows = int(meta.get("cols", 4)), int(meta.get("rows", 4))
            frames = int(meta.get("frames", cols * rows * len(sources)))
            if min(w, h) <= 0 or x < 0 or y < 0 or x + w > CAT_SPACE or y + h > CAT_SPACE:
                errors.append(f"accessory {acc_id}/{state}: bbox {[x, y, w, h]} is outside the {CAT_SPACE} px cat frame")
            check_pages(f"accessory {acc_id}/{state}", sources, w, h, cols, rows, frames, errors)

            poster_frame = int(meta.get("posterFrame", 0))
            poster_dest = ASSETS / "accessories" / acc_id / f"{state}_poster.webp"
            size, pages = 0, []
            for i, src in enumerate(sources):
                size += copy_file(src, ASSETS / "accessories" / acc_id / f"{state}_p{i}.webp")
                pages.append(f"accessories/{acc_id}/{state}_p{i}.webp")
            poster_src = acc_dir / meta["poster"] if meta.get("poster") else None
            if poster_src and poster_src.is_file():
                size += copy_file(poster_src, poster_dest)
                if Image.open(poster_src).size != (w, h):
                    errors.append(f"accessory {acc_id}/{state}: poster {Image.open(poster_src).size} != bbox size {(w, h)}")
            else:  # no poster in the build: cut the poster frame out of the pages
                per_page = cols * rows
                page, local = min(poster_frame // per_page, len(sources) - 1), poster_frame % per_page
                col, row = local % cols, local // cols
                save_webp(Image.open(sources[page]).convert("RGBA").crop((col * w, row * h, (col + 1) * w, (row + 1) * h)), poster_dest)
                size += poster_dest.stat().st_size
                log(f"  accessory {acc_id}/{state}: no poster in build/, cut frame {poster_frame} out of the sheet")
            out.setdefault(acc_id, {})[state] = {
                "pages": pages, "poster": f"accessories/{acc_id}/{state}_poster.webp",
                "bbox": [x, y, w, h], "frames": frames, "cols": cols, "rows": rows, "posterFrame": poster_frame,
                "bytes": size,
            }
    return out


def export_icons(raw_icons, accessory_ids, errors):
    """Shop card icons: {id: 'accessories/<id>/icon.webp'}. Falls back to converting icon.png."""
    out = {}
    for acc_id in accessory_ids:
        meta = raw_icons.get(acc_id, {})
        webp = BUILD / "accessories" / meta["webp"] if meta.get("webp") else None
        png = BUILD / "accessories" / meta["png"] if meta.get("png") else None
        dest = ASSETS / "accessories" / acc_id / "icon.webp"
        if webp and webp.is_file():
            size = copy_file(webp, dest)
        elif png and png.is_file():
            save_webp(Image.open(png).convert("RGBA"), dest)
            size = dest.stat().st_size
        else:
            errors.append(f"accessory {acc_id}: no shop icon (icon.webp / icon.png) in build/accessories/{acc_id}")
            continue
        out[acc_id] = {"path": f"accessories/{acc_id}/icon.webp", "bytes": size}
    return out


def export_app_icons(errors):
    """Replace the app icon set in mobile/assets with build/icons (same file names, same sizes as before)."""
    icons_dir = BUILD / "icons"
    if not icons_dir.is_dir():
        log("app icons: build/icons missing, skipped")
        return
    for src_rel, dest_name in APP_ICONS.items():
        src, dest = icons_dir / src_rel, APP_ASSETS / dest_name
        if not src.is_file():
            errors.append(f"app icon {src_rel} missing in build/icons")
            continue
        old = Image.open(dest).size if dest.exists() else None
        new = Image.open(src).size
        if old and old != new:
            errors.append(f"app icon {dest_name}: new size {new} differs from the current {old}")
        copy_file(src, dest)
        log(f"  app icon {dest_name:30s} {new[0]}x{new[1]}  {dest.stat().st_size / 1024:7.1f} KB")


def js_value(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return json.dumps(v)


def pages_js(indent, pages):
    """`pages: [require(...), ...]`, one static require per sheet page (Metro needs literal paths)."""
    if not pages:
        return [f"{indent}pages: [],"]
    return [f"{indent}pages: ["] + [f"{indent}  require('../../assets/cat3d/{p}')," for p in pages] + [f"{indent}],"]


def write_manifest_js(states, accessories, icons):
    lines = [
        "// Generated by art/cat3d/export_to_mobile.py. Do not edit by hand; re-run the script after a 3D cat build.",
        "// Metro needs static require() calls, which is why the file is generated instead of read from JSON.",
        "",
        "export const catManifest = {",
        "  version: 3,",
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
        lines.extend(pages_js("      ", e["pages"]))
        for key in ("fps", "frames", "cols", "rows", "cell", "loop", "posterFrame", "bytes"):
            lines.append(f"      {key}: {js_value(e[key])},")
        lines.append("    },")
    lines.append("  },")
    lines.append("  accessories: {")
    for acc_id, per_state in accessories.items():
        lines.append(f"    {acc_id}: {{")
        for state, a in per_state.items():
            if a is None:
                lines.append(f"      {state}: null,")
                continue
            lines.append(f"      {state}: {{")
            lines.extend(pages_js("        ", a["pages"]))
            lines.append(f"        poster: require('../../assets/cat3d/{a['poster']}'),")
            for key in ("bbox", "frames", "cols", "rows", "posterFrame", "bytes"):
                lines.append(f"        {key}: {js_value(a[key])},")
            lines.append("      },")
        lines.append("    },")
    lines.append("  },")
    lines.append("  icons: {")
    for acc_id, icon in icons.items():
        lines.append(f"    {acc_id}: require('../../assets/cat3d/{icon['path']}'),")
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
            for f in sorted(d.rglob("*")):
                if f.is_file() and f.relative_to(ASSETS).as_posix() not in keep:
                    f.unlink()
                    log(f"  removed stale {rel(f)}")
            for sub_dir in sorted(d.rglob("*"), reverse=True):
                if sub_dir.is_dir() and not any(sub_dir.iterdir()):
                    sub_dir.rmdir()


def main():
    global BUILD, ASSETS, MANIFEST_JS
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="only list which sheet pages and posters exist, write nothing")
    parser.add_argument("--build-dir", type=Path, default=BUILD, help="read from this directory instead of art/cat3d/build "
                        "(used to test the app with synthetic sheets)")
    parser.add_argument("--no-app-icons", action="store_true", help="do not replace the app icon set in mobile/assets")
    parser.add_argument("--out-dir", type=Path, help="write cat3d/ assets and catManifest.js under this directory instead of the "
                        "app (a dry run; also skips the app icons)")
    args = parser.parse_args()
    BUILD = args.build_dir.resolve()
    if args.out_dir:
        ASSETS, MANIFEST_JS = args.out_dir.resolve() / "assets" / "cat3d", args.out_dir.resolve() / "catManifest.js"
        args.no_app_icons = True
    if not BUILD.is_dir():
        sys.exit(f"missing {BUILD}")

    meta_by_state = load_build_manifest()
    acc_raw, icon_raw = load_accessory_manifest()
    log(f"build manifest: {'found' if (BUILD / 'manifest.json').exists() else 'absent (using defaults + files on disk)'}")

    errors, states = [], {}
    if args.check:
        log("--check: nothing is written; run without it to export")
        for state in STATES:
            pages = page_sources(meta_by_state.get(state, {}), BUILD, BUILD / "sheets", state,
                                 BUILD / "sheets" / f"{state}.webp", BUILD / "anim" / f"{state}.webp")
            have = sum(1 for p in pages if p.is_file())
            poster = first_existing(BUILD / "posters" / f"{state}.webp", BUILD / "posters" / f"{state}.png")
            log(f"  {state:8s} pages={have}/{len(pages)} poster={'yes' if poster else 'no'}")
        for acc_id, per_state in acc_raw.items():
            have = [st for st, m in (per_state or {}).items() if m]
            pages = [len(page_sources(m, BUILD / "accessories", BUILD / "accessories" / acc_id, st)) for st, m in (per_state or {}).items() if m]
            log(f"  accessory {acc_id:14s} layers={len(have)} null={len(per_state) - len(have)} "
                f"pages/layer={sorted(set(pages))} icon={'yes' if acc_id in icon_raw else 'no'}")
        log(f"  app icons: {'build/icons found' if (BUILD / 'icons').is_dir() else 'build/icons missing'}")
        return

    for state in STATES:
        entry = export_state(state, meta_by_state.get(state, {}), errors)
        if entry is None:
            log(f"  {state:8s} skipped (no poster, no sheet)")
            continue
        states[state] = entry
        pages = f"{len(entry['pages'])} page(s)" if entry["pages"] else "NO (poster only)"
        log(f"  {state:8s} sheet={pages:16s} {entry['bytes'] / 1024:7.1f} KB  "
            f"{entry['frames']}f @ {entry['fps']} fps {'loop' if entry['loop'] else 'once'}, poster frame {entry['posterFrame']}")
    accessories = export_accessories(acc_raw, errors)
    icons = export_icons(icon_raw, list(accessories), errors)
    if "neutral" not in states:
        errors.append("neutral state missing: the app falls back to it")

    make_glow(ASSETS / "glow.png")
    keep = {f"posters/{s}.webp" for s in states}
    for e in states.values():
        keep |= set(e["pages"])
    for per in accessories.values():
        for a in per.values():
            if a:
                keep |= {*a["pages"], a["poster"]}
    keep |= {i["path"] for i in icons.values()}
    prune(keep)
    write_manifest_js(states, accessories, icons)
    if not args.no_app_icons:
        export_app_icons(errors)

    layers = [a for per in accessories.values() for a in per.values()]
    total = (sum(e["bytes"] for e in states.values()) + sum(a["bytes"] for a in layers if a)
             + sum(i["bytes"] for i in icons.values()))
    log(f"wrote {rel(MANIFEST_JS)}: {len(states)} states, "
        f"{sum(len(e['pages']) for e in states.values())} cat pages, {sum(1 for a in layers if a)} accessory layers "
        f"({sum(1 for a in layers if a is None)} null), {len(icons)} shop icons, {total / 1024 / 1024:.2f} MB")
    if errors:
        log("PROBLEMS:")
        for e in errors:
            log(f"  - {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()

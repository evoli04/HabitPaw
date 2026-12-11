"""Image helpers (Pillow + numpy only): premultiplied downscale with colour bleed, contact sheets, WebP packing."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def bleed_rgb(arr, iterations=10):
    """Fill the RGB of fully transparent pixels with the colour of nearby opaque pixels (no dark fringes after
    bilinear filtering on the GPU)."""
    rgb = arr[..., :3].astype(np.float32)
    a = arr[..., 3]
    valid = (a > 0).astype(np.float32)
    for _ in range(iterations):
        if valid.min() > 0:
            break
        num = np.zeros_like(rgb)
        den = np.zeros(valid.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                v = np.roll(valid, (dy, dx), (0, 1))
                c = np.roll(rgb, (dy, dx), (0, 1))
                num += c * v[..., None]
                den += v
        fill = (valid == 0) & (den > 0)
        rgb[fill] = num[fill] / den[fill][..., None]
        valid[fill] = 1.0
    out = arr.copy()
    out[..., :3] = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
    return out


def downscale(img, size=512):
    """Lanczos downscale in premultiplied space, then un-premultiply and bleed the colour into alpha 0."""
    img = img.convert("RGBA")
    small = img.convert("RGBa").resize((size, size), Image.LANCZOS).convert("RGBA")
    return Image.fromarray(bleed_rgb(np.asarray(small)), "RGBA")


def font(size):
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def contact_sheet(images, labels, bg, path, cell=512, gap=0, label_col=None):
    """Images side by side on a solid background colour (hex)."""
    n = len(images)
    W = n * cell + (n + 1) * gap
    H = cell + 2 * gap + (30 if labels else 0)
    sheet = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(sheet)
    f = font(20)
    for i, im in enumerate(images):
        im = im.convert("RGBA")
        if im.size != (cell, cell):
            im = im.resize((cell, cell), Image.LANCZOS)
        x = gap + i * (cell + gap)
        sheet.alpha_composite(im, (x, gap))
        if labels:
            d.text((x + 8, gap + cell + 3), labels[i], fill=label_col or (120, 120, 140, 255), font=f)
    sheet.convert("RGB").save(path)
    return sheet.size

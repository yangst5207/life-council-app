"""Generate PWA icons for 人生选择智囊团 (requires Pillow)."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
OUT.mkdir(exist_ok=True)
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"

BG_TOP = (13, 36, 56)
BG_BOTTOM = (5, 11, 18)
GOLD = (230, 187, 114)
BLUE = (94, 169, 255)
TEAL = (61, 214, 198)
ROSE = (224, 107, 133)
AMBER = (226, 160, 79)


def background(size: int) -> Image.Image:
    grad = Image.new("RGB", (1, size))
    px = grad.load()
    for y in range(size):
        t = y / max(1, size - 1)
        px[0, y] = tuple(round(BG_TOP[i] * (1 - t) + BG_BOTTOM[i] * t) for i in range(3))
    img = grad.resize((size, size)).convert("RGBA")

    # soft blue glow behind the medallion
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx = cy = size // 2
    gd.ellipse((cx - size * 0.34, cy - size * 0.4, cx + size * 0.34, cy + size * 0.25),
               fill=(38, 110, 168, 120))
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.11))
    img = Image.alpha_composite(img, glow)

    # faint orbital rings
    rings = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rings)
    for radius, alpha, width in ((0.44, 55, 2), (0.36, 36, 1), (0.28, 26, 1)):
        rr = size * radius
        rd.ellipse((cx - rr, cy - rr, cx + rr, cy + rr),
                   outline=(150, 200, 238, alpha), width=width)
    img = Image.alpha_composite(img, rings)
    return img


def render(size: int, scale: float = 1.0) -> Image.Image:
    S = 1024
    img = background(S)
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx = cy = S // 2
    R = S * 0.29 * scale

    # compass ring with four gaps
    ring_w = max(8, int(S * 0.018 * scale))
    bbox = (cx - R, cy - R, cx + R, cy + R)
    for start in (0, 90, 180, 270):
        d.arc(bbox, start + 12, start + 78, fill=GOLD + (235,), width=ring_w)
    inner = R * 0.86
    d.arc((cx - inner, cy - inner, cx + inner, cy + inner), 0, 360,
          fill=(150, 190, 220, 70), width=max(2, ring_w // 4))

    # four functional accents: N resources, E options, S path, W cost
    nodes = [
        (0, -1, BLUE, "◆"),
        (1, 0, AMBER, "◈"),
        (0, 1, TEAL, "◆"),
        (-1, 0, ROSE, "◈"),
    ]
    for dx, dy, color, glyph in nodes:
        nx, ny = cx + dx * R, cy + dy * R
        nr = S * 0.021 * scale
        d.ellipse((nx - nr, ny - nr, nx + nr, ny + nr), fill=color + (255,))
        # small cardinal tick
        tx, ty = cx + dx * (R + S * 0.055 * scale), cy + dy * (R + S * 0.055 * scale)
        d.line((nx + dx * nr * 1.5, ny + dy * nr * 1.5, tx, ty),
               fill=color + (150,), width=max(3, ring_w // 3))

    # central medallion
    med_r = S * 0.19 * scale
    d.ellipse((cx - med_r, cy - med_r, cx + med_r, cy + med_r),
              fill=(7, 20, 32, 240), outline=GOLD + (220,), width=max(5, int(S * 0.009 * scale)))
    inner_r = med_r * 0.9
    d.ellipse((cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r),
              outline=(255, 255, 255, 22), width=max(2, int(S * 0.003)))

    # four-point compass star behind glyph
    star_r = med_r * 0.9
    pts = []
    for i in range(8):
        angle = math.radians(i * 45 - 90)
        rr = star_r if i % 2 == 0 else star_r * 0.32
        pts.append((cx + math.cos(angle) * rr, cy + math.sin(angle) * rr))
    d.polygon(pts, fill=(230, 187, 114, 30))

    # center glyph
    font_size = int(S * 0.215 * scale)
    font = ImageFont.truetype(FONT_BOLD, font_size)
    text = "智"
    box = d.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    tx = cx - tw / 2 - box[0]
    ty = cy - th / 2 - box[1] - S * 0.004 * scale
    d.text((tx, ty), text, font=font, fill=GOLD + (255,))

    # tiny sparkle accents outside ring
    for ang, dist, col in ((45, 0.47, BLUE), (135, 0.47, ROSE), (225, 0.47, AMBER), (315, 0.47, TEAL)):
        a = math.radians(ang)
        px, py = cx + math.cos(a) * S * dist * scale, cy + math.sin(a) * S * dist * scale
        sr = S * 0.007 * scale
        d.ellipse((px - sr, py - sr, px + sr, py + sr), fill=col + (160,))

    layer = layer.filter(ImageFilter.GaussianBlur(0.4))
    img = Image.alpha_composite(img, layer)
    return img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    render(192, 1.0).save(OUT / "icon-192.png", optimize=True)
    render(512, 1.0).save(OUT / "icon-512.png", optimize=True)
    render(512, 0.78).save(OUT / "maskable-512.png", optimize=True)
    render(180, 1.0).save(OUT / "apple-touch-icon.png", optimize=True)
    for name in ("icon-192.png", "icon-512.png", "maskable-512.png", "apple-touch-icon.png"):
        p = OUT / name
        with Image.open(p) as im:
            print(name, im.size, im.mode, p.stat().st_size, "bytes")


if __name__ == "__main__":
    main()

"""Generate PWA icons, favicon and Windows .ico for 人生选择智囊团.

The 1024px master is rendered from ``icon-master.svg`` (Edge headless):

    msedge --headless=new --disable-gpu --hide-scrollbars \
      --default-background-color=00000000 --window-size=1024,1024 \
      --screenshot=scripts/icon-master@1024.png scripts/icon-master.svg

Then run:  python scripts/make_icons.py
Requires Pillow.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
OUT.mkdir(exist_ok=True)
MASTER_PNG = ROOT / "scripts" / "icon-master@1024.png"
MASTER_SVG = ROOT / "scripts" / "icon-master.svg"
SQUIRCLE_RADIUS = 228


def rounded(master: Image.Image) -> Image.Image:
    mask = Image.new("L", master.size, 0)
    w, h = master.size
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=SQUIRCLE_RADIUS, fill=255)
    out = Image.new("RGBA", master.size, (0, 0, 0, 0))
    out.paste(master, (0, 0), mask)
    return out


def resized(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.Resampling.LANCZOS)


def make_favicon_svg() -> None:
    svg = MASTER_SVG.read_text(encoding="utf-8")
    clip = f'  <clipPath id="squircle"><rect width="1024" height="1024" rx="{SQUIRCLE_RADIUS}"/></clipPath>\n'
    svg = svg.replace("  </defs>", clip + "  </defs>", 1)
    head, rest = svg.split("  </defs>", 1)
    body, tail = rest.rsplit("</svg>", 1)
    svg = head + "  </defs>\n  <g clip-path=\"url(#squircle)\">" + body + "  </g>\n</svg>\n"
    (ROOT / "favicon.svg").write_text(svg, encoding="utf-8")


def main() -> None:
    master = Image.open(MASTER_PNG).convert("RGBA")
    if master.size != (1024, 1024):
        master = master.resize((1024, 1024), Image.Resampling.LANCZOS)

    # Full-bleed square icons for PWA / maskable / apple-touch.
    # The compass shape stays inside the maskable safe zone (radius 410px).
    resized(master, 512).convert("RGB").save(OUT / "icon-512.png", optimize=True)
    resized(master, 192).convert("RGB").save(OUT / "icon-192.png", optimize=True)
    resized(master, 512).convert("RGB").save(OUT / "maskable-512.png", optimize=True)
    resized(master, 180).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)

    # Rounded transparent icon for Windows desktop shortcut / .ico.
    round_icon = rounded(master)
    round_icon.save(
        OUT / "app.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    make_favicon_svg()

    for name in ("icon-192.png", "icon-512.png", "maskable-512.png", "apple-touch-icon.png"):
        p = OUT / name
        with Image.open(p) as im:
            print(name, im.size, im.mode, p.stat().st_size, "bytes")
    print("app.ico", (OUT / "app.ico").stat().st_size, "bytes")
    print("favicon.svg", (ROOT / "favicon.svg").stat().st_size, "bytes")


if __name__ == "__main__":
    main()

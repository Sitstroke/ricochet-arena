"""Render the favicon mark into the Windows icon and review previews."""
from io import BytesIO
from pathlib import Path

import cairosvg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
SOURCE = BUILD / "icon.svg"
SIZES = (256, 128, 64, 48, 32, 24, 16)


def render(size: int) -> Image.Image:
    data = cairosvg.svg2png(url=str(SOURCE), output_width=size, output_height=size)
    return Image.open(BytesIO(data)).convert("RGBA")


def main() -> None:
    images = {size: render(size) for size in SIZES}
    ordered = [images[size] for size in SIZES]
    images[256].save(
        BUILD / "icon.ico",
        format="ICO",
        sizes=[(size, size) for size in SIZES],
        append_images=ordered[1:],
    )
    images[256].save(BUILD / "icon.png")

    preview = Image.new("RGB", (860, 330), "#f7f6f1")
    draw = ImageDraw.Draw(preview)
    font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 18)
    x_positions = {256: 28, 64: 336, 32: 448, 16: 536}
    for size, x in x_positions.items():
        y = 46
        preview.paste(images[size], (x, y), images[size])
        draw.text((x, 310), f"{size} px", fill="#343832", font=font)
    draw.line((320, 32, 320, 298), fill="#d9d8cf", width=2)
    dark = Image.new("RGB", (238, 276), "#252928")
    preview.paste(dark, (594, 26))
    dark_icons = Image.new("RGB", (238, 276), "#252928")
    dark_icons.paste(images[64], (24, 26), images[64])
    dark_icons.paste(images[32], (112, 44), images[32])
    dark_icons.paste(images[16], (158, 52), images[16])
    preview.paste(dark_icons, (594, 26))
    draw.text((618, 310), "64 / 32 / 16 px", fill="#343832", font=font)
    preview.save(BUILD / "icon-preview.png")
    print(f"Wrote {BUILD / 'icon.ico'} ({len(SIZES)} sizes), icon.png, icon-preview.png")


if __name__ == "__main__":
    main()

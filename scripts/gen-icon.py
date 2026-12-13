"""Generate the BookmarkWall app icon and tray icon.

Run: python scripts/gen-icon.py
Outputs: build/icon.png, build/icon.ico, build/tray.png
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
SIZE = 1024


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def gradient_square(size: int) -> Image.Image:
    start = (96, 168, 255)
    end = (181, 123, 255)
    image = Image.new("RGB", (size, size))
    pixels = image.load()
    for y in range(size):
        for x in range(size):
            t = (x / size) * 0.6 + (y / size) * 0.4
            pixels[x, y] = (
                lerp(start[0], end[0], t),
                lerp(start[1], end[1], t),
                lerp(start[2], end[2], t),
            )
    return image


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def draw_bookmark(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], fill: tuple[int, int, int, int]) -> None:
    left, top, right, bottom = box
    notch = int((bottom - top) * 0.24)
    width = right - left
    points = [
        (left, top),
        (right, top),
        (right, bottom),
        (left + width // 2, bottom - notch),
        (left, bottom),
    ]
    draw.polygon(points, fill=fill)
    radius = max(8, int(width * 0.08))
    draw.rounded_rectangle((left, top, right, top + radius * 2), radius=radius, fill=fill)


def main() -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    scale = 2
    canvas_size = SIZE * scale
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))

    gradient = gradient_square(canvas_size).convert("RGBA")
    mask = rounded_mask(canvas_size, int(canvas_size * 0.22))
    canvas.paste(gradient, (0, 0), mask)

    overlay = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    # Soft highlight in the top-left corner.
    glow = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(
        (-canvas_size * 0.25, -canvas_size * 0.4, canvas_size * 0.62, canvas_size * 0.5),
        fill=(255, 255, 255, 58),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(canvas_size * 0.08))
    overlay.alpha_composite(glow)

    # Three translucent cards suggesting a wall of bookmarks.
    card_color = (255, 255, 255, 46)
    for index, (x, y, w, h) in enumerate(
        [
            (canvas_size * 0.18, canvas_size * 0.24, 0.24, 0.17),
            (canvas_size * 0.55, canvas_size * 0.20, 0.24, 0.17),
            (canvas_size * 0.20, canvas_size * 0.55, 0.24, 0.17),
        ]
    ):
        draw.rounded_rectangle(
            (
                canvas_size * x,
                canvas_size * y,
                canvas_size * (x + w),
                canvas_size * (y + h),
            ),
            radius=canvas_size * 0.022,
            fill=card_color if index != 1 else (255, 255, 255, 66),
        )

    # Main bookmark ribbon with a soft shadow.
    shadow = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    draw_bookmark(
        shadow_draw,
        (
            int(canvas_size * 0.355),
            int(canvas_size * 0.24),
            int(canvas_size * 0.645),
            int(canvas_size * 0.79),
        ),
        (6, 14, 30, 90),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(canvas_size * 0.018))
    overlay.alpha_composite(shadow)

    draw_bookmark(
        draw,
        (
            int(canvas_size * 0.365),
            int(canvas_size * 0.225),
            int(canvas_size * 0.635),
            int(canvas_size * 0.765),
        ),
        (255, 255, 255, 244),
    )
    # Small accent stripe inside the ribbon.
    draw.rounded_rectangle(
        (
            int(canvas_size * 0.435),
            int(canvas_size * 0.315),
            int(canvas_size * 0.565),
            int(canvas_size * 0.345),
        ),
        radius=canvas_size * 0.01,
        fill=(96, 140, 245, 170),
    )

    canvas.alpha_composite(overlay)
    canvas = canvas.resize((SIZE, SIZE), Image.LANCZOS)

    icon = canvas
    icon.save(BUILD / "icon.png")
    icon.save(
        BUILD / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    tray = icon.resize((64, 64), Image.LANCZOS)
    tray.save(BUILD / "tray.png")
    print(f"wrote {BUILD / 'icon.png'}, icon.ico, tray.png")


if __name__ == "__main__":
    main()

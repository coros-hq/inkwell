#!/usr/bin/env python3
"""Recolours the app icon into the built-in styles offered in Settings → Appearance.

Source: the 1024px image in src-tauri/icons/icon.icns (white feather on a dark tile).
Needs Pillow. Run from the repo root: python3 scripts/make-app-icons.py
"""
from PIL import Image, ImageChops

# id: (tile top, tile bottom, feather). Ids must match src/lib/appIcon.ts and lib.rs.
STYLES = {
    "paper": ("#fbf8f1", "#ece6da", "#1c1b18"),
    "midnight": ("#1f2a52", "#0c1124", "#dbe4ff"),
    "sunset": ("#ff9a5a", "#d6336c", "#ffffff"),
    "forest": ("#2f6b4f", "#143527", "#eef7e9"),
    "violet": ("#8b6cf0", "#4527a0", "#ffffff"),
    "blueprint": ("#2b7fd4", "#14508f", "#ffffff"),
    "gold": ("#26231d", "#0f0e0c", "#e6b85c"),
    "solarized": ("#0a4553", "#002b36", "#2aa198"),
}

src = Image.open("src-tauri/icons/icon.icns")
src.load()
src = src.convert("RGBA")
size = src.size
alpha = src.getchannel("A")
# How "feather" each pixel is: 0 on the dark tile, 255 on the white artwork.
glyph = src.convert("L").point(lambda v: max(0, min(255, round((v - 27) * 255 / 228))))
glyph = ImageChops.multiply(glyph, alpha)
top_y, bottom_y = alpha.getbbox()[1], alpha.getbbox()[3]

def save(image, name):
    image.resize((512, 512), Image.LANCZOS).save(f"src-tauri/icons/variants/{name}.png", optimize=True)

save(src, "classic")
for name, (top, bottom, ink) in STYLES.items():
    ramp = Image.linear_gradient("L").resize((size[0], bottom_y - top_y))
    mix = Image.new("L", size, 0)
    mix.paste(ramp, (0, top_y))
    mix.paste(255, (0, bottom_y, size[0], size[1]))
    tile = Image.composite(Image.new("RGBA", size, bottom), Image.new("RGBA", size, top), mix)
    tile = Image.composite(Image.new("RGBA", size, ink), tile, glyph)
    tile.putalpha(alpha)
    save(tile, name)

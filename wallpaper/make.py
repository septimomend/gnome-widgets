#!/usr/bin/env python3
"""Wallpapers matched to the widget's 'ink' theme (#1A1F3B, lines #8FB0D6). 1920x1080, dithered."""
import math, sys
from PIL import Image, ImageDraw, ImageChops

W, H = 1920, 1080
def hexrgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))

def gradient(top, bottom, vignette=0.0):
    t, b = hexrgb(top), hexrgb(bottom)
    img = Image.new('RGB', (W, H))
    px = img.load()
    cx, cy, rmax = W / 2, H * 0.45, math.hypot(W / 2, H / 2)
    for y in range(H):
        f = y / (H - 1)
        row = [t[i] + (b[i] - t[i]) * f for i in range(3)]
        for x in range(W):
            v = 1 - vignette * (math.hypot(x - cx, y - cy) / rmax) ** 2
            px[x, y] = tuple(int(c * v) for c in row)
    return img

def dither(img, sigma=3):
    """Faint grey noise (std ~sigma/2 levels) so the dark gradient does not band."""
    n = Image.effect_noise((W, H), sigma).convert('RGB')
    return Image.blend(img, ImageChops.add(img, n, 1, -128), 0.5)

def grid(img, step=38, color='#8FB0D6', a_minor=0.035, a_major=0.065):
    c = hexrgb(color)
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for i, x in enumerate(range(0, W, step)):
        d.line([(x, 0), (x, H)], fill=c + (int(255 * (a_major if i % 5 == 0 else a_minor)),))
    for i, y in enumerate(range(0, H, step)):
        d.line([(0, y), (W, y)], fill=c + (int(255 * (a_major if i % 5 == 0 else a_minor)),))
    return Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')

out = {
    'a-tysha.png': Image.new('RGB', (W, H), hexrgb('#151a32')),
    'b-sutinky.png': dither(gradient('#1c2244', '#0d1022', vignette=0.25)),
}
out['c-kreslennia.png'] = dither(grid(gradient('#1c2244', '#0d1022', vignette=0.25)))
for name, im in out.items():
    im.save(name, optimize=True); print(name)

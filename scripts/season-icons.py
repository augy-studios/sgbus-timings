#!/usr/bin/env python3
"""Draws the seasonal app icons from the bus face (main-site/sgbusicon1.png).

Four kinds, in step with the snow and fireworks (docs/season-icon-spec.md):
  snow      icy blue sky, falling flakes, a snowcap on the bus and a drift at its wheels
  newyear   a night sky with gold, pink and sky-blue bursts
  lunar     a red sky with gold bursts
  national  a night sky with red and white bursts

It writes:
  flutter/android/app/src/main/res/mipmap-*/ic_launcher_<kind>.png   the launcher icons
  flutter/assets/season/<kind>.png                                   512 px, the app's own icon
  main-site/images/season/<kind>.png                                 512 px, the site's logo
  main-site/images/season/<kind>-64.png                              the tab's icon

Run it from the repo root after changing the drawing: python3 scripts/season-icons.py
Needs Pillow and numpy. Never edit its output by hand.
"""

import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, 'main-site', 'sgbusicon1.png')
BG = np.array([204, 255, 204])
OUTLINE = np.array([31, 107, 61])
DENSITIES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}


def bus_layer():
    """The bus alone, on a clear background, with its anti-aliased edge kept."""
    im = Image.open(MASTER).convert('RGB')
    w, h = im.size
    marker = (255, 0, 255)
    filled = im.copy()
    ImageDraw.floodfill(filled, (0, 0), marker, thresh=40)
    outside = np.all(np.asarray(filled) == marker, axis=2)
    px = np.asarray(im).astype(float)
    # Pixels touching the outside are a blend of background and outline: how far each is from
    # the background, along the line to the outline, is how much bus it holds.
    near = np.asarray(Image.fromarray((outside * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    span = OUTLINE - BG
    t = ((px - BG) @ span) / float(span @ span)
    alpha = np.where(outside, 0.0, 1.0)
    edge = near & ~outside
    alpha[edge] = np.clip(t[edge], 0, 1)
    rgb = px.copy()
    rgb[edge] = OUTLINE
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA'), w, h


def gradient(w, h, top, bottom):
    t = np.linspace(0, 1, h)[:, None, None]
    col = np.array(top)[None, None, :] * (1 - t) + np.array(bottom)[None, None, :] * t
    return Image.fromarray(np.broadcast_to(col, (h, w, 3)).astype(np.uint8), 'RGB').convert('RGBA')


def burst(draw, cx, cy, r, colours, rays=12, inner=None, width=None, spin=0.0):
    """A firework: rays from the centre, each ending in a round spark, and an inner ring."""
    width = width or max(6, int(r * 0.09))
    for i in range(rays):
        a = spin + i * 2 * math.pi / rays
        col = colours[i % len(colours)]
        x0, y0 = cx + math.cos(a) * r * 0.32, cy + math.sin(a) * r * 0.32
        x1, y1 = cx + math.cos(a) * r * 0.82, cy + math.sin(a) * r * 0.82
        draw.line([(x0, y0), (x1, y1)], fill=col, width=width)
        for x, y in ((x0, y0), (x1, y1)):
            draw.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=col)
        s = width * 0.95
        ex, ey = cx + math.cos(a) * r, cy + math.sin(a) * r
        draw.ellipse([ex - s, ey - s, ex + s, ey + s], fill=col)
    ring = inner or colours[0]
    for i in range(rays):
        a = spin + (i + 0.5) * 2 * math.pi / rays
        x, y = cx + math.cos(a) * r * 0.5, cy + math.sin(a) * r * 0.5
        s = width * 0.6
        draw.ellipse([x - s, y - s, x + s, y + s], fill=ring)
    s = width * 0.9
    draw.ellipse([cx - s, cy - s, cx + s, cy + s], fill=ring)


def stars(draw, w, h, n, colour, seed, keep_out):
    rnd = random.Random(seed)
    placed = 0
    while placed < n:
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        if keep_out(x, y):
            continue
        s = rnd.uniform(w * 0.004, w * 0.008)
        draw.ellipse([x - s, y - s, x + s, y + s], fill=colour)
        placed += 1


def flake(draw, cx, cy, r, colour, width):
    """A six-armed snowflake with a pair of twigs on each arm."""
    for i in range(6):
        a = i * math.pi / 3 - math.pi / 2
        ex, ey = cx + math.cos(a) * r, cy + math.sin(a) * r
        draw.line([(cx, cy), (ex, ey)], fill=colour, width=width)
        for side in (-1, 1):
            bx, by = cx + math.cos(a) * r * 0.55, cy + math.sin(a) * r * 0.55
            b = a + side * math.pi / 4
            draw.line([(bx, by), (bx + math.cos(b) * r * 0.38, by + math.sin(b) * r * 0.38)], fill=colour, width=width)
        draw.ellipse([ex - width / 2, ey - width / 2, ex + width / 2, ey + width / 2], fill=colour)
    draw.ellipse([cx - width * 0.8, cy - width * 0.8, cx + width * 0.8, cy + width * 0.8], fill=colour)


def snow(bus, w, h):
    img = gradient(w, h, (178, 219, 255), (226, 242, 255))
    d = ImageDraw.Draw(img)
    white = (255, 255, 255, 255)
    # Flakes round the bus, big enough to read at the launcher's size.
    for fx, fy, fr in [(0.10, 0.12, 0.075), (0.90, 0.16, 0.06), (0.08, 0.50, 0.05), (0.92, 0.52, 0.07),
                       (0.30, 0.06, 0.035), (0.70, 0.07, 0.04), (0.12, 0.83, 0.04), (0.88, 0.85, 0.045)]:
        flake(d, fx * w, fy * h, fr * w, white, max(8, int(w * 0.012)))
    # A drift the bus stands in.
    d.ellipse([-0.2 * w, 0.83 * h, 1.2 * w, 1.35 * h], fill=(250, 253, 255, 255))
    img.alpha_composite(bus)
    # Snow on the roof, following its curve: traced from the bus's own outline, so it sits along
    # the top and bends down round the rounded corners, with a few drips over the edge.
    img.alpha_composite(roof_snow(bus, w, h, (196, 222, 245, 255), 0.012))
    img.alpha_composite(roof_snow(bus, w, h, white, 0.0))
    return img


def roof_snow(bus, w, h, colour, drop):
    """A layer of snow on the bus's roof, its shape taken from the bus's outline, moved down by
    [drop] (of the height) for the shade under it."""
    solid = np.asarray(bus)[:, :, 3] > 128
    cols = np.where(solid.any(axis=0))[0]
    top = np.full(w, h)
    top[cols] = solid[:, cols].argmax(axis=0)
    roof = top.min()
    # Only the roof and its rounded corners, not the mirrors further down the sides.
    reach = 0.075 * h
    on_roof = top < roof + reach
    ys = np.arange(h)[:, None]
    xs = np.arange(w)
    mid, half = xs[on_roof].mean(), (xs[on_roof].max() - xs[on_roof].min()) / 2
    # Deepest in the middle and thinning to nothing where the corners turn down the sides.
    bend = np.clip(1 - (top - roof) / reach, 0, 1)
    heap = 0.035 * h * (0.55 + 0.45 * np.sqrt(np.clip(1 - ((xs - mid) / half) ** 2, 0, 1))) * bend
    below = 0.03 * h * bend
    band = (ys >= top[None, :] - heap[None, :]) & (ys <= top[None, :] + below[None, :]) & on_roof[None, :]
    layer = Image.fromarray((band * 255).astype(np.uint8))
    d = ImageDraw.Draw(layer)
    for dx, dl in [(0.33, 0.06), (0.45, 0.04), (0.58, 0.055), (0.68, 0.035)]:
        x = int(dx * w)
        y = top[x] + below[x]
        r = 0.022 * w
        d.rectangle([x - r, y - r, x + r, y + dl * h - r], fill=255)
        d.ellipse([x - r, y + dl * h - 2 * r, x + r, y + dl * h], fill=255)
    # Soften the corners, as snow is round.
    soft = layer.filter(ImageFilter.GaussianBlur(w * 0.006)).point(lambda v: 255 if v > 128 else int(v * 2 * (v > 64)))
    out = Image.new('RGBA', (w, h), colour)
    out.putalpha(soft)
    shifted = Image.new('RGBA', (w, h))
    shifted.paste(out, (0, int(drop * h)))
    return shifted


def fireworks(bus, w, h, sky, colours, seed, star):
    img = gradient(w, h, *sky)
    d = ImageDraw.Draw(img)
    clear = lambda x, y: 0.15 * w < x < 0.85 * w and 0.12 * h < y < 0.9 * h
    stars(d, w, h, 26, star, seed, clear)
    burst(d, 0.15 * w, 0.15 * h, 0.17 * w, colours[0], rays=12, spin=0.1)
    burst(d, 0.86 * w, 0.13 * h, 0.14 * w, colours[1], rays=10, spin=0.3)
    burst(d, 0.09 * w, 0.62 * h, 0.09 * w, colours[2], rays=9, spin=0.2)
    burst(d, 0.92 * w, 0.58 * h, 0.1 * w, colours[0], rays=9, spin=0.5)
    img.alpha_composite(bus)
    return img


def main():
    bus, w, h = bus_layer()
    gold, amber = (255, 211, 77, 255), (255, 170, 51, 255)
    pink, sky = (255, 120, 180, 255), (110, 200, 255, 255)
    red, white = (237, 41, 57, 255), (255, 255, 255, 255)
    kinds = {
        'snow': snow(bus, w, h),
        'newyear': fireworks(bus, w, h, ((20, 27, 68), (48, 58, 120)),
                             [[gold, amber], [pink, (255, 180, 215, 255)], [sky, (180, 230, 255, 255)]], 1, (255, 240, 200, 255)),
        'lunar': fireworks(bus, w, h, ((176, 14, 34), (222, 52, 52)),
                           [[gold, amber], [gold, (255, 236, 160, 255)], [amber, gold]], 2, (255, 214, 120, 255)),
        'national': fireworks(bus, w, h, ((20, 27, 68), (48, 58, 120)),
                              [[red, white], [white, red], [red, (255, 140, 150, 255)]], 3, (255, 255, 255, 255)),
    }
    res = os.path.join(ROOT, 'flutter', 'android', 'app', 'src', 'main', 'res')
    for kind, img in kinds.items():
        img = img.convert('RGB')
        for density, size in DENSITIES.items():
            img.resize((size, size), Image.LANCZOS).save(os.path.join(res, f'mipmap-{density}', f'ic_launcher_{kind}.png'), optimize=True)
        for folder in (os.path.join(ROOT, 'flutter', 'assets', 'season'), os.path.join(ROOT, 'main-site', 'images', 'season')):
            os.makedirs(folder, exist_ok=True)
            img.resize((512, 512), Image.LANCZOS).save(os.path.join(folder, f'{kind}.png'), optimize=True)
        img.resize((64, 64), Image.LANCZOS).save(os.path.join(ROOT, 'main-site', 'images', 'season', f'{kind}-64.png'), optimize=True)
    print('drew', ', '.join(kinds))


if __name__ == '__main__':
    main()

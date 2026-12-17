"""Vẽ emoji động cho bot vào assets/. Cần Pillow và font Arial Bold: python scripts/build-emoji.py"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SIZE, SCALE, FRAMES = 128, 4, 24
OUT = Path(__file__).resolve().parent.parent / "assets"
WHITE = (255, 255, 255, 255)


def ease(t):
    t = min(max(t, 0), 1)
    return 1 - (1 - t) ** 3


def stroke(d, pts, progress, width):
    """Vẽ dần một nét gấp khúc, bo tròn đầu nét."""
    lengths = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    left = sum(lengths) * progress
    if left <= 0:
        return
    for a, b, n in zip(pts, pts[1:], lengths):
        k = min(left / n, 1)
        end = (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
        d.line([a, end], fill=WHITE, width=width)
        for x, y in (a, end):
            d.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=WHITE)
        left -= n
        if left <= 0:
            break


def frame(kind, i):
    s = SIZE * SCALE
    img = Image.new("RGBA", (s, s))
    d = ImageDraw.Draw(img)
    p = lambda x, y: (x * s, y * s)
    t = i / FRAMES
    pop = 1 + 0.09 * math.sin(math.pi * min(t / 0.4, 1))
    r, w = 0.44 * s * pop, int(0.11 * s)
    c = s / 2
    angle = dx = 0
    if kind == "unsure":
        d.polygon([p(0.5, 0.08), p(0.95, 0.88), p(0.05, 0.88)], fill=(250, 166, 26, 255))
        stroke(d, [p(0.5, 0.38), p(0.5, 0.6)], 1, int(0.09 * s))
        stroke(d, [p(0.5, 0.755), p(0.5, 0.757)], 1, int(0.1 * s))
        angle = 12 * math.sin(4 * math.pi * t)
    elif kind.isdigit():
        color = (240, 178, 50, 255) if kind == "10" else (88, 101, 242, 255)
        h = r * 0.98
        d.rounded_rectangle([c - h, c - h, c + h, c + h], radius=0.2 * s, fill=color)
        hop = 0.07 * s * abs(math.sin(2 * math.pi * min(t / 0.5, 1)))
        font = ImageFont.truetype("arialbd.ttf", int((0.52 if kind == "10" else 0.68) * s * pop))
        d.text((c, c - hop), kind, font=font, fill=WHITE, anchor="mm")
    else:
        color = (35, 165, 90, 255) if kind == "ok" else (237, 66, 69, 255)
        d.ellipse([c - r, c - r, c + r, c + r], fill=color)
        if kind == "ok":
            stroke(d, [p(0.29, 0.52), p(0.44, 0.67), p(0.72, 0.36)], ease(t / 0.4), w)
        else:
            stroke(d, [p(0.34, 0.34), p(0.66, 0.66)], ease(t / 0.2), w)
            stroke(d, [p(0.66, 0.34), p(0.34, 0.66)], ease((t - 0.18) / 0.2), w)
            if 0.4 < t < 0.8:
                dx = 0.04 * s * math.sin((t - 0.4) / 0.4 * 6 * math.pi)
    img = img.rotate(angle, Image.BICUBIC, translate=(dx, 0)).resize((SIZE, SIZE), Image.LANCZOS)
    # GIF chỉ có trong suốt hoặc đặc, nên cắt viền ở 50%.
    img.putalpha(img.getchannel("A").point(lambda a: 255 if a > 127 else 0))
    return img


OUT.mkdir(exist_ok=True)
for kind in ("ok", "bad", "unsure", *map(str, range(1, 11))):
    frames = [frame(kind, i) for i in range(FRAMES)]
    durations = [50] * FRAMES
    if kind != "unsure":
        durations[-1] = 700  # dừng ở hình hoàn chỉnh cho dễ nhìn
    path = OUT / f"noitu_{kind}.gif"
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=durations, loop=0, disposal=2)
    print(path.name, path.stat().st_size, "bytes")

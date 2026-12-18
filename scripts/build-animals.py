"""Vẽ 6 con vật bầu cua và bát xóc dạng emoji động vào assets/. Cần Pillow: python scripts/build-animals.py"""
import math
from pathlib import Path
from PIL import Image, ImageDraw

SIZE, SCALE, FRAMES = 128, 4, 20
S = SIZE * SCALE
OUT = Path(__file__).resolve().parent.parent / "assets"
INK = (45, 30, 25, 255)
LINE = int(0.028 * S)
WHITE = (255, 255, 255, 255)


def P(x, y):
    return (x * S, y * S)


def box(cx, cy, rx, ry):
    return [(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S]


def oval(d, cx, cy, rx, ry, fill, line=LINE):
    d.ellipse(box(cx, cy, rx, ry), fill=fill, outline=INK, width=line)


def poly(d, pts, fill, line=LINE):
    d.polygon([P(*q) for q in pts], fill=fill, outline=INK, width=line)


def bar(d, pts, width=LINE, fill=INK):
    """Nét gấp khúc bo tròn."""
    pts = [P(*q) for q in pts]
    d.line(pts, fill=fill, width=width, joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=fill)


def eye(d, cx, cy, r=0.035):
    oval(d, cx, cy, r, r * 1.15, INK, 1)
    oval(d, cx - r * 0.35, cy - r * 0.4, r * 0.35, r * 0.35, WHITE, 1)


def nai(d, t):
    brown, light = (196, 128, 70, 255), (245, 214, 170, 255)
    # gạc
    for side in (-1, 1):
        x = 0.5 + side * 0.13
        bar(d, [(x, 0.34), (x + side * 0.08, 0.14), (x + side * 0.16, 0.06)], int(0.035 * S), (130, 82, 45, 255))
        bar(d, [(x + side * 0.05, 0.22), (x + side * 0.17, 0.2)], int(0.03 * S), (130, 82, 45, 255))
        bar(d, [(x + side * 0.08, 0.14), (x + side * 0.02, 0.05)], int(0.03 * S), (130, 82, 45, 255))
    # tai
    for side in (-1, 1):
        poly(d, [(0.5 + side * 0.17, 0.38), (0.5 + side * 0.42, 0.33), (0.5 + side * 0.24, 0.5)], brown)
    oval(d, 0.5, 0.56, 0.24, 0.3, brown)
    oval(d, 0.5, 0.74, 0.15, 0.13, light)
    oval(d, 0.5, 0.68, 0.06, 0.04, INK, 1)
    for side in (-1, 1):
        eye(d, 0.5 + side * 0.1, 0.52)
    oval(d, 0.36, 0.42, 0.025, 0.025, light, 1)
    oval(d, 0.63, 0.4, 0.02, 0.02, light, 1)


def bau(d, t):
    gold, shade = (247, 168, 52, 255), (226, 132, 30, 255)
    poly(d, [(0.5, 0.17), (0.56, 0.07), (0.6, 0.1)], (120, 80, 40, 255))  # cuống
    d.ellipse(box(0.61, 0.11, 0.1, 0.05), fill=(90, 170, 80, 255), outline=INK, width=LINE)  # lá
    oval(d, 0.5, 0.67, 0.3, 0.27, gold)
    oval(d, 0.5, 0.3, 0.17, 0.15, gold)
    d.ellipse(box(0.5, 0.67, 0.3 - 0.03, 0.27 - 0.03), outline=shade, width=int(LINE * 0.6))
    # dây đỏ buộc eo
    d.rectangle(box(0.5, 0.44, 0.15, 0.03), fill=(220, 40, 50, 255), outline=INK, width=int(LINE * 0.7))
    poly(d, [(0.5, 0.44), (0.42, 0.56), (0.47, 0.57)], (220, 40, 50, 255), int(LINE * 0.7))
    poly(d, [(0.5, 0.44), (0.58, 0.56), (0.53, 0.57)], (220, 40, 50, 255), int(LINE * 0.7))
    oval(d, 0.4, 0.62, 0.05, 0.08, (255, 214, 140, 255), 1)  # bóng sáng


def ga(d, t):
    white, red, yellow = (255, 250, 240, 255), (225, 45, 45, 255), (250, 190, 40, 255)
    # đuôi
    for k, col in enumerate([(40, 120, 70, 255), (30, 90, 160, 255), (40, 120, 70, 255)]):
        a = math.radians(200 + k * 25)
        poly(d, [(0.3, 0.55), (0.3 + 0.28 * math.cos(a), 0.55 + 0.28 * math.sin(a)),
                 (0.3 + 0.2 * math.cos(a + 0.4), 0.55 + 0.2 * math.sin(a + 0.4))], col)
    bar(d, [(0.44, 0.82), (0.42, 0.95)], int(0.03 * S), yellow)
    bar(d, [(0.56, 0.82), (0.58, 0.95)], int(0.03 * S), yellow)
    oval(d, 0.48, 0.62, 0.25, 0.22, white)
    oval(d, 0.64, 0.36, 0.15, 0.15, white)
    for k in range(3):  # mào
        oval(d, 0.56 + k * 0.06, 0.2 - (k % 2) * 0.03, 0.045, 0.06, red)
    poly(d, [(0.77, 0.34), (0.9, 0.39), (0.77, 0.43)], yellow)
    oval(d, 0.75, 0.5, 0.035, 0.06, red)  # yếm
    eye(d, 0.68, 0.33)
    d.chord(box(0.45, 0.56, 0.14, 0.1), 0, 180, fill=(238, 228, 210, 255), outline=INK, width=int(LINE * 0.8))  # cánh


def ca(d, t):
    body, fin = (255, 140, 60, 255), (240, 90, 50, 255)
    flap = 0.05 * math.sin(2 * math.pi * t * 2)
    poly(d, [(0.25, 0.5), (0.05, 0.3 + flap), (0.1, 0.5), (0.05, 0.7 - flap)], fin)
    poly(d, [(0.45, 0.3), (0.55, 0.15), (0.68, 0.32)], fin)
    oval(d, 0.52, 0.5, 0.33, 0.22, body)
    for k in range(3):  # vảy
        d.arc(box(0.4 + k * 0.08, 0.5, 0.06, 0.09), 300, 60, fill=(200, 90, 30, 255), width=int(LINE * 0.6))
    poly(d, [(0.5, 0.58), (0.42, 0.72), (0.58, 0.64)], fin)
    eye(d, 0.72, 0.45, 0.045)
    d.arc(box(0.8, 0.56, 0.04, 0.03), 20, 160, fill=INK, width=int(LINE * 0.7))


def cua(d, t):
    red, dark = (232, 80, 50, 255), (190, 50, 35, 255)
    snap = 12 * (0.5 + 0.5 * math.sin(2 * math.pi * t * 2))
    for side in (-1, 1):
        for k in range(3):  # chân
            y = 0.6 + k * 0.08
            bar(d, [(0.5 + side * 0.22, y), (0.5 + side * 0.38, y + 0.04), (0.5 + side * 0.44, y + 0.12)],
                int(0.035 * S), dark)
        bar(d, [(0.5 + side * 0.2, 0.5), (0.5 + side * 0.32, 0.36)], int(0.045 * S), dark)  # tay
        cx = 0.5 + side * 0.33
        start = -90 + snap if side > 0 else 90 + snap
        d.pieslice(box(cx, 0.24, 0.13, 0.13), start, start + 330 - 2 * snap, fill=red, outline=INK, width=LINE)
        bar(d, [(0.5 + side * 0.09, 0.45), (0.5 + side * 0.11, 0.34)], int(0.025 * S))
        oval(d, 0.5 + side * 0.11, 0.32, 0.04, 0.04, WHITE)
        oval(d, 0.5 + side * 0.11, 0.32, 0.018, 0.018, INK, 1)
    oval(d, 0.5, 0.6, 0.27, 0.19, red)
    d.arc(box(0.5, 0.62, 0.08, 0.05), 20, 160, fill=INK, width=int(LINE * 0.8))
    oval(d, 0.39, 0.55, 0.04, 0.025, (255, 160, 130, 255), 1)


def tom(d, t):
    body, dark = (255, 130, 100, 255), (220, 85, 65, 255)
    # thân cong hình chữ C: vẽ từ đuôi lên đầu để đầu nằm trên cùng
    cx, cy, R = 0.52, 0.5, 0.24
    seg = [(math.radians(a), 0.075 + 0.01 * k) for k, a in enumerate(range(60, 230, 24))]
    tx, ty = cx + R * math.cos(seg[0][0]), cy + R * math.sin(seg[0][0])
    poly(d, [(tx, ty), (tx + 0.2, ty - 0.02), (tx + 0.14, ty + 0.1)], dark)
    poly(d, [(tx, ty), (tx + 0.12, ty + 0.16), (tx + 0.02, ty + 0.17)], dark)
    for k in range(4):  # chân
        a = math.radians(110 + k * 22)
        x, y = cx + (R - 0.08) * math.cos(a), cy + (R - 0.08) * math.sin(a)
        bar(d, [(x, y), (x + 0.06, y - 0.02)], int(0.02 * S), dark)
    for a, r in seg:
        oval(d, cx + R * math.cos(a), cy + R * math.sin(a), r, r, body)
    hx, hy = cx + R * math.cos(math.radians(228)) - 0.02, cy + R * math.sin(math.radians(228)) - 0.02
    wave = 0.03 * math.sin(2 * math.pi * t * 2)
    bar(d, [(hx + 0.08, hy - 0.08), (0.5, 0.06 + wave), (0.85, 0.08)], int(0.018 * S))
    bar(d, [(hx + 0.04, hy - 0.11), (0.42, 0.02 - wave), (0.7, 0.0)], int(0.018 * S))
    oval(d, hx, hy, 0.13, 0.11, body)
    poly(d, [(hx - 0.1, hy - 0.03), (hx - 0.2, hy - 0.1), (hx - 0.12, hy + 0.02)], dark)
    eye(d, hx + 0.02, hy - 0.02, 0.035)


def xoc(d, t):
    """Bát úp trên dĩa, dùng lúc đang xóc."""
    oval(d, 0.5, 0.8, 0.44, 0.12, (245, 243, 235, 255))
    oval(d, 0.5, 0.78, 0.32, 0.07, (205, 228, 245, 255), int(0.015 * S))
    red, gold = (200, 55, 45, 255), (245, 195, 60, 255)
    d.chord(box(0.5, 0.76, 0.34, 0.46), 180, 360, fill=red, outline=INK, width=LINE)
    d.arc(box(0.5, 0.76, 0.27, 0.36), 200, 340, fill=gold, width=int(0.03 * S))
    oval(d, 0.5, 0.3, 0.1, 0.04, gold)
    bar(d, [(0.17, 0.76), (0.83, 0.76)])


DRAW = {"nai": nai, "bau": bau, "ga": ga, "ca": ca, "cua": cua, "tom": tom, "xoc1": xoc, "xoc2": xoc, "xoc3": xoc}
MOTION = {  # (góc lắc, nhún lên xuống, lắc ngang)
    "nai": (8, 0.02, 0), "bau": (10, 0, 0), "ga": (6, 0.04, 0),
    "ca": (5, 0.02, 0.03), "cua": (0, 0.01, 0.05), "tom": (6, 0.03, 0),
    # 3 bát xóc mỗi bát một kiểu, để đặt cạnh nhau không lắc đều tăm tắp
    "xoc1": (8, 0.03, 0.04), "xoc2": (5, 0.05, 0.02), "xoc3": (10, 0.02, 0.05),
}
SPEED = {"xoc1": 4, "xoc2": 3, "xoc3": 5}  # số lần lắc mỗi vòng GIF, xóc nhanh hơn con vật
PHASE = {"xoc2": 0.3, "xoc3": 0.6}


def frame(kind, i):
    t = i / FRAMES
    img = Image.new("RGBA", (S, S))
    DRAW[kind](ImageDraw.Draw(img), t)
    angle, hop, side = MOTION[kind]
    k, p = SPEED.get(kind, 1), PHASE.get(kind, 0)
    wave = math.sin(2 * math.pi * (t * k + p))
    img = img.rotate(angle * wave, Image.BICUBIC, center=(S / 2, S * 0.9),
                     translate=(side * S * wave, -hop * S * abs(math.sin(2 * math.pi * (t * k + p)))))
    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    # GIF chỉ có trong suốt hoặc đặc, nên cắt viền ở 50%.
    img.putalpha(img.getchannel("A").point(lambda a: 255 if a > 127 else 0))
    return img


if __name__ == "__main__":
    import sys
    OUT.mkdir(exist_ok=True)
    for kind in DRAW:
        frames = [frame(kind, i) for i in range(FRAMES)]
        path = OUT / f"baucua_{kind}.gif"
        frames[0].save(path, save_all=True, append_images=frames[1:], duration=60, loop=0, disposal=2)
        print(path.name, path.stat().st_size, "bytes")
    if len(sys.argv) > 1:  # ảnh xem trước: python scripts/build-animals.py preview.png
        sheet = Image.new("RGBA", (SIZE * len(DRAW), SIZE * 2), (49, 51, 56, 255))
        for k, kind in enumerate(DRAW):
            for row, i in enumerate((0, FRAMES // 4)):
                f = frame(kind, i)
                sheet.paste(f, (k * SIZE, row * SIZE), f)
        sheet.resize((SIZE * 2 * len(DRAW), SIZE * 4), Image.NEAREST).save(sys.argv[1])

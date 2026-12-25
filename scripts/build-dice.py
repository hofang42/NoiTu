"""Vẽ 6 mặt xúc xắc cho tài xỉu: assets/taixiu_1.gif .. taixiu_6.gif. Cần Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw

SIZE, SCALE = 128, 4
SPOTS = {1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]}

for face, spots in SPOTS.items():
    big = SIZE * SCALE
    img = Image.new('RGB', (big, big), '#1e1e22')
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((8, 8, big - 8, big - 8), 96, fill=255)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((28, 28, big - 28, big - 28), 80, fill='#f7f7f5')
    # Mặt 1 và 4 chấm đỏ như xúc xắc châu Á.
    color = '#d32f2f' if face in (1, 4) else '#1e1e22'
    r = 62 if face == 1 else 42
    for s in spots:
        x, y = (big // 2 + (d - 1) * 132 for d in (s % 3, s // 3))
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)
    small = img.resize((SIZE, SIZE), Image.LANCZOS).quantize(63)
    alpha = mask.resize((SIZE, SIZE), Image.LANCZOS)
    out = small.point(lambda p: p)
    out.paste(255, mask=alpha.point(lambda a: 255 if a < 128 else 0))
    out.save(Path(__file__).parent.parent / 'assets' / f'taixiu_{face}.gif', transparency=255)

"""Vẽ ô chữ cho Wordle: assets/wd_<màu><chữ>.png và ô trống wd_empty.png. Cần Pillow và font Arial Bold."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SIZE, SCALE = 96, 4
OUT = Path(__file__).resolve().parent.parent / 'assets'
# g đúng chỗ, y sai chỗ, x không có, k phím chưa thử. Ô vàng chữ đen để người mù màu vẫn phân biệt với ô xanh.
COLORS = {'g': ('#3d9142', '#ffffff'), 'y': ('#f2c230', '#1e1e22'), 'x': ('#3f4045', '#a3a5ab'), 'k': ('#d5d7dc', '#1e1e22')}
big = SIZE * SCALE
font = ImageFont.truetype('arialbd.ttf', int(big * 0.68))


def tile(name, fill, letter='', ink=None, outline=None):
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((12, 12, big - 12, big - 12), 48, fill=fill, outline=outline, width=22)
    if letter:
        draw.text((big / 2, big / 2 + font.getmetrics()[1] * 0.02), letter.upper(), font=font, fill=ink, anchor='mm')
    img.resize((SIZE, SIZE), Image.LANCZOS).save(OUT / f'wd_{name}.png', optimize=True)


for state, (fill, ink) in COLORS.items():
    for c in 'abcdefghijklmnopqrstuvwxyz':
        tile(state + c, fill, c, ink)
tile('empty', None, outline='#6b6d75')

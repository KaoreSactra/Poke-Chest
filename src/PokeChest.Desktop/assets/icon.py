"""Ícone do app e da bandeja: o portal (dois arcos e uma estrela) num quadrado noturno.

Rodar:  python src/PokeChest.Desktop/assets/icon.py
Gera app.ico (16 a 256 px) e app.png. Cada tamanho é desenhado à parte, para o 16 px continuar legível.
"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
NIGHT, RED, GOLD, WHITE = (21, 23, 35, 255), (232, 62, 92, 255), (244, 197, 98, 255), (255, 255, 255, 255)


def draw(size):
    scale = 8  # desenha grande e reduz, para as curvas ficarem lisas
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    small = size <= 24
    pen.rounded_rectangle([0, 0, n - 1, n - 1], radius=n * 0.22, fill=NIGHT)

    margin = n * (0.09 if small else 0.13)
    width = int(n * (0.17 if small else 0.14))
    ring = [margin, margin, n - margin, n - margin]
    pen.arc(ring, 260, 20, fill=RED, width=width)   # arco de cima, à direita
    pen.arc(ring, 80, 200, fill=GOLD, width=width)  # arco de baixo, à esquerda

    c = n / 2
    reach, waist = n * (0.25 if small else 0.24), n * (0.075 if small else 0.055)
    pen.polygon([(c, c - reach), (c + waist, c - waist), (c + reach, c), (c + waist, c + waist),
                 (c, c + reach), (c - waist, c + waist), (c - reach, c), (c - waist, c - waist)], fill=WHITE)
    return image.resize((size, size), Image.LANCZOS)


images = [draw(size) for size in SIZES]
images[-1].save(os.path.join(HERE, "app.ico"), format="ICO", sizes=[(s, s) for s in SIZES], append_images=images[:-1])
images[-1].save(os.path.join(HERE, "app.png"))
print("ok")

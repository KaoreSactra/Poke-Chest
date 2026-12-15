"""Ícones do PokeChest no Switch, a partir do portal do app de PC (dois arcos e uma estrela).

Rodar:  python src/PokeChest.Switch/scripts/icone.py
Gera:
- icon.jpg (256x256): o ícone do .nro, copiado de src/PokeChest.Desktop/assets/app.png sobre o fundo noturno.
- romfs/icons/portal.png (48x48): o mesmo desenho em branco sobre transparente, para o app colorir com o tema.
- romfs/icons/portal_cor.png (64x64): o portal nas cores do PC (arcos vermelho e ouro, estrela branca), sem fundo,
  para a marca no topo das telas, como a do trilho do PC.
- romfs/icons/pokedex.png (48x48): ícone do item Pokédex no menu (aparelho com a lente), máscara branca.
- romfs/icons/garden.png (48x48): ícone do item Jardim no menu (árvore), máscara branca.
- romfs/splash.png (1280x720): a abertura, com o portal e o nome em Unbounded (precisa de romfs/fonts, ver fontes.py).
"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ORIGEM = os.path.join(HERE, "..", "..", "PokeChest.Desktop", "assets", "app.png")
NRO = os.path.join(HERE, "..", "icon.jpg")
MASCARA = os.path.join(HERE, "..", "romfs", "icons", "portal.png")
NIGHT = (21, 23, 35)
WHITE = (255, 255, 255, 255)
RED, GOLD = (232, 62, 92, 255), (244, 197, 98, 255)
COR = os.path.join(HERE, "..", "romfs", "icons", "portal_cor.png")
SPLASH = os.path.join(HERE, "..", "romfs", "splash.png")
TITULO = os.path.join(HERE, "..", "romfs", "fonts", "Unbounded-ExtraBold.ttf")


def icone_nro():
    png = Image.open(ORIGEM).convert("RGBA").resize((256, 256), Image.LANCZOS)
    fundo = Image.new("RGB", (256, 256), NIGHT)
    fundo.paste(png, (0, 0), png)  # cantos arredondados do PNG somem no fundo da mesma cor
    fundo.save(NRO, "JPEG", quality=95)


def portal(size, arco1=WHITE, arco2=WHITE, estrela=WHITE):
    # Mesmas proporções do icon.py do PC, sem o quadrado de fundo e com os arcos um pouco mais grossos.
    scale = 8
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    margin = n * 0.06
    width = int(n * 0.15)
    ring = [margin, margin, n - margin, n - margin]
    pen.arc(ring, 260, 20, fill=arco1, width=width)
    pen.arc(ring, 80, 200, fill=arco2, width=width)
    c = n / 2
    reach, waist = n * 0.27, n * 0.065
    pen.polygon([(c, c - reach), (c + waist, c - waist), (c + reach, c), (c + waist, c + waist),
                 (c, c + reach), (c - waist, c + waist), (c - reach, c), (c - waist, c - waist)], fill=estrela)
    return image.resize((size, size), Image.LANCZOS)


def splash():
    from PIL import ImageFont
    tela = Image.new("RGBA", (1280, 720), (12, 13, 20, 255))
    marca = portal(176, RED, GOLD)
    tela.paste(marca, ((1280 - 176) // 2, 190), marca)
    pen = ImageDraw.Draw(tela)
    fonte = ImageFont.truetype(TITULO, 56)
    largura = pen.textlength("PokeChest", font=fonte)
    pen.text(((1280 - largura) / 2, 410), "PokeChest", font=fonte, fill=(242, 241, 234, 255))
    tela.convert("RGB").save(SPLASH)


def pokedex(size=48):
    scale = 8
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    line = int(n * 0.09)
    pen.rounded_rectangle([n * 0.14, n * 0.06, n * 0.86, n * 0.94], radius=n * 0.14, outline=WHITE, width=line)
    pen.ellipse([n * 0.32, n * 0.2, n * 0.68, n * 0.56], fill=WHITE)
    pen.rectangle([n * 0.3, n * 0.68, n * 0.7, n * 0.68 + line], fill=WHITE)
    return image.resize((size, size), Image.LANCZOS)


def jardim(size=48):
    scale = 8
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    pen.ellipse([n * 0.16, n * 0.06, n * 0.84, n * 0.62], fill=WHITE)
    pen.rectangle([n * 0.43, n * 0.5, n * 0.57, n * 0.88], fill=WHITE)
    pen.rounded_rectangle([n * 0.12, n * 0.84, n * 0.88, n * 0.94], radius=n * 0.05, fill=WHITE)
    return image.resize((size, size), Image.LANCZOS)


def pclink(size=48):
    scale = 8
    n = size * scale
    image = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    pen = ImageDraw.Draw(image)
    line = int(n * 0.08)
    pen.rounded_rectangle([n * 0.08, n * 0.14, n * 0.92, n * 0.7], radius=n * 0.08, outline=WHITE, width=line)
    pen.rectangle([n * 0.44, n * 0.7, n * 0.56, n * 0.84], fill=WHITE)
    pen.rectangle([n * 0.28, n * 0.82, n * 0.72, n * 0.9], fill=WHITE)
    return image.resize((size, size), Image.LANCZOS)


icone_nro()
pclink().save(os.path.join(HERE, "..", "romfs", "icons", "pclink.png"))
jardim().save(os.path.join(HERE, "..", "romfs", "icons", "garden.png"))
pokedex().save(os.path.join(HERE, "..", "romfs", "icons", "pokedex.png"))
portal(48).save(MASCARA)
portal(64, RED, GOLD).save(COR)
splash()
print("icon.jpg, portal.png, portal_cor.png e splash.png gerados")

"""Fontes do app de PC (Outfit e Unbounded, licença OFL) convertidas para TTF, para o SDL_ttf do Switch.

Rodar (depois de `npm install` em web/):  python src/PokeChest.Switch/scripts/fontes.py
Lê os .woff (subconjunto latino) de web/node_modules/@fontsource e grava em romfs/fonts/, com as licenças.
O WOFF 1.0 é só um TTF com cada tabela comprimida em zlib: basta descomprimir e remontar o cabeçalho.
"""
import os
import shutil
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
FONTSOURCE = os.path.join(HERE, "..", "..", "..", "web", "node_modules", "@fontsource")
DESTINO = os.path.join(HERE, "..", "romfs", "fonts")

FONTES = {
    "Outfit-Regular.ttf": ("outfit", "outfit-latin-400-normal.woff"),
    "Outfit-Bold.ttf": ("outfit", "outfit-latin-700-normal.woff"),
    "Unbounded-ExtraBold.ttf": ("unbounded", "unbounded-latin-800-normal.woff"),
}


def woff_para_ttf(dados: bytes) -> bytes:
    assert dados[:4] == b"wOFF", "não é WOFF 1.0"
    flavor, _, num_tables = struct.unpack(">4sIH", dados[4:14])
    tabelas = []
    for i in range(num_tables):
        tag, offset, comp, orig, checksum = struct.unpack(">4sIIII", dados[44 + i * 20:64 + i * 20])
        bruto = dados[offset:offset + comp]
        tabelas.append((tag, checksum, zlib.decompress(bruto) if comp < orig else bruto))

    tabelas.sort(key=lambda t: t[0])
    maior = 1
    while maior * 2 <= num_tables:
        maior *= 2
    search_range = maior * 16
    entry_selector = maior.bit_length() - 1
    saida = bytearray(struct.pack(">4sHHHH", flavor, num_tables, search_range, entry_selector,
                                  num_tables * 16 - search_range))
    posicao = 12 + 16 * num_tables
    corpo = bytearray()
    for tag, checksum, tabela in tabelas:
        saida += struct.pack(">4sIII", tag, checksum, posicao + len(corpo), len(tabela))
        corpo += tabela + b"\0" * (-len(tabela) % 4)
    return bytes(saida + corpo)


os.makedirs(DESTINO, exist_ok=True)
for nome, (familia, arquivo) in FONTES.items():
    with open(os.path.join(FONTSOURCE, familia, "files", arquivo), "rb") as f:
        ttf = woff_para_ttf(f.read())
    with open(os.path.join(DESTINO, nome), "wb") as f:
        f.write(ttf)
for familia, licenca in (("outfit", "OFL-Outfit.txt"), ("unbounded", "OFL-Unbounded.txt")):
    shutil.copyfile(os.path.join(FONTSOURCE, familia, "LICENSE"), os.path.join(DESTINO, licenca))
print("fontes geradas em romfs/fonts")

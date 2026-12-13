"""Cenários dos jardins: 4 biomas x 4 horários, 640x360, luz vindo de cima à direita.

Rodar:  python pixel-art/jardins/build.py
Gera web/public/gardens/<bioma>-<horario>.png (1x). A tela amplia sempre em escala inteira.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.expanduser("~"), ".claude", "skills", "pixel-art-studio", "scripts"))
from pixelstudio import Sprite, mix  # noqa: E402

W, H, HZ = 640, 360, 150  # HZ: linha do horizonte
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "web", "public", "gardens")
SUN = (500, 48)

PERIODS = {
    "manha": dict(sky=["#6a9fd4", "#86b6dd", "#a8cbe2", "#cfd9dc", "#efd9c4", "#f8c9a2"],
                  light=(1.0, 0.91, 0.9, 6, 0, 4), cloud=("#d9bcc4", "#f6e0d4", "#fff6ea"), orb=("#f6c566", "#ffe9a8", "#fffbe0")),
    "dia": dict(sky=["#3f86d2", "#54a0e0", "#72b9ea", "#97d0f0", "#bfe3f2", "#dcf0f1"],
                light=(1.0, 1.0, 1.0, 0, 0, 0), cloud=("#b9d3ee", "#e4f0fa", "#ffffff"), orb=("#f7cf52", "#ffe783", "#fffbd6")),
    "tarde": dict(sky=["#35367a", "#5a4690", "#92548f", "#cf6683", "#ee8a6c", "#f9bd6e"],
                  light=(1.0, 0.74, 0.72, 8, 0, 18), cloud=("#8c4f80", "#d9747c", "#ffb38a"), orb=("#f2714a", "#ffad55", "#ffe59a")),
    "noite": dict(sky=["#0a0e26", "#0f1533", "#151e42", "#1d2a54", "#283866", "#344878"],
                  light=(0.3, 0.44, 0.72, 6, 10, 30), cloud=("#1d2750", "#2a3766", "#3b4b80"), orb=("#b9b7a6", "#e8e5d0", "#fbfae8")),
}


class Scene:
    def __init__(self, period, seed):
        self.period = period
        self.p = PERIODS[period]
        self.night = period == "noite"
        self.s = Sprite(W, H, snap=False)
        self.r = random.Random(seed)

    def c(self, color):
        """A cor sob a luz do horário."""
        # Multiplica cada canal e soma um pouco: escurece e tinge sem apagar o contraste.
        rm, gm, bm, ra, ga, ba = self.p["light"]
        r, g, b = (int(color[i:i + 2], 16) for i in (1, 3, 5))
        return "#%02x%02x%02x" % (min(255, round(r * rm + ra)), min(255, round(g * gm + ga)), min(255, round(b * bm + ba)))

    # ---------- formas básicas ----------
    def px(self, x, y, color, raw=False):
        if 0 <= x < W and 0 <= y < H:
            self.s.px(int(x), int(y), color if raw else self.c(color))

    def rect(self, x0, y0, x1, y1, color, raw=False):
        if x1 < 0 or y1 < 0 or x0 >= W or y0 >= H:
            return
        self.s.rect(max(0, int(x0)), max(0, int(y0)), min(W - 1, int(x1)), min(H - 1, int(y1)),
                    color if raw else self.c(color))

    def poly(self, points, color, raw=False):
        self.s.polygon([(int(x), int(y)) for x, y in points], color if raw else self.c(color))

    def blob(self, cx, cy, rx, ry, color, raw=False):
        """Elipse preenchida, linha a linha (bordas limpas em qualquer tamanho)."""
        for dy in range(-int(ry), int(ry) + 1):
            half = int(round(rx * math.sqrt(max(0, 1 - (dy * dy) / (ry * ry + 0.25)))))
            self.rect(cx - half, cy + dy, cx + half, cy + dy, color, raw)

    def speckle(self, x0, y0, x1, y1, color, n):
        for _ in range(n):
            x, y = self.r.randint(x0, x1), self.r.randint(y0, y1)
            self.rect(x, y, x + self.r.choice((1, 1, 2)), y, color)

    # ---------- céu ----------
    def sky(self):
        self.s.gradient_dither(0, 0, W - 1, HZ + 8, self.p["sky"], axis="v")
        if self.night:
            for _ in range(230):
                x, y = self.r.randrange(W), self.r.randrange(HZ - 20)
                self.px(x, y, self.r.choice(("#7f8cc0", "#aab4de", "#ffffff")), raw=True)
            for _ in range(14):
                x, y = self.r.randrange(W), self.r.randrange(90)
                for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                    self.px(x + dx, y + dy, "#ffffff" if (dx, dy) == (0, 0) else "#8e9cd0", raw=True)
        rim, body, core = self.p["orb"]
        x, y = SUN
        if self.night:
            self.blob(x, y, 17, 17, rim, raw=True)
            self.blob(x + 2, y - 2, 14, 14, body, raw=True)
            for dx, dy, r in ((-6, -3, 3), (4, 5, 4), (7, -6, 2), (-3, 8, 2)):
                self.blob(x + dx, y + dy, r, r, rim, raw=True)
                self.blob(x + dx + 1, y + dy - 1, r - 1, r - 1, mix(rim, body, 0.5), raw=True)
        else:
            halo = self.p["sky"][3]
            for radius in (27, 22):
                for a in range(0, 360, 6 if radius == 22 else 12):
                    self.px(x + radius * math.cos(math.radians(a)), y + radius * math.sin(math.radians(a)),
                            mix(halo, body, 0.45), raw=True)
            self.blob(x, y, 17, 17, rim, raw=True)
            self.blob(x + 1, y - 1, 14, 14, body, raw=True)
            self.blob(x + 4, y - 4, 7, 7, core, raw=True)

    def cloud(self, cx, base, scale):
        """Nuvem cumulus: base reta, gomos com sombra embaixo e luz no alto à direita."""
        shade, mid, light = self.p["cloud"]
        puffs = [(-34, -4, 13), (-18, -13, 18), (4, -20, 22), (26, -11, 17), (42, -3, 11)]
        puffs = [(cx + dx * scale, base + dy * scale, r * scale) for dx, dy, r in puffs]
        for color, ox, oy, shrink in ((shade, 0, 0, 1.0), (mid, 2, -3, 0.86), (light, 5, -6, 0.55)):
            for px_, py_, r in puffs:
                rr = r * shrink
                for dy in range(-int(rr), int(rr) + 1):
                    y = int(py_ + oy * scale + dy)
                    if y > base:
                        continue
                    half = int(math.sqrt(max(0, rr * rr - dy * dy)))
                    self.rect(px_ + ox * scale - half, y, px_ + ox * scale + half, y, color, raw=True)
        self.rect(cx - 42 * scale, base - 1, cx + 48 * scale, base, shade, raw=True)

    # ---------- relevo ----------
    def mountains(self, peaks, light, dark, snow=None, base=HZ):
        for x, top, half in peaks:
            self.poly([(x - half, base), (x, top), (x + half, base)], light)
            # face em sombra (esquerda), com a crista irregular
            ridge = [(x, top)]
            for i in range(1, 6):
                t = i / 5
                ridge.append((x + self.r.randint(-5, 9) * (1 - t * 0.3), top + (base - top) * t))
            self.poly([(x - half, base)] + ridge, dark)
            if snow:
                cap = (base - top) * 0.34
                edge = cap * half / (base - top)
                zig = [(x - edge, top + cap)]
                for i in range(1, 6):
                    zig.append((x - edge + i * edge * 2 / 6, top + cap + (7 if i % 2 else -3)))
                self.poly([(x, top)] + zig + [(x + edge, top + cap)], snow[0])
                self.poly([(x, top), (x - edge, top + cap), (x - edge * 0.45, top + cap + 6), (x, top + cap * 0.55)], snow[1])

    def hills(self, y, amp, color, rim, seed):
        rr = random.Random(seed)
        phase = rr.random() * 6
        for x in range(W):
            top = int(y - amp * (0.55 * math.sin(x / 71 + phase) + 0.45 * math.sin(x / 29 + phase * 2)))
            self.rect(x, top, x, HZ + 6, color)
            self.rect(x, top, x, top + 1, rim)

    # ---------- vegetação ----------
    def pine(self, x, base, h, tones, snow=False):
        dark, mid, light = tones
        self.rect(x - 1, base - h // 6, x + 1, base, "#5a3b2e")
        tiers = max(3, h // 9)
        for t in range(tiers):
            y1 = base - h // 8 - t * (h - h // 8) // (tiers + 1)
            y0 = y1 - (h - h // 8) // tiers - 3
            half = max(3, int(h * 0.3 * (1 - t / (tiers + 0.7))))
            self.poly([(x, y0), (x - half, y1), (x - half // 3, y1 - 2), (x, y1 + 1), (x + half // 3, y1 - 2), (x + half, y1)], mid)
            self.poly([(x, y0), (x - half, y1), (x - half // 3, y1 - 2), (x, y1 - 3)], dark)
            self.poly([(x + 1, y0 + 2), (x + half - 2, y1 - 1), (x + half // 3, y1 - 3)], light)
            if snow:
                self.poly([(x, y0), (x + half * 0.55, y0 + (y1 - y0) * 0.6), (x + 1, y0 + (y1 - y0) * 0.45),
                           (x - half * 0.55, y0 + (y1 - y0) * 0.6)], "#eef5fd")
                self.rect(x - half + 1, y1 - 1, x - half + 4, y1 - 1, "#cfdcf0")

    def oak(self, x, base, r, tones):
        dark, mid, light, glint = tones
        self.blob(x - 3, base, r, max(3, r // 4), "#3f7a38")  # sombra no chão
        self.poly([(x - r // 5, base), (x - r // 8, base - r), (x + r // 8, base - r), (x + r // 5, base)], "#7a4e35")
        self.poly([(x - r // 5, base), (x - r // 8, base - r), (x - 1, base - r), (x - 1, base)], "#57362a")
        cy = base - r - r // 2
        clumps = [(-r * .62, r * .22, .62), (r * .62, r * .2, .6), (0, r * .28, .75),
                  (-r * .36, -r * .34, .66), (r * .34, -r * .36, .64), (0, -r * .08, .82), (0, -r * .66, .5)]
        for dx, dy, k in clumps:
            self.blob(x + dx, cy + dy, r * k, r * k * .86, dark)
        for dx, dy, k in clumps:
            self.blob(x + dx + r * .09, cy + dy - r * .11, r * k * .74, r * k * .6, mid)
        for dx, dy, k in clumps[1:]:
            self.blob(x + dx + r * .2, cy + dy - r * .24, r * k * .4, r * k * .28, light)
        for _ in range(r * 3):
            a, d = self.r.random() * 6.28, self.r.random() ** .5
            lx, ly = x + math.cos(a) * d * r * 1.05, cy + math.sin(a) * d * r * .85
            color = glint if lx > x and ly < cy else dark if ly > cy else mid
            self.rect(lx, ly, lx + 1, ly, color)

    def bush(self, x, y, r, tones, berry=None):
        dark, mid, light = tones
        for dx, k in ((-r * .7, .7), (r * .7, .66), (0, 1.0)):
            self.blob(x + dx, y - r * k * .45, r * k, r * k * .65, dark)
        for dx, k in ((-r * .6, .5), (r * .75, .46), (r * .1, .72)):
            self.blob(x + dx, y - r * k * .72, r * k * .7, r * k * .4, mid)
        for _ in range(r):
            self.rect(x + self.r.randint(-r, r), y - self.r.randint(r // 3, r), x + self.r.randint(-r, r) * 0 + x * 0, y, mid) if False else None
        for _ in range(r):
            lx, ly = x + self.r.randint(-r // 2, r), y - self.r.randint(r // 2, max(r // 2 + 1, r))
            self.rect(lx, ly, lx + 1, ly, light)
        if berry:
            for _ in range(max(4, r // 3)):
                bx, by = x + self.r.randint(-r, r), y - self.r.randint(2, r)
                self.rect(bx, by, bx + 1, by + 1, berry)
                self.px(bx + 1, by, "#ffd9cf")

    def tuft(self, x, y, size, dark, light):
        for dx, h, col in ((-3, 2, dark), (-1, 4, light), (1, 3, dark), (3, 2, light)):
            self.rect(x + dx * size // 2, y - h * size // 2, x + dx * size // 2, y, col)
        self.rect(x - 2 * size // 2, y + 1, x + 2 * size // 2, y + 1, dark)

    def flower(self, x, y, petal, size=2):
        self.rect(x, y, x, y + size + 1, "#3d7a36")
        self.px(x - 1, y + size, "#5a9d44")
        for dx, dy in ((-size, 0), (size, 0), (0, -size), (0, size)):
            self.blob(x + dx, y - 1 + dy, max(1, size - 1), max(1, size - 1), petal)
        self.rect(x, y - 2, x + 1, y - 1, "#f2a83a")

    def rock(self, x, y, r, tones=("#5e6478", "#8b93a5", "#c3cbd6")):
        dark, mid, light = tones
        self.blob(x - 2, y + 1, r + 2, max(2, r // 3), "#45704a")
        self.poly([(x - r, y), (x - r * .7, y - r * .7), (x - r * .1, y - r), (x + r * .65, y - r * .75), (x + r, y)], mid)
        self.poly([(x - r, y), (x - r * .7, y - r * .7), (x - r * .1, y - r), (x - r * .25, y - r * .2), (x - r * .35, y)], dark)
        self.poly([(x - r * .05, y - r * .96), (x + r * .6, y - r * .72), (x + r * .25, y - r * .52)], light)

    # ---------- chão e água ----------
    def ground(self, base, dark, light, blade_dark, blade_light, tufts=260):
        self.rect(0, HZ, W - 1, H - 1, base)
        for _ in range(46):  # manchas largas, achatadas pela perspectiva
            y = self.r.randint(HZ + 8, H - 4)
            k = (y - HZ) / (H - HZ)
            self.blob(self.r.randrange(W), y, 14 + 46 * k, 2 + 7 * k, self.r.choice((dark, light)))
        for _ in range(tufts):
            y = self.r.randint(HZ + 6, H - 3)
            k = (y - HZ) / (H - HZ)
            x = self.r.randrange(W)
            if k < .25:
                self.rect(x, y, x + 1, y, self.r.choice((blade_dark, blade_light)))
            else:
                self.tuft(x, y, 2 if k < .7 else 3, blade_dark, blade_light)

    def pond(self, cx, cy, rx, ry, bank, water, shine, stones=True):
        deep, mid, light = water
        self.blob(cx, cy + 2, rx + 7, ry + 5, bank[0])
        self.blob(cx, cy, rx + 4, ry + 3, bank[1])
        self.blob(cx, cy, rx, ry, deep)
        self.blob(cx, cy + 3, rx - 4, ry - 4, mid)
        self.blob(cx + rx // 8, cy + ry // 3, rx // 2, ry // 3, light)
        for _ in range(16):
            x, y = cx + self.r.randint(-rx + 12, rx - 26), cy + self.r.randint(-ry + 4, ry - 4)
            self.rect(x, y, x + self.r.randint(4, 14), y, shine)
        if stones:
            for i in range(17):
                a = i / 17 * 6.28 + self.r.random() * .2
                if math.sin(a) < -0.15 or i % 3 == 0:
                    self.rock(int(cx + math.cos(a) * (rx + 5)), int(cy + math.sin(a) * (ry + 4) + 3), self.r.randint(4, 7))

    def lily(self, x, y, r=9):
        self.blob(x, y, r, r // 3 + 1, "#2f6b46")
        self.blob(x + 1, y - 1, r - 2, r // 3, "#5aa45a")
        self.poly([(x, y), (x + r, y - 2), (x + r, y + 1)], "#2f6b46")
        self.blob(x - 2, y - 3, 3, 2, "#f39ac0")
        self.rect(x - 2, y - 5, x - 1, y - 4, "#ffd7e8")

    def fence(self, x0, x1, y, snow=False, gap=None):
        step = 30
        for x in range(x0, x1, step):
            if gap and gap[0] <= x <= gap[1]:
                continue
            if x + step < x1 and not (gap and gap[0] <= x + step <= gap[1]):
                for ry in (y - 14, y - 6):
                    self.rect(x + 4, ry, x + step - 1, ry + 2, "#a9714a")
                    self.rect(x + 4, ry + 3, x + step - 1, ry + 3, "#6b4230")
                    if snow:
                        self.rect(x + 5, ry - 1, x + step - 3, ry - 1, "#eef5fd")
            self.rect(x - 1, y + 1, x + 6, y + 2, "#3f7038" if not snow else "#b9cbe4")
            self.rect(x, y - 20, x + 4, y, "#96603f")
            self.rect(x, y - 20, x + 1, y, "#6b4230")
            self.rect(x + 3, y - 19, x + 4, y - 1, "#c08a5c")
            self.rect(x, y - 21, x + 4, y - 20, "#eef5fd" if snow else "#d9a776")

    def path(self, base_dark, base, pebble):
        left, right = [], []
        for i in range(25):
            t = i / 24
            y = HZ + 8 + t * (H - HZ - 8)
            cx = 262 + math.sin(t * 4.1) * 46 * (0.4 + t)
            half = 5 + t * t * 40
            left.append((cx - half, y))
            right.append((cx + half, y))
        self.poly([(x - 4, y) for x, y in left] + [(x + 4, y) for x, y in reversed(right)], base_dark)
        self.poly(left + list(reversed(right)), base)
        for _ in range(150):
            i = self.r.randrange(2, 24)
            x = self.r.uniform(left[i][0] + 3, max(left[i][0] + 4, right[i][0] - 3))
            y = left[i][1] + self.r.randint(-4, 4)
            self.rect(x, y, x + 1 + i // 12, y, self.r.choice((base_dark, pebble)))

    def save(self, name):
        os.makedirs(OUT, exist_ok=True)
        self.s.save_png(os.path.join(OUT, f"{name}-{self.period}.png"))


GREENS = ("#1f4a3c", "#2f6b44", "#4a9248")
OAK = ("#20543c", "#347a42", "#5aa348", "#a6d65a")


def prado(s):
    s.sky()
    s.cloud(112, 72, 1.0)
    s.cloud(330, 46, .7)
    s.cloud(588, 104, .62)
    s.mountains([(70, 92, 130), (210, 70, 150), (430, 86, 160), (590, 66, 140)], "#8aa3cc", "#6c84b4", ("#eef4fc", "#b9c9e4"))
    s.hills(128, 9, "#6c9c8c", "#86b49c", 3)
    s.hills(142, 7, "#4f8a68", "#6aa878", 8)
    for x in range(4, W, 13):
        s.pine(x + s.r.randint(-4, 4), HZ + 2 + s.r.randint(0, 3), s.r.randint(17, 32), GREENS)
    s.ground("#6fb14c", "#64a546", "#7cbd53", "#4f8f3c", "#98cf5e")
    s.rect(0, HZ, W - 1, HZ + 3, "#4c8a42")
    s.path("#b9935f", "#dcba84", "#f0d6a4")
    s.fence(8, W, 178, gap=(230, 300))
    s.pond(452, 222, 82, 27, ("#4d8a3e", "#c8a671"), ("#2f78ad", "#48a0cb", "#7cc8dc"), "#d6f4fb")
    s.lily(412, 224)
    s.lily(490, 236, 7)
    s.oak(96, 196, 40, OAK)
    s.oak(584, 184, 28, OAK)
    s.bush(152, 200, 14, ("#27603c", "#3f8a44", "#7cbc50"), "#dc4b4b")
    s.rock(352, 262, 11)
    s.rock(366, 265, 6)
    petals = ("#fff3f0", "#ffd25a", "#f39ac0", "#b9a2f2")
    for cx, cy in ((128, 252), (196, 318), (350, 200), (548, 270), (596, 322), (66, 300), (420, 340), (320, 300), (172, 232)):
        petal = s.r.choice(petals)
        for _ in range(6):
            s.flower(cx + s.r.randint(-20, 20), cy + s.r.randint(-8, 9), petal, 2 if cy > 240 else 1)
    s.bush(52, 362, 34, ("#1f5236", "#347a40", "#63a84a"), "#ffd25a")
    s.bush(596, 366, 38, ("#1f5236", "#347a40", "#63a84a"), "#f39ac0")


def praia(s):
    s.sky()
    s.cloud(96, 88, .9)
    s.cloud(372, 56, .8)
    s.cloud(598, 118, .55)
    # mar
    bands = [(HZ, "#2b6fa6"), (HZ + 9, "#2f86b6"), (HZ + 22, "#38a0c0"), (HZ + 38, "#54bcc6"), (HZ + 54, "#86d6cc")]
    for i, (y, color) in enumerate(bands):
        s.rect(0, y, W - 1, (bands[i + 1][0] if i + 1 < len(bands) else HZ + 78), color)
    # ilha e veleiro ao longe
    s.blob(188, HZ, 44, 9, "#3f7a62")
    s.blob(202, HZ - 5, 24, 9, "#4f9268")
    s.rect(140, HZ + 1, 240, HZ + 8, "#2b6fa6")
    s.rect(160, HZ, 216, HZ, "#e8d8a6")
    s.rect(389, HZ - 25, 390, HZ, "#6b4230")
    s.poly([(392, HZ - 24), (392, HZ - 4), (408, HZ - 4)], "#fbf6ea")
    s.poly([(387, HZ - 20), (387, HZ - 4), (376, HZ - 4)], "#e8a48a")
    s.poly([(372, HZ), (412, HZ), (405, HZ + 5), (378, HZ + 5)], "#8a4f3a")
    for _ in range(170):
        x, y = s.r.randrange(W), s.r.randint(HZ + 3, HZ + 62)
        s.rect(x, y, x + s.r.randint(2, 9), y, "#8fd4e4" if y < HZ + 30 else "#c8f2ea")
    for x, c in ((SUN[0] - 12, 0), (SUN[0] + 4, 1), (SUN[0] - 6, 2), (SUN[0] + 14, 3), (SUN[0] - 18, 4)):
        s.rect(x - 8, HZ + 6 + c * 9, x + 12, HZ + 6 + c * 9, s.p["orb"][1], raw=True)
    # areia, espuma e areia molhada
    def shore(x):
        return int(HZ + 64 + 7 * math.sin(x / 47) + 3 * math.sin(x / 19 + 1))
    for x in range(W):
        y = shore(x)
        s.rect(x, y, x, H - 1, "#ecd59a")
        s.rect(x, y, x, y + 9, "#c9ac78")
        s.rect(x, y + 10, x, y + 12, "#dcc08a")
        s.rect(x, y - 3, x, y, "#f4fffb")
        if (x // 7) % 2:
            s.rect(x, y - 9, x, y - 8, "#d8f6f0")
    for _ in range(95):  # ondulações e grãos
        x, y = s.r.randrange(W), s.r.randint(HZ + 90, H - 4)
        s.rect(x, y, x + s.r.randint(5, 15), y, "#dfc484")
        s.rect(x + 2, y + 1, x + s.r.randint(4, 9), y + 1, "#f7e6b4")
    s.speckle(0, HZ + 86, W - 1, H - 1, "#d3b577", 300)
    s.speckle(0, HZ + 86, W - 1, H - 1, "#fbeec4", 200)
    for x, y, r in ((560, 214, 15), (582, 216, 9), (40, 226, 8)):
        s.rock(x, y, r, ("#4d5570", "#737e98", "#aeb9ca"))
        s.rect(x - r - 3, y + 1, x + r + 3, y + 2, "#f4fffb")

    def palm(x, base, height, lean):
        s.blob(x - 8, base, 26, 5, "#cdae74")
        top = (x + lean, base - height)
        for i in range(height):
            t = i / height
            cx = x + lean * t * t
            w = 5 - int(t * 2)
            s.rect(cx - w, base - i, cx + w, base - i, "#b07c4e" if i % 7 > 1 else "#7d5236")
            s.rect(cx - w, base - i, cx - w + 2, base - i, "#7d5236")
        for dx, dy, droop in ((-62, -6, 30), (-44, -30, 14), (-8, -40, 8), (34, -32, 14), (58, -8, 30), (-30, 8, 34), (30, 10, 32)):
            pts_top, pts_bot = [], []
            for i in range(13):
                t = i / 12
                px_ = top[0] + dx * t
                py_ = top[1] + dy * t + droop * t * t
                thick = math.sin(t * math.pi) * 8 + .5
                pts_top.append((px_, py_ - thick * .35))
                pts_bot.append((px_, py_ + thick * (1.0 if i % 2 else .55)))
            s.poly(pts_top + pts_bot[::-1], "#2f7a40" if dy > -10 else "#3f9448")
            for i in range(12):
                s.rect(pts_top[i][0], pts_top[i][1], pts_top[i + 1][0], pts_top[i][1], "#86c850")
        for dx, dy in ((-6, 4), (4, 6), (0, -1)):
            s.blob(top[0] + dx, top[1] + dy, 5, 5, "#6e4526")
            s.blob(top[0] + dx + 1, top[1] + dy - 1, 2, 2, "#a5713f")

    palm(84, 262, 100, 30)
    palm(590, 238, 74, -26)
    # guarda-sol e toalha
    s.poly([(440, 258), (520, 252), (532, 276), (450, 282)], "#e8645a")
    for k in range(3):
        s.poly([(462 + k * 26, 257 - k * 2), (472 + k * 26, 256 - k * 2), (484 + k * 26, 280 - k * 2), (474 + k * 26, 281 - k * 2)], "#fbf0e0")
    s.rect(484, 196, 486, 262, "#e8e0d0")
    s.poly([(436, 206), (462, 188), (486, 182), (512, 188), (536, 206), (511, 200), (486, 206), (461, 200)], "#e8645a")
    s.poly([(462, 188), (486, 182), (486, 206), (461, 200)], "#fbf0e0")
    s.poly([(512, 188), (536, 206), (511, 200)], "#c84a52")
    # balde, estrela e conchas
    s.poly([(176, 300), (196, 300), (193, 316), (179, 316)], "#4f8fd0")
    s.rect(175, 298, 197, 300, "#8fc4ee")
    for x, y in ((250, 330), (356, 284)):
        s.poly([(x, y - 9), (x + 3, y - 3), (x + 10, y - 2), (x + 4, y + 2), (x + 6, y + 9), (x, y + 5),
                (x - 6, y + 9), (x - 4, y + 2), (x - 10, y - 2), (x - 3, y - 3)], "#ee7b58")
        s.speckle(x - 4, y - 3, x + 4, y + 4, "#ffc09a", 9)
    for x, y in ((130, 334), (300, 262), (420, 326), (548, 306), (214, 258), (608, 348), (44, 290)):
        s.blob(x, y, 4, 3, "#fbf3e8")
        s.rect(x - 3, y + 2, x + 3, y + 3, "#d9a892")
        for dx in (-2, 0, 2):
            s.rect(x + dx, y - 2, x + dx, y + 1, "#e8c4b0")
    for x, y in ((24, 356), (616, 270), (566, 358)):
        for dx in range(-14, 15, 4):
            s.poly([(x + dx - 1, y), (x + dx * 1.5, y - 16 + abs(dx) // 2), (x + dx + 2, y)], "#8aa84a" if dx % 8 else "#5f8640")


def bosque(s):
    s.sky()
    s.cloud(300, 40, .6)
    s.hills(108, 14, "#5f8f8a", "#7aa89c", 11)
    for x in range(0, W, 11):
        s.pine(x + s.r.randint(-4, 4), 134 + s.r.randint(-6, 6), s.r.randint(34, 62), ("#3f6a70", "#4f8080", "#659a8e"))
    for x in range(6, W, 17):
        s.pine(x + s.r.randint(-6, 6), HZ + 4 + s.r.randint(-3, 5), s.r.randint(46, 92), ("#1d4440", "#2a5a48", "#3f7a52"))
    s.ground("#4f8a42", "#457c3c", "#5b9848", "#35662f", "#78b04e", tufts=300)
    s.rect(0, HZ, W - 1, HZ + 5, "#2f5a34")
    s.path("#73583f", "#9d7c55", "#c2a074")
    # raios de luz atravessando as copas (pontilhado)
    light = s.c("#fff2b0" if not s.night else "#8fb4ff")
    for x0, width in ((470, 26), (408, 14), (566, 18)):
        for y in range(62, 214):
            x = x0 - (y - 20) * 0.55
            for dx in range(int(width * 0.7)):
                # pontilhado ralo, que se desfaz nas pontas
                if (int(x) + dx + y * 2) % (8 if 90 < y < 180 else 16) == 0 and y % 4 == 0:
                    s.px(x + dx, y, light, raw=True)
    s.pond(168, 232, 62, 21, ("#3f7a38", "#8d7550"), ("#24607c", "#38808f", "#5aa8a4"), "#bfe9e2")
    s.lily(150, 236, 8)
    # tronco caído
    s.blob(470, 268, 78, 8, "#38682f")
    s.poly([(404, 244), (520, 240), (522, 266), (406, 268)], "#8a5c3c")
    s.poly([(404, 258), (521, 254), (522, 266), (406, 268)], "#5f3d2c")
    s.rect(406, 244, 520, 246, "#a9774e")
    for _ in range(46):
        x, y = s.r.randint(408, 514), s.r.randint(247, 263)
        s.rect(x, y, x + s.r.randint(3, 10), y, s.r.choice(("#6d4630", "#a9774e")))
    s.blob(405, 256, 9, 12, "#c99a68")
    s.blob(405, 256, 6, 8, "#e0b884")
    s.blob(405, 256, 3, 4, "#a9774e")
    s.blob(468, 241, 18, 4, "#5a9a40")
    s.blob(500, 240, 10, 3, "#76b04a")

    def mushroom(x, y, r):
        s.rect(x - r // 3, y - r, x + r // 3, y, "#efe4cc")
        s.rect(x - r // 3, y - r, x - 1, y, "#cbb894")
        cap = "#d9514a"
        for dy in range(r):
            half = int(math.sqrt(max(0, r * r - (r - dy - 1) ** 2))) + 1
            s.rect(x - half, y - r - (r - dy), x + half, y - r - (r - dy), cap)
        s.rect(x - r, y - r, x + r, y - r, "#a8363f")
        for dx, dy in ((-r // 2, -r - r // 2), (r // 3, -r - r + 2), (r // 2 + 1, -r - 3)):
            s.rect(x + dx, y + dy, x + dx + 1, y + dy + 1, "#fff4e4")
        if s.night:
            for a in range(0, 360, 30):
                s.px(x + (r + 6) * math.cos(math.radians(a)), y - r - 2 + (r + 3) * math.sin(math.radians(a)),
                     "#ff9a8a", raw=True)

    for x, y, r in ((540, 280, 9), (556, 286, 6), (392, 272, 5), (96, 262, 7), (110, 268, 4), (330, 196, 4)):
        mushroom(x, y, r)
    s.oak(40, 232, 46, ("#14382e", "#225238", "#39743f", "#6aa04a"))
    s.oak(616, 218, 42, ("#14382e", "#225238", "#39743f", "#6aa04a"))
    s.rock(262, 208, 10, ("#47545a", "#6c7c7a", "#9db2a4"))

    def fern(x, y, size):
        for a in (-160, -130, -100, -75, -45, -20):
            ex = x + math.cos(math.radians(a)) * size
            ey = y + math.sin(math.radians(a)) * size * .8
            for i in range(1, 9):
                t = i / 8
                px_, py_ = x + (ex - x) * t, y + (ey - y) * t + 7 * t * t
                w = max(1, int((1 - t) * size * .2))
                s.rect(px_ - w, py_, px_ + w, py_ + 1, "#3f8a44" if a < -90 else "#63aa4c")
                s.rect(px_, py_, px_, py_, "#1f5236")

    for x, y, size in ((60, 356, 48), (598, 358, 52), (130, 364, 30), (522, 364, 34), (308, 190, 14), (236, 262, 18)):
        fern(x, y, size)


def neve(s):
    s.sky()
    s.cloud(130, 62, .85)
    s.cloud(394, 90, .6)
    s.mountains([(46, 80, 120), (188, 42, 165), (356, 74, 140), (540, 52, 170)], "#a8bedc", "#7f97c0", ("#ffffff", "#c9d8f0"))
    s.hills(132, 8, "#b9cde6", "#e4eefb", 5)
    for x in range(2, W, 15):
        s.pine(x + s.r.randint(-4, 4), HZ + 3 + s.r.randint(-2, 4), s.r.randint(20, 40), ("#24484e", "#326066", "#47807a"), snow=True)
    s.rect(0, HZ, W - 1, H - 1, "#e6eef8")
    for _ in range(54):
        y = s.r.randint(HZ + 10, H - 4)
        k = (y - HZ) / (H - HZ)
        x = s.r.randrange(W)
        s.blob(x, y, 16 + 44 * k, 2 + 6 * k, "#d6e2f2")
        s.blob(x + 5, y - 2, 12 + 36 * k, 1 + 4 * k, "#f7fbff")
    s.rect(0, HZ, W - 1, HZ + 3, "#c3d3ea")
    s.speckle(0, HZ + 8, W - 1, H - 1, "#ffffff", 260)
    s.speckle(0, HZ + 8, W - 1, H - 1, "#c4d4ec", 160)
    # pegadas
    for i in range(16):
        t = i / 15
        x = 300 - t * 70 + (i % 2) * (5 + t * 8)
        y = 190 + t * 165
        s.blob(x, y, 2 + t * 3, 1 + t * 1.6, "#bccce6")
    s.pond(456, 228, 84, 27, ("#c3d3ea", "#f4f9ff"), ("#7fb4d8", "#a5d2ea", "#c9e8f6"), "#ffffff", stones=False)
    for x, y, n in ((430, 222, 26), (470, 236, 18), (490, 218, 14)):  # riscos de patins no gelo
        for i in range(n):
            s.px(x + i, y + i // 4, "#ffffff")
    for x, y, r in ((372, 232, 8), (540, 238, 9), (452, 259, 7)):
        s.rock(x, y, r)
        s.blob(x, y - r, r - 2, 3, "#ffffff")
    s.fence(14, 250, 182, snow=True)
    # cabana com janela acesa
    bx, by = 566, 200
    s.blob(bx - 6, by + 2, 56, 8, "#c3d3ea")
    s.rect(bx - 36, by - 34, bx + 36, by, "#8a5a3e")
    for y in range(by - 30, by, 7):
        s.rect(bx - 36, y, bx + 36, y + 1, "#6b4230")
        s.rect(bx - 36, y + 2, bx + 36, y + 2, "#a9744e")
    s.rect(bx + 16, by - 68, bx + 26, by - 44, "#6c6478")
    s.blob(bx + 21, by - 69, 7, 3, "#ffffff")
    for i, (dx, dy, r) in enumerate(((24, -78, 4), (29, -88, 6), (37, -100, 7))):
        s.blob(bx + dx, by + dy, r, r - 1, mix(s.p["sky"][3], "#ffffff", .55 - i * .12), raw=True)
    s.poly([(bx - 46, by - 32), (bx, by - 66), (bx + 46, by - 32)], "#b9cbe4")
    s.poly([(bx - 46, by - 36), (bx, by - 70), (bx + 46, by - 36), (bx + 40, by - 36), (bx, by - 63), (bx - 40, by - 36)], "#ffffff")
    s.poly([(bx, by - 62), (bx + 38, by - 34), (bx - 38, by - 34)], "#eef5fd")
    s.rect(bx - 8, by - 24, bx + 8, by, "#4f2f24")
    s.rect(bx + 3, by - 13, bx + 5, by - 11, "#f2c455")
    for wx in (bx - 28, bx + 15):
        lit = s.period in ("tarde", "noite")
        s.rect(wx, by - 24, wx + 13, by - 12, "#ffd873" if lit else "#8fc4e0", raw=lit)
        s.rect(wx + 6, by - 24, wx + 7, by - 12, "#6b4230")
        s.rect(wx, by - 19, wx + 13, by - 18, "#6b4230")
        s.rect(wx - 1, by - 11, wx + 14, by - 10, "#ffffff")
        if lit:
            s.blob(wx + 7, by + 7, 11, 3, mix(s.c("#e6eef8"), "#ffd873", .45), raw=True)
    # boneco de neve
    mx, my = 118, 256
    s.blob(mx - 6, my + 1, 30, 6, "#b9cbe4")
    for cy, r in ((my - 15, 18), (my - 41, 13), (my - 62, 10)):
        s.blob(mx, cy, r, r, "#bccdea")
        s.blob(mx + 2, cy - 2, r - 3, r - 3, "#ffffff")
    s.rect(mx - 9, my - 75, mx + 9, my - 73, "#2f2a44")
    s.rect(mx - 6, my - 86, mx + 6, my - 75, "#2f2a44")
    s.rect(mx - 6, my - 78, mx + 6, my - 76, "#d9514a")
    for dx in (-3, 4):
        s.rect(mx + dx, my - 65, mx + dx + 1, my - 64, "#2f2a44")
    s.poly([(mx + 1, my - 61), (mx + 14, my - 58), (mx + 1, my - 57)], "#f29a3c")
    s.rect(mx - 9, my - 52, mx + 9, my - 49, "#d9514a")
    s.rect(mx + 3, my - 49, mx + 7, my - 36, "#d9514a")
    for y in (my - 42, my - 33, my - 18):
        s.rect(mx - 1, y, mx + 1, y + 1, "#2f2a44")
    for a, b in (((mx - 12, my - 44), (mx - 30, my - 58)), ((mx + 12, my - 44), (mx + 29, my - 54))):
        s.s.line(a[0], a[1], b[0], b[1], s.c("#6b4230"))
        s.s.line(b[0], b[1], b[0] + (-5 if b[0] < mx else 5), b[1] + 1, s.c("#6b4230"))
    s.pine(42, 236, 84, ("#1f4048", "#2e5c62", "#47807a"), snow=True)
    s.pine(612, 300, 74, ("#1f4048", "#2e5c62", "#47807a"), snow=True)
    s.pine(18, 362, 96, ("#1f4048", "#2e5c62", "#47807a"), snow=True)
    for x, y, r in ((330, 214, 7), (210, 330, 10), (560, 344, 13), (390, 350, 8)):
        s.blob(x, y, r + 3, r // 2, "#cfdcf0")
        s.blob(x + 1, y - 2, r, r // 2, "#ffffff")


BIOMES = {"prado": (prado, 11), "praia": (praia, 23), "bosque": (bosque, 37), "neve": (neve, 53)}

if __name__ == "__main__":
    only = sys.argv[1:]
    for name, (draw, seed) in BIOMES.items():
        for period in PERIODS:
            if only and name not in only and period not in only:
                continue
            scene = Scene(period, seed)
            draw(scene)
            scene.save(name)
            print(name, period)

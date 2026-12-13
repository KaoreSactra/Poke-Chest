// Partículas em pixel art do habitat: um desenho e um jeito de se mover para cada tipo.
// Cada letra de um quadro é uma cor de "ink"; "." é transparente.

type Kind = {
  frames: string[][];
  ink: Record<string, string>;
  /** Telas por segundo; vy negativo sobe. */
  vy: number;
  vx?: number;
  /** Balanço lateral, em pixels do cenário. */
  sway: number;
  /** Quadros por segundo. */
  fps: number;
  /** "some": apaga ao subir. "pisca": aparece e some. "raio": clarões curtos. */
  mood?: "some" | "pisca" | "raio";
};

// Na ordem dos tipos do jogo.
const KINDS: Kind[] = [
  // Normal: poeira clara no ar
  { frames: [[".a.", "aba", ".a."], ["...", ".b.", "..."]], ink: { a: "#d8d5c4", b: "#ffffff" }, vy: -0.03, sway: 10, fps: 1.5, mood: "pisca" },
  // Lutador: marcas de impacto
  { frames: [["a...a", ".a.a.", "..b..", ".a.a.", "a...a"], ["..a..", "..b..", "abbba", "..b..", "..a.."]], ink: { a: "#ff9b8a", b: "#ffffff" }, vy: -0.02, sway: 3, fps: 4, mood: "raio" },
  // Voador: penas
  { frames: [["....aa.", "..aaab.", ".aaba..", "aba....", "b......"], [".......", "aaaaa..", ".abbbaa", "...aaa.", "......."]], ink: { a: "#eef6ff", b: "#9fc4ee" }, vy: 0.07, vx: 0.03, sway: 16, fps: 1.6 },
  // Veneno: bolhas tóxicas
  { frames: [[".aaa.", "ac..a", "a...a", "a..ba", ".aaa."], [".....", ".aaa.", ".aca.", ".aaa.", "....."]], ink: { a: "#d98cf0", b: "#8e3fb0", c: "#ffffff" }, vy: -0.09, sway: 7, fps: 1.2, mood: "some" },
  // Terra: areia ao vento
  { frames: [["aab"], ["a.b"]], ink: { a: "#f0c56a", b: "#b98a35" }, vy: 0.04, vx: 0.22, sway: 3, fps: 3 },
  // Pedra: cascalho
  { frames: [[".aa.", "aaab", "abbb", ".bb."], [".ab.", "aaab", "aabb", "..b."]], ink: { a: "#d8c77a", b: "#85732f" }, vy: 0.16, sway: 2, fps: 2.5 },
  // Inseto: vaga-lumes de asas batendo
  { frames: [["a...a", ".aca.", "..b..", ".bbb."], [".....", "aacaa", "..b..", ".bbb."]], ink: { a: "#f2ffd0", b: "#c6e32e", c: "#4a5a10" }, vy: -0.02, vx: 0.04, sway: 22, fps: 10 },
  // Fantasma: fogo-fátuo
  { frames: [["..a..", ".aba.", "abbba", "acbca", ".aaa."], [".a...", ".aa..", "abbba", "acbca", ".aaa."], ["...a.", "..aa.", "abbba", "acbca", ".aaa."]], ink: { a: "#8f6bd6", b: "#cbb4ff", c: "#2a1850" }, vy: -0.05, sway: 14, fps: 5, mood: "pisca" },
  // Aço: lascas que brilham
  { frames: [[".aa", "ab.", "a.."], ["..c..", "..c..", "ccacc", "..c..", "..c.."], ["aaa", "bbb", "..."]], ink: { a: "#e8eefc", b: "#8b9bc2", c: "#ffffff" }, vy: 0.1, sway: 4, fps: 2.2 },
  // Fogo: brasas
  { frames: [["..a..", ".aba.", ".bcb.", "..b.."], [".a...", ".ab..", ".bcb.", "..b.."], ["..c..", ".cb..", ".....", "....."]], ink: { a: "#ffe08a", b: "#ff8a3d", c: "#d9452b" }, vy: -0.16, sway: 8, fps: 7, mood: "some" },
  // Água: bolhas
  { frames: [[".aaa.", "ab..a", "a...a", "a...a", ".aaa."], ["..a..", ".aba.", "..a.."]], ink: { a: "#bfe6ff", b: "#ffffff" }, vy: -0.11, sway: 6, fps: 0.8, mood: "some" },
  // Planta: folhas girando
  { frames: [["....aa", "..aaba", ".aabaa", "aabaa.", "abaa..", "b....."], ["......", ".aaaa.", "bbbbbb", ".cccc.", "......"], ["aa....", "acaa..", "aacaa.", ".aacaa", "..aaca", ".....c"], ["..a...", "..ac..", "..ac..", "..ac..", "..c...", "..c..."]], ink: { a: "#a6e35c", b: "#4f9a35", c: "#6dbb45" }, vy: 0.08, vx: 0.02, sway: 18, fps: 3 },
  // Elétrico: raios e faíscas
  { frames: [["...aa", "..ab.", ".aa..", "abbaa", "..ab.", ".aa..", "a...."], ["a...a", ".b.b.", "..a..", ".b.b.", "a...a"]], ink: { a: "#fff27a", b: "#ffffff" }, vy: 0.02, sway: 2, fps: 9, mood: "raio" },
  // Psíquico: anéis que pulsam
  { frames: [[".a.", "a.a", ".a."], [".aaa.", "a...a", "a.b.a", "a...a", ".aaa."], ["..aaa..", ".a...a.", "a.....a", "a..b..a", "a.....a", ".a...a.", "..aaa.."]], ink: { a: "#ff8fc0", b: "#ffffff" }, vy: -0.05, sway: 5, fps: 3 },
  // Gelo: neve
  { frames: [["..a..", "a.a.a", ".aba.", "a.a.a", "..a.."], [".a.", "aba", ".a."], ["a.a", ".b.", "a.a"]], ink: { a: "#d8f6ff", b: "#ffffff" }, vy: 0.07, sway: 12, fps: 1 },
  // Dragão: escamas de energia
  { frames: [["..a..", ".aba.", "abcba", ".aba.", "..a.."], ["..a..", "..b..", ".bcb.", "..b..", "..a.."]], ink: { a: "#8a5cf0", b: "#c9a8ff", c: "#ffffff" }, vy: -0.08, sway: 10, fps: 4, mood: "some" },
  // Sombrio: sombras e olhos
  { frames: [[".aaa.", "aaaaa", "ab.ba", "aaaaa", ".aaa."], [".aaa.", "aaaaa", "aaaaa", "aaaaa", ".aaa."]], ink: { a: "#1b1224", b: "#ff6b7a" }, vy: -0.03, sway: 12, fps: 0.7 },
  // Fada: estrelinhas
  { frames: [["...a...", "...a...", "..aba..", "aabbbaa", "..aba..", "...a...", "...a..."], [".a.", "aba", ".a."], ["c.c", ".b.", "c.c"]], ink: { a: "#ffc1e6", b: "#ffffff", c: "#ff8fd0" }, vy: -0.04, sway: 9, fps: 3, mood: "pisca" },
];

function prerender(kind: Kind) {
  return kind.frames.map((rows) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(...rows.map((row) => row.length));
    canvas.height = rows.length;
    const context = canvas.getContext("2d")!;
    rows.forEach((row, y) =>
      [...row].forEach((letter, x) => {
        if (letter === ".") return;
        context.fillStyle = kind.ink[letter];
        context.fillRect(x, y, 1, 1);
      }),
    );
    return canvas;
  });
}

const wrap = (value: number) => ((value % 1) + 1) % 1;

/**
 * Prepara as partículas dos tipos e devolve a função que desenha um instante.
 * O primeiro tipo domina; o segundo entra em uma a cada três.
 */
export function createParticles(types: number[]) {
  const kinds = types.map((type) => KINDS[type] ?? KINDS[0]);
  const images = kinds.map(prerender);
  const seeds = Array.from({ length: 26 }, (_, index) => ({
    x: Math.random(),
    y: Math.random(),
    s: Math.random(),
    f: Math.random() * 6.28,
    // Um terço fica ao fundo: menor velocidade e mais apagado.
    near: index % 3 !== 0,
    which: kinds.length > 1 && index % 3 === 1 ? 1 : 0,
  }));

  return (context: CanvasRenderingContext2D, width: number, height: number, time: number) => {
    context.clearRect(0, 0, width, height);
    for (const seed of seeds) {
      const kind = kinds[seed.which];
      const pace = (seed.near ? 1 : 0.55) * (0.7 + seed.s * 0.6);
      const y = wrap(seed.y + time * kind.vy * pace);
      const x = wrap(seed.x + time * (kind.vx ?? 0) * pace) * width + Math.sin(time * (0.5 + seed.s) + seed.f) * kind.sway;
      let alpha = seed.near ? 1 : 0.45;
      if (kind.mood === "some") alpha *= Math.min(1, y * 2.5);
      if (kind.mood === "pisca") alpha *= 0.35 + 0.65 * Math.max(0, Math.sin(time * 1.7 + seed.f * 3));
      if (kind.mood === "raio" && Math.sin(time * 2.3 + seed.f * 7) < 0.8) continue;

      const frames = images[seed.which];
      const image = frames[Math.floor(time * kind.fps * (0.8 + seed.s * 0.4) + seed.f) % frames.length];
      context.globalAlpha = alpha;
      context.drawImage(image, Math.round(x - image.width / 2), Math.round(y * height - image.height / 2));
    }
    context.globalAlpha = 1;
  };
}

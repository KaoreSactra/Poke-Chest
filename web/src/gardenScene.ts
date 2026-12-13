// Os cenários são imagens de 640x360 (pixel-art/jardins/build.py); aqui ficam o que se mexe por cima
// e onde dá para andar. Coordenadas sempre em pixels da imagem.

export const ART = { width: 640, height: 360 };

export type Period = "manha" | "dia" | "tarde" | "noite";

export const periodNow = (hour = new Date().getHours()): Period =>
  hour >= 5 && hour < 9 ? "manha" : hour >= 9 && hour < 17 ? "dia" : hour >= 17 && hour < 19 ? "tarde" : "noite";

type Pond = { x: number; y: number; rx: number; ry: number };

export type Scene = {
  name: string;
  file: "prado" | "praia" | "bosque" | "neve";
  /** Faixa em que os pés dos moradores podem ficar. */
  walk: [top: number, bottom: number];
  pond?: Pond;
};

const SCENES: Scene[] = [
  { name: "Prado", file: "prado", walk: [192, 354], pond: { x: 452, y: 224, rx: 92, ry: 34 } },
  { name: "Praia", file: "praia", walk: [240, 354] },
  { name: "Bosque", file: "bosque", walk: [188, 354], pond: { x: 168, y: 234, rx: 72, ry: 28 } },
  { name: "Neve", file: "neve", walk: [192, 354], pond: { x: 456, y: 230, rx: 92, ry: 34 } },
];

/** Cada box tem o seu; depois das quatro primeiras, os cenários voltam espelhados. */
export const sceneOf = (box: number) => ({ ...SCENES[box % SCENES.length], mirrored: Math.floor(box / SCENES.length) % 2 === 1 });

export const inPond = (pond: Pond | undefined, x: number, y: number) =>
  pond !== undefined && ((x - pond.x) / pond.rx) ** 2 + ((y - pond.y) / pond.ry) ** 2 < 1;

/** O que se mexe: reflexos na água, neve, borboletas de dia e vaga-lumes à noite. */
export function paintLife(context: CanvasRenderingContext2D, scene: Scene, period: Period, time: number) {
  const dot = (color: string, x: number, y: number, width = 1, height = 1) => {
    context.fillStyle = color;
    context.fillRect(Math.round(x), Math.round(y), width, height);
  };
  context.clearRect(0, 0, ART.width, ART.height);
  const night = period === "noite";
  const shine = night ? "#8fb4f0" : "#f4ffff";

  if (scene.file === "praia") {
    for (let i = 0; i < 26; i++) {
      if (Math.sin(time * 1.4 + i * 2.3) < 0.3) continue;
      dot(shine, ((i * 97) % ART.width) + Math.sin(time + i) * 3, 155 + ((i * 13) % 52), 6);
    }
  } else if (scene.pond) {
    const { x, y, rx, ry } = scene.pond;
    for (let i = 0; i < 7; i++) {
      if (Math.sin(time * 1.6 + i * 2.1) < 0.2) continue;
      dot(shine, x - rx * 0.55 + ((i * 37) % (rx * 1.1)), y - ry * 0.35 + ((i * 11) % (ry * 0.7)), 7);
    }
  }

  if (scene.file === "neve") {
    for (let i = 0; i < 90; i++) {
      const size = i % 4 ? 1 : 2;
      dot("#ffffff", (i * 71 + Math.sin(time + i) * 8) % ART.width, (time * (10 + (i % 5) * 3) + i * 41) % ART.height, size, size);
    }
    return;
  }

  const fireflies = night || period === "tarde";
  for (let i = 0; i < (fireflies ? 20 : 6); i++) {
    const x = ((i * 101 + 40) % ART.width) + Math.sin(time * 0.6 + i * 3) * 16;
    const y = scene.walk[0] + ((i * 37) % 140) + Math.cos(time * 0.9 + i) * 9;
    if (fireflies) {
      if (Math.sin(time * 2.4 + i * 1.7) > -0.3) {
        dot("#f8f39a", x, y, 2, 2);
        dot("#8a8a3a", x - 1, y, 1, 2);
        dot("#8a8a3a", x + 2, y, 1, 2);
      }
    } else {
      const open = Math.sin(time * 9 + i) > 0 ? 3 : 1;
      const wing = i % 2 ? "#ffd35c" : "#ffffff";
      dot(wing, x - open, y - 1, open, 3);
      dot(wing, x + 2, y - 1, open, 3);
      dot("#4a3a2a", x, y - 1, 2, 4);
    }
  }
}

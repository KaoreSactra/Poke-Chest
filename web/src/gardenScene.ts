// Cenário do jardim, desenhado pixel a pixel (1 pixel do cenário = 2 da tela).

export type Period = "manha" | "dia" | "tarde" | "noite";

export const periodNow = (hour = new Date().getHours()): Period =>
  hour >= 5 && hour < 9 ? "manha" : hour >= 9 && hour < 17 ? "dia" : hour >= 17 && hour < 19 ? "tarde" : "noite";

type Palette = {
  sky: string[];
  far: string;
  near: string;
  pine: [string, string];
  grass: [string, string, string];
  path: [string, string];
  water: [string, string, string];
  wood: [string, string];
  cloud: [string, string];
  orb: [string, string];
};

const PALETTES: Record<Period, Palette> = {
  manha: {
    sky: ["#7fb0d8", "#a9c9df", "#e8d4c4", "#f6c9a8"], far: "#8d93b8", near: "#5f7d8c",
    pine: ["#3c6257", "#2c4a47"], grass: ["#7cab58", "#6a9a4f", "#93bf63"], path: ["#d6b788", "#bd9c70"],
    water: ["#7fb6c9", "#5d97b4", "#d6eef0"], wood: ["#a9754a", "#7a5134"], cloud: ["#fff4e8", "#e8d2cc"], orb: ["#fff0b8", "#f4cf78"],
  },
  dia: {
    sky: ["#4f9fe0", "#70b6ea", "#97cdf0", "#c3e4f4"], far: "#7f9cc4", near: "#4f8577",
    pine: ["#2f6b49", "#214f3a"], grass: ["#6cb14a", "#5a9d40", "#87c657"], path: ["#dcc08c", "#c2a36f"],
    water: ["#58b0d8", "#3d8fc0", "#cdeefa"], wood: ["#b07a48", "#7f5431"], cloud: ["#ffffff", "#d5e7f4"], orb: ["#fff6c0", "#ffdf6e"],
  },
  tarde: {
    sky: ["#4b4a86", "#8a5a94", "#d9758a", "#f4a86a"], far: "#6d4f7e", near: "#54415f",
    pine: ["#35384f", "#262a3d"], grass: ["#6f8a48", "#5f7940", "#8a9c50"], path: ["#c99a72", "#ab7d5c"],
    water: ["#b0708c", "#7c5a86", "#f8c896"], wood: ["#8f5a3e", "#633c2c"], cloud: ["#ffc6a0", "#d98a92"], orb: ["#ffe09a", "#ff9e5e"],
  },
  noite: {
    sky: ["#0e1330", "#151c42", "#1e2854", "#2b3766"], far: "#26305a", near: "#1c2b46",
    pine: ["#14303a", "#0e222d"], grass: ["#2f5a46", "#274c3d", "#3b6c4e"], path: ["#6e6a72", "#575463"],
    water: ["#294a7c", "#1d3763", "#9fc4e8"], wood: ["#5c4648", "#3f2f36"], cloud: ["#3a4572", "#2d365f"], orb: ["#f2eed6", "#c9c5b2"],
  },
};

/** Aleatório com semente: o cenário é o mesmo a cada desenho. */
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

type Pen = (color: string, x: number, y: number, width?: number, height?: number) => void;

const pen = (context: CanvasRenderingContext2D): Pen => (color, x, y, width = 1, height = 1) => {
  context.fillStyle = color;
  context.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
};

function ellipse(dot: Pen, color: string, cx: number, cy: number, rx: number, ry: number) {
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry || 1)));
    dot(color, cx - half, cy + y, half * 2 + 1, 1);
  }
}

/** Morros em degraus. */
function ridge(dot: Pen, color: string, width: number, base: number, height: number, next: () => number) {
  let level = height * next();
  for (let x = 0; x < width; x += 3) {
    level = Math.max(3, Math.min(height, level + (next() - 0.5) * 7));
    dot(color, x, base - level, 3, level);
  }
}

function pine(dot: Pen, [light, dark]: [string, string], x: number, base: number, size: number) {
  dot(dark, x - 1, base - 2, 2, 2);
  for (let row = 0; row < size; row++) {
    const half = Math.max(1, Math.round(((row % 4) + 1 + row / 3) * 0.75));
    const y = base - 2 - size + row;
    dot(light, x - half, y, half, 1);
    dot(dark, x, y, half, 1);
  }
}

export const horizonOf = (height: number) => Math.round(height * 0.46);

/** O que não se mexe: céu, morros, árvores, lago, cerca e chão. */
export function paintScene(context: CanvasRenderingContext2D, width: number, height: number, period: Period) {
  const colors = PALETTES[period];
  const dot = pen(context);
  const next = random(7919);
  const horizon = horizonOf(height);

  // Céu em faixas, com pontilhado na passagem de uma cor para a outra.
  const band = Math.ceil(horizon / colors.sky.length);
  colors.sky.forEach((color, index) => {
    dot(color, 0, index * band, width, band);
    if (index === 0) return;
    for (let row = 0; row < 3; row++)
      for (let x = (row % 2) * 2; x < width; x += 4 + row * 2) dot(colors.sky[index - 1], x, index * band + row);
  });

  if (period === "noite")
    for (let i = 0; i < width / 5; i++) {
      const [x, y] = [next() * width, next() * horizon * 0.8];
      dot(i % 7 ? "#8f9ac8" : "#ffffff", x, y);
    }

  // Sol ou lua, sem brilho difuso: só o disco e algumas manchas.
  const orbX = Math.round(width * 0.82);
  const orbY = Math.round(horizon * 0.34);
  ellipse(dot, colors.orb[0], orbX, orbY, 7, 7);
  if (period === "noite") {
    for (const [dx, dy] of [[-3, -2], [2, 1], [-1, 3], [3, -3]]) dot(colors.orb[1], orbX + dx, orbY + dy, 2, 2);
  } else {
    ellipse(dot, colors.orb[1], orbX + 1, orbY + 1, 4, 4);
    ellipse(dot, colors.orb[0], orbX - 1, orbY - 1, 3, 3);
  }

  ridge(dot, colors.far, width, horizon, horizon * 0.5, next);
  ridge(dot, colors.near, width, horizon, horizon * 0.28, next);
  for (let x = 0; x < width; x += 5 + next() * 9) pine(dot, colors.pine, Math.round(x), horizon + 1, 8 + Math.round(next() * 9));

  // Chão
  dot(colors.grass[0], 0, horizon, width, height - horizon);
  dot(colors.grass[1], 0, horizon, width, 3);
  for (let i = 0; i < (width * (height - horizon)) / 45; i++)
    dot(colors.grass[1 + (i % 2)], next() * width, horizon + 3 + next() * (height - horizon), 1 + (i % 3 === 0 ? 1 : 0), 1);

  // Caminho de terra serpenteando até o primeiro plano.
  for (let y = horizon + 2; y < height; y += 2) {
    const depth = (y - horizon) / (height - horizon);
    const center = width * 0.34 + Math.sin(depth * 4.2) * width * 0.07;
    const half = 3 + depth * 13;
    dot(colors.path[1], center - half - 1, y, half * 2 + 2, 2);
    dot(colors.path[0], center - half, y, half * 2, 2);
    dot(colors.path[1], center - half + next() * half * 2, y, 2, 1);
  }

  // Lago com borda de pedras.
  const pond = { x: Math.round(width * 0.72), y: horizon + Math.round((height - horizon) * 0.3), rx: Math.round(width * 0.15), ry: Math.round((height - horizon) * 0.16) };
  ellipse(dot, colors.path[1], pond.x, pond.y + 1, pond.rx + 3, pond.ry + 2);
  ellipse(dot, colors.water[1], pond.x, pond.y, pond.rx, pond.ry);
  ellipse(dot, colors.water[0], pond.x, pond.y + 2, pond.rx - 3, Math.max(1, pond.ry - 2));
  for (let i = 0; i < 9; i++) {
    const angle = next() * 6.28;
    ellipse(dot, "#9b9ca6", pond.x + Math.cos(angle) * (pond.rx + 2), pond.y + Math.sin(angle) * (pond.ry + 1), 2, 1);
  }
  // Vitória-régia
  ellipse(dot, colors.pine[0], pond.x - pond.rx * 0.45, pond.y + 1, 4, 2);
  dot("#f2a7c3", pond.x - pond.rx * 0.45, pond.y - 1, 2, 2);

  // Cerca ao fundo, com uma abertura no caminho.
  const rail = horizon + 6;
  for (let x = 2; x < width; x += 14) {
    if (Math.abs(x - width * 0.34) < 18) continue;
    dot(colors.wood[1], x, rail - 4, 3, 10);
    dot(colors.wood[0], x, rail - 4, 2, 9);
    if (Math.abs(x + 14 - width * 0.34) >= 18 && x + 14 < width) {
      dot(colors.wood[0], x + 3, rail - 2, 11, 1);
      dot(colors.wood[1], x + 3, rail + 2, 11, 1);
    }
  }

  // Arbustos com frutas, nos cantos.
  for (const [bx, by] of [[width * 0.05, height - 9], [width * 0.95, horizon + (height - horizon) * 0.55], [width * 0.55, horizon + 10]]) {
    ellipse(dot, colors.pine[1], bx, by, 10, 6);
    ellipse(dot, colors.pine[0], bx - 2, by - 2, 7, 4);
    for (let i = 0; i < 5; i++) dot("#d9534f", bx - 7 + next() * 14, by - 4 + next() * 7, 2, 2);
  }

  // Tufos e flores
  const petals = ["#f7e08a", "#f2a7c3", "#ffffff", "#c6a8f0"];
  for (let i = 0; i < width / 4; i++) {
    const x = next() * width;
    const y = horizon + 12 + next() * (height - horizon - 14);
    if (i % 3) {
      dot(colors.grass[2], x, y);
      dot(colors.grass[2], x + 2, y);
      dot(colors.grass[1], x + 1, y + 1);
    } else {
      dot(colors.grass[1], x, y + 1, 1, 2);
      const petal = petals[i % petals.length];
      dot(petal, x - 1, y, 3, 1);
      dot(petal, x, y - 1, 1, 3);
      dot("#e8a13a", x, y);
    }
  }
}

/** O que se mexe: nuvens, reflexos no lago e borboletas ou vaga-lumes. */
export function paintLife(context: CanvasRenderingContext2D, width: number, height: number, period: Period, time: number) {
  const colors = PALETTES[period];
  const dot = pen(context);
  const horizon = horizonOf(height);

  for (let i = 0; i < 3; i++) {
    const x = ((time * (2 + i) + i * width * 0.37) % (width + 60)) - 40;
    const y = 6 + i * horizon * 0.13;
    dot(colors.cloud[1], x, y + 4, 30 - i * 4, 3);
    dot(colors.cloud[0], x + 3, y + 2, 22 - i * 3, 4);
    dot(colors.cloud[0], x + 8, y, 10, 3);
  }

  const pondX = width * 0.72;
  const pondY = horizon + (height - horizon) * 0.3;
  for (let i = 0; i < 4; i++) {
    if (Math.sin(time * 1.6 + i * 2.1) < 0.2) continue;
    dot(colors.water[2], pondX - width * 0.09 + i * width * 0.055, pondY + (i % 2 ? 4 : -2), 4, 1);
  }

  const night = period === "noite" || period === "tarde";
  for (let i = 0; i < (night ? 9 : 3); i++) {
    const x = width * (0.1 + ((i * 0.317) % 0.85)) + Math.sin(time * 0.6 + i * 3) * 14;
    const y = horizon + 6 + ((i * 17) % Math.max(10, height - horizon - 20)) + Math.cos(time * 0.9 + i) * 7;
    if (night) {
      if (Math.sin(time * 2.4 + i * 1.7) > -0.3) dot("#f8f39a", x, y);
    } else {
      const open = Math.sin(time * 9 + i) > 0 ? 2 : 1;
      const wing = i % 2 ? "#ffd35c" : "#ffffff";
      dot(wing, x - open, y, open, 2);
      dot(wing, x + 1, y, open, 2);
      dot("#4a3a2a", x, y, 1, 2);
    }
  }
}

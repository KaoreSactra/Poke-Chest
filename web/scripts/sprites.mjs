// Baixa os sprites em pixel art da Pokédex nacional (PokeAPI/sprites) para web/public/sprites.
// As imagens são da Nintendo/Game Freak: uso local, fora do repositório.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { variants } from "./variants.mjs";

const LAST = 1025;
const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const target = join(import.meta.dirname, "..", "public", "sprites");

await mkdir(target, { recursive: true });

// Cada item: [nome do arquivo local, id na PokeAPI]. Formas têm ids próprios (10001 em diante).
const wanted = [
  ...Array.from({ length: LAST }, (_, i) => [`${i + 1}`, i + 1]),
  ...(await variants()).map((v) => [`${v.species}-${v.tag}`, v.id]),
];
const pending = wanted.filter(([name]) => !existsSync(join(target, `${name}.png`)));
const failed = [];

async function worker() {
  for (let item = pending.shift(); item !== undefined; item = pending.shift()) {
    const [name, id] = item;
    try {
      const response = await fetch(`${BASE}/${id}.png`);
      if (!response.ok) throw new Error(String(response.status));
      await writeFile(join(target, `${name}.png`), Buffer.from(await response.arrayBuffer()));
    } catch {
      failed.push(name);
    }
  }
}

await Promise.all(Array.from({ length: 8 }, worker));
console.log(failed.length ? `Falharam ${failed.length}: ${failed.join(", ")}` : "Sprites prontos. Rode `npm run build`.");

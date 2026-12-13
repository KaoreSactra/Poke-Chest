// Baixa os sprites em pixel art da Pokédex nacional (PokeAPI/sprites) para web/public/sprites.
// As imagens são da Nintendo/Game Freak: uso local, fora do repositório.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { variants } from "./variants.mjs";

const LAST = 1025;
const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
const target = join(import.meta.dirname, "..", "public", "sprites");

await mkdir(join(target, "shiny"), { recursive: true });
await mkdir(join(target, "items"), { recursive: true });

// O símbolo de Gigantamax vem do PokeSprite (arte da Nintendo/Game Freak).
const symbol = join(target, "gigantamax.png");
if (!existsSync(symbol)) {
  const response = await fetch("https://raw.githubusercontent.com/msikma/pokesprite/master/misc/special-attribute/gigantamax-icon.png");
  if (response.ok) await writeFile(symbol, Buffer.from(await response.arrayBuffer()));
  else console.log(`Símbolo de Gigantamax: ${response.status}`);
}

async function itemNames() {
  const response = await fetch("https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/items.csv");
  if (!response.ok) throw new Error(`items.csv: ${response.status}`);
  const lines = (await response.text()).trim().split(/\r?\n/).slice(1);
  return lines.map((line) => line.split(",")[1]).filter((name) => /^[a-z0-9-]+$/.test(name));
}

// Cada item: [nome do arquivo local, id na PokeAPI]. Formas têm ids próprios (10001 em diante).
const pokemon = [
  ...Array.from({ length: LAST }, (_, i) => [`${i + 1}`, i + 1]),
  ...(await variants()).map((v) => [`${v.species}-${v.tag}`, v.id]),
];
// Várias formas Gigantamax dividem o mesmo nome: fica a primeira.
const unique = [...new Map(pokemon.reverse()).entries()];
const wanted = [
  ...unique.map(([name, id]) => [name, `${id}`]),
  ...unique.map(([name, id]) => [`shiny/${name}`, `shiny/${id}`]),
  // Itens segurados: nem todos têm imagem na PokeAPI.
  ...(await itemNames()).map((name) => [`items/${name}`, `items/${name}`]),
];
const pending = wanted.filter(([name]) => !existsSync(join(target, `${name}.png`)));
const failed = [];

async function worker() {
  for (let item = pending.shift(); item !== undefined; item = pending.shift()) {
    const [name, id] = item;
    try {
      const folder = id.startsWith("items/") ? "" : "pokemon/";
      const response = await fetch(`${BASE}/${folder}${id}.png`);
      if (!response.ok) throw new Error(String(response.status));
      await writeFile(join(target, `${name}.png`), Buffer.from(await response.arrayBuffer()));
    } catch {
      failed.push(name);
    }
  }
}

await Promise.all(Array.from({ length: 8 }, worker));
const missing = failed.filter((name) => !name.startsWith("items/"));
if (missing.length) console.log(`Sem imagem (${missing.length}): ${missing.join(", ")}`);
console.log(`Itens sem imagem: ${failed.length - missing.length}. Sprites prontos; rode \`npm run build\`.`);

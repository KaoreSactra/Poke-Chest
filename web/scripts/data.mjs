// Baixa da PokeAPI o que o PKHeX não tem (descrições, altura, peso, poder e precisão dos golpes)
// e junta em web/public/data/pokeapi.json. Fica fora do repositório.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { variants } from "./variants.mjs";

const BASE = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
const ENGLISH = "9";
// Nome da versão na PokeAPI -> chave usada no app.
const GAMES = {
  red: "rd", blue: "bu", yellow: "yw", gold: "gd", silver: "si", crystal: "c",
  ruby: "r", sapphire: "s", emerald: "e", firered: "fr", leafgreen: "lg",
  diamond: "d", pearl: "p", platinum: "pt", heartgold: "hg", soulsilver: "ss",
  black: "b", white: "w", "black-2": "b2", "white-2": "w2",
  x: "x", y: "y", "omega-ruby": "or", "alpha-sapphire": "as",
  sun: "sn", moon: "mn", "ultra-sun": "us", "ultra-moon": "um",
  "lets-go-pikachu": "gp", "lets-go-eevee": "ge", sword: "sw", shield: "sh",
  "brilliant-diamond": "bd", "shining-pearl": "sp", "legends-arceus": "pla",
  scarlet: "sl", violet: "vl", "legends-za": "za",
};

/** CSV com aspas e quebras de linha dentro dos campos. */
function parse(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) rows.push([...row, field]);

  const [header, ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((name, i) => [name, values[i]])));
}

async function load(name) {
  const response = await fetch(`${BASE}/${name}.csv`);
  if (!response.ok) throw new Error(`${name}.csv: ${response.status}`);
  return parse(await response.text());
}

const [pokemon, moves, versions, flavor, abilityFlavor, moveFlavor] = await Promise.all(
  ["pokemon", "moves", "versions", "pokemon_species_flavor_text", "ability_flavor_text", "move_flavor_text"].map(load),
);

const data = { size: {}, moves: {}, texts: {}, abilityText: {}, moveText: {} };

for (const p of pokemon) {
  if (p.id === p.species_id) data.size[p.id] = [Number(p.height), Number(p.weight)];
}

for (const m of moves) {
  data.moves[m.id] = [Number(m.power) || 0, Number(m.accuracy) || 0, Number(m.damage_class_id) || 0];
}

for (const v of await variants()) data.size[`${v.species}-${v.tag}`] = [v.height, v.weight];

/** A descrição em inglês do jogo mais novo que tem uma. */
function latest(rows, id) {
  const texts = {};
  for (const row of rows.filter((r) => r.language_id === ENGLISH).sort((a, b) => Number(a.version_group_id) - Number(b.version_group_id))) {
    const text = row.flavor_text.replace(/\s+/g, " ").trim();
    // Golpes removidos de um jogo trazem só um aviso no lugar da descrição.
    if (text && !text.startsWith("This move can")) texts[row[id]] = text;
  }
  return texts;
}

data.abilityText = latest(abilityFlavor, "ability_id");
data.moveText = latest(moveFlavor, "move_id");

const gameOfVersion = Object.fromEntries(versions.map((v) => [v.id, GAMES[v.identifier]]));
// Em ordem de versão: "latest" termina com o texto do jogo mais novo.
flavor.sort((a, b) => Number(a.version_id) - Number(b.version_id));
for (const f of flavor) {
  if (f.language_id !== ENGLISH) continue;
  const entry = (data.texts[f.species_id] ??= {});
  const text = f.flavor_text.replace(/\s+/g, " ").trim();
  entry.latest = text;
  const game = gameOfVersion[f.version_id];
  if (game) entry[game] = text;
}

const target = join(import.meta.dirname, "..", "public", "data");
await mkdir(target, { recursive: true });
await writeFile(join(target, "pokeapi.json"), JSON.stringify(data));
console.log("Dados prontos. Rode `npm run build`.");

// Formas regionais e mega na PokeAPI, com o mesmo sufixo que o app usa.
const CSV = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";

async function rows(name) {
  const response = await fetch(`${CSV}/${name}.csv`);
  if (!response.ok) throw new Error(`${name}.csv: ${response.status}`);
  const [header, ...body] = (await response.text()).trim().split(/\r?\n/).map((line) => line.split(","));
  return body.map((values) => Object.fromEntries(header.map((key, i) => [key, values[i]])));
}

export async function variants() {
  const [pokemon, species] = await Promise.all([rows("pokemon"), rows("pokemon_species")]);
  const names = Object.fromEntries(species.map((s) => [s.id, s.identifier]));
  return pokemon.flatMap((p) => {
    const suffix = p.identifier.slice(names[p.species_id].length + 1);
    if (!/(^|-)(mega|alola|galar|hisui|paldea)(-|$)/.test(suffix) || /totem|cap|zen/.test(suffix)) return [];
    if (suffix.endsWith("gmax")) return [];
    const tag = suffix.replace(/^female/, "f").replace(/^male/, "m").replace(/-(breed|standard)$/, "");
    return [{ species: p.species_id, tag, id: Number(p.id), height: Number(p.height), weight: Number(p.weight) }];
  });
}

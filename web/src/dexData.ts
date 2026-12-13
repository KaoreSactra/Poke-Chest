import type { DexSpecies } from "./api";

export type Stats = { hp: number; atk: number; def: number; spA: number; spD: number; spe: number };

export type Move = { id: number; name: string; type: number; pp: number; level: number };

export type DexDetails = {
  types: number[];
  stats: Stats;
  abilities: { id: number; name: string; hidden: boolean }[] | null;
  breeding: { eggGroups: number[]; gender: number; hatchCycles: number } | null;
  training: { catchRate: number; baseFriendship: number; baseExp: number; growth: number; evs: Stats };
  evolutions: { from: DexSpecies; to: DexSpecies; how: string }[];
  places: { name: string; levelMin: number; levelMax: number }[];
  moves: { level: Move[]; machine: Move[]; tutor: Move[]; egg: Move[] };
};

export type DexEntry = { species: DexSpecies; games: string[]; game: string; details: DexDetails | null };

/** Arquivo gerado por `npm run data`. */
export type Extra = {
  size: Record<string, [height: number, weight: number]>;
  moves: Record<string, [power: number, accuracy: number, category: number]>;
  texts: Record<string, Record<string, string>>;
  /** Ausentes em arquivos gerados por uma versão anterior. */
  abilityText?: Record<string, string>;
  moveText?: Record<string, string>;
};

export const GAMES = [
  ["sl", "Scarlet"],
  ["vl", "Violet"],
  ["za", "Legends: Z-A"],
  ["pla", "Legends: Arceus"],
  ["bd", "Brilliant Diamond"],
  ["sp", "Shining Pearl"],
  ["sw", "Sword"],
  ["sh", "Shield"],
  ["gp", "Let's Go Pikachu"],
  ["ge", "Let's Go Eevee"],
] as const;

export type Pick = { number: number; form: number; tag: string };

export async function readDexEntry({ number, form }: Pick, game: string, signal: AbortSignal): Promise<DexEntry> {
  const response = await fetch(`/api/dex/${number}?form=${form}&game=${game}`, { signal });
  if (!response.ok) throw new Error(`Falha ao carregar o Pokémon (${response.status}).`);
  return (await response.json()) as DexEntry;
}

let extra: Promise<Extra | null> | undefined;

export function readExtra(): Promise<Extra | null> {
  extra ??= fetch("/data/pokeapi.json")
    .then((response) => (response.ok ? (response.json() as Promise<Extra>) : null))
    .catch(() => null);
  return extra;
}

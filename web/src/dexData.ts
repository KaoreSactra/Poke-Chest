import { useEffect, useState } from "react";
import { useLanguage } from "./language";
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

/** Versões por geração, da mais nova à mais antiga; dentro de cada uma, em ordem de lançamento. */
export const GAME_GROUPS: [string, [string, string][]][] = [
  ["9ª geração", [["sl", "Scarlet"], ["vl", "Violet"], ["za", "Legends: Z-A"]]],
  ["8ª geração", [["sw", "Sword"], ["sh", "Shield"], ["bd", "Brilliant Diamond"], ["sp", "Shining Pearl"], ["pla", "Legends: Arceus"]]],
  ["7ª geração", [["sn", "Sun"], ["mn", "Moon"], ["us", "Ultra Sun"], ["um", "Ultra Moon"], ["gp", "Let's Go Pikachu"], ["ge", "Let's Go Eevee"]]],
  ["6ª geração", [["x", "X"], ["y", "Y"], ["or", "Omega Ruby"], ["as", "Alpha Sapphire"]]],
  ["5ª geração", [["b", "Black"], ["w", "White"], ["b2", "Black 2"], ["w2", "White 2"]]],
  ["4ª geração", [["d", "Diamond"], ["p", "Pearl"], ["pt", "Platinum"], ["hg", "HeartGold"], ["ss", "SoulSilver"]]],
  ["3ª geração", [["r", "Ruby"], ["s", "Sapphire"], ["e", "Emerald"], ["fr", "FireRed"], ["lg", "LeafGreen"]]],
  ["2ª geração", [["gd", "Gold"], ["si", "Silver"], ["c", "Crystal"]]],
  ["1ª geração", [["rd", "Red"], ["bu", "Blue"], ["yw", "Yellow"]]],
];

export const GAMES = GAME_GROUPS.flatMap(([, games]) => games);

/** `key` identifica a espécie/forma no progresso (visto, capturado). */
export type Pick = { number: number; form: number; tag: string; key: string };

export async function readDexEntry({ number, form }: Pick, game: string, signal: AbortSignal): Promise<DexEntry> {
  const response = await fetch(`/api/dex/${number}?form=${form}&game=${game}`, { signal });
  if (!response.ok) throw new Error(`Falha ao carregar o Pokémon (${response.status}).`);
  return (await response.json()) as DexEntry;
}

let extra: Promise<Extra | null> | undefined;

function readEnglish(): Promise<Extra | null> {
  extra ??= fetch("/data/pokeapi.json")
    .then((response) => (response.ok ? (response.json() as Promise<Extra>) : null))
    .catch(() => null);
  return extra;
}

// Não dá para usar Pick<>: este arquivo exporta outro tipo com esse nome.
type Official = { texts: Extra["texts"]; abilityText?: Extra["abilityText"]; moveText?: Extra["moveText"] };
const official = new Map<string, Promise<Official | null>>();

/** Descrições oficiais de outro idioma, montadas pelo servidor na primeira vez. */
function readOfficial(language: string): Promise<Official | null> {
  let result = official.get(language);
  if (!result) {
    result = fetch(`/api/texts/${language}`)
      .then((response) => (response.ok ? (response.json() as Promise<Official>) : null))
      .catch(() => null);
    // Falhou (sem rede): tenta de novo na próxima vez.
    result.then((value) => value ?? official.delete(language));
    official.set(language, result);
  }
  return result;
}

/** Garante os textos do idioma; falso se não deu para baixar. */
export async function loadLanguage(language: string): Promise<boolean> {
  return (await readOfficial(language)) !== null;
}

/** Os dados extras com as descrições no idioma; o que o idioma não tiver fica em inglês. */
export async function readExtra(language = "en"): Promise<Extra | null> {
  const english = await readEnglish();
  // Inglês também: o pokeapi.json baixado antes só tem os textos dos jogos de Switch.
  if (!english) return english;
  const texts = await readOfficial(language);
  if (!texts) return english;
  return {
    ...english,
    // Por espécie inteira: misturar idiomas entre versões confundiria.
    texts: { ...english.texts, ...texts.texts },
    abilityText: { ...english.abilityText, ...texts.abilityText },
    moveText: { ...english.moveText, ...texts.moveText },
  };
}

/** Os dados extras no idioma escolhido; mantém os anteriores enquanto troca. */
export function useExtra(): Extra | null | undefined {
  const language = useLanguage();
  const [state, setState] = useState<Extra | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    readExtra(language).then((value) => {
      if (alive) setState(value);
    });
    return () => {
      alive = false;
    };
  }, [language]);

  return state;
}

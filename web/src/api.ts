export type Pokemon = {
  species: number;
  form: number;
  tag: string;
  hash: string;
  name: string;
  nickname: string;
  level: number;
  shiny: boolean;
  egg: boolean;
};

export type Box = { name: string; slots: (Pokemon | null)[] };

export type Save = {
  game: string;
  trainer: string;
  columns: number;
  party: Pokemon[];
  boxes: Box[];
};

/** Sem game, o arquivo não pôde ser lido. */
export type SaveSummary = { id: string; path: string; game: string | null; trainer: string | null };

export type Progress = { seen: string[]; caught: string[]; owned: string[] };

async function get<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Falha ao carregar (${response.status}).`);
  return (await response.json()) as T;
}

export type DexSpecies = {
  number: number;
  form: number;
  key: string;
  name: string;
  /** Sufixo da forma ("alola", "mega-x"); vazio na forma padrão. */
  tag: string;
  kind: "base" | "regional" | "mega";
  types: number[];
};

export const readDex = () => get<DexSpecies[]>("/api/dex");
export const listSaves = () => get<SaveSummary[]>("/api/saves");
export const readSave = (id: string) => get<Save>(`/api/saves/${id}`);
export const readProgress = () => get<Progress>("/api/progress");

export const readVault = () => get<Box[]>("/api/vault");

/** place é "vault" ou o id de um save. */
export type SlotRef = { place: string; box: number; slot: number };

/** Devolve o que se perdeu, quando o movimento converte entre jogos. */
export async function movePokemon(from: SlotRef, to: SlotRef, hash: string): Promise<string[]> {
  const response = await fetch("/api/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, hash }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Falha ao mover (${response.status}).`);
  return body.warnings;
}

export type PokemonDetails = {
  info: Pokemon;
  types: number[];
  gender: number;
  nature: string;
  statNature: string | null;
  ability: string | null;
  abilityId: number;
  hiddenAbility: boolean;
  item: string | null;
  teraType: number | null;
  alpha: boolean;
  gigantamax: boolean;
  stats: { value: number; iv: number; effort: number }[];
  effortName: string;
  moves: { id: number; name: string; type: number; pp: number }[];
  trainer: string;
  trainerId: string;
  game: string;
  metLocation: string;
  metLevel: number;
  metDate: string | null;
  ball: string;
  friendship: number;
};

/** Box -1 é o time do save. */
export const readPokemon = ({ place, box, slot }: SlotRef) =>
  get<PokemonDetails>(`/api/pokemon?place=${encodeURIComponent(place)}&box=${box}&slot=${slot}`);

export type BatchResult = { moved: { from: SlotRef; to: SlotRef }[]; warnings: string[] };

/** Move vários para os espaços livres do destino, a partir de start. */
export async function moveMany(sources: { from: SlotRef; hash: string }[], start: SlotRef): Promise<BatchResult> {
  const response = await fetch("/api/move-many", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sources, start }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Falha ao mover (${response.status}).`);
  return body as BatchResult;
}

export async function removeSave(id: string) {
  const response = await fetch(`/api/saves/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`Falha ao remover (${response.status}).`);
}

export type Settings = { pokemonMode: boolean; animations: boolean };

export const readSettings = () => get<Settings>("/api/settings");

export async function writeSettings(settings: Settings) {
  const response = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!response.ok) throw new Error(`Falha ao salvar (${response.status}).`);
}

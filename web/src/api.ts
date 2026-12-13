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

/** O movimento converte o Pokémon e precisa ser confirmado. */
export class NeedsConversion extends Error {
  constructor(readonly warnings: string[]) {
    super("Conversão não confirmada.");
  }
}

export async function movePokemon(from: SlotRef, to: SlotRef, hash: string, convert = false) {
  const response = await fetch("/api/move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, hash, convert }),
  });
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  if (response.status === 409) throw new NeedsConversion(body.warnings);
  throw new Error(body?.error ?? `Falha ao mover (${response.status}).`);
}

export async function removeSave(id: string) {
  const response = await fetch(`/api/saves/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`Falha ao remover (${response.status}).`);
}

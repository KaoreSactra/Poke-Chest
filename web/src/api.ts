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
  item: string | null;
  gigantamax: boolean;
  alpha: boolean;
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
export type SaveSummary = {
  id: string;
  path: string;
  game: string | null;
  trainer: string | null;
  modified: string | null;
};

export type Progress = { seen: string[]; caught: string[]; owned: string[] };

async function get<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? `Falha ao carregar (${response.status}).`);
  }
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

/** Conexão com o PokeChest do Switch: os lugares dele entram em /api/saves com id "switch-...". */
export type SwitchFound = { name: string; address: string };
export const isSwitch = (place: string) => place.startsWith("switch-");
export const readSwitch = () => get<{ connected: boolean; address: string | null }>("/api/switch");
export const findSwitch = () => get<SwitchFound[]>("/api/switch/find");
export const disconnectSwitch = () => fetch("/api/switch", { method: "DELETE" });

export async function pairSwitch(address: string, code: string): Promise<void> {
  const response = await fetch("/api/switch/pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, code }),
  });
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  throw new Error(body?.error ?? `Falha ao conectar (${response.status}).`);
}

/** O que está nas boxes, no time e no cofre agora, sem repetir (o shiny conta à parte). */
export const readOwned = () => get<Pokemon[]>("/api/owned");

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

export type AssetStatus = { needed: boolean; running: boolean; done: number; total: number; error: string | null };

export const readAssets = () => get<AssetStatus>("/api/assets");

export async function downloadAssets() {
  const response = await fetch("/api/assets/download", { method: "POST" });
  if (!response.ok) throw new Error(`Falha (${response.status}).`);
}

export async function removeSave(id: string) {
  const response = await fetch(`/api/saves/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`Falha ao remover (${response.status}).`);
}

export type Settings = { pokemonMode: boolean; animations: boolean; closeToTray: boolean; desktopOnly: boolean; startWithSystem: boolean; language: string };

export const readSettings = () => get<Settings>("/api/settings");

export async function writeSettings(settings: Settings) {
  const response = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!response.ok) throw new Error(`Falha ao salvar (${response.status}).`);
}

// ---------- consoles ----------

export type ConsoleInfo = {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  intervalMinutes: number;
  hasPassword: boolean;
};

export type LinkOptions = {
  sendBack: boolean;
  /** Curingas * e ?, ou regex entre barras; vazio aceita .zip e saves soltos. */
  pattern: string;
  /** Aceita {data} e {hora}; vazio usa o padrão do app. */
  uploadName: string;
};

export type ConsoleLink = LinkOptions & { id: string; consoleId: string; folder: string; saveId: string | null };

export type RemoteFile = { name: string; date: string | null };

export type LinkStatus = { id: string; kind: "ok" | "trabalhando" | "pendente" | "conflito" | "erro"; message: string; at: string };

export type SyncState = { revision: number; links: LinkStatus[] };

export type RemoteEntry = { name: string; folder: boolean };

export const readSync = () => get<SyncState>("/api/sync");
export const readConsoles = () => get<{ consoles: ConsoleInfo[]; links: ConsoleLink[] }>("/api/consoles");

async function call(method: string, url: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return;
  const result = await response.json().catch(() => null);
  throw new Error(result?.error ?? `Falha (${response.status}).`);
}

export const saveConsole = (console: Omit<ConsoleInfo, "hasPassword"> & { password: string }) =>
  call("PUT", "/api/consoles", console);
export const removeConsole = (id: string) => call("DELETE", `/api/consoles/${id}`);
export const addLink = (consoleId: string, folder: string, options: LinkOptions) =>
  call("POST", `/api/consoles/${consoleId}/links`, { folder, ...options });
export const updateLink = (id: string, folder: string, options: LinkOptions) =>
  call("PUT", `/api/links/${id}`, { folder, ...options });

export async function previewFolder(id: string, folder: string, pattern: string): Promise<RemoteFile[]> {
  const query = new URLSearchParams({ folder, pattern });
  const response = await fetch(`/api/consoles/${id}/preview?${query}`);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Falha (${response.status}).`);
  return body as RemoteFile[];
}
export const removeLink = (id: string) => call("DELETE", `/api/links/${id}`);
export const syncLink = (id: string) => call("POST", `/api/links/${id}/sync`);
export const resolveLink = (id: string, keepConsole: boolean) => call("POST", `/api/links/${id}/resolve`, { keepConsole });

export async function browseConsole(id: string, folder: string): Promise<RemoteEntry[]> {
  const response = await fetch(`/api/consoles/${id}/browse?folder=${encodeURIComponent(folder)}`);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Falha (${response.status}).`);
  return body as RemoteEntry[];
}

import { useEffect, useMemo, useState } from "react";
import { readDex, type DexSpecies, type Progress } from "./api";
import type { Pick } from "./dexData";
import { Sprite } from "./Sprite";
import { TYPES } from "./types";

// Primeiro e último número de cada geração.
const GENERATIONS = [
  [1, 151], [152, 251], [252, 386], [387, 493], [494, 649],
  [650, 721], [722, 809], [810, 905], [906, 1025],
];

const FILTERS = [
  ["all", "Todos"],
  ["seen", "Vistos"],
  ["caught", "Capturados"],
  ["owned", "Em posse"],
] as const;
type Filter = (typeof FILTERS)[number][0];

type Props = { progress: Progress | null; selected: Pick | null; onSelect: (pick: Pick) => void };

export function Dex({ progress, selected, onSelect }: Props) {
  const [species, setSpecies] = useState<DexSpecies[]>([]);
  const [generation, setGeneration] = useState("");
  const [type, setType] = useState("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    readDex().then(setSpecies, (cause) => setError(String(cause)));
  }, []);

  const sets = useMemo(
    () => ({
      seen: new Set(progress?.seen),
      caught: new Set(progress?.caught),
      owned: new Set(progress?.owned),
    }),
    [progress],
  );

  const term = search.trim().toLowerCase();
  const [first, last] = generation === "" ? [1, Infinity] : GENERATIONS[Number(generation)];
  // Geração e tipo delimitam o conjunto; as contagens por situação são dentro dele.
  const scope = species
    .filter(({ number }) => number >= first && number <= last)
    .filter((entry) => kind === "" || entry.kind === kind)
    .filter(({ types }) => type === "" || types.includes(Number(type)));
  const entries = scope
    .filter(({ key }) => filter === "all" || sets[filter].has(key))
    .filter(({ name, number }) => name.toLowerCase().includes(term) || String(number) === term);

  const status = (key: string) =>
    sets.owned.has(key) ? "Em posse" : sets.caught.has(key) ? "Capturado" : sets.seen.has(key) ? "Visto" : "";

  return (
    <>
      <div className="toolbar">
        <h1>Pokédex nacional</h1>
        <div className="filters" role="group" aria-label="Filtrar pela situação nos saves">
          {FILTERS.map(([key, label]) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label} ({key === "all" ? scope.length : scope.filter((entry) => sets[key].has(entry.key)).length})
            </button>
          ))}
        </div>
        <select value={generation} onChange={(event) => setGeneration(event.target.value)} aria-label="Geração">
          <option value="">Todas as gerações</option>
          {GENERATIONS.map((_, index) => (
            <option key={index} value={index}>
              {index + 1}ª geração
            </option>
          ))}
        </select>
        <select value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Formas">
          <option value="">Espécies e formas</option>
          <option value="base">Só espécies</option>
          <option value="regional">Regionais</option>
          <option value="mega">Mega</option>
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {TYPES.map((name, index) => (
            <option key={index} value={index}>
              {name}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nome ou número"
          aria-label="Buscar Pokémon"
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {species.length > 0 && entries.length === 0 && (
        <p>
          {filter !== "all" && !term && sets[filter].size === 0
            ? "Nada aqui ainda. Adicione seus saves na aba Boxes."
            : "Nenhum Pokémon encontrado."}
        </p>
      )}
      <ul className="dex">
        {entries.map(({ name, number, form, tag, key }) => (
          <li key={key} className={sets.seen.size > 0 && !sets.seen.has(key) ? "missing" : undefined}>
            <button
              aria-pressed={selected?.number === number && selected.form === form}
              onClick={() => onSelect({ number, form, tag })}
            >
              <Sprite number={number} tag={tag} />
              <span>#{String(number).padStart(4, "0")}</span>
              <strong>{name}</strong>
              <small>{status(key) || "\u00a0"}</small>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

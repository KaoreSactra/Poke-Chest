import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent } from "react";
import { readDex, type DexSpecies, type Progress } from "./api";
import type { Pick } from "./dexData";
import { Icon, TypeIcon, type IconName } from "./icons";
import { Pixels, STATUS_PIXELS } from "./pixelIcons";
import { Sprite } from "./Sprite";
import { motionOn, typeColor } from "./theme";
import { TYPES } from "./types";

// Primeiro e último número de cada geração.
const GENERATIONS = [
  [1, 151], [152, 251], [252, 386], [387, 493], [494, 649],
  [650, 721], [722, 809], [810, 905], [906, 1025],
];

type Filter = "seen" | "caught" | "owned";

const FILTERS: [Filter, string, string, IconName][] = [
  ["seen", "Vistos", "#8fd3ff", "olho"],
  ["caught", "Capturados", "#cfd4e8", "selo"],
  ["owned", "Em posse", "#f4c562", "mochila"],
];

/** Inclinação e brilho da carta seguem o ponteiro. */
// Medido no <li>, que fica parado: medir no próprio card girado fazia a inclinação oscilar.
function tilt(event: PointerEvent<HTMLLIElement>) {
  const card = event.currentTarget.firstElementChild as HTMLElement | null;
  if (!motionOn() || !card) return;
  const box = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - box.x) / box.width;
  const y = (event.clientY - box.y) / box.height;
  card.style.setProperty("--mx", `${x * 100}%`);
  card.style.setProperty("--my", `${y * 100}%`);
  card.style.setProperty("--rx", `${(0.5 - y) * 16}deg`);
  card.style.setProperty("--ry", `${(x - 0.5) * 16}deg`);
}

function untilt(event: PointerEvent<HTMLLIElement>) {
  const card = event.currentTarget.firstElementChild as HTMLElement | null;
  card?.style.removeProperty("--rx");
  card?.style.removeProperty("--ry");
}

type Props = { look: (key: string) => string; progress: Progress | null; selected: Pick | null; onSelect: (pick: Pick) => void };

export function Dex({ look, progress, selected, onSelect }: Props) {
  const [species, setSpecies] = useState<DexSpecies[]>([]);
  const [generation, setGeneration] = useState("");
  const [type, setType] = useState("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter | null>(null);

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
  // Geração, tipo e forma delimitam o conjunto; as contagens são dentro dele.
  const scope = species
    .filter(({ number }) => number >= first && number <= last)
    .filter((entry) => kind === "" || entry.kind === kind)
    .filter(({ types }) => type === "" || types.includes(Number(type)));
  const entries = scope
    .filter(({ key }) => filter === null || sets[filter].has(key))
    .filter(({ name, number }) => name.toLowerCase().includes(term) || String(number) === term);

  // Nível do brilho no canto: 0 não visto, 1 visto, 2 capturado, 3 em posse.
  const level = (key: string) => (sets.owned.has(key) ? 3 : sets.caught.has(key) ? 2 : sets.seen.has(key) ? 1 : 0);
  const status = ["Não visto", "Visto", "Capturado", "Em posse"];

  return (
    <div className="dex-screen">
      <div className="progresso" role="group" aria-label="Filtrar pela situação nos saves">
        {FILTERS.map(([key, label, color, icon]) => {
          const total = scope.filter((entry) => sets[key].has(entry.key)).length;
          return (
            <button
              key={key}
              className="meta"
              style={{ "--cor": color } as CSSProperties}
              aria-pressed={filter === key}
              onClick={() => setFilter(filter === key ? null : key)}
            >
              <span className="rosca">
                <Icon name={icon} />
                <svg viewBox="0 0 44 44" aria-hidden="true">
                  <circle cx="22" cy="22" r="18" />
                  <circle cx="22" cy="22" r="18" strokeDashoffset={113 - (113 * total) / Math.max(scope.length, 1)} />
                </svg>
              </span>
              <span>
                <b>
                  {total}
                  <small> / {scope.length}</small>
                </b>
                {label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="filtros">
        <select value={generation} onChange={(event) => setGeneration(event.target.value)} aria-label="Geração">
          <option value="">Todas as gerações</option>
          {GENERATIONS.map((_, index) => (
            <option key={index} value={index}>
              {index + 1}ª geração
            </option>
          ))}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {TYPES.map((name, index) => (
            <option key={index} value={index}>
              {name}
            </option>
          ))}
        </select>
        <select value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Formas">
          <option value="">Espécies e formas</option>
          <option value="base">Só espécies</option>
          <option value="regional">Regionais</option>
          <option value="mega">Mega</option>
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
          {filter && !term && sets[filter].size === 0
            ? "Nada aqui ainda. Adicione seus saves nas configurações."
            : "Nenhum Pokémon encontrado."}
        </p>
      )}

      <ul className="dex">
        {entries.map(({ name, number, form, tag, key, types }, index) => (
          <li
            key={key}
            // Só as primeiras cartas entram em cascata.
            className={[look(key), index < 24 ? "entra" : ""].join(" ")}
            style={{ "--i": index } as CSSProperties}
            onPointerMove={tilt}
            onPointerLeave={untilt}
            // A borda do <li> que o card girado deixa descoberta também seleciona.
            onClick={(event) => event.target === event.currentTarget && onSelect({ number, form, tag, key })}
          >
            <button
              className={`carta e${level(key)}`}
              data-n={number}
              style={{ "--a": typeColor(types[0]), "--b": typeColor(types[1] ?? types[0]) } as CSSProperties}
              aria-pressed={selected?.number === number && selected.form === form}
              title={look(key) === "silhouette" ? "Ainda não visto" : `${name} · ${status[level(key)]}`}
              onClick={() => onSelect({ number, form, tag, key })}
            >
              {level(key) > 0 && (
                <span className="joia">
                  <Pixels grid={[STATUS_PIXELS.visto, STATUS_PIXELS.capturado, STATUS_PIXELS.posse][level(key) - 1]} />
                </span>
              )}
              <Sprite number={number} tag={tag} look={look(key)} />
              <strong>{look(key) === "silhouette" ? "???" : name}</strong>
              <span className="pontos">
                {types.map((item) => (
                  <span key={item} style={{ "--c": typeColor(item) } as CSSProperties} title={TYPES[item]}>
                    <TypeIcon type={item} />
                  </span>
                ))}
              </span>
              <span className="oculto">
                número {number}, {status[level(key)]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

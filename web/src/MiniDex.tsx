import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { readDex, readOwned, readProgress, type DexSpecies, type Progress } from "./api";
import { GAME_GROUPS, readDexEntry, useExtra, type DexEntry, type Extra } from "./dexData";
import { Icon, Mark, TypeChip } from "./icons";
import { Pixels, STATUS_PIXELS } from "./pixelIcons";
import { Sprite } from "./Sprite";
import { weaknesses } from "./types";
import { useSettings } from "./useSettings";
import { drag, ownFrame, send } from "./window";

const STATS = [["hp", "PS"], ["atk", "ATQ"], ["def", "DEF"], ["spA", "ATQ.E"], ["spD", "DEF.E"], ["spe", "VEL"]] as const;
const PAGES = ["Ficha", "Fraquezas", "Atributos", "Habilidades"] as const;
type Filter = "todos" | "vistos" | "capturados" | "posse";

/** Encolhida, a janela é só o portal: arrastar move, clicar abre. */
function Bubble({ onExpand }: { onExpand: () => void }) {
  const moved = useRef(false);

  function down(event: PointerEvent<HTMLButtonElement>) {
    const target = event.currentTarget;
    const { screenX, screenY, pointerId } = event;
    moved.current = false;
    target.setPointerCapture(pointerId);
    send("grab");
    const move = (next: globalThis.PointerEvent) => {
      const dx = next.screenX - screenX;
      const dy = next.screenY - screenY;
      if (Math.hypot(dx, dy) > 4) moved.current = true;
      if (moved.current) send("move", dx, dy);
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("lostpointercapture", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("lostpointercapture", stop);
  }

  return (
    <button className="mini-icone" onPointerDown={down} onClick={() => !moved.current && onExpand()} title="Abrir a Mini Pokédex">
      <Mark />
    </button>
  );
}

export function MiniDex() {
  const { settings, update } = useSettings();
  const [collapsed, setCollapsed] = useState(false);
  const [species, setSpecies] = useState<DexSpecies[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  // Chaves das espécies e formas que você tem agora em shiny.
  const [shinies, setShinies] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("vistos");
  const [search, setSearch] = useState("");
  const [key, setKey] = useState("");
  const [page, setPage] = useState(0);
  const [shiny, setShiny] = useState(false);
  const [game, setGame] = useState("sl");
  const [entry, setEntry] = useState<DexEntry | null>(null);
  const extra = useExtra();
  const [error, setError] = useState("");
  const current = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    readDex().then(setSpecies, (cause) => setError(String(cause)));
    const read = () => {
      readProgress().then(setProgress, (cause) => setError(String(cause)));
      readOwned().then(
        (list) =>
          setShinies(
            new Set(
              list
                .filter((pokemon) => pokemon.shiny)
                .flatMap((pokemon) => [`${pokemon.species}`, `${pokemon.species}-${pokemon.form}`]),
            ),
          ),
        (cause) => setError(String(cause)),
      );
    };
    read();
    // Os saves podem ter mudado desde a última olhada.
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  const sets = useMemo(
    () => ({ seen: new Set(progress?.seen), caught: new Set(progress?.caught), owned: new Set(progress?.owned) }),
    [progress],
  );
  // No filtro "posse", quem você tem em shiny aparece shiny.
  const mineShiny = (id: string) => filter === "posse" && shinies.has(id);
  const hidden = settings.pokemonMode;
  const seen = (id: string) => sets.seen.has(id);
  const caught = (id: string) => sets.caught.has(id);
  // Modo Pokémon: não visto é vulto; visto e não capturado fica sem cor.
  const look = (id: string) => (!hidden || caught(id) ? "" : seen(id) ? "gray" : "silhouette");

  const term = search.trim().toLowerCase();
  const list = species.filter(
    (item) =>
      (filter === "todos" ||
        (filter === "posse" ? sets.owned.has(item.key) : filter === "vistos" ? seen(item.key) : caught(item.key))) &&
      (!term || String(item.number) === term || ((!hidden || seen(item.key)) && item.name.toLowerCase().includes(term))),
  );
  const selected = list.find((item) => item.key === key) ?? list[0];
  const unknown = selected !== undefined && hidden && !seen(selected.key);
  const locked = selected !== undefined && hidden && !caught(selected.key);

  useEffect(() => {
    if (!selected || unknown) return;
    const request = new AbortController();
    setEntry(null);
    readDexEntry(selected, game, request.signal).then(setEntry, (cause) => {
      if (!request.signal.aborted) setError(String(cause));
    });
    return () => request.abort();
  }, [selected?.key, unknown, game]);

  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [selected?.key]);

  if (collapsed)
    return (
      <Bubble
        onExpand={() => {
          setCollapsed(false);
          send("mini-expand");
        }}
      />
    );

  const details = entry?.species.key === selected?.key ? entry?.details : undefined;

  function move(step: number) {
    const index = list.findIndex((item) => item.key === selected?.key);
    const next = list[Math.min(list.length - 1, Math.max(0, index + step))];
    if (next) setKey(next.key);
  }

  const turn = (step: number) => setPage((value) => (value + step + PAGES.length) % PAGES.length);

  function keys(event: KeyboardEvent) {
    if ((event.target as Element).closest("select")) return;
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === "ArrowUp") move(-1);
    else if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowLeft" && !typing) turn(-1);
    else if (event.key === "ArrowRight" && !typing) turn(1);
    else return;
    event.preventDefault();
  }

  return (
    <div className="aparelho" onKeyDown={keys} tabIndex={-1}>
      <header onPointerDown={drag("move")}>
        <i className="lente" />
        <i className="led vermelho" />
        <i className="led amarelo" />
        <i className="led verde" />
        <div>
          <button onClick={() => send("mini-full")} title="Abrir o app" aria-label="Abrir o app">
            <Icon name="dex" />
          </button>
          {ownFrame && (
            <>
              <button
                onClick={() => {
                  setCollapsed(true);
                  send("mini-collapse");
                }}
                title="Encolher para um ícone"
                aria-label="Encolher"
              >
                <Icon name="min" />
              </button>
              <button onClick={() => send("close")} title="Fechar" aria-label="Fechar">
                <Icon name="x" />
              </button>
            </>
          )}
        </div>
      </header>

      <section className="moldura">
        <div className="visor">
          {error && <p role="alert">{error}</p>}
          {!selected ? (
            <p className="recado">{progress ? "Nada por aqui. Adicione saves ou mude o filtro." : "Carregando…"}</p>
          ) : (
            <>
              <div className="cabecalho">
                <span>No. {String(selected.number).padStart(4, "0")}</span>
                <strong>{unknown ? "???" : selected.name}</strong>
                {caught(selected.key) && <Pixels grid={STATUS_PIXELS.capturado} />}
              </div>

              {unknown ? (
                <div className="ficha">
                  <Sprite number={selected.number} tag={selected.tag} look="silhouette" />
                  <p className="recado">Sem registro. Encontre este Pokémon para preencher a ficha.</p>
                </div>
              ) : page === 0 ? (
                <div className="ficha">
                  <Sprite
                    key={`${selected.key}-${shiny || mineShiny(selected.key)}`}
                    number={selected.number}
                    tag={selected.tag}
                    look={look(selected.key)}
                    shiny={shiny || mineShiny(selected.key)}
                  />
                  <div className="fila">
                    {selected.types.map((type) => <TypeChip key={type} type={type} />)}
                  </div>
                  <p>
                    {locked
                      ? "Visto. Capture para registrar os dados."
                      : (extra?.texts[selected.number]?.[entry?.game ?? game] ?? extra?.texts[selected.number]?.latest ?? "")}
                  </p>
                </div>
              ) : locked ? (
                <p className="recado">Capture para registrar os dados.</p>
              ) : !details ? (
                <p className="recado">{entry && !entry.details ? "Fora dos jogos principais." : "Lendo…"}</p>
              ) : page === 1 ? (
                <ul className="lista-visor">
                  {weaknesses(details.types).map(([factor, types]) => (
                    <li key={factor}>
                      <b>×{factor.toLocaleString("pt-BR")}</b>
                      <div className="fila">
                        {types.map((type) => <TypeChip key={type} type={type} />)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : page === 2 ? (
                <ul className="lista-visor barras">
                  {STATS.map(([stat, label]) => (
                    <li key={stat}>
                      <span>{label}</span>
                      <b>{details.stats[stat]}</b>
                      <i style={{ width: `${Math.min(100, (details.stats[stat] / 180) * 100)}%` }} />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="lista-visor">
                  {details.abilities?.map((ability) => (
                    <li key={ability.id} className="habil">
                      <b>
                        {ability.name}
                        {ability.hidden && " (oculta)"}
                      </b>
                      <p>{extra?.abilityText?.[ability.id] ?? ""}</p>
                    </li>
                  )) ?? <li>Este jogo não usa habilidades.</li>}
                </ul>
              )}
            </>
          )}
        </div>
        <div className="legenda">
          <span>{PAGES[page]}</span>
          <select value={entry?.game ?? game} onChange={(event) => setGame(event.target.value)} aria-label="Versão do jogo">
            {GAME_GROUPS.map(([group, games]) => (
              <optgroup key={group} label={group}>
                {games.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </section>

      <div className="teclas" role="group" aria-label="Quais mostrar">
        {(["posse", "vistos", "capturados", "todos"] as const).map((option) => (
          <button key={option} aria-pressed={filter === option} onClick={() => setFilter(option)}>
            {option}
          </button>
        ))}
        <button
          className="modo"
          aria-pressed={hidden}
          onClick={() => update({ ...settings, pokemonMode: !hidden })}
          title="Modo Pokémon: não vistos em vulto, não capturados sem cor"
        >
          modo
        </button>
      </div>

      <div className="registro">
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar…" aria-label="Buscar Pokémon" />
        <ul>
          {list.map((item) => (
            <li key={item.key}>
              <button
                ref={item.key === selected?.key ? current : undefined}
                aria-current={item.key === selected?.key ? "true" : undefined}
                onClick={() => setKey(item.key)}
              >
                <Sprite key={String(mineShiny(item.key))} number={item.number} tag={item.tag} look={look(item.key)} shiny={mineShiny(item.key)} />
                <small>{String(item.number).padStart(4, "0")}</small>
                <span>
                  {mineShiny(item.key) && "★ "}
                  {hidden && !seen(item.key) ? "?????" : item.name}
                </span>
                {caught(item.key) && <Pixels grid={STATUS_PIXELS.capturado} />}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <footer>
        <div className="cruz">
          <button className="cima" onClick={() => move(-1)} aria-label="Anterior">▲</button>
          <button className="esquerda" onClick={() => turn(-1)} aria-label="Página anterior">◀</button>
          <i />
          <button className="direita" onClick={() => turn(1)} aria-label="Próxima página">▶</button>
          <button className="baixo" onClick={() => move(1)} aria-label="Próximo">▼</button>
        </div>
        <span className="contagem">
          {sets.seen.size} vistos · {sets.caught.size} capturados
        </span>
        <button className="redondo" aria-pressed={shiny} onClick={() => setShiny(!shiny)} title="Ver shiny">
          ✦
        </button>
      </footer>
    </div>
  );
}

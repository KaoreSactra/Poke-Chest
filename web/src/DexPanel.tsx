import { useEffect, useState, type CSSProperties } from "react";
import { GAME_GROUPS, GAMES, readDexEntry, useExtra, type DexDetails, type DexEntry, type Extra, type Pick } from "./dexData";
import { AboutTab, EvolutionTab, MovesTab, StatsTab } from "./DexTabs";
import { Habitat } from "./Habitat";
import { Icon, type IconName } from "./icons";
import { useTheme } from "./theme";

const TABS = [["Sobre", "livro"], ["Atributos", "hexa"], ["Golpes", "golpe"], ["Jornada", "mapa"]] as const satisfies [string, IconName][];
type Tab = (typeof TABS)[number][0];

type Props = {
  look: (key: string) => string;
  pick: Pick;
  game: string;
  onGame: (game: string) => void;
  onSelect: (pick: Pick) => void;
  onClose: () => void;
};

export function DexPanel({ look, pick, game, onGame, onSelect, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("Sobre");
  const [entry, setEntry] = useState<DexEntry | null>(null);
  const extra = useExtra();
  const [error, setError] = useState("");
  const { number, form, tag } = pick;

  useEffect(() => {
    const request = new AbortController();
    setEntry(null);
    setError("");
    readDexEntry(pick, game, request.signal).then(setEntry, (cause) => {
      if (!request.signal.aborted) setError(String(cause));
    });
    return () => request.abort();
  }, [number, form, game]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const types = entry?.details?.types;
  useTheme(types);

  // Modo Pokémon: não visto fica sem ficha; visto mostra só o básico, sem atributos, golpes e evolução.
  const unknown = look(pick.key) === "silhouette";
  const locked = look(pick.key) === "gray";
  const tabs = locked ? TABS.filter(([name]) => name === "Sobre" || name === "Jornada") : TABS;
  const shown = tabs.some(([name]) => name === tab) ? tab : "Sobre";

  return (
    <aside className="panel" aria-label="Detalhes do Pokémon">
      <div className="panel-head">
        <select value={entry?.game ?? game} onChange={(event) => onGame(event.target.value)} aria-label="Versão do jogo">
          {GAME_GROUPS.map(([group, games]) => (
            <optgroup key={group} label={group}>
              {games.map(([key, label]) => (
                <option key={key} value={key} disabled={entry ? !entry.games.includes(key) : false}>
                  {label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button onClick={onClose} aria-label="Fechar painel">
          <Icon name="x" />
        </button>
      </div>

      <Habitat
        number={number}
        tag={tag}
        name={unknown ? "???" : (entry?.species.name ?? "")}
        types={types ?? entry?.species.types ?? []}
        look={look(pick.key)}
      />

      <div className="panel-body">
      {unknown && <p className="note">Sem registro. Encontre este Pokémon para preencher a ficha.</p>}
      {!unknown && error && <p role="alert">{error}</p>}
      {!unknown && !entry && !error && <p>Carregando…</p>}
      {!unknown && entry && !entry.details && <p>Nenhum dos jogos principais tem este Pokémon.</p>}
      {locked && entry?.details && <p className="note">Visto. Capture para registrar atributos, golpes e evolução.</p>}
      {!unknown && entry?.details && entry.game !== game && (
        <p className="note">
          Não existe em {GAMES.find(([key]) => key === game)?.[1]}; mostrando outra versão.
        </p>
      )}

      {!unknown && entry?.details && (
        <>
          <nav className="tabs">
            <i style={{ "--aba": tabs.findIndex(([name]) => name === shown) } as CSSProperties} />
            {tabs.map(([name, icon]) => (
              <button key={name} aria-current={shown === name ? "page" : undefined} onClick={() => setTab(name)}>
                <Icon name={icon} />
                {name}
              </button>
            ))}
          </nav>
          <Content
            tab={shown}
            locked={locked}
            details={entry.details}
            extra={extra ?? null}
            number={number}
            tag={tag}
            game={entry.game}
            onSelect={onSelect}
            look={look}
          />
          {extra === null && <p className="note">Sem descrição, medidas e poder dos golpes: rode `npm run data`.</p>}
        </>
      )}
      </div>
    </aside>
  );
}

type ContentProps = {
  tab: Tab;
  locked: boolean;
  details: DexDetails;
  extra: Extra | null;
  number: number;
  tag: string;
  game: string;
  onSelect: (pick: Pick) => void;
  look: (key: string) => string;
};

function Content({ tab, locked, details, extra, number, tag, game, onSelect, look }: ContentProps) {
  switch (tab) {
    case "Sobre":
      return <AboutTab details={details} extra={extra} number={number} tag={tag} game={game} />;
    case "Atributos":
      return <StatsTab details={details} number={number} game={game} />;
    case "Jornada":
      return <EvolutionTab details={details} onSelect={onSelect} look={look} showLine={!locked} />;
    case "Golpes":
      return <MovesTab details={details} extra={extra} />;
  }
}

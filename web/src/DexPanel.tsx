import { useEffect, useState, type CSSProperties } from "react";
import { GAMES, readDexEntry, readExtra, type DexDetails, type DexEntry, type Extra, type Pick } from "./dexData";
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
  const [extra, setExtra] = useState<Extra | null | undefined>(undefined);
  const [error, setError] = useState("");
  const { number, form, tag } = pick;

  useEffect(() => {
    readExtra().then(setExtra);
  }, []);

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

  return (
    <aside className="panel" aria-label="Detalhes do Pokémon">
      <div className="panel-head">
        <select value={entry?.game ?? game} onChange={(event) => onGame(event.target.value)} aria-label="Versão do jogo">
          {GAMES.map(([key, label]) => (
            <option key={key} value={key} disabled={entry ? !entry.games.includes(key) : false}>
              {label}
            </option>
          ))}
        </select>
        <button onClick={onClose} aria-label="Fechar painel">
          <Icon name="x" />
        </button>
      </div>

      <Habitat
        number={number}
        tag={tag}
        name={entry?.species.name ?? ""}
        types={types ?? entry?.species.types ?? []}
        look={entry ? look(entry.species.key) : ""}
      />

      <div className="panel-body">
      {error && <p role="alert">{error}</p>}
      {!entry && !error && <p>Carregando…</p>}
      {entry && !entry.details && <p>Nenhum dos jogos de Switch tem este Pokémon.</p>}
      {entry?.details && entry.game !== game && (
        <p className="note">
          Não existe em {GAMES.find(([key]) => key === game)?.[1]}; mostrando outra versão.
        </p>
      )}

      {entry?.details && (
        <>
          <nav className="tabs">
            <i style={{ "--aba": TABS.findIndex(([name]) => name === tab) } as CSSProperties} />
            {TABS.map(([name, icon]) => (
              <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>
                <Icon name={icon} />
                {name}
              </button>
            ))}
          </nav>
          <Content
            tab={tab}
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
  details: DexDetails;
  extra: Extra | null;
  number: number;
  tag: string;
  game: string;
  onSelect: (pick: Pick) => void;
  look: (key: string) => string;
};

function Content({ tab, details, extra, number, tag, game, onSelect, look }: ContentProps) {
  switch (tab) {
    case "Sobre":
      return <AboutTab details={details} extra={extra} number={number} tag={tag} game={game} />;
    case "Atributos":
      return <StatsTab details={details} number={number} game={game} />;
    case "Jornada":
      return <EvolutionTab details={details} onSelect={onSelect} look={look} />;
    case "Golpes":
      return <MovesTab details={details} extra={extra} />;
  }
}

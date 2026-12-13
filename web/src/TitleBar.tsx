import type { LinkStatus } from "./api";
import { Icon, Mark } from "./icons";
import { desktop, drag, ownFrame, send } from "./window";

export type Screen = "dex" | "boxes" | "jardim";

const SCREENS = [["dex", "Pokédex"], ["boxes", "Boxes"], ["jardim", "Jardins"]] as const;

/** Trilho lateral com a marca e a navegação. */
type RailProps = { screen: Screen; onScreen: (screen: Screen) => void; onPet: () => void };

export function Rail({ screen, onScreen, onPet }: RailProps) {
  return (
    <nav className="trilho">
      <Mark />
      {SCREENS.map(([key, label]) => (
        <button key={key} aria-current={screen === key ? "page" : undefined} onClick={() => onScreen(key)}>
          <Icon name={key} />
          {label}
        </button>
      ))}
      {desktop && (
        <button className="abrir-mini" onClick={() => send("open-mini")} title="Abrir a Mini Pokédex por cima das outras janelas">
          <Icon name="mini" />
          Mini
        </button>
      )}
      {desktop && (
        <button onClick={onPet} title="Soltar um Pokémon capturado na área de trabalho">
          <Icon name="pegada" />
          Mesa
        </button>
      )}
    </nav>
  );
}

/** Resumo da sincronização: o que pede atenção vem primeiro. */
function summary(status: LinkStatus[]) {
  const find = (kind: LinkStatus["kind"]) => status.find((item) => item.kind === kind);
  return find("conflito") ?? find("trabalhando") ?? find("erro") ?? find("pendente") ?? find("ok");
}

type Props = { status: LinkStatus[]; onSettings: () => void; onSync: () => void };

export function TitleBar({ status, onSettings, onSync }: Props) {
  const current = summary(status);
  return (
    <header
      className="titlebar"
      onPointerDown={drag("move")}
      onDoubleClick={(event) => {
        if (ownFrame && !(event.target as Element).closest("button")) send("maximize");
      }}
    >
      <strong>PokeChest</strong>
      <small>seu baú vivo</small>
      <div className="window-buttons">
        {current && (
          <button className={`sinal ${current.kind}`} onClick={onSync} title={current.message}>
            <i />
            {{ ok: "Console em dia", trabalhando: "Sincronizando", pendente: "A enviar", conflito: "Conflito", erro: "Sem console" }[current.kind]}
          </button>
        )}
        <button className="engrenagem" onClick={onSettings} aria-label="Configurações" title="Configurações">
          <Icon name="config" />
        </button>
        {ownFrame && (
          <>
            <button onClick={() => send("minimize")} aria-label="Minimizar">
              <Icon name="min" />
            </button>
            <button onClick={() => send("maximize")} aria-label="Maximizar">
              <Icon name="max" />
            </button>
            <button className="close" onClick={() => send("close")} aria-label="Fechar">
              <Icon name="x" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}

import { Icon, Mark } from "./icons";
import { drag, ownFrame, send } from "./window";

export type Screen = "dex" | "boxes";

const SCREENS = [["dex", "Pokédex"], ["boxes", "Boxes"]] as const;

/** Trilho lateral com a marca e a navegação. */
export function Rail({ screen, onScreen }: { screen: Screen; onScreen: (screen: Screen) => void }) {
  return (
    <nav className="trilho">
      <Mark />
      {SCREENS.map(([key, label]) => (
        <button key={key} aria-current={screen === key ? "page" : undefined} onClick={() => onScreen(key)}>
          <Icon name={key} />
          {label}
        </button>
      ))}
    </nav>
  );
}

export function TitleBar({ onSettings }: { onSettings: () => void }) {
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

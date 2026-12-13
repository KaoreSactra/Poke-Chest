import { drag, ownFrame, send } from "./window";

export type Screen = "dex" | "boxes";

type Props = {
  screen: Screen;
  onScreen: (screen: Screen) => void;
  onSettings: () => void;
};

export function TitleBar({ screen, onScreen, onSettings }: Props) {
  return (
    <header
      className="titlebar"
      onPointerDown={drag("move")}
      onDoubleClick={(event) => {
        if (ownFrame && !(event.target as Element).closest("button")) send("maximize");
      }}
    >
      <strong>PokeChest</strong>
      <nav>
        <button aria-current={screen === "dex" ? "page" : undefined} onClick={() => onScreen("dex")}>
          Pokédex
        </button>
        <button aria-current={screen === "boxes" ? "page" : undefined} onClick={() => onScreen("boxes")}>
          Boxes
        </button>
      </nav>

      <div className="window-buttons">
        <button onClick={onSettings} aria-label="Configurações" title="Configurações">
          ⚙
        </button>
        {ownFrame && (
          <>
            <button onClick={() => send("minimize")} aria-label="Minimizar">
              —
            </button>
            <button onClick={() => send("maximize")} aria-label="Maximizar">
              □
            </button>
            <button className="close" onClick={() => send("close")} aria-label="Fechar">
              ✕
            </button>
          </>
        )}
      </div>
    </header>
  );
}

import { useCallback, useMemo, useRef, useState } from "react";
import { Boxes } from "./Boxes";
import { Dex } from "./Dex";
import { DexPanel } from "./DexPanel";
import type { Pick } from "./dexData";
import { Settings } from "./Settings";
import { Rail, TitleBar, type Screen } from "./TitleBar";
import { useSaves } from "./useSaves";
import { useSettings } from "./useSettings";
import { drag, ownFrame } from "./window";

export function App() {
  const [screen, setScreen] = useState<Screen>("dex");
  const library = useSaves();
  const preferences = useSettings();
  // Modo Pokémon: não visto é silhueta; visto e não capturado fica sem cor.
  const look = useMemo(() => {
    const seen = new Set(library.progress?.seen);
    const caught = new Set(library.progress?.caught);
    const enabled = preferences.settings.pokemonMode && library.progress !== null;
    return (key: string) => (!enabled || caught.has(key) ? "" : seen.has(key) ? "gray" : "silhouette");
  }, [library.progress, preferences.settings.pokemonMode]);
  const [selected, setSelected] = useState<Pick | null>(null);
  const [game, setGame] = useState("sl");
  const settings = useRef<HTMLDialogElement>(null);
  const close = useCallback(() => setSelected(null), []);

  return (
    <>
      <Rail screen={screen} onScreen={setScreen} />
      <TitleBar onSettings={() => settings.current?.showModal()} />
      <div className="content">
        <main key={screen}>
          {screen === "dex" ? (
            <Dex look={look} progress={library.progress} selected={selected} onSelect={setSelected} />
          ) : (
            <Boxes library={library} />
          )}
        </main>
        {screen === "dex" && selected !== null && (
          <DexPanel look={look} pick={selected} game={game} onGame={setGame} onSelect={setSelected} onClose={close} />
        )}
      </div>

      <Settings ref={settings} library={library} preferences={preferences} />

      {ownFrame && <div className="resize-grip" onPointerDown={drag("resize")} aria-hidden="true" />}
    </>
  );
}

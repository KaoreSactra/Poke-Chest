import { useCallback, useRef, useState } from "react";
import { Boxes } from "./Boxes";
import { Dex } from "./Dex";
import { DexPanel } from "./DexPanel";
import type { Pick } from "./dexData";
import { Settings } from "./Settings";
import { TitleBar, type Screen } from "./TitleBar";
import { useSaves } from "./useSaves";
import { drag, ownFrame } from "./window";

export function App() {
  const [screen, setScreen] = useState<Screen>("dex");
  const library = useSaves();
  const [selected, setSelected] = useState<Pick | null>(null);
  const [game, setGame] = useState("sl");
  const settings = useRef<HTMLDialogElement>(null);
  const close = useCallback(() => setSelected(null), []);

  return (
    <>
      <TitleBar screen={screen} onScreen={setScreen} onSettings={() => settings.current?.showModal()} />
      <div className="content">
        <main>
          {screen === "dex" ? (
            <Dex progress={library.progress} selected={selected} onSelect={setSelected} />
          ) : (
            <Boxes library={library} />
          )}
        </main>
        {screen === "dex" && selected !== null && (
          <DexPanel pick={selected} game={game} onGame={setGame} onSelect={setSelected} onClose={close} />
        )}
      </div>

      <Settings ref={settings} library={library} />

      {ownFrame && <div className="resize-grip" onPointerDown={drag("resize")} aria-hidden="true" />}
    </>
  );
}

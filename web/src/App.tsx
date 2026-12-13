import { useCallback, useMemo, useRef, useState } from "react";
import { Boxes } from "./Boxes";
import { Dex } from "./Dex";
import { DexPanel } from "./DexPanel";
import { FirstRun } from "./FirstRun";
import { Gardens } from "./Garden";
import type { Pick } from "./dexData";
import { PetPicker } from "./PetPicker";
import { Settings, type SettingsTab } from "./Settings";
import { Rail, TitleBar, type Screen } from "./TitleBar";
import { useSaves } from "./useSaves";
import { useSettings } from "./useSettings";
import { useSync } from "./useSync";
import { drag, ownFrame } from "./window";

export function App() {
  const [screen, setScreen] = useState<Screen>("dex");
  const library = useSaves();
  const status = useSync(library.refresh);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("geral");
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
  const picker = useRef<HTMLDialogElement>(null);
  // Só monta o seletor (e os sprites dele) enquanto está aberto.
  const [picking, setPicking] = useState(false);
  const close = useCallback(() => setSelected(null), []);

  return (
    <>
      <FirstRun />
      <Rail screen={screen} onScreen={setScreen} onPet={() => setPicking(true)} />
      <TitleBar
        status={status}
        onSettings={() => settings.current?.showModal()}
        onSync={() => {
          setSettingsTab("consoles");
          settings.current?.showModal();
        }}
      />
      <div className="content">
        <main key={screen}>
          {screen === "dex" ? (
            <Dex look={look} progress={library.progress} selected={selected} onSelect={setSelected} />
          ) : screen === "boxes" ? (
            <Boxes library={library} />
          ) : (
            <Gardens library={library} />
          )}
        </main>
        {screen === "dex" && selected !== null && (
          <DexPanel look={look} pick={selected} game={game} onGame={setGame} onSelect={setSelected} onClose={close} />
        )}
      </div>

      {picking && (
        <PetPicker
          ref={(dialog) => {
            picker.current = dialog;
            if (dialog && !dialog.open) dialog.showModal();
          }}
          onClose={() => setPicking(false)}
        />
      )}
      <Settings
        ref={settings}
        library={library}
        preferences={preferences}
        status={status}
        tab={settingsTab}
        onTab={setSettingsTab}
      />

      {ownFrame && <div className="resize-grip" onPointerDown={drag("resize")} aria-hidden="true" />}
    </>
  );
}

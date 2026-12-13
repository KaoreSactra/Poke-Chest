import { useCallback, useEffect, useState, type Ref } from "react";
import { readConsoles, type ConsoleInfo, type ConsoleLink, type LinkStatus } from "./api";
import { ConsoleSettings } from "./ConsoleSettings";
import { SavesSettings } from "./SavesSettings";
import type { Library } from "./useSaves";
import type { Preferences } from "./useSettings";

export type SettingsTab = "geral" | "saves" | "consoles";

const TABS: [SettingsTab, string][] = [["geral", "Geral"], ["saves", "Saves"], ["consoles", "Consoles"]];

type Props = {
  ref: Ref<HTMLDialogElement>;
  library: Library;
  preferences: Preferences;
  status: LinkStatus[];
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
};

export function Settings({ ref, library, preferences, status, tab, onTab }: Props) {
  const [data, setData] = useState<{ consoles: ConsoleInfo[]; links: ConsoleLink[] }>({ consoles: [], links: [] });
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setData(await readConsoles());
      setError("");
      await library.refresh();
    } catch (cause) {
      setError(String(cause));
    }
  }, [library.refresh]);

  // Um vínculo ganha o save depois do primeiro download.
  const unlinked = data.links.some((link) => !link.saveId && status.some((item) => item.id === link.id && item.kind === "ok"));
  useEffect(() => {
    reload();
  }, [reload, tab, unlinked]);

  const fromConsole = new Set(data.links.flatMap((link) => (link.saveId ? [link.saveId] : [])));
  const saveName = (id: string | null) => {
    const save = library.saves.find((item) => item.id === id);
    return save?.game ? `${save.game} · ${save.trainer}` : undefined;
  };

  const toggle = (key: "pokemonMode" | "animations" | "closeToTray" | "desktopOnly" | "startWithSystem", title: string, hint: string) => (
    <label className="opcao">
      <span>
        {title}
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        className="chave"
        checked={preferences.settings[key]}
        onChange={(event) => preferences.update({ ...preferences.settings, [key]: event.target.checked })}
      />
    </label>
  );

  return (
    <dialog ref={ref} className="settings" aria-labelledby="settings-title">
      <header>
        <h2 id="settings-title">Configurações</h2>
        <form method="dialog">
          <button className="discreto">Fechar</button>
        </form>
      </header>
      <nav className="segmentos">
        {TABS.map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => onTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}

      {tab === "geral" && (
        <>
          {toggle("pokemonMode", "Modo Pokémon", "Não vistos em silhueta; vistos e não capturados, sem cor.")}
          {toggle("animations", "Animações", "Habitat, partículas, cartas e movimentos.")}
          {toggle("startWithSystem", "Iniciar com o Windows", "Começa direto na bandeja e reabre o que estava na área de trabalho.")}
          {toggle("desktopOnly", "Mini Pokédex e Pokémon só na área de trabalho", "No Windows. Ficam atrás das outras janelas; desligado, ficam por cima. Vale ao abrir de novo.")}
          {toggle("closeToTray", "Continuar na bandeja ao fechar", "Só no Windows. O FTP, a Mini Pokédex e o Pokémon de mesa seguem rodando.")}
          {preferences.error && <p role="alert">{preferences.error}</p>}
        </>
      )}
      {tab === "saves" && <SavesSettings library={library} fromConsole={fromConsole} />}
      {tab === "consoles" && (
        <ConsoleSettings consoles={data.consoles} links={data.links} status={status} saveName={saveName} reload={reload} />
      )}
    </dialog>
  );
}

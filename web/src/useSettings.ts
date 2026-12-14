import { useEffect, useRef, useState } from "react";
import { readSettings, writeSettings, type Settings } from "./api";
import { setLanguage } from "./language";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>({ pokemonMode: false, animations: true, closeToTray: true, desktopOnly: true, startWithSystem: false, language: "en" });
  const [error, setError] = useState("");
  // Cada mudança local avança a versão; uma leitura que começou antes dela chega velha e é descartada.
  const version = useRef(0);
  // A leitura espera a última gravação, para não trazer o valor de antes dela.
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const read = () => {
      const started = version.current;
      writing.current
        .then(() => readSettings())
        .then(
          (value) => {
            if (started === version.current) setSettings(value);
          },
          (cause) => setError(String(cause)),
        );
    };
    read();
    // Outra janela do app pode ter mudado uma opção.
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  // As descrições de todas as telas desta janela seguem o idioma escolhido.
  useEffect(() => setLanguage(settings.language ?? "en"), [settings.language]);

  useEffect(() => {
    document.documentElement.classList.toggle("parado", !settings.animations);
  }, [settings.animations]);

  function update(next: Settings) {
    version.current++;
    setSettings(next);
    setError("");
    writing.current = writeSettings(next).catch((cause) => setError(String(cause)));
  }

  return { settings, update, error };
}

export type Preferences = ReturnType<typeof useSettings>;

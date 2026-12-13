import { useEffect, useState } from "react";
import { readSettings, writeSettings, type Settings } from "./api";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>({ pokemonMode: false, animations: true, closeToTray: true, desktopOnly: true, startWithSystem: false });
  const [error, setError] = useState("");

  useEffect(() => {
    const read = () => readSettings().then(setSettings, (cause) => setError(String(cause)));
    read();
    // Outra janela do app pode ter mudado uma opção.
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("parado", !settings.animations);
  }, [settings.animations]);

  function update(next: Settings) {
    setSettings(next);
    setError("");
    writeSettings(next).catch((cause) => setError(String(cause)));
  }

  return { settings, update, error };
}

export type Preferences = ReturnType<typeof useSettings>;

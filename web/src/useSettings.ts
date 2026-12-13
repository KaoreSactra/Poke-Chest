import { useEffect, useState } from "react";
import { readSettings, writeSettings, type Settings } from "./api";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>({ pokemonMode: false, animations: true });
  const [error, setError] = useState("");

  useEffect(() => {
    readSettings().then(setSettings, (cause) => setError(String(cause)));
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

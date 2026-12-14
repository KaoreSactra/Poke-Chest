import { useSyncExternalStore } from "react";

/** Idiomas das descrições, com o texto oficial dos jogos. */
export const LANGUAGES = [
  ["en", "English"],
  ["es", "Español"],
  ["fr", "Français"],
  ["de", "Deutsch"],
  ["it", "Italiano"],
  ["ja", "日本語"],
  ["ko", "한국어"],
  ["zh-Hans", "简体中文"],
  ["zh-Hant", "繁體中文"],
] as const;

// Um valor por janela, vindo das preferências (useSettings avisa quando muda).
let current = "en";
const listeners = new Set<() => void>();

export function setLanguage(chosen: string) {
  // Um idioma que saiu da lista (o antigo pt-BR) volta para o inglês.
  const language = LANGUAGES.some(([key]) => key === chosen) ? chosen : "en";
  if (language === current) return;
  current = language;
  listeners.forEach((listener) => listener());
}

export function useLanguage() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

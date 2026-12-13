import { useEffect } from "react";

// Mesma ordem de TYPES (índices do jogo).
export const TYPE_COLORS = [
  "#9a9a8e", "#c93a3a", "#6fa8e8", "#a54cc2", "#cf9a2a", "#b59f3a", "#98b51f", "#8459bd", "#7d8fb0",
  "#ef7f22", "#2c8ee8", "#4cae4f", "#e5bd12", "#e0336f", "#25c2d6", "#7047d6", "#8a6a7e", "#e86cbc",
];

export const typeColor = (type: number) => TYPE_COLORS[type] ?? "#9fb4ff";

/** Tinge a tela inteira com os tipos do Pokémon mostrado. */
export function useTheme(types: number[] | undefined) {
  const [first, second] = types ?? [];
  useEffect(() => {
    if (first === undefined) return;
    const style = document.documentElement.style;
    style.setProperty("--t1", typeColor(first));
    style.setProperty("--t2", typeColor(second ?? first));
    return () => {
      style.removeProperty("--t1");
      style.removeProperty("--t2");
    };
  }, [first, second]);
}

/** Animações ligadas nas configurações e permitidas pelo sistema. */
export const motionOn = () =>
  !document.documentElement.classList.contains("parado") &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

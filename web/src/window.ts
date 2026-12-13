import type { PointerEvent } from "react";

declare global {
  interface External {
    sendMessage?: (message: string) => void;
    receiveMessage?: (listener: (message: string) => void) => void;
  }
}

// Só o app de desktop (fora do macOS) pede a barra de título própria.
export const ownFrame = new URLSearchParams(location.search).get("moldura") === "propria";

// Na visão web (navegador) não há janela para abrir arquivos.
export const desktop = typeof window.external?.sendMessage === "function";

export type WindowCommand =
  | "minimize" | "maximize" | "close" | "grab" | "move" | "resize"
  | "add-save" | "scan-folder" | "import"
  | "open-mini" | "mini-collapse" | "mini-expand" | "mini-full" | "release";

export type Candidate = { path: string; game: string; trainer: string; modified: string; added: boolean };

export type AppMessage =
  | { type: "saves-changed"; rejected: (string | null)[] }
  | { type: "scanning" }
  | { type: "pet"; walking: boolean; facing: number }
  | { type: "scan-result"; candidates: Candidate[]; error?: string };

const listeners = new Set<(message: AppMessage) => void>();
window.external?.receiveMessage?.((text) => {
  const message = JSON.parse(text) as AppMessage;
  listeners.forEach((listener) => listener(message));
});

export function onMessage(listener: (message: AppMessage) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function send(type: WindowCommand, dx = 0, dy = 0) {
  window.external.sendMessage?.(JSON.stringify({ type, dx, dy, scale: window.devicePixelRatio }));
}

/** Solta um Pokémon na área de trabalho; sem argumento, um qualquer do cofre. */
export function openPet(pokemon?: { species: number; tag: string; shiny: boolean }) {
  const query = pokemon
    ? new URLSearchParams({ n: String(pokemon.species), tag: pokemon.tag, shiny: String(pokemon.shiny) }).toString()
    : "";
  window.external.sendMessage?.(JSON.stringify({ type: "open-pet", scale: window.devicePixelRatio, query }));
}

/** Adiciona os itens marcados da última busca em pasta. */
export function importFound(indexes: number[]) {
  window.external.sendMessage?.(JSON.stringify({ type: "import", indexes }));
}

/** Arrastar para mover ou redimensionar a janela. */
export function drag(command: "move" | "resize") {
  return (event: PointerEvent<HTMLElement>) => {
    if (!ownFrame || event.button !== 0) return;
    if ((event.target as Element).closest("button")) return;
    const target = event.currentTarget;
    const { screenX, screenY, pointerId } = event;
    target.setPointerCapture(pointerId);
    send("grab");

    const onMove = (move: globalThis.PointerEvent) => send(command, move.screenX - screenX, move.screenY - screenY);
    const stop = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("lostpointercapture", stop);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("lostpointercapture", stop);
  };
}

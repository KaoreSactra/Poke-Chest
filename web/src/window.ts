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

export type WindowCommand = "minimize" | "maximize" | "close" | "grab" | "move" | "resize" | "add-save";

export type SavesChanged = { type: "saves-changed"; rejected: string[] };

const listeners = new Set<(change: SavesChanged) => void>();
window.external?.receiveMessage?.((message) => {
  const change = JSON.parse(message) as SavesChanged;
  if (change.type === "saves-changed") listeners.forEach((listener) => listener(change));
});

export function onSavesChanged(listener: (change: SavesChanged) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function send(type: WindowCommand, dx = 0, dy = 0) {
  window.external.sendMessage?.(JSON.stringify({ type, dx, dy, scale: window.devicePixelRatio }));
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

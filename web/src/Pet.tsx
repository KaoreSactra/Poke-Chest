import { useEffect, useRef, useState, type PointerEvent } from "react";
import { readOwned } from "./api";
import { Sprite } from "./Sprite";
import { useSettings } from "./useSettings";
import { onMessage, send } from "./window";

type Shown = { number: number; tag: string; shiny: boolean };

const fromUrl = (): Shown | null => {
  const query = new URLSearchParams(location.search);
  const number = Number(query.get("n"));
  return number ? { number, tag: query.get("tag") ?? "", shiny: query.get("shiny") === "true" } : null;
};

// Sem nenhum nas boxes, um Pikachu faz companhia.
const PIKACHU: Shown = { number: 25, tag: "", shiny: false };

const any = (list: Shown[]) => (list.length ? list[Math.floor(Math.random() * list.length)] : PIKACHU);

/** Só o Pokémon, com fundo transparente. Clicar abre a Mini Pokédex; botão direito troca. */
export function Pet() {
  useSettings();
  const [shown, setShown] = useState<Shown | null>(fromUrl);
  const [state, setState] = useState({ walking: false, facing: 1 });
  const [hops, setHops] = useState(0);
  const owned = useRef<Shown[]>([]);
  const moved = useRef(false);

  useEffect(
    () =>
      onMessage((message) => {
        if (message.type === "pet") setState({ walking: message.walking, facing: message.facing });
      }),
    [],
  );

  useEffect(() => {
    readOwned().then(
      (list) => {
        owned.current = list.map((pokemon) => ({ number: pokemon.species, tag: pokemon.tag, shiny: pokemon.shiny }));
        setShown((current) => current ?? any(owned.current));
      },
      () => setShown((current) => current ?? PIKACHU),
    );
  }, []);

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    const { screenX, screenY, pointerId } = event;
    moved.current = false;
    target.setPointerCapture(pointerId);
    send("grab");
    const move = (next: globalThis.PointerEvent) => {
      const dx = next.screenX - screenX;
      const dy = next.screenY - screenY;
      if (Math.hypot(dx, dy) > 4) moved.current = true;
      if (moved.current) send("move", dx, dy);
    };
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("lostpointercapture", stop);
      send("release");
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("lostpointercapture", stop);
  }

  const next = () => setShown(any(owned.current));

  if (!shown) return null;

  return (
    <div className="mesa">
      <button
        className={state.walking ? "bichinho andando" : "bichinho"}
        onPointerDown={down}
        onClick={() => {
          if (moved.current) return;
          setHops(hops + 1);
          send("open-mini");
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          next();
        }}
        aria-label="Abrir a Mini Pokédex"
        title="Clique: Mini Pokédex · botão direito: trocar · arraste para mover"
      >
        <span key={hops} className={hops ? "salto" : ""} style={{ transform: `scaleX(${state.facing})` }}>
          <Sprite key={`${shown.number}-${shown.tag}-${shown.shiny}`} number={shown.number} tag={shown.tag} shiny={shown.shiny} />
        </span>
      </button>
      <button className="adeus" onClick={() => send("close")} aria-label="Guardar o Pokémon" title="Guardar">
        ✕
      </button>
    </div>
  );
}

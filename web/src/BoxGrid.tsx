import type { DragEvent } from "react";
import type { Box, Pokemon } from "./api";
import { Sprite } from "./Sprite";

export type Picked = { place: string; box: number; slot: number; pokemon: Pokemon };

export function describe(pokemon: Pokemon) {
  const name = pokemon.egg ? "Ovo" : pokemon.name;
  return `${pokemon.nickname} (${name}${pokemon.tag && ` ${pokemon.tag}`}), nível ${pokemon.level}${pokemon.shiny ? ", shiny" : ""}`;
}

export function SlotContent({ pokemon }: { pokemon: Pokemon }) {
  return (
    <>
      <Sprite key={`${pokemon.species}-${pokemon.tag}`} number={pokemon.species} tag={pokemon.tag} />
      <span>
        {pokemon.egg ? "Ovo" : `Nv. ${pokemon.level}`}
        {pokemon.shiny && " ★"}
      </span>
    </>
  );
}

type Props = {
  place: string;
  boxes: Box[];
  index: number;
  onIndex: (index: number) => void;
  columns: number;
  picked: Picked | null;
  onSlot: (slot: { place: string; box: number; slot: number }, pokemon: Pokemon | null) => void;
  onDrag: (picked: Picked) => void;
};

export function BoxGrid({ place, boxes, index, onIndex, columns, picked, onSlot, onDrag }: Props) {
  const current = Math.min(index, boxes.length - 1);
  const box = boxes[current];
  if (!box) return null;

  return (
    <>
      <nav className="toolbar">
        <button onClick={() => onIndex(current - 1)} disabled={current === 0}>
          Anterior
        </button>
        <select value={current} onChange={(event) => onIndex(Number(event.target.value))} aria-label="Box">
          {boxes.map((item, i) => (
            <option key={i} value={i}>
              {item.name}
            </option>
          ))}
        </select>
        <button onClick={() => onIndex(current + 1)} disabled={current >= boxes.length - 1}>
          Próxima
        </button>
      </nav>
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {box.slots.map((pokemon, slot) => {
          const at = { place, box: current, slot };
          const selected = picked?.place === place && picked.box === current && picked.slot === slot;
          return (
            <li key={slot}>
              <button
                className={pokemon ? "slot" : "slot empty"}
                aria-pressed={selected}
                aria-label={pokemon ? describe(pokemon) : "Vazio"}
                title={pokemon ? describe(pokemon) : undefined}
                draggable={pokemon !== null}
                onDragStart={(event: DragEvent) => {
                  if (!pokemon) return;
                  event.dataTransfer.setData("text/plain", pokemon.name);
                  onDrag({ ...at, pokemon });
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  onSlot(at, pokemon);
                }}
                onClick={() => onSlot(at, pokemon)}
              >
                {pokemon && <SlotContent pokemon={pokemon} />}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

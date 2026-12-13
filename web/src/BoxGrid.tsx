import type { DragEvent, MouseEvent } from "react";
import type { Box, Pokemon, SlotRef } from "./api";
import { PokemonArt } from "./Marks";

export type Picked = { place: string; box: number; slot: number; pokemon: Pokemon };

export function describe(pokemon: Pokemon) {
  const name = pokemon.egg ? "Ovo" : pokemon.name;
  const marks = [pokemon.shiny && "shiny", pokemon.gigantamax && "Gigantamax", pokemon.alpha && "Alpha", pokemon.item && `segurando ${pokemon.item}`];
  return [`${pokemon.nickname} (${name}${pokemon.tag && ` ${pokemon.tag}`})`, `nível ${pokemon.level}`, ...marks.filter(Boolean)].join(", ");
}

export function SlotContent({ pokemon }: { pokemon: Pokemon }) {
  return (
    <>
      <PokemonArt pokemon={pokemon} />
      <span className="nivel">{pokemon.egg ? "Ovo" : `Nv. ${pokemon.level}`}</span>
    </>
  );
}

type Props = {
  place: string;
  boxes: Box[];
  index: number;
  onIndex: (index: number) => void;
  columns: number;
  selection: Picked[];
  movable: boolean;
  onSlot: (slot: SlotRef, pokemon: Pokemon | null, event: MouseEvent) => void;
  onMenu: (slot: SlotRef, pokemon: Pokemon | null, event: MouseEvent) => void;
  onDrag: (picked: Picked) => void;
};

export function BoxGrid({ place, boxes, index, onIndex, columns, selection, movable, onSlot, onMenu, onDrag }: Props) {
  const current = Math.min(index, boxes.length - 1);
  const box = boxes[current];
  if (!box) return null;

  return (
    <>
      <nav className="paginador">
        <button onClick={() => onIndex(current - 1)} disabled={current === 0} aria-label="Box anterior">
          ‹
        </button>
        <select value={current} onChange={(event) => onIndex(Number(event.target.value))} aria-label="Box">
          {boxes.map((item, i) => (
            <option key={i} value={i}>
              {item.name}
            </option>
          ))}
        </select>
        <button onClick={() => onIndex(current + 1)} disabled={current >= boxes.length - 1} aria-label="Próxima box">
          ›
        </button>
      </nav>
      <ul className="parede" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {box.slots.map((pokemon, slot) => {
          const at = { place, box: current, slot };
          const selected = selection.some((item) => item.place === place && item.box === current && item.slot === slot);
          return (
            <li key={slot}>
              <button
                className={pokemon ? (pokemon.shiny ? "slot shiny" : "slot") : "slot empty"}
                data-slot={`${place}:${current}:${slot}`}
                aria-pressed={selected}
                aria-label={pokemon ? describe(pokemon) : "Vazio"}
                title={pokemon ? describe(pokemon) : undefined}
                draggable={movable && pokemon !== null}
                onDragStart={(event: DragEvent) => {
                  if (!pokemon) return;
                  event.dataTransfer.setData("text/plain", pokemon.name);
                  onDrag({ ...at, pokemon });
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  onSlot(at, pokemon, event);
                }}
                onClick={(event) => onSlot(at, pokemon, event)}
                onContextMenu={(event) => onMenu(at, pokemon, event)}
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

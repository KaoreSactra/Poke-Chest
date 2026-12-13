import { useState } from "react";
import type { Pokemon } from "./api";
import { Pixels } from "./pixelIcons";
import { Sprite } from "./Sprite";

const SPARKLE = ["...........", "...........", ".....#.....", ".....#.....", "....+#+....", "..###.###..", "....+#+....", ".....#.....", ".....#.....", "...........", "..........."];
const ALPHA = ["...........", "...........", "..###..##..", ".##+##.#...", ".#...##....", ".#...##....", ".##+##.#...", "..###..##..", "...........", "...........", "..........."];

/** O símbolo de Gigantamax, baixado por `npm run sprites`. */
export function GigantamaxBadge() {
  const [missing, setMissing] = useState(false);
  return (
    <span className="selo-gmax" title="Gigantamax">
      {missing ? "G" : <img src="/sprites/gigantamax.png" alt="Gigantamax" draggable={false} onError={() => setMissing(true)} />}
    </span>
  );
}

/** O Pokémon com o que o distingue: shiny, Gigantamax e Alpha. */
export function PokemonArt({ pokemon }: { pokemon: Pokemon }) {
  const gigantamax = pokemon.gigantamax && !pokemon.egg;
  return (
    <>
      <Sprite
        key={`${pokemon.species}-${pokemon.tag}-${pokemon.shiny}`}
        number={pokemon.species}
        tag={pokemon.tag}
        shiny={pokemon.shiny}
      />
      {gigantamax && <GigantamaxBadge />}
      {pokemon.shiny && !pokemon.egg && (
        <span className="brilhos" aria-hidden="true">
          {[0, 1, 2].map((index) => <Pixels key={index} grid={SPARKLE} />)}
        </span>
      )}
      {pokemon.alpha && (
        <span className="marcas" aria-hidden="true">
          <Pixels grid={ALPHA} className="alfa" />
        </span>
      )}
    </>
  );
}

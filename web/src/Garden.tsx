import { useEffect, useRef, useState } from "react";
import type { Box, Pokemon } from "./api";
import { horizonOf, paintLife, paintScene, periodNow } from "./gardenScene";
import { Sprite } from "./Sprite";
import { motionOn } from "./theme";

const PIXEL = 2;
const SIZE = 96;

function Scenery() {
  const still = useRef<HTMLCanvasElement>(null);
  const moving = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const back = still.current!;
    const front = moving.current!;
    let period = periodNow();
    let frame = 0;
    let last = 0;

    const paint = () => {
      const width = Math.ceil(back.clientWidth / PIXEL);
      const height = Math.ceil(back.clientHeight / PIXEL);
      back.width = front.width = width;
      back.height = front.height = height;
      paintScene(back.getContext("2d")!, width, height, period);
    };

    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop);
      // Pixel art anda em passos: 12 quadros por segundo bastam.
      if (ms - last < 80) return;
      last = ms;
      if (periodNow() !== period) {
        period = periodNow();
        paint();
      }
      const context = front.getContext("2d")!;
      context.clearRect(0, 0, front.width, front.height);
      paintLife(context, front.width, front.height, period, motionOn() ? ms / 1000 : 0);
    };

    const observer = new ResizeObserver(paint);
    observer.observe(back);
    frame = requestAnimationFrame(loop);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <canvas ref={still} />
      <canvas ref={moving} />
    </>
  );
}

/** Um morador anda até um ponto, para um pouco e escolhe outro. */
function Resident({ pokemon, index, total }: { pokemon: Pokemon; index: number; total: number }) {
  const element = useRef<HTMLDivElement>(null);
  const [hops, setHops] = useState(0);

  useEffect(() => {
    const node = element.current!;
    const garden = node.parentElement!;
    // x e depth vão de 0 a 1; depth 0 é o fundo do gramado.
    const at = { x: (index + 0.5) / total, depth: (index * 0.37) % 1 };
    let target = { ...at };
    let wait = Math.random() * 2;
    let facing = index % 2 ? 1 : -1;
    let frame = 0;
    let before = performance.now();

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const delta = Math.min(0.1, (now - before) / 1000);
      before = now;
      const width = garden.clientWidth;
      const height = garden.clientHeight;
      const top = horizonOf(height / PIXEL) * PIXEL + 24;
      const dx = (target.x - at.x) * (width - SIZE);
      const dy = (target.depth - at.depth) * (height - top);
      const distance = Math.hypot(dx, dy);
      let walking = false;

      if (motionOn()) {
        if (wait > 0) wait -= delta;
        else if (distance < 2) {
          wait = 1.5 + Math.random() * 4;
          target = { x: Math.random(), depth: Math.random() };
        } else {
          const step = Math.min(1, (22 * delta) / distance);
          at.x += (target.x - at.x) * step;
          at.depth += (target.depth - at.depth) * step;
          // Os sprites olham para a esquerda.
          if (Math.abs(dx) > 4) facing = dx > 0 ? -1 : 1;
          walking = true;
        }
      }

      // Os pés ficam perto da base da imagem.
      const feet = top + at.depth * (height - top - 6);
      node.style.transform = `translate(${Math.round(at.x * (width - SIZE))}px, ${Math.round(feet - SIZE * 0.82)}px)`;
      node.style.zIndex = String(Math.round(feet));
      node.style.setProperty("--lado", String(facing));
      node.classList.toggle("andando", walking);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [index, total]);

  return (
    <div ref={element} className="morador" onClick={() => setHops(hops + 1)}>
      <i className="sombra" />
      <span key={hops} className={hops ? "salto" : ""}>
        <Sprite number={pokemon.species} tag={pokemon.tag} />
      </span>
    </div>
  );
}

/** Quem está no cofre passeia pelo jardim. O céu segue o horário do computador. */
export function Garden({ vault }: { vault: Box[] }) {
  const residents = vault.flatMap((box) => box.slots).filter((pokemon) => pokemon !== null).slice(0, 10);

  return (
    <div className="jardim" aria-hidden="true">
      <Scenery />
      <h3>Jardim do cofre</h3>
      {residents.map((pokemon, index) => (
        <Resident key={`${pokemon.hash}-${index}`} pokemon={pokemon} index={index} total={residents.length} />
      ))}
    </div>
  );
}

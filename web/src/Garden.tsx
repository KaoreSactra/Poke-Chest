import { useEffect, useRef, useState } from "react";
import { readSave, readVault, type Box, type Pokemon } from "./api";
import { ART, inPond, paintLife, periodNow, sceneOf } from "./gardenScene";
import { Sprite } from "./Sprite";
import { motionOn } from "./theme";
import type { Library } from "./useSaves";

const SIZE = 96;

/**
 * Onde a imagem fica dentro do jardim: ampliada em escala inteira (pixels sempre iguais),
 * centralizada e encostada embaixo; o que sobra é cortado no céu e nas laterais.
 */
function placement(width: number, height: number) {
  const scale = Math.max(1, Math.ceil(Math.max(width / ART.width, height / ART.height)));
  return { scale, left: Math.round((width - ART.width * scale) / 2), top: height - ART.height * scale };
}

function Scenery({ box }: { box: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const moving = useRef<HTMLCanvasElement>(null);
  const [period, setPeriod] = useState(periodNow);
  const scene = sceneOf(box);

  useEffect(() => {
    const element = layer.current!;
    const garden = element.parentElement!;
    const fit = () => {
      const { scale, left, top } = placement(garden.clientWidth, garden.clientHeight);
      element.style.width = `${ART.width * scale}px`;
      element.style.height = `${ART.height * scale}px`;
      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(garden);
    fit();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const context = moving.current!.getContext("2d")!;
    const current = sceneOf(box);
    let frame = 0;
    let last = 0;
    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop);
      // Pixel art anda em passos: 12 quadros por segundo bastam.
      if (ms - last < 80) return;
      last = ms;
      setPeriod(periodNow());
      paintLife(context, current, periodNow(), motionOn() ? ms / 1000 : 0);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [box]);

  return (
    <div ref={layer} className="cenario" style={{ transform: scene.mirrored ? "scaleX(-1)" : undefined }}>
      <img src={`/gardens/${scene.file}-${period}.png`} alt="" draggable={false} />
      <canvas ref={moving} width={ART.width} height={ART.height} />
    </div>
  );
}

/** Um morador anda até um ponto, para um pouco e escolhe outro. */
function Resident({ pokemon, index, total, box }: { pokemon: Pokemon; index: number; total: number; box: number }) {
  const element = useRef<HTMLDivElement>(null);
  const [hops, setHops] = useState(0);
  const name = pokemon.egg ? "Ovo" : pokemon.nickname;

  useEffect(() => {
    const node = element.current!;
    const garden = node.parentElement!;
    const scene = sceneOf(box);
    // Posição no jardim -> ponto dos pés na imagem.
    const onArt = (x: number, feet: number) => {
      const { scale, left, top } = placement(garden.clientWidth, garden.clientHeight);
      const artX = (x + SIZE / 2 - left) / scale;
      return { x: scene.mirrored ? ART.width - artX : artX, y: (feet - top) / scale };
    };
    // x e depth vão de 0 a 1; depth 0 é o fundo do gramado.
    const at = { x: (index + 0.5) / total, depth: (index * 0.618) % 1 };
    let target = { ...at };
    let wait = Math.random() * 3;
    let facing = index % 2 ? 1 : -1;
    let frame = 0;
    let before = performance.now();

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const delta = Math.min(0.1, (now - before) / 1000);
      before = now;
      const width = garden.clientWidth;
      const height = garden.clientHeight;
      const art = placement(width, height);
      const top = Math.max(SIZE, art.top + scene.walk[0] * art.scale);
      const span = Math.max(0, Math.min(height - 8, art.top + scene.walk[1] * art.scale) - top);
      const dx = (target.x - at.x) * (width - SIZE);
      const distance = Math.hypot(dx, (target.depth - at.depth) * span);
      let walking = false;

      if (motionOn()) {
        if (wait > 0) wait -= delta;
        else if (distance < 2) {
          wait = 1.5 + Math.random() * 5;
          // Passeios curtos: ninguém atravessa o jardim de uma vez.
          const near = (value: number, reach: number) => Math.min(1, Math.max(0, value + (Math.random() - 0.5) * reach));
          const next = { x: near(at.x, 0.4), depth: near(at.depth, 0.6) };
          // Ninguém escolhe parar dentro d'água.
          const spot = onArt(next.x * (width - SIZE), top + next.depth * span);
          if (!inPond(scene.pond, spot.x, spot.y)) target = next;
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
      const feet = top + at.depth * span;
      node.style.transform = `translate(${Math.round(at.x * (width - SIZE))}px, ${Math.round(feet - SIZE * 0.82)}px)`;
      node.style.zIndex = String(Math.round(feet));
      node.style.setProperty("--lado", String(facing));
      node.classList.toggle("andando", walking);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [index, total, box]);

  return (
    <div ref={element} className="morador" onClick={() => setHops(hops + 1)}>
      <i className="sombra" />
      <span key={hops} className={hops ? "salto" : ""}>
        <Sprite number={pokemon.species} tag={pokemon.tag} shiny={pokemon.shiny} />
      </span>
      <span className="quem">
        {name} · Nv. {pokemon.level}
      </span>
    </div>
  );
}

const VAULT = "vault";

/** Um jardim para cada box do cofre ou de um save. O céu segue o horário do computador. */
export function Gardens({ library }: { library: Library }) {
  const [place, setPlace] = useState(VAULT);
  const [index, setIndex] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    const load = place === VAULT ? readVault() : readSave(place).then((save) => save.boxes);
    load.then(
      (loaded) => active && setBoxes(loaded),
      (cause) => {
        if (!active) return;
        setBoxes([]);
        setError(String(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [place, library.revision]);

  const current = Math.max(0, Math.min(index, boxes.length - 1));
  const box = boxes[current];
  const residents = box?.slots.filter((pokemon) => pokemon !== null) ?? [];
  const scene = sceneOf(current);

  return (
    <div className="jardins">
      <div className="toolbar">
        <h1>Jardins</h1>
        <select
          value={place}
          aria-label="De onde vêm os Pokémon"
          onChange={(event) => {
            setPlace(event.target.value);
            setIndex(0);
          }}
        >
          <option value={VAULT}>Cofre</option>
          {library.saves
            .filter((save) => save.game)
            .map((save) => (
              <option key={save.id} value={save.id}>
                {save.game} · {save.trainer}
              </option>
            ))}
        </select>
        <nav className="paginador">
          <button onClick={() => setIndex(current - 1)} disabled={current === 0} aria-label="Box anterior">
            ‹
          </button>
          <select value={current} onChange={(event) => setIndex(Number(event.target.value))} aria-label="Box">
            {boxes.map((item, i) => (
              <option key={i} value={i}>
                {item.name}
              </option>
            ))}
          </select>
          <button onClick={() => setIndex(current + 1)} disabled={current >= boxes.length - 1} aria-label="Próxima box">
            ›
          </button>
        </nav>
        <p>
          {scene.name} · {residents.length} {residents.length === 1 ? "morador" : "moradores"}
        </p>
      </div>
      {error && <p role="alert">{error}</p>}

      <div className="jardim">
        <Scenery box={current} />
        {box && <h3>{box.name}</h3>}
        {residents.map((pokemon, i) => (
          <Resident key={`${place}-${current}-${i}-${pokemon.hash}`} pokemon={pokemon} index={i} total={residents.length} box={current} />
        ))}
        {box && residents.length === 0 && <p className="vazio">Ninguém por aqui. Guarde Pokémon nesta box.</p>}
      </div>
    </div>
  );
}

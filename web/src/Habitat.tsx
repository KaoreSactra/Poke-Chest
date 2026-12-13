import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TypeChip } from "./icons";
import { GigantamaxBadge } from "./Marks";
import { createParticles } from "./particles";
import { Sprite } from "./Sprite";
import { motionOn } from "./theme";

// Um pixel da partícula = 2 da tela, como no jardim.
const PIXEL = 2;

function Particles({ types }: { types: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [first = 0, second] = types;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const draw = createParticles(second === undefined ? [first] : [first, second]);
    let frame = 0;

    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop);
      const width = Math.ceil(element.clientWidth / PIXEL);
      const height = Math.ceil(element.clientHeight / PIXEL);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
      }
      if (motionOn()) draw(context, width, height, ms / 1000);
      else context.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [first, second]);

  return <canvas ref={canvas} aria-hidden="true" />;
}

type Props = { number: number; tag: string; name: string; types: number[]; look?: string; detail?: string; shiny?: boolean; gigantamax?: boolean };

/** O cenário do Pokémon: céu, partículas do tipo e ele respirando; clicar faz pular. */
export function Habitat({ number, tag, name, types, look = "", detail = "", shiny, gigantamax }: Props) {
  const [jumps, setJumps] = useState(0);

  return (
    <div className="habitat">
      <div className="marca-dagua" key={name} aria-hidden="true">{name}</div>
      <Particles types={types} />
      <i className="morro a" />
      <i className="morro b" />
      <i className="anel" />
      <button className="bicho" key={`${number}-${tag}`} onClick={() => setJumps(jumps + 1)} aria-label={`Fazer ${name} pular`}>
        <span key={jumps} className={jumps ? "pulo" : "respira"}>
          <Sprite key={`${shiny}`} number={number} tag={tag} look={look} shiny={shiny} />
        </span>
      </button>
      <div className="placa" style={{ "--c": "#fff" } as CSSProperties}>
        <div>
          <small>#{String(number).padStart(4, "0")}{detail && ` · ${detail}`}</small>
          <h2>{name}</h2>
        </div>
        <div className="etiquetas">
          {gigantamax && <GigantamaxBadge />}
          {types.map((type) => <TypeChip key={type} type={type} />)}
        </div>
      </div>
    </div>
  );
}

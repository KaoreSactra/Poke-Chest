import type { CSSProperties } from "react";
import { Pixels, TYPE_PIXELS } from "./pixelIcons";
import { typeColor } from "./theme";
import { TYPES } from "./types";

// Duas camadas: o primeiro caminho (claro) e o segundo (cheio).
const ICONS = {
  pegada: ["M12 11c4 0 7 4 7 7s-2 4-4 3-4-1-6 0-4 0-4-3 3-7 7-7", "M7 4a2 2.6 0 1 1 0 5.2A2 2.6 0 0 1 7 4m10 0a2 2.6 0 1 1 0 5.2 2 2.6 0 0 1 0-5.2M3 9a1.8 2.3 0 1 1 0 4.6A1.8 2.3 0 0 1 3 9m18 0a1.8 2.3 0 1 1 0 4.6A1.8 2.3 0 0 1 21 9"],
  mini: ["M3 4h18v12H3z", "M12 11h10v9H12zM2 3h20v7h-2V5H4v10h6v2H2z"],
  jardim: ["M2 19h20v3H2z", "M7 2l5 7h-2.500l3.500 6H8v4H6v-4H1l3.500-6H2zm10 6a4 4 0 0 1 1 7.900V19h-2v-3.100A4 4 0 0 1 17 8"],
  dex: ["M6 2h11a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H6z", "M4 2h3v20H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M13.5 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 2.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6M10 17h7v2h-7z"],
  boxes: ["M3 3h8v8H3zm10 10h8v8h-8z", "M17 2l5 5-5 5-5-5zM3 13h8v8H3z"],
  config: ["M12 2l8.7 5v10L12 22l-8.7-5V7z", "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 2.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6"],
  min: ["", "M4 11h16v2.5H4z"],
  max: ["", "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1m1.5 2.5v11h11v-11z"],
  x: ["", "M6 4l6 6 6-6 2 2-6 6 6 6-2 2-6-6-6 6-2-2 6-6-6-6z"],
  livro: ["M3 5c3-2 6-2 8 0v15c-2-2-5-2-8 0z", "M13 5c2-2 5-2 8 0v15c-3-2-6-2-8 0z"],
  hexa: ["M12 2l8.7 5v10L12 22l-8.7-5V7z", "M12 6l5 4-1.5 6H8L7 11z"],
  golpe: ["M4 20 9 9l3 3zm8 2 2-8 3 2z", "M21 2l-4 9-2-2-7 9 3-10 2 2z"],
  mapa: ["M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z", "M15 5a4 4 0 0 1 4 4c0 3-4 7-4 7s-4-4-4-7a4 4 0 0 1 4-4m0 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3"],
  olho: ["M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7", "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8"],
  selo: ["M12 2l8.7 5v10L12 22l-8.7-5V7z", "M10.5 16.5l-4-4 1.8-1.8 2.2 2.2 5.2-5.2 1.8 1.8z"],
  mochila: ["M5 9a7 7 0 0 1 14 0v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z", "M9 2h6v3h-2V4h-2v1H9zM8 13h8v5H8zm2 2v1h4v-1z"],
  regua: ["M3 16 16 3l5 5L8 21z", "M7 14l2 2-1 1-2-2zm3-3 3 3-1 1-3-3zm3-3 2 2-1 1-2-2zm3-3 3 3-1 1-3-3z"],
  peso: ["M5 8h14l3 14H2z", "M12 2a4 4 0 0 1 3 6.7V10H9V8.7A4 4 0 0 1 12 2m0 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3"],
  alvo: ["M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20", "M12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12m0 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7m0 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3"],
  faisca: ["M19 14l1.2 3 3 1-3 1.2-1.2 2.8-1.2-2.8-3-1.2 3-1zM5 2l1 2.5 2.5 1L6 6.5 5 9 4 6.5l-2.5-1 2.5-1z", "M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"],
  ovo: ["M12 2c4 0 8 7 8 12a8 8 0 0 1-16 0c0-5 4-12 8-12", "M7 12l3 2 2-3 2 3 3-2-1 5H8z"],
} satisfies Record<string, [string, string]>;

export type IconName = keyof typeof ICONS;

function Layers({ paths: [light, solid], className }: { paths: [string, string] | string[]; className?: string }) {
  return (
    <svg className={className ? `ic ${className}` : "ic"} viewBox="0 0 24 24" aria-hidden="true">
      {light && <path className="f" d={light} />}
      <path d={solid} fillRule="evenodd" />
    </svg>
  );
}

export const Icon = ({ name, className }: { name: IconName; className?: string }) => (
  <Layers paths={ICONS[name]} className={className} />
);

export const TypeIcon = ({ type }: { type: number }) => <Pixels grid={TYPE_PIXELS[type] ?? TYPE_PIXELS[0]} />;

export function TypeChip({ type }: { type: number }) {
  return (
    <span className="tipo" style={{ "--c": typeColor(type) } as CSSProperties}>
      <TypeIcon type={type} />
      {TYPES[type] ?? "Stellar"}
    </span>
  );
}

/** A marca: um portal de dois arcos girando em volta de uma estrela. */
export function Mark() {
  return (
    <svg className="marca" viewBox="0 0 48 48" role="img" aria-label="PokeChest">
      <g className="orbita">
        <path d="M24 4a20 20 0 0 1 20 20h-7a13 13 0 0 0-13-13z" fill="var(--t1)" />
        <path d="M24 44A20 20 0 0 1 4 24h7a13 13 0 0 0 13 13z" fill="var(--ouro)" />
      </g>
      <path d="M24 14c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10" fill="#fff" />
    </svg>
  );
}

import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export function Block({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="bloco">
      <h3>
        <Icon name={icon} />
        {title}
      </h3>
      {children}
    </section>
  );
}

export function Trio({ items }: { items: [value: ReactNode, label: string, icon: IconName][] }) {
  return (
    <div className="trio">
      {items.map(([value, label, icon]) => (
        <div key={label}>
          <Icon name={icon} />
          <b>{value}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

export function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl>
      {rows
        .filter(([, value]) => value !== null)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

// Ordem no hexágono, a partir do topo, sobre [PS, Atq, Def, Atq.E, Def.E, Vel].
const ORDER = [0, 1, 2, 5, 4, 3];
const LABELS = ["PS", "Atq", "Def", "Atq.E", "Def.E", "Vel"];

/** Gráfico hexagonal dos seis atributos. */
export function Radar({ values, max }: { values: number[]; max: number }) {
  const point = (corner: number, radius: number) => {
    const angle = ((corner * 60 - 90) * Math.PI) / 180;
    return [160 + Math.cos(angle) * radius, 115 + Math.sin(angle) * radius];
  };
  const shape = (radii: number[]) => radii.map((radius, corner) => point(corner, radius).join()).join(" ");

  return (
    <svg className="radar" viewBox="0 0 320 236" role="img" aria-label={ORDER.map((i) => `${LABELS[i]} ${values[i]}`).join(", ")}>
      {[80, 55, 30].map((radius) => (
        <polygon key={radius} className="guia" points={shape(Array(6).fill(radius))} />
      ))}
      <polygon key={values.join()} className="valor" points={shape(ORDER.map((i) => Math.min(80, (values[i] / max) * 80)))} />
      {ORDER.map((i, corner) => {
        const [x, y] = point(corner, 100);
        return (
          <text key={i} x={x} y={y}>
            {LABELS[i]} <tspan>{values[i]}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

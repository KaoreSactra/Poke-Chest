import { useState, type CSSProperties } from "react";

// Sprites baixados por `npm run sprites`. Sem o da forma, mostra o da espécie; sem nenhum, "?".
type Props = { number: number; tag?: string; look?: string; shiny?: boolean };

export function Sprite({ number, tag = "", look = "", shiny = false }: Props) {
  // Do mais específico ao mais genérico: o primeiro que existir é usado.
  const names = [tag && `${number}-${tag}`, `${number}`].filter(Boolean);
  const sources = [...(shiny ? names.map((name) => `/sprites/shiny/${name}.png`) : []), ...names.map((name) => `/sprites/${name}.png`)];
  const [failed, setFailed] = useState<string[]>([]);
  const source = sources.find((item) => !failed.includes(item));
  if (!source) return <span className="sprite" aria-hidden="true">?</span>;

  const image = (className: string) => (
    <img className={className} src={source} alt="" loading="lazy" draggable={false} onError={() => setFailed([...failed, source])} />
  );
  // Não visto: o vulto é o próprio sprite, com uma camada de luz recortada no formato dele.
  if (look === "silhouette")
    return (
      <span className="sprite silhouette" style={{ "--img": `url("${source}")` } as CSSProperties}>
        {image("vulto")}
        <i />
      </span>
    );
  return image(`sprite ${look}`);
}

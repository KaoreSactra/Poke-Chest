import { useState, type CSSProperties } from "react";

// Sprites baixados por `npm run sprites`. Sem o da forma, mostra o da espécie; sem nenhum, "?".
export function Sprite({ number, tag = "", look = "" }: { number: number; tag?: string; look?: string }) {
  const sources = [tag && `/sprites/${number}-${tag}.png`, `/sprites/${number}.png`].filter(Boolean);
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

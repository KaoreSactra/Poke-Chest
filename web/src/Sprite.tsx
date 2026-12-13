import { useState } from "react";

// Sprites baixados por `npm run sprites`. Sem o da forma, mostra o da espécie; sem nenhum, "?".
export function Sprite({ number, tag = "" }: { number: number; tag?: string }) {
  const sources = [tag && `/sprites/${number}-${tag}.png`, `/sprites/${number}.png`].filter(Boolean);
  const [failed, setFailed] = useState<string[]>([]);
  const source = sources.find((item) => !failed.includes(item));
  if (!source) return <span className="sprite" aria-hidden="true">?</span>;
  return (
    <img className="sprite" src={source} alt="" loading="lazy" onError={() => setFailed([...failed, source])} />
  );
}

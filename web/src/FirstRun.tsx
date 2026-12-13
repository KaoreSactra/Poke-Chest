import { useEffect, useState } from "react";
import { downloadAssets, readAssets, type AssetStatus } from "./api";
import { Mark } from "./icons";

/** Na primeira vez, baixa os sprites e textos, que não vêm com o app. */
export function FirstRun() {
  const [status, setStatus] = useState<AssetStatus | null>(null);
  const [later, setLater] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let timer = 0;
    let active = true;
    let downloading = false;
    const poll = async () => {
      try {
        const next = await readAssets();
        if (!active) return;
        setStatus(next);
        // Terminou: recarrega para as imagens aparecerem.
        if (downloading && !next.running && !next.needed) location.reload();
        downloading = next.running;
        if (next.needed) timer = window.setTimeout(poll, 700);
      } catch (cause) {
        if (active) setError(String(cause));
      }
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  if (!status?.needed || later) return null;

  return (
    <div className="primeiro" role="dialog" aria-modal="true" aria-labelledby="primeiro-titulo">
      <div>
        <Mark />
        <h2 id="primeiro-titulo">Só falta baixar os sprites</h2>
        <p>
          O PokeChest não traz as artes e os textos da Nintendo. Eles são baixados agora, uma vez só, da PokeAPI e do
          PokeSprite no GitHub (cerca de 30 MB).
        </p>
        {status.running ? (
          <>
            <progress value={status.done} max={status.total || undefined} />
            <p className="note">{status.total ? `${status.done} de ${status.total}` : "Preparando…"}</p>
          </>
        ) : (
          <div className="acoes">
            <button className="botao" onClick={() => downloadAssets().catch((cause) => setError(String(cause)))}>
              Baixar agora
            </button>
            <button className="discreto" onClick={() => setLater(true)}>Depois</button>
          </div>
        )}
        {(status.error || error) && <p role="alert">{status.error || error}</p>}
      </div>
    </div>
  );
}

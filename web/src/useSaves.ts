import { useCallback, useEffect, useState } from "react";
import { listSaves, readProgress, type Progress, type SaveSummary } from "./api";
import { onMessage } from "./window";

/** Saves registrados e o que já foi visto, capturado e guardado em todos eles. */
export function useSaves() {
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  // Muda a cada releitura, para quem mostra o conteúdo de um save.
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [list, totals] = await Promise.all([listSaves(), readProgress()]);
      setSaves(list);
      setProgress(totals);
      setRevision((value) => value + 1);
      setError("");
    } catch (cause) {
      setError(String(cause));
    }
  }, []);

  useEffect(() => {
    refresh();
    // O jogo ou o FTP podem ter mudado o arquivo enquanto o app estava em segundo plano.
    window.addEventListener("focus", refresh);
    const stop = onMessage((message) => {
      if (message.type !== "saves-changed") return;
      refresh().then(() => {
        if (message.rejected.length) setError(`Não são saves de Pokémon reconhecidos: ${message.rejected.join(", ")}`);
      });
    });
    return () => {
      window.removeEventListener("focus", refresh);
      stop();
    };
  }, [refresh]);

  return { saves, progress, error, revision, refresh };
}

export type Library = ReturnType<typeof useSaves>;

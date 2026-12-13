import { useEffect, useRef, useState } from "react";
import { readSync, type LinkStatus } from "./api";

/** Acompanha a sincronização em segundo plano; chama onDownload quando um save novo chega. */
export function useSync(onDownload: () => void) {
  const [links, setLinks] = useState<LinkStatus[]>([]);
  const revision = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    let timer = 0;
    const poll = async () => {
      try {
        const state = await readSync();
        if (!active) return;
        setLinks(state.links);
        if (revision.current !== null && revision.current !== state.revision) onDownload();
        revision.current = state.revision;
      } catch {
        // O servidor é local: uma falha aqui só acontece ao fechar o app.
      }
      if (active) timer = window.setTimeout(poll, 2500);
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [onDownload]);

  return links;
}

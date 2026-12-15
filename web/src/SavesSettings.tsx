import { useEffect, useState } from "react";
import { removeSave, type SaveSummary, isSwitch } from "./api";
import type { Library } from "./useSaves";
import { desktop, importFound, onMessage, send, type Candidate } from "./window";

const date = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function SavesSettings({ library, fromConsole }: { library: Library; fromConsole: Set<string> }) {
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<Candidate[] | null>(null);
  const [marked, setMarked] = useState<number[]>([]);

  useEffect(
    () =>
      onMessage((message) => {
        if (message.type === "scanning") setScanning(true);
        if (message.type === "saves-changed") setFound(null);
        if (message.type !== "scan-result") return;
        setScanning(false);
        setError(message.error ?? "");
        setFound(message.candidates);
        // Já vem marcado o mais novo de cada jogo e treinador ainda não adicionado.
        const seen = new Set(message.candidates.filter((item) => item.added).map((item) => item.game + item.trainer));
        setMarked(
          message.candidates.flatMap((item, index) => {
            const key = item.game + item.trainer;
            if (seen.has(key)) return [];
            seen.add(key);
            return [index];
          }),
        );
      }),
    [],
  );

  async function remove(save: SaveSummary) {
    setError("");
    try {
      await removeSave(save.id);
      await library.refresh();
    } catch (cause) {
      setError(String(cause));
    }
  }

  // Os lugares do Switch conectado não são arquivos desta lista.
  const files = library.saves.filter((save) => !isSwitch(save.id));

  return (
    <>
      {desktop && (
        <div className="acoes">
          <button className="botao" onClick={() => send("add-save")}>Adicionar arquivos</button>
          <button className="botao" onClick={() => send("scan-folder")} disabled={scanning}>
            {scanning ? "Procurando…" : "Procurar numa pasta"}
          </button>
        </div>
      )}
      <p className="note">Aceita o arquivo do jogo (main, SaveData.bin, savedata.bin) e o .zip de backup do JKSV.</p>
      {(error || library.error) && <p role="alert">{error || library.error}</p>}

      {found && (
        <section className="encontrados">
          <h3>{found.length ? `${found.length} saves encontrados` : "Nenhum save de Pokémon nessa pasta"}</h3>
          <ul className="save-list">
            {found.map((item, index) => (
              <li key={item.path}>
                <label>
                  <input
                    type="checkbox"
                    disabled={item.added}
                    checked={item.added || marked.includes(index)}
                    onChange={(event) =>
                      setMarked(event.target.checked ? [...marked, index] : marked.filter((other) => other !== index))
                    }
                  />
                  <span>
                    <strong>
                      {item.game} · {item.trainer}
                    </strong>
                    <small>
                      {date(item.modified)} · {item.path}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="acoes">
            <button className="botao" onClick={() => importFound(marked)} disabled={!marked.length}>
              Adicionar {marked.length} marcados
            </button>
            <button className="discreto" onClick={() => setFound(null)}>Cancelar</button>
          </div>
        </section>
      )}

      <h3>Na lista</h3>
      {files.length === 0 && <p>Nenhum save adicionado.</p>}
      <ul className="save-list">
        {files.map((save) => (
          <li key={save.id}>
            <div>
              <strong>{save.game ? `${save.game} · ${save.trainer}` : "Arquivo indisponível"}</strong>
              <small>
                {save.modified && `${date(save.modified)} · `}
                {fromConsole.has(save.id) ? "do console" : save.path}
              </small>
            </div>
            {!fromConsole.has(save.id) && <button onClick={() => remove(save)}>Remover da lista</button>}
          </li>
        ))}
      </ul>
    </>
  );
}

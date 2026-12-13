import { useState, type Ref } from "react";
import { removeSave } from "./api";
import type { Library } from "./useSaves";
import { desktop, send } from "./window";

export function Settings({ ref, library }: { ref: Ref<HTMLDialogElement>; library: Library }) {
  const [error, setError] = useState("");

  async function remove(id: string) {
    setError("");
    try {
      await removeSave(id);
      await library.refresh();
    } catch (cause) {
      setError(String(cause));
    }
  }

  return (
    <dialog ref={ref} className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title">Configurações</h2>

      <h3>Saves</h3>
      {library.saves.length === 0 && <p>Nenhum save adicionado.</p>}
      <ul className="save-list">
        {library.saves.map((save) => (
          <li key={save.id}>
            <div>
              <strong>{save.game ? `${save.game} · ${save.trainer}` : "Arquivo indisponível"}</strong>
              <span className="note">{save.path}</span>
            </div>
            <button onClick={() => remove(save.id)}>Remover da lista</button>
          </li>
        ))}
      </ul>
      {(error || library.error) && <p role="alert">{error || library.error}</p>}

      <div className="toolbar">
        {desktop && <button onClick={() => send("add-save")}>Adicionar save</button>}
        <form method="dialog">
          <button>Fechar</button>
        </form>
      </div>
    </dialog>
  );
}

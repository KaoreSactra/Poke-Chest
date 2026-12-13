import { useEffect, useRef, useState } from "react";
import { movePokemon, NeedsConversion, readSave, readVault, type Box, type Pokemon, type Save, type SlotRef } from "./api";
import { BoxGrid, describe, SlotContent, type Picked } from "./BoxGrid";
import type { Library } from "./useSaves";

export function Boxes({ library }: { library: Library }) {
  const { saves, revision, refresh } = library;
  // Movimento entre jogos, à espera de confirmação.
  const [pending, setPending] = useState<{ from: Picked; to: SlotRef; warnings: string[] } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState("");
  const [save, setSave] = useState<(Save & { id: string }) | null>(null);
  const [vault, setVault] = useState<Box[]>([]);
  const [saveBox, setSaveBox] = useState(0);
  const [vaultBox, setVaultBox] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const moving = useRef(false);

  const current = saves.find((item) => item.id === chosen) ?? saves[0];
  const id = current?.game ? current.id : undefined;

  useEffect(() => {
    let active = true;
    setPicked(null);
    readVault().then(
      (boxes) => active && setVault(boxes),
      (cause) => active && setError(String(cause)),
    );
    if (id) {
      readSave(id).then(
        (loaded) => active && setSave({ ...loaded, id }),
        (cause) => active && setError(String(cause)),
      );
    }
    return () => {
      active = false;
    };
  }, [id, revision]);

  // Nunca mostrar as boxes de um save enquanto outro é carregado.
  const shown = save && save.id === id ? save : null;

  useEffect(() => {
    if (pending) dialog.current?.showModal();
  }, [pending]);

  async function move(from: Picked, to: SlotRef, convert = false) {
    if (moving.current) return;
    moving.current = true;
    setPicked(null);
    setError("");
    setMessage("");
    try {
      await movePokemon(from, to, from.pokemon.hash, convert);
      const changedSave = from.place !== "vault" || to.place !== "vault";
      setMessage(
        changedSave
          ? `${from.pokemon.name} movido. O arquivo do save foi alterado: restaure-o no console antes de continuar jogando.`
          : `${from.pokemon.name} movido.`,
      );
    } catch (cause) {
      if (cause instanceof NeedsConversion) setPending({ from, to, warnings: cause.warnings });
      else setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      await refresh();
      moving.current = false;
    }
  }

  // Clique: escolhe um Pokémon e depois o destino.
  function select(at: SlotRef, pokemon: Pokemon | null) {
    if (picked && picked.place === at.place && picked.box === at.box && picked.slot === at.slot) {
      setPicked(null);
    } else if (picked && (!pokemon || picked.place === at.place)) {
      move(picked, at);
    } else {
      setError("");
      setMessage(picked ? "Esse espaço está ocupado; para mover, escolha um espaço vazio." : "");
      setPicked(pokemon ? { ...at, pokemon } : null);
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Boxes</h1>
      </div>
      <p className="note">
        Clique num Pokémon e depois no destino, ou arraste. Antes de gravar num save, o app guarda uma cópia do original.
      </p>
      <div className="panes">
        <section aria-label="Save">
          <div className="toolbar">
            <h2>Save</h2>
            {current && (
              <select
                value={current.id}
                aria-label="Escolher save"
                onChange={(event) => {
                  setChosen(event.target.value);
                  setSaveBox(0);
                }}
              >
                {saves.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.game ? `${item.game} · ${item.trainer}` : `Arquivo indisponível: ${item.path}`}
                  </option>
                ))}
              </select>
            )}
          </div>
          {current && <p className="note">{current.path}</p>}
          {saves.length === 0 && <p>Adicione os saves dos seus jogos de Switch em ⚙ Configurações.</p>}

          {shown && (
            <>
              <ul className="grid party" style={{ gridTemplateColumns: "repeat(6, minmax(0, 1fr))" }} aria-label="Time (só leitura)">
                {shown.party.map((pokemon, index) => (
                  <li key={index} className="slot" title={describe(pokemon)}>
                    <SlotContent pokemon={pokemon} />
                  </li>
                ))}
              </ul>
              <BoxGrid
                place={shown.id}
                boxes={shown.boxes}
                index={saveBox}
                onIndex={setSaveBox}
                columns={shown.columns}
                picked={picked}
                onSlot={select}
                onDrag={setPicked}
              />
            </>
          )}
        </section>

        <section aria-label="Cofre">
          <div className="toolbar">
            <h2>Cofre</h2>
          </div>
          <BoxGrid
            place="vault"
            boxes={vault}
            index={vaultBox}
            onIndex={setVaultBox}
            columns={6}
            picked={picked}
            onSlot={select}
            onDrag={setPicked}
          />
        </section>
      </div>

      {/* Fixo no rodapé: o motivo de uma recusa não pode ficar fora da tela. */}
      <div className="notice">
        {(error || library.error) && <p role="alert">{error || library.error}</p>}
        <p role="status">{message || (picked ? `Selecionado: ${describe(picked.pokemon)}` : "")}</p>
      </div>

      {pending && (
        <dialog ref={dialog} aria-labelledby="convert-title" onClose={() => setPending(null)}>
          <h2 id="convert-title">Converter {pending.from.pokemon.name}?</h2>
          <p>Ele vai para outro jogo. Alguns dados se perdem, e o resultado pode não passar numa checagem de legalidade.</p>
          <ul>
            {pending.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <p className="note">Uma cópia do original fica guardada em PokeChest/originals.</p>
          <div className="toolbar">
            <button
              onClick={() => {
                setPending(null);
                move(pending.from, pending.to, true);
              }}
            >
              Converter e mover
            </button>
            <button onClick={() => setPending(null)}>Cancelar</button>
          </div>
        </dialog>
      )}
    </>
  );
}

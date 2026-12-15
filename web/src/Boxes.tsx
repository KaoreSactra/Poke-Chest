import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { isSwitch, moveMany, movePokemon, readSave, readVault, type Box, type Pokemon, type Save, type SlotRef } from "./api";
import { BoxGrid, describe, SlotContent, type Picked } from "./BoxGrid";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { prepareFlight } from "./flight";
import { PokemonPanel } from "./PokemonPanel";
import { SwitchConnect } from "./SwitchConnect";
import type { Library } from "./useSaves";
import { desktop, openPet } from "./window";

export function Boxes({ library }: { library: Library }) {
  const { saves, revision, refresh } = library;
  const [chosen, setChosen] = useState("");
  const [save, setSave] = useState<(Save & { id: string }) | null>(null);
  const [vault, setVault] = useState<Box[]>([]);
  const [saveBox, setSaveBox] = useState(0);
  const [vaultBox, setVaultBox] = useState(0);
  // Todos do mesmo lugar (um save ou o cofre).
  const [selection, setSelection] = useState<Picked[]>([]);
  const picked = selection.length === 1 ? selection[0] : null;
  const [menu, setMenu] = useState<{ x: number; y: number; at: SlotRef; pokemon: Pokemon | null } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  // Desligado, clicar só mostra os dados; ligado, move, e o painel não abre.
  const [moveMode, setMoveMode] = useState(false);

  function toggleMoveMode(on: boolean) {
    setMoveMode(on);
    setSelection([]);
    setMember(null);
    setMessage("");
  }

  useEffect(() => {
    if (!moveMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) toggleMoveMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moveMode]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const moving = useRef(false);
  // O time não se move: clicar nele só mostra os dados.
  const [member, setMember] = useState<{ place: string; slot: number; hash: string } | null>(null);
  const closePanel = useCallback(() => {
    setSelection([]);
    setMember(null);
  }, []);

  const current = saves.find((item) => item.id === chosen) ?? saves[0];
  const id = current?.game ? current.id : undefined;

  // Trocar de save desfaz a seleção; só reler não (a janela relê ao ganhar foco, no meio de um clique).
  useEffect(() => {
    setSelection([]);
    setMenu(null);
    setMember(null);
  }, [id]);

  useEffect(() => {
    let active = true;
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

  // Depois de reler, fica selecionado só o que continua no mesmo lugar.
  useEffect(() => {
    setSelection((items) => {
      const kept = items.filter((item) => {
        const boxes = item.place === "vault" ? vault : shown?.id === item.place ? shown.boxes : [];
        return boxes[item.box]?.slots[item.slot]?.hash === item.pokemon.hash;
      });
      return kept.length === items.length ? items : kept;
    });
  }, [vault, save]);

  /** Faz um movimento (um ou vários), com o voo e a releitura depois. */
  async function run(operation: () => Promise<string>) {
    if (moving.current) return;
    moving.current = true;
    setSelection([]);
    setError("");
    setMessage("");
    try {
      setMessage(await operation());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      await refresh();
      moving.current = false;
    }
  }

  // O Switch conectado grava sozinho; só um arquivo de save do PC precisa voltar ao console.
  const reminder = (from: string, to: string) =>
    [from, to].some((place) => place !== "vault" && !isSwitch(place))
      ? " O arquivo do save foi alterado: restaure-o no console antes de continuar jogando."
      : "";

  const move = (from: Picked, to: SlotRef) =>
    run(async () => {
      const fly = prepareFlight(from, to);
      const warnings = await movePokemon(from, to, from.pokemon.hash);
      await fly();
      return [`${from.pokemon.name} movido.${reminder(from.place, to.place)}`, ...warnings].join(" ");
    });

  const moveGroup = (group: Picked[], start: SlotRef) =>
    run(async () => {
      const sources = group.map((item) => ({ from: { place: item.place, box: item.box, slot: item.slot }, hash: item.pokemon.hash }));
      const { moved, warnings } = await moveMany(sources, start);
      // A tela ainda é a de antes: os voos partem e chegam nos espaços certos.
      await Promise.all(moved.map(({ from, to }) => prepareFlight(from, to)()));
      const done = moved.length ? `${moved.length} movidos.${reminder(group[0].place, start.place)}` : "Nada foi movido.";
      return [done, ...warnings].join(" ");
    });

  const transfer = (group: Picked[], to: SlotRef) => (group.length === 1 ? move(group[0], to) : moveGroup(group, to));

  const same = (a: SlotRef, b: SlotRef) => a.place === b.place && a.box === b.box && a.slot === b.slot;
  const slotsOf = (place: string) => (place === "vault" ? vault : (shown?.boxes ?? []));

  /** Os Pokémon de um trecho de uma box. */
  function range(place: string, box: number, first: number, last: number): Picked[] {
    return (slotsOf(place)[box]?.slots ?? []).flatMap((pokemon, slot) =>
      pokemon && slot >= first && slot <= last ? [{ place, box, slot, pokemon }] : [],
    );
  }

  // Clique: seleciona e depois move. Ctrl soma à seleção; Shift pega o intervalo.
  function select(at: SlotRef, pokemon: Pokemon | null, event: MouseEvent) {
    setMember(null);
    setError("");
    setMessage("");
    const anchor = selection.at(-1);
    const others = selection.filter((item) => item.place === at.place);

    if (event.ctrlKey || event.metaKey || event.shiftKey) setMoveMode(true);
    else if (!moveMode) {
      setSelection(pokemon && !selection.some((item) => same(item, at)) ? [{ ...at, pokemon }] : []);
      return;
    }

    if (event.shiftKey && anchor && anchor.place === at.place && anchor.box === at.box) {
      const found = range(at.place, at.box, Math.min(anchor.slot, at.slot), Math.max(anchor.slot, at.slot));
      const kept = others.filter((item) => !found.some((other) => same(other, item)));
      setSelection([...kept, ...found]);
    } else if (event.ctrlKey || event.metaKey) {
      if (!pokemon) return;
      const already = others.some((item) => same(item, at));
      setSelection(already ? others.filter((item) => !same(item, at)) : [...others, { ...at, pokemon }]);
    } else if (selection.some((item) => same(item, at))) {
      setSelection([]);
    } else if (selection.length && !pokemon) {
      transfer(selection, at);
    } else if (picked && picked.place === at.place) {
      move(picked, at);
    } else {
      if (selection.length) setMessage("Esse espaço está ocupado; para mover, escolha um espaço vazio.");
      setSelection(pokemon ? [{ ...at, pokemon }] : []);
    }
  }

  function openMenu(at: SlotRef, pokemon: Pokemon | null, event: MouseEvent) {
    event.preventDefault();
    setMember(null);
    // No modo de mover, o botão direito fora da seleção passa a selecionar só aquele.
    if (moveMode && pokemon && !selection.some((item) => same(item, at))) setSelection([{ ...at, pokemon }]);
    setMenu({ x: event.clientX, y: event.clientY, at, pokemon });
  }

  function menuItems({ at, pokemon }: NonNullable<typeof menu>): MenuItem[] {
    const items: MenuItem[] = [];
    // O grupo selecionado, se o clique foi nele; senão, só o clicado.
    const group = selection.some((item) => same(item, at)) ? selection : pokemon ? [{ ...at, pokemon }] : selection;
    if (pokemon) {
      if (at.place === "vault") {
        items.push({
          label: "Mover para o save",
          disabled: !shown,
          action: () => shown && transfer(group, { place: shown.id, box: Math.min(saveBox, shown.boxes.length - 1), slot: 0 }),
        });
      } else {
        items.push({ label: "Mover para o cofre", action: () => transfer(group, { place: "vault", box: vaultBox, slot: 0 }) });
      }
    } else if (selection.length) {
      items.push({ label: "Mover para cá", action: () => transfer(selection, at) });
    }
    if (pokemon && desktop && !pokemon.egg)
      items.push({ label: "Soltar na área de trabalho", action: () => openPet(pokemon) });
    items.push(
      { label: moveMode ? "Sair do modo mover" : "Ativar modo mover", action: () => toggleMoveMode(!moveMode) },
      {
        label: "Selecionar todos desta box",
        action: () => {
          setMoveMode(true);
          setSelection(range(at.place, at.box, 0, Infinity));
        },
      },
      { label: "Limpar seleção", disabled: !selection.length, action: () => setSelection([]) },
    );
    return items;
  }

  // Arrastar um que já está selecionado leva o grupo todo.
  function drag(item: Picked) {
    setMember(null);
    if (!selection.some((other) => same(other, item))) setSelection([item]);
  }

  const inspected = picked
    ? { at: { place: picked.place, box: picked.box, slot: picked.slot }, hash: picked.pokemon.hash }
    : member && member.place === shown?.id
      ? { at: { place: member.place, box: -1, slot: member.slot }, hash: member.hash }
      : null;

  return (
    <div className="with-panel">
      <div className={["with-panel-main", moveMode && "movendo", moveMode && selection.length && "escolhendo"].filter(Boolean).join(" ")}>
      <div className="toolbar">
        <h1>Boxes</h1>
        <SwitchConnect
          refresh={refresh}
          revision={revision}
          onConnected={(place) => {
            setChosen(place);
            setSaveBox(0);
          }}
        />
        <button className="modo-mover" aria-pressed={moveMode} onClick={() => toggleMoveMode(!moveMode)}>
          {moveMode ? "Movendo: concluir" : "Mover Pokémon"}
        </button>
      </div>
      {/* Uma linha só, no topo: ajuda, seleção, resultado ou o motivo de uma recusa. */}
      {error || library.error ? (
        <p className="aviso erro" role="alert">{error || library.error}</p>
      ) : (
        <p className="aviso" role="status">
          {message ||
            (moveMode && picked
              ? `Selecionado: ${describe(picked.pokemon)}`
              : moveMode && selection.length > 1
                ? `${selection.length} selecionados`
                : moveMode
                  ? "Modo mover: clique num Pokémon e depois no destino, ou arraste. Ctrl ou Shift selecionam vários. Esc sai."
                  : "Clique num Pokémon para ver os dados; o botão direito abre as opções.")}
        </p>
      )}
      <div className="panes">
        <section className="caixa save" aria-label="Save">
          <div className="toolbar">
            <h2>Save</h2>
            {current && (
              <select
                value={current.id}
                aria-label="Escolher save"
                title={current.path}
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
          {saves.length === 0 && <p>Adicione saves ou um console em Configurações, ou conecte o Switch.</p>}

          {shown && (
            <>
              <ul className="party" style={{ gridTemplateColumns: "repeat(6, minmax(0, 1fr))" }} aria-label="Time (não dá para mover)">
                {shown.party.map((pokemon, index) => (
                  <li key={index}>
                    <button
                      className="slot"
                      title={describe(pokemon)}
                      aria-label={describe(pokemon)}
                      aria-pressed={member?.place === shown.id && member.slot === index}
                      onClick={() => {
                        setSelection([]);
                        setMember({ place: shown.id, slot: index, hash: pokemon.hash });
                      }}
                    >
                      <SlotContent pokemon={pokemon} />
                    </button>
                  </li>
                ))}
              </ul>
              <BoxGrid
                place={shown.id}
                boxes={shown.boxes}
                index={saveBox}
                onIndex={setSaveBox}
                columns={shown.columns}
                selection={selection}
                movable={moveMode}
                onSlot={select}
                onMenu={openMenu}
                onDrag={drag}
              />
            </>
          )}
        </section>

        <section className="caixa cofre" aria-label="Cofre">
          <div className="toolbar">
            <h2>Cofre</h2>
          </div>
          <BoxGrid
            place="vault"
            boxes={vault}
            index={vaultBox}
            onIndex={setVaultBox}
            columns={6}
            selection={selection}
            movable={moveMode}
            onSlot={select}
            onMenu={openMenu}
            onDrag={drag}
          />
        </section>
      </div>


      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={selection.length > 1 ? `${selection.length} selecionados` : (menu.pokemon?.name ?? "Espaço vazio")}
          items={menuItems(menu)}
          onClose={closeMenu}
        />
      )}

      {!moveMode && inspected && (
        <PokemonPanel at={inspected.at} hash={inspected.hash} revision={revision} onClose={closePanel} />
      )}
    </div>
  );
}

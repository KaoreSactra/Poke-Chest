import { useEffect, useState, type Ref } from "react";
import { readOwned, type Pokemon } from "./api";
import { Sprite } from "./Sprite";
import { openPet } from "./window";

type Props = { ref: Ref<HTMLDialogElement>; onClose: () => void };

/** Qual dos seus, das boxes ou do cofre, vai passear pela área de trabalho. */
export function PetPicker({ ref, onClose }: Props) {
  const [owned, setOwned] = useState<Pokemon[] | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    readOwned().then(setOwned, () => setOwned([]));
  }, []);

  const term = search.trim().toLowerCase();
  const list = (owned ?? []).filter(
    (item) =>
      item.name.toLowerCase().includes(term) || item.nickname.toLowerCase().includes(term) || String(item.species) === term,
  );

  function choose(item?: Pokemon) {
    openPet(item);
    onClose();
  }

  return (
    <dialog ref={ref} className="escolher" aria-labelledby="pet-title" onClose={onClose}>
      <header>
        <h2 id="pet-title">Quem vai para a mesa?</h2>
        <button className="discreto" onClick={onClose}>Fechar</button>
      </header>
      <div className="acoes">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nome ou número"
          aria-label="Buscar entre os seus"
        />
        <button className="botao" onClick={() => choose()}>Sortear um</button>
      </div>
      {owned?.length === 0 && <p>Nenhum Pokémon nas boxes ainda. Adicione saves nas configurações.</p>}
      <ul className="capturados">
        {list.map((item) => (
          <li key={`${item.species}-${item.form}-${item.shiny}`}>
            <button className={item.shiny ? "shiny" : undefined} onClick={() => choose(item)} title={item.name}>
              <Sprite number={item.species} tag={item.tag} shiny={item.shiny} />
              <span>
                {item.shiny && "★ "}
                {item.name}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

import { useEffect, useState, type CSSProperties } from "react";
import { readPokemon, type PokemonDetails, type SlotRef } from "./api";
import { Block, Radar, Rows } from "./blocks";
import { readExtra, type Extra } from "./dexData";
import { Habitat } from "./Habitat";
import { Icon, TypeChip } from "./icons";
import { typeColor, useTheme } from "./theme";
import { TYPES } from "./types";

const STATS = ["PS", "Ataque", "Defesa", "Atq. Esp.", "Def. Esp.", "Velocidade"];
const GENDER = ["♂", "♀", ""];

type Props = { at: SlotRef; hash: string; revision: number; onClose: () => void };

/** Os dados de um exemplar que está numa box, no time ou no cofre. */
export function PokemonPanel({ at, hash, revision, onClose }: Props) {
  const [details, setDetails] = useState<PokemonDetails | null>(null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const [error, setError] = useState("");
  const { place, box, slot } = at;

  useEffect(() => {
    readExtra().then(setExtra);
  }, []);

  useEffect(() => {
    let active = true;
    setDetails(null);
    setError("");
    readPokemon({ place, box, slot }).then(
      (loaded) => active && setDetails(loaded),
      (cause) => active && setError(String(cause)),
    );
    return () => {
      active = false;
    };
  }, [place, box, slot, hash, revision]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useTheme(details?.types);

  return (
    <aside className="panel inspect" aria-label="Dados do Pokémon">
      <div className="panel-head">
        <span />
        <button onClick={onClose} aria-label="Fechar painel">
          <Icon name="x" />
        </button>
      </div>
      {details && (
        <Habitat
          number={details.info.species}
          tag={details.info.tag}
          name={`${details.info.egg ? "Ovo" : details.info.nickname} ${GENDER[details.gender]}${details.info.shiny ? " ★" : ""}`}
          types={details.types}
          detail={`Nv. ${details.info.level}`}
          shiny={details.info.shiny}
          gigantamax={details.info.gigantamax}
        />
      )}
      <div className="panel-body">
      {error && <p role="alert">{error}</p>}
      {!details && !error && <p>Carregando…</p>}
      {details && <Details details={details} extra={extra} />}
      </div>
    </aside>
  );
}

function Details({ details, extra }: { details: PokemonDetails; extra: Extra | null }) {
  const { info } = details;
  const rows: [string, string | null][] = [
    ["Natureza", details.statNature ? `${details.nature} (atributos de ${details.statNature})` : details.nature],
    ["Habilidade", details.ability && (details.hiddenAbility ? `${details.ability} (oculta)` : details.ability)],
    ["Item", details.item ?? "Nenhum"],
    ["Tera", details.teraType === null ? null : (TYPES[details.teraType] ?? "Stellar")],
    ["Marcas", [details.alpha && "Alpha", details.gigantamax && "Gigantamax"].filter(Boolean).join(", ") || null],
  ];
  const origin: [string, string | null][] = [
    ["Treinador", details.trainer],
    ["ID", details.trainerId],
    ["Jogo de origem", details.game],
    ["Local", details.metLocation || null],
    ["Data", details.metDate && details.metDate.split("-").reverse().join("/")],
    ["Nível encontrado", details.metLevel ? String(details.metLevel) : null],
    ["Poké Ball", details.ball || null],
    ["Amizade", String(details.friendship)],
  ];

  return (
    <>
      <Block title="Exemplar" icon="dex">
        <Rows rows={[["Espécie", `${info.name} ${info.tag}`], ...rows]} />
        {details.ability && extra?.abilityText?.[details.abilityId] && (
          <p className="note">
            <b>{details.ability}:</b> {extra.abilityText[details.abilityId]}
          </p>
        )}
      </Block>

      <Block title="Atributos" icon="hexa">
        <Radar values={details.stats.map((stat) => stat.value)} max={Math.max(...details.stats.map((stat) => stat.value), 1)} />
        <table>
          <thead>
            <tr>
              <th>Atributo</th>
              <th>Valor</th>
              <th>IV</th>
              <th>{details.effortName}</th>
            </tr>
          </thead>
          <tbody>
            {details.stats.map((stat, index) => (
              <tr key={STATS[index]}>
                <th scope="row">{STATS[index]}</th>
                <td>{stat.value}</td>
                <td>{stat.iv}</td>
                <td>{stat.effort}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>

      <Block title="Golpes" icon="golpe">
        <ul className="golpes">
          {details.moves.map((move, index) => {
            const [power, accuracy] = extra?.moves[move.id] ?? [0, 0];
            return (
              <li key={`${move.id}-${index}`} style={{ "--c": typeColor(move.type), "--i": index } as CSSProperties}>
                <em />
                <div>
                  <b>{move.name}</b>
                  <span>
                    Prec. {accuracy || "—"} · PP {move.pp}
                  </span>
                </div>
                <TypeChip type={move.type} />
                <b title="Poder">{power || "—"}</b>
                {extra?.moveText?.[move.id] && <p>{extra.moveText[move.id]}</p>}
              </li>
            );
          })}
        </ul>
      </Block>

      <Block title="Origem" icon="mapa">
        <Rows rows={origin} />
      </Block>
    </>
  );
}

import { useState, type ReactNode } from "react";
import type { DexSpecies } from "./api";
import type { DexDetails, Extra, Move, Pick, Stats } from "./dexData";
import { Sprite } from "./Sprite";
import { TYPES, weaknesses } from "./types";

const STATS: [keyof Stats, string][] = [
  ["hp", "PS"],
  ["atk", "Ataque"],
  ["def", "Defesa"],
  ["spA", "Atq. Esp."],
  ["spD", "Def. Esp."],
  ["spe", "Velocidade"],
];
const EGG_GROUPS = [
  "", "Monstro", "Água 1", "Inseto", "Voador", "Campo", "Fada", "Planta", "Humanoide",
  "Água 3", "Mineral", "Amorfo", "Água 2", "Ditto", "Dragão", "Sem ovos",
];
const GROWTH = ["Médio rápido", "Errático", "Flutuante", "Médio lento", "Rápido", "Lento"];
const CATEGORY = ["—", "Status", "Físico", "Especial"];

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function gender(value: number) {
  if (value === 255) return "Sem gênero";
  if (value === 254) return "100% fêmea";
  if (value === 0) return "100% macho";
  // O valor do jogo é o limite de fêmea em 256 (31 = 12,5%).
  const female = Math.round(((value + 1) / 256) * 8) * 12.5;
  return `${100 - female}% macho, ${female}% fêmea`;
}

type AboutProps = { details: DexDetails; extra: Extra | null; number: number; tag: string; game: string };

export function AboutTab({ details, extra, number, tag, game }: AboutProps) {
  // A descrição da PokeAPI é da espécie, não da forma.
  const texts = tag ? undefined : extra?.texts[number];
  const size = extra?.size[tag ? `${number}-${tag}` : number];
  const { training, breeding, abilities } = details;
  const evs = STATS.filter(([key]) => training.evs[key] > 0).map(([key, label]) => `${training.evs[key]} ${label}`);

  return (
    <>
      {texts && (
        <>
          <p>{texts[game] ?? texts.latest}</p>
          {!texts[game] && <p className="note">Sem texto desta versão; mostrando o mais recente disponível.</p>}
        </>
      )}
      <Rows
        rows={[
          ["Altura", size ? `${(size[0] / 10).toLocaleString("pt-BR")} m` : "—"],
          ["Peso", size ? `${(size[1] / 10).toLocaleString("pt-BR")} kg` : "—"],
          [
            "Habilidades",
            abilities
              ? abilities.map((a) => (a.hidden ? `${a.name} (oculta)` : a.name)).join(", ")
              : "Este jogo não usa habilidades",
          ],
        ]}
      />

      <h3>Treinamento</h3>
      <Rows
        rows={[
          ["EVs ao derrotar", evs.join(", ") || "—"],
          ["Taxa de captura", training.catchRate],
          ["Amizade inicial", training.baseFriendship],
          ["Experiência base", training.baseExp],
          ["Crescimento", GROWTH[training.growth] ?? "—"],
        ]}
      />

      <h3>Reprodução</h3>
      {breeding ? (
        <Rows
          rows={[
            ["Grupos de ovo", breeding.eggGroups.map((group) => EGG_GROUPS[group] ?? group).join(", ")],
            ["Gênero", gender(breeding.gender)],
            ["Ciclos para chocar", breeding.hatchCycles],
          ]}
        />
      ) : (
        <p>Este jogo não tem reprodução.</p>
      )}
    </>
  );
}

export function StatsTab({ details, number, game }: { details: DexDetails; number: number; game: string }) {
  const { stats } = details;
  // Fórmula padrão no nível 100. Arceus e Let's Go calculam de outro jeito.
  const standard = !["pla", "gp", "ge"].includes(game);
  const range = (key: keyof Stats, base: number) => {
    if (key === "hp") return number === 292 ? [1, 1] : [2 * base + 110, 2 * base + 204];
    return [Math.floor((2 * base + 5) * 0.9), Math.floor((2 * base + 99) * 1.1)];
  };

  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Atributo</th>
            <th>Base</th>
            {standard && <th>Mín.</th>}
            {standard && <th>Máx.</th>}
          </tr>
        </thead>
        <tbody>
          {STATS.map(([key, label]) => {
            const [min, max] = range(key, stats[key]);
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>
                  {stats[key]}
                  <meter max={255} value={stats[key]} />
                </td>
                {standard && <td>{min}</td>}
                {standard && <td>{max}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="note">
        {standard
          ? "Mínimo e máximo no nível 100, considerando IVs, EVs e natureza."
          : "Este jogo usa outra fórmula; mínimo e máximo não são mostrados."}
      </p>

      <h3>Relações de tipo (dano recebido)</h3>
      <Rows rows={weaknesses(details.types).map(([factor, types]) => [`×${factor.toLocaleString("pt-BR")}`, types.map((t) => TYPES[t]).join(", ")])} />
    </>
  );
}

export function EvolutionTab({ details, onSelect }: { details: DexDetails; onSelect: (pick: Pick) => void }) {
  const node = ({ number, form, tag, name }: DexSpecies) => (
    <button className="evo" onClick={() => onSelect({ number, form, tag })}>
      <Sprite number={number} tag={tag} />
      {name}
    </button>
  );

  return (
    <>
      <h3>Linha evolutiva</h3>
      {details.evolutions.length === 0 && <p>Não evolui.</p>}
      <ul className="evolutions">
        {details.evolutions.map((step) => (
          <li key={`${step.from.key}>${step.to.key}`}>
            {node(step.from)}
            <span>
              {step.how}
              <br />→
            </span>
            {node(step.to)}
          </li>
        ))}
      </ul>

      <h3>Onde encontrar</h3>
      {details.places.length === 0 ? (
        <p>Nenhum local nesta versão (pode vir por evolução, troca ou evento).</p>
      ) : (
        <Rows
          rows={details.places.map((place) => [
            place.name,
            place.levelMin === place.levelMax ? `Nv. ${place.levelMin}` : `Nv. ${place.levelMin}–${place.levelMax}`,
          ])}
        />
      )}
    </>
  );
}

const SOURCES: [keyof DexDetails["moves"], string][] = [
  ["level", "Nível"],
  ["machine", "TM / TR"],
  ["tutor", "Tutor"],
  ["egg", "Ovo"],
];

export function MovesTab({ details, extra }: { details: DexDetails; extra: Extra | null }) {
  const [source, setSource] = useState<keyof DexDetails["moves"]>("level");
  const list: Move[] = details.moves[source];

  return (
    <>
      <select value={source} onChange={(event) => setSource(event.target.value as typeof source)} aria-label="Como aprende">
        {SOURCES.map(([key, label]) => (
          <option key={key} value={key}>
            {label} ({details.moves[key].length})
          </option>
        ))}
      </select>
      {list.length === 0 ? (
        <p>Nenhum golpe por este meio.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {source === "level" && <th>Nv.</th>}
              <th>Golpe</th>
              <th>Tipo</th>
              <th>Cat.</th>
              <th>Poder</th>
              <th>Prec.</th>
              <th>PP</th>
            </tr>
          </thead>
          <tbody>
            {list.map((move, index) => {
              const [power, accuracy, category] = extra?.moves[move.id] ?? [0, 0, 0];
              return (
                <tr key={`${move.id}-${index}`}>
                  {source === "level" && <td>{move.level || "Evo"}</td>}
                  <th scope="row">{move.name}</th>
                  <td>{TYPES[move.type]}</td>
                  <td>{CATEGORY[category]}</td>
                  <td>{power || "—"}</td>
                  <td>{accuracy || "—"}</td>
                  <td>{move.pp}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

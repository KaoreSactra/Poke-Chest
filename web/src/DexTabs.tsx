import { useState, type CSSProperties } from "react";
import type { DexSpecies } from "./api";
import { Block, Radar, Rows, Trio } from "./blocks";
import { TypeChip } from "./icons";
import type { DexDetails, Extra, Move, Pick, Stats } from "./dexData";
import { Sprite } from "./Sprite";
import { typeColor } from "./theme";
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
        <Block title="Registro de campo" icon="livro">
          <p>{texts[game] ?? texts.latest}</p>
          {!texts[game] && <p className="note">Sem texto desta versão; mostrando o mais recente disponível.</p>}
        </Block>
      )}
      <Trio
        items={[
          [size ? `${(size[0] / 10).toLocaleString("pt-BR")} m` : "—", "altura", "regua"],
          [size ? `${(size[1] / 10).toLocaleString("pt-BR")} kg` : "—", "peso", "peso"],
          [training.catchRate, "captura", "alvo"],
        ]}
      />

      <Block title="Habilidades" icon="faisca">
        {abilities ? (
          <ul>
            {abilities.map((ability) => (
              <li key={ability.id} className={ability.hidden ? "habilidade oculta" : "habilidade"}>
                <b>
                  {ability.hidden && "✦ "}
                  {ability.name}
                  {ability.hidden && <small> oculta</small>}
                </b>
                <p>{extra?.abilityText?.[ability.id] ?? "Sem descrição: rode `npm run data`."}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>Este jogo não usa habilidades.</p>
        )}
      </Block>

      <Block title="Treinamento" icon="alvo">
        <Rows
          rows={[
            ["EVs ao derrotar", evs.join(", ") || "—"],
            ["Amizade inicial", training.baseFriendship],
            ["Experiência base", training.baseExp],
            ["Crescimento", GROWTH[training.growth] ?? "—"],
          ]}
        />
      </Block>

      <Block title="Criação" icon="ovo">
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
      </Block>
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

  const values = STATS.map(([key]) => stats[key]);

  return (
    <>
      <Block title="Perfil de atributos" icon="hexa">
        <Radar values={values} max={160} />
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
                  <td>{stats[key]}</td>
                  {standard && <td>{min}</td>}
                  {standard && <td>{max}</td>}
                </tr>
              );
            })}
            <tr>
              <th scope="row">Total</th>
              <td>{values.reduce((sum, value) => sum + value, 0)}</td>
              {standard && <td colSpan={2} />}
            </tr>
          </tbody>
        </table>
        <p className="note">
          {standard
            ? "Mínimo e máximo no nível 100, considerando IVs, EVs e natureza."
            : "Este jogo usa outra fórmula; mínimo e máximo não são mostrados."}
        </p>
      </Block>

      <Block title="Relações de tipo (dano recebido)" icon="selo">
        {weaknesses(details.types).map(([factor, types]) => (
          <div key={factor} className="relacao">
            <b>×{factor.toLocaleString("pt-BR")}</b>
            <div className="fila">
              {types.map((type) => <TypeChip key={type} type={type} />)}
            </div>
          </div>
        ))}
      </Block>
    </>
  );
}

type EvolutionProps = { details: DexDetails; onSelect: (pick: Pick) => void; look: (key: string) => string; showLine?: boolean };

export function EvolutionTab({ details, onSelect, look, showLine = true }: EvolutionProps) {
  const node = ({ number, form, tag, name, key }: DexSpecies) => (
    <button className="evo" onClick={() => onSelect({ number, form, tag, key })}>
      <Sprite number={number} tag={tag} look={look(key)} />
      {look(key) === "silhouette" ? "???" : name}
    </button>
  );

  return (
    <>
      {showLine && (
        <Block title="Linha evolutiva" icon="faisca">
          {details.evolutions.length === 0 && <p>Não evolui.</p>}
          <ul className="evolutions">
            {details.evolutions.map((step) => (
              <li key={`${step.from.key}>${step.to.key}`}>
                {node(step.from)}
                <span>
                  {step.how}
                  <i />
                </span>
                {node(step.to)}
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Onde encontrar" icon="mapa">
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
      </Block>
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
      <div className="segmentos" role="group" aria-label="Como aprende">
        {SOURCES.map(([key, label]) => (
          <button key={key} aria-pressed={source === key} onClick={() => setSource(key)}>
            {label} ({details.moves[key].length})
          </button>
        ))}
      </div>
      {list.length === 0 && <p>Nenhum golpe por este meio.</p>}
      <ul className="golpes">
        {list.map((move, index) => {
          const [power, accuracy, category] = extra?.moves[move.id] ?? [0, 0, 0];
          return (
            <li key={`${source}-${move.id}-${index}`} style={{ "--c": typeColor(move.type), "--i": Math.min(index, 14) } as CSSProperties}>
              <em>{source === "level" ? (move.level || "Evo") : ""}</em>
              <div>
                <b>{move.name}</b>
                <span>
                  {CATEGORY[category]} · Prec. {accuracy || "—"} · PP {move.pp}
                </span>
              </div>
              <TypeChip type={move.type} />
              <b title="Poder">{power || "—"}</b>
              {extra?.moveText?.[move.id] && <p>{extra.moveText[move.id]}</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

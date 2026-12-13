// Índices iguais aos do jogo.
export const TYPES = [
  "Normal", "Lutador", "Voador", "Veneno", "Terra", "Pedra", "Inseto", "Fantasma", "Aço",
  "Fogo", "Água", "Planta", "Elétrico", "Psíquico", "Gelo", "Dragão", "Sombrio", "Fada",
];

// Por tipo atacante: [super efetivo, pouco efetivo, sem efeito] (tabela a partir da 6ª geração).
const CHART: [number[], number[], number[]][] = [
  [[], [5, 8], [7]],
  [[0, 5, 8, 14, 16], [2, 3, 6, 13, 17], [7]],
  [[1, 6, 11], [5, 8, 12], []],
  [[11, 17], [3, 4, 5, 7], [8]],
  [[3, 5, 8, 9, 12], [6, 11], [2]],
  [[2, 6, 9, 14], [1, 4, 8], []],
  [[11, 13, 16], [1, 2, 3, 7, 8, 9, 17], []],
  [[7, 13], [16], [0]],
  [[5, 14, 17], [8, 9, 10, 12], []],
  [[6, 8, 11, 14], [5, 9, 10, 15], []],
  [[4, 5, 9], [10, 11, 15], []],
  [[4, 5, 10], [2, 3, 6, 8, 9, 11, 15], []],
  [[2, 10], [11, 12, 15], [4]],
  [[1, 3], [8, 13], [16]],
  [[2, 4, 11, 15], [8, 9, 10, 14], []],
  [[15], [8], [17]],
  [[7, 13], [1, 16, 17], []],
  [[1, 15, 16], [3, 8, 9], []],
];

/** Dano recebido por quem tem estes tipos, agrupado por multiplicador. */
export function weaknesses(defending: number[]) {
  const groups = new Map<number, number[]>();
  CHART.forEach(([strong, weak, none], attacking) => {
    const factor = defending.reduce(
      (total, type) =>
        total * (none.includes(type) ? 0 : strong.includes(type) ? 2 : weak.includes(type) ? 0.5 : 1),
      1,
    );
    if (factor !== 1) groups.set(factor, [...(groups.get(factor) ?? []), attacking]);
  });
  return [...groups].sort(([a], [b]) => b - a);
}

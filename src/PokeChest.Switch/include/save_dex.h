#pragma once
// PokeChest: leitura da Pokédex do save (vistos e capturados) para a Pokédex do app.
// A leitura por jogo fica em pokedex.cpp, ao lado da gravação que ela inverte.
#include "game_type.h"
#include <cstdint>

class SaveFile;

namespace SaveDex {

// Estado de uma espécie (e forma) na Pokédex do save.
enum State : uint8_t { Unseen = 0, Seen = 1, Caught = 2 };

// Se este jogo tem a leitura: todos menos Legends: Arceus, cuja Pokédex é de tarefas de pesquisa.
bool supported(GameType g);

// O estado de `species`/`form` no save. Falso quando o jogo não é lido ou o save não tem o bloco.
bool read(SaveFile& save, GameType g, uint16_t species, uint8_t form, uint8_t& state);

} // namespace SaveDex

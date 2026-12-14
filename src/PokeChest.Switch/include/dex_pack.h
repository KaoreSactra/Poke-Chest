#pragma once
// PokeChest: o pacote de dados da Pokédex (romfs:/dex), gerado no PC por tools/PokeChest.DexPack com o mesmo
// núcleo do app de PC. Um arquivo por família de jogos; as descrições ficam à parte, por idioma.
#include "game_type.h"
#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

namespace DexPack {

struct Evolution {
    uint16_t fromSpecies; uint8_t fromForm;
    uint16_t toSpecies;   uint8_t toForm;
    std::string how;          // texto do app de PC ("Nível 16", "Usar Fire Stone")
};

struct Place {
    std::string name;
    uint8_t levelMin, levelMax;
};

struct LevelMove { uint16_t move; uint8_t level; };

struct Entry {
    uint16_t species = 0;
    uint8_t  form = 0;
    char     kind = 'b';      // 'b' padrão, 'r' regional, 'm' mega
    uint8_t  type1 = 0xFF, type2 = 0xFF;
    uint8_t  stats[6] = {};   // PS, Ataque, Defesa, At. Esp., Def. Esp., Velocidade
    std::vector<std::pair<uint16_t, bool>> abilities;   // (habilidade, oculta)
    bool     hasBreeding = false;
    std::vector<uint8_t> eggGroups;
    uint8_t  gender = 0, hatchCycles = 0;
    uint8_t  catchRate = 0, friendship = 0, growth = 0;
    uint16_t baseExp = 0;
    uint8_t  evYield[6] = {};
    std::vector<Evolution> evolutions;
    std::vector<Place> places;
    std::vector<LevelMove> levelMoves;
    std::vector<uint16_t> machineMoves, tutorMoves, eggMoves;
    int height = -1, weight = -1;   // decímetros e hectogramas, como na PokeAPI; -1 sem dado
    int apiId = 0;                  // número na PokeAPI (o dos sprites): a espécie, ou 10001+ numa forma
    std::string source;             // pacote nacional: de qual jogo vieram os dados ("" nenhum jogo de Switch)
};

struct MoveInfo { uint8_t type, pp, power, accuracy, damageClass; };

struct Pack {
    bool loaded = false;
    std::string family;
    std::vector<Entry> entries;                      // na ordem da Pokédex nacional, formas depois da espécie
    std::unordered_map<uint16_t, MoveInfo> moves;
    std::unordered_map<uint16_t, std::string> speciesText, abilityText, moveText;

    const Entry* find(uint16_t species, uint8_t form) const;
};

// O arquivo da família do jogo ("sv", "swsh"...).
const char* familyOf(GameType g);

// Lê o pacote da família de `g` e as descrições em `lang` (inglês quando o idioma não tem texto oficial).
// Falso quando o pacote não está no romfs (build sem rodar o gerador).
bool load(GameType g, const std::string& lang, Pack& out);

// Um pacote pelo nome do arquivo: uma família ou "national" (a Pokédex geral, todas as espécies).
bool loadNamed(const std::string& family, const std::string& lang, Pack& out);

} // namespace DexPack

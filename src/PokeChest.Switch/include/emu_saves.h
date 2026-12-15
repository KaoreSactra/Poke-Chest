#pragma once
// PokeChest: saves de emulador no SD (por enquanto, GBA do Tico).
//
// O Tico guarda os saves por usuário: sdmc:/tico/saves/users/<usuário>/<sistema>/. A pasta do usuário é o
// identificador da conta do Switch em hexadecimal, então cada perfil do PokeChest vê só os saves dele.
// O jogo é reconhecido pelo conteúdo (o código de jogo do save da geração 3), não pelo nome do arquivo;
// só Ruby x Sapphire e FireRed x LeafGreen, que o save não distingue, usam o nome.
//
// Saves escondidos (como uma ROM hack que o app não deve abrir): sdmc:/config/PokeChest/ocultos.txt, um nome
// de arquivo por linha, com * e ? como curinga. O app acrescenta e tira linhas; dá para editar no PC.
#include "game_type.h"
#include <switch.h>
#include <ctime>
#include <string>
#include <vector>

namespace EmuSaves {

struct EmuSave {
    std::string path;      // caminho completo no SD
    std::string file;      // nome do arquivo, com extensão
    std::string name;      // nome mostrado: o do arquivo, sem extensão
    GameType game = GameType::FR;
    time_t mtime = 0;      // última gravação (para ordenar com os jogos usados por último)
    bool hidden = false;
    std::string cover;     // a capa que o Tico mostra (tico/assets/covers/gba/), "" sem capa
};

// Os saves de GBA do usuário do Tico que é `uid`. Quando nenhuma pasta de usuário do Tico corresponde a algum
// perfil do console (`allUids`), não dá para separar por jogador: vêm os de todas as pastas.
// `withHidden` inclui os escondidos (marcados em `hidden`).
std::vector<EmuSave> scan(const AccountUid& uid, const std::vector<AccountUid>& allUids, bool withHidden);

// Esconde ou mostra de novo um save pelo nome do arquivo. Falso se o SD não aceitou.
bool setHidden(const std::string& file, bool hidden);

// Copia o save para `dstDir` (criando as pastas): o backup antes de abrir. Falso se falhar.
bool backup(const std::string& path, const std::string& dstDir);

} // namespace EmuSaves

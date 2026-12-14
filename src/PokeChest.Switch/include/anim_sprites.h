#pragma once
// PokeChest: sprites animados do Showdown (repositório de sprites da PokeAPI), baixados na primeira vez que
// aparecem e guardados no SD (<pasta do app>/sprites_anim/). O download roda numa thread; a tela pergunta o
// estado a cada quadro e mostra o sprite parado enquanto isso.
#include <string>

namespace AnimSprites {

enum class Status { Ready, Pending, Missing };

// Pasta do cache. Chamar uma vez, com a pasta do app.
void init(const std::string& basePath);

// O GIF de `apiId` (número da PokeAPI; forma = 10001+) já está no SD? Se não, pede o download e diz Pending.
// Missing quando o repositório não tem esse sprite (fica marcado no SD) ou a rede falhou nesta sessão.
Status request(int apiId, bool shiny, std::string& path);

// Espera a thread terminar. Antes de desligar a rede.
void shutdown();

} // namespace AnimSprites

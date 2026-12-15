#pragma once
// PokeChest: artes da Nintendo fora do .nro publicado. A release não leva sprites, bolas, fitas, ícones de tipo nem
// descrições: no primeiro uso o app baixa as artes para <pasta do app>/assets/, como o app de PC. Um build local que
// tenha as artes no romfs (scripts/artes.ps1) usa as do romfs e nunca pergunta.
#include <functional>
#include <string>

namespace Assets {

void init(const std::string& basePath);

// Se as artes estão no romfs ou já foram baixadas por inteiro.
bool ready();

// Caminho de uma arte ("sprites/006.png"): no romfs ou na pasta baixada.
std::string path(const std::string& relative);

// Baixa e extrai tudo. Bloqueia; `progress` recebe a etapa (0 baixar, 1 extrair) e 0..1. Falso com `error`.
bool download(const std::function<void(int step, float fraction)>& progress, std::string& error);

// Descrição de uma espécie ('s', no jogo de `family`) ou habilidade ('a'), da PokeAPI, em `lang` (inglês quando não
// há). Baixada em segundo plano na primeira vez e guardada no SD. Vazio: `pending` diz se ainda está vindo.
std::string text(char kind, int id, const std::string& lang, const std::string& family, bool& pending);

// Espera o download em segundo plano. Antes de desligar a rede.
void shutdown();

} // namespace Assets

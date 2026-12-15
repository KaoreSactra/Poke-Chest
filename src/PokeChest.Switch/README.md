# PokeChest para Switch

Homebrew do PokeChest que roda no próprio console. O que sai daqui aparece no app de PC como "enviados do Switch".

## Origem e licença
- Baseado no [pkHouse](https://github.com/Insektaure/pkHouse), de Insektaure, a partir do commit `4454f14`
  (versão 2.3.5). Obrigado!
- Esta pasta é **GPL-2.0** (veja `LICENSE`), como o pkHouse. O app de PC (o resto do repositório) é GPLv3 e é um
  programa separado: os dois só conversam pela rede.
- Código de terceiros incluído: quirc (ISC), qrcodegen de Project Nayuki (MIT), nlohmann/json (MIT).
- As artes e os textos dos jogos (sprites, bolas, fitas, tipos, nomes) **não** estão no repositório. O `.nro` publicado
  também não leva os sprites nem as descrições: o app baixa os sprites no primeiro uso para
  `/switch/PokeChest/assets/` (do repositório do pkHouse, cerca de 10 MB) e as descrições da PokeAPI, uma a uma.

## Compilar
Precisa do devkitPro com os pacotes:

```
pacman -S switch-dev switch-sdl2 switch-sdl2_image switch-sdl2_ttf switch-curl switch-mbedtls
```

Antes do primeiro build, traga as artes para o `romfs` (por padrão, de `Example-Source/pkHouse/romfs`) e gere o
pacote de dados da Pokédex (`romfs/dex`, pelo `tools/PokeChest.DexPack`, com o núcleo do app de PC; usa o
`pokeapi.json` que o app de PC baixa no 1º uso):

```powershell
powershell -ExecutionPolicy Bypass -File src\PokeChest.Switch\scripts\artes.ps1
```

Depois, no terminal MSYS2 do devkitPro, dentro desta pasta:

```
make
```

Gera `PokeChest.nro`. No cartão SD ele vai em `/switch/PokeChest/PokeChest.nro`: os dados (bancos, cards,
backups) ficam nessa mesma pasta, e as configurações em `/config/PokeChest/`. Nada é compartilhado com uma
instalação do pkHouse.

Para publicar, use `scripts/release.ps1` (depois do `artes.ps1`): compila sem os sprites e as descrições
(`source/assets.cpp` cuida do download). Um build normal leva as artes do `romfs` e não pergunta nada.

O ícone (`icon.jpg`) sai do ícone do app de PC: `python src/PokeChest.Switch/scripts/icone.py`.

## O que muda em relação ao pkHouse
- Nome, autor, versão (começa em 0.1.0), ícones (`icon.jpg` e o logo interno `romfs/icons/portal.png`),
  pastas no SD, textos do Sobre (com crédito ao pkHouse), tour e changelog.
- Sem autoatualização (`POKECHEST_NO_UPDATE`) e sem a GTS online (`POKECHEST_NO_GTS`), ligadas no `Makefile`.
  O código continua no lugar, para facilitar trazer correções de versões novas do pkHouse.
- Os formatos de arquivo (bancos, cards, backups) não mudaram.
- Sem Pokémon misterioso (cartões-presente) e sem importar cartão: telas, menus e código removidos
  (`wondercard.*`, `ui_wondercard.cpp`, `ui_card_import.cpp`). `TrainerInfo` foi para `trainer_info.h`; o que a
  GTS desligada ainda usa da lista de cartões ficou em `source/ui_card_row.cpp`.
- Visual do app de PC ("Baú vivo"): um tema só (`source/theme.cpp`), fontes Outfit e Unbounded em `romfs/fonts`
  (OFL, geradas por `scripts/fontes.py` a partir de `web/node_modules/@fontsource`; em ja/ko/zh/ru e nos
  caracteres que elas não têm, vale a fonte do console), fundo com brilho na cor do tipo do Pokémon sob o cursor,
  painéis e células como as boxes do PC, abertura `romfs/splash.png` (gerada por `scripts/icone.py`).
- Pokédex (menu + → Pokédex), como a do PC: contadores, filtros, busca, grade tingida pelo tipo e painel com as
  abas Sobre, Atributos, Golpes e Jornada (`source/ui_pokedex.cpp`). Dados do pacote `romfs/dex`
  (`source/dex_pack.cpp`); vistos e capturados lidos da Pokédex do save (`Pokedex::readState`, todos os jogos
  menos Legends: Arceus); em posse = boxes do save + todos os bancos da família.
- Pokédex geral (L na escolha de jogo; menu + no modo de dois bancos): pacote `romfs/dex/national.json` (todas as
  espécies, com os dados do jogo de Switch mais novo que a tem); vistos e capturados somados de todos os saves do
  perfil (montados só para leitura); em posse = boxes de todos os saves + todos os bancos de todas as famílias.
- Sprites animados do Showdown (repositório de sprites da PokeAPI, o mesmo dos sprites do PC) no painel da
  Pokédex e no resumo do Pokémon (com shiny): baixados na primeira vez que aparecem e guardados em
  `/switch/PokeChest/sprites_anim/` (`source/anim_sprites.cpp`, thread do libnx + curl); GIF lido por
  `source/gif_anim.cpp` (o SDL_image 2.0.4 só lê o 1º quadro); desenho em `source/ui_anim.cpp`. Sem internet ou
  sem o sprite, fica o parado. O número de cada forma na PokeAPI vem do pacote (`apiids.json`).
- Saves de GBA do emulador Tico (`source/emu_saves.cpp`): `sdmc:/tico/saves/users/<conta>/gba/*.sav|*.srm`, cada
  perfil vê só a pasta da própria conta (se nenhuma pasta bate com um perfil do console, aparecem todas). O jogo
  vem do conteúdo do save (código de jogo da geração 3); Ruby, Sapphire e Emerald entraram como tipos de jogo
  (`GameType::Ru/Sa/Em`) tratados como FireRed/LeafGreen (mesmo formato e mesma pasta de bancos). Abrem como um
  jogo (backup do arquivo antes, gravação direto no arquivo) e contam na Pokédex geral. ZL esconde um save
  (lista em `sdmc:/config/PokeChest/ocultos.txt`, com * e ?), ZR mostra os escondidos. A capa vem de
  `sdmc:/tico/assets/covers/gba/`, pelo nome do save.
- Conectar ao PC (menu +, `source/ui_pclink.cpp`): com a tela aberta, o app de PC mostra o save aberto e todos os
  bancos como lugares nas Boxes dele e move nos dois sentidos. HTTP na porta 8121 com código de 6 dígitos, descoberta
  por UDP 8122. Cada mudança é conferida, gravada e relida antes da resposta; a origem só é apagada depois. No PC:
  `src/PokeChest.Core/Switch/SwitchLink.cs`.
- Jardins (menu + → Jardim), como os do PC (`source/ui_garden.cpp`): os 16 cenários em pixel art do PC
  (`web/public/gardens`, copiados para `romfs/gardens` pelo `scripts/artes.ps1`), no horário do console, ampliados
  2x; os Pokémon da box passeiam. Pokédex e Jardim ficam na seção "Explorar" do menu +. Placas e rodapé
  aparecem só depois de tocar na tela.

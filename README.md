<p align="center">
  <img src="src/PokeChest.Desktop/assets/app.png" width="96" alt="Ícone do PokeChest">
</p>

<h1 align="center">PokeChest</h1>

<p align="center">
  Um cofre de Pokémon no estilo do HOME, que roda no seu computador.<br>
  Pokédex, boxes, conversão entre os jogos (de Red/Blue a Z-A), saves direto do console e companhia na área de trabalho.<br>
  Tem também uma versão para Nintendo Switch, que se conecta ao PC.
</p>

![Pokédex com o painel de um Pokémon aberto](docs/prints/pokedex.png)

## O que faz

### Pokédex

- Pokédex nacional, com formas regionais e mega, e filtros por geração, tipo e situação (vistos, capturados, em posse) somando todos os saves.
- Painel com habitat animado, descrição, habilidades, atributos, relações de tipo, golpes, evolução e onde encontrar, por versão do jogo (todas as 38 versões).
- Descrições em inglês, espanhol, francês, alemão, italiano, japonês, coreano e chinês, com o texto oficial dos jogos.
- **Modo Pokémon:** não vistos aparecem como vulto; vistos e não capturados, sem cor.

### Boxes e cofre

![Boxes do save ao lado do cofre](docs/prints/boxes.png)

- Lê saves de todos os jogos principais, de Red/Blue/Yellow a Legends: Z-A (GB, GBA, DS, 3DS e Switch): de emulador (`.sav`, `.dsv`…), do Checkpoint/JKSM (`main`) ou dentro do `.zip` do JKSV.
- Move entre os saves e o cofre, um ou vários de uma vez, **convertendo entre os jogos** pelos caminhos oficiais, sempre para a frente (um Pokémon de Switch não volta para um jogo antigo).
- Mostra shiny, Gigantamax, Alpha e os dados de cada exemplar.

### Jardins

![Jardim de uma box do cofre à noite](docs/prints/jardins.png)

- Cada box tem o seu jardim, em pixel art: prado, praia, bosque ou neve.
- O céu segue o horário do computador, e os Pokémon passeiam por ali.

### Na área de trabalho

<img src="docs/prints/mini.png" width="280" align="right" alt="Mini Pokédex">

- **Mini Pokédex:** um aparelho com os seus vistos e capturados.
- **Pokémon de mesa:** um dos seus anda sobre a barra de tarefas; clicar abre a mini.
- **Bandeja:** fechar a janela mantém o app em segundo plano, e ele pode iniciar com o Windows.

### Console

- Baixa o backup mais novo de cada jogo por FTP, em segundo plano, com filtro por curinga ou expressão regular.
- Depois de mover, envia um arquivo novo ao console, com o nome que você escolher.
- Se o save mudou no console e no app, nada é sobrescrito sem você escolher.

> **Servidor FTP recomendado: [jksv-ftp](https://github.com/KaoreSactra/jksv-ftp).** Ele roda em segundo plano no Switch
> (Atmosphère), faz o backup dos saves sozinho no formato do JKSV e deixa pronto o `.zip` que o PokeChest baixa. Foi
> ajustado junto com o PokeChest para não cair no meio das transferências. Outros servidores FTP também funcionam.

### No Switch

- App homebrew com boxes, bancos, Pokédex (do jogo e geral, somando todos os saves), jardins e resumo com sprites animados.
- **Conectar ao PC:** o save aberto e todos os bancos do Switch aparecem nas Boxes do PC, e os Pokémon se movem nos dois
  sentidos. Precisa dos dois na mesma rede.
- Lê também saves de GBA do emulador Tico.
- Feito sobre o [pkHouse](https://github.com/Insektaure/pkHouse), de Insektaure. Detalhes em
  [`src/PokeChest.Switch`](src/PokeChest.Switch/README.md).

<br clear="right">

## Baixar (Windows)

1. Pegue o `.zip` na [página de versões](https://github.com/KaoreSactra/Poke-Chest/releases/latest).
2. Descompacte onde quiser e abra `PokeChest.exe`.
3. Na primeira vez, clique em **Baixar agora**: o app busca os sprites e textos (cerca de 30 MB).

O executável não é assinado, então o Windows pode pedir **Mais informações → Executar assim mesmo**.

## Baixar (Nintendo Switch)

Precisa de um console com Atmosphère.

1. Pegue o `.zip` do Switch na [página de versões](https://github.com/KaoreSactra/Poke-Chest/releases/latest) e copie o
   conteúdo para a raiz do cartão SD. O app fica em `/switch/PokeChest/PokeChest.nro`.
2. Abra o hbmenu segurando **R** ao iniciar um jogo, para o app ter acesso aos saves. Pelo álbum, só os bancos abrem.
3. Na primeira vez, escolha **Baixar agora** para buscar os sprites (cerca de 10 MB).

## Antes de usar

- **Mover grava no arquivo do save.** O original é copiado antes para `PokeChest/backups`. Comece testando com cópias.
- **Restaure no console antes de jogar.** O envio por FTP só coloca o arquivo lá; a restauração é pelo JKSV.
- Pokémon convertidos podem não passar numa checagem de legalidade. Não use em troca ou batalha online.
- A senha do FTP fica em texto puro em `consoles.json`.

## Rodar

Precisa do SDK do .NET 10 e do Node.

```bash
cd web
npm install
npm run sprites   # sprites e ícones (alguns milhares de arquivos)
npm run data      # textos e dados dos golpes
npm run build
cd ..
dotnet run --project src/PokeChest.Desktop
```

- **Windows:** usa o WebView2, que já vem no Windows 11.
- **Linux:** usa o WebKitGTK (no Ubuntu, `libwebkit2gtk-4.1-0` e `libnotify4`).
- Linux e macOS compilam, mas **não foram testados**. Bandeja, iniciar com o sistema e "só na área de trabalho" existem apenas no Windows.

## Gerar o executável

```bash
dotnet publish src/PokeChest.Desktop -c Release -r win-x64 --self-contained -o publish/win-x64
```

Troque `win-x64` por `linux-x64`, `osx-arm64` ou `osx-x64`. Se o app estiver na bandeja, use **Sair** antes de compilar.

Para distribuir, acrescente `-p:SemArtes=true`: o pacote sai sem os sprites e textos da Nintendo, e o app os baixa no primeiro uso.

## Onde ficam os dados

Na pasta `PokeChest` dos dados do usuário (no Windows, `%APPDATA%\PokeChest`):

| Arquivo | Conteúdo |
|---|---|
| `vault.json` | o cofre |
| `saves.json` | os caminhos dos saves registrados |
| `backups/` | cópias dos saves antes de cada gravação |
| `originals/` | Pokémon como eram antes de uma conversão |
| `consoles.json` | consoles e o que sincronizar |
| `console/` | saves baixados por FTP |
| `assets/` | sprites e textos baixados no primeiro uso |

## Pastas do código

- `src/PokeChest.Core`: saves, cofre, conversão e FTP.
- `src/PokeChest.Server`: API local, que só atende a própria máquina.
- `src/PokeChest.Desktop`: janelas, bandeja e integração com o Windows.
- `src/PokeChest.Switch`: o app do Switch (C++, libnx), sob a GPL-2.0.
- `tools/PokeChest.DexPack`: gera os dados da Pokédex do Switch com o núcleo do PC.
- `web`: interface em React.
- `pixel-art`: o script que desenha os cenários dos jardins.

## Créditos e licença

- [PKHeX](https://github.com/kwsch/PKHeX), que lê e grava os saves (GPLv3). Por isso, o PokeChest é distribuído sob a [GPLv3](LICENSE).
- [pkHouse](https://github.com/Insektaure/pkHouse), de Insektaure (GPL-2.0), base do app do Switch.
- O cliente FTP veio de um fork do [PKVault](https://github.com/Chnapy/PKVault) (GPLv3).
- Sprites e dados da [PokeAPI](https://github.com/PokeAPI); símbolo de Gigantamax do [PokeSprite](https://github.com/msikma/pokesprite). Eles são baixados por você e não ficam no repositório.
- Janelas com [Photino](https://www.tryphotino.io).

Projeto de fã, sem vínculo com a Nintendo, a Game Freak ou a The Pokémon Company. Pokémon e suas artes pertencem aos respectivos donos.

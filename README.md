# PokeChest

Cofre de Pokémon próprio, no estilo do HOME. Usa [PKHeX.Core](https://github.com/kwsch/PKHeX); por isso, se distribuído, é sob GPLv3.

Hoje: Pokédex nacional com detalhes por jogo, lista de saves de Switch (time e boxes) e filtros, e um cofre para mover Pokémon entre os saves.

**Mover grava no arquivo do save.** Antes de cada gravação, o original é copiado para `PokeChest/backups` na pasta de dados do usuário (no Windows, `%APPDATA%`). O cofre fica em `PokeChest/vault.json`.

## Rodar (Windows, Linux, macOS)

Precisa do SDK do .NET 10 e do Node.

```
cd web
npm install
npm run sprites
npm run data
npm run build
cd ..
dotnet run --project src/PokeChest.Desktop
```

- Linux: a janela usa o WebKitGTK (ex.: pacotes `libwebkit2gtk-4.1-0` e `libnotify4` no Ubuntu).
- Windows: usa o WebView2, que já vem no Windows 11.

## Gerar o executável

```
dotnet publish src/PokeChest.Desktop -c Release -r win-x64 --self-contained -o publish/win-x64
```

Troque `win-x64` por `linux-x64`, `osx-arm64` ou `osx-x64`.

## Pastas

- `src/PokeChest.Core`: leitura de saves com PKHeX.
- `src/PokeChest.Server`: API e arquivos da interface; só atende a própria máquina.
- `src/PokeChest.Desktop`: janela (Photino).
- `web`: interface em React.

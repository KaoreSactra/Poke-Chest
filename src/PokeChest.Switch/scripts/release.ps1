# Compila o .nro para publicar, sem as artes e descrições da Nintendo: o app as baixa no primeiro uso.
# Antes: scripts\artes.ps1 (nomes, dados da Pokédex e jardins). Saída: PokeChest.nro nesta pasta.
$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$origem = Join-Path $raiz 'romfs'
$destino = Join-Path $raiz 'romfs-release'
if (-not (Test-Path (Join-Path $origem 'dex\national.json'))) { throw 'Rode scripts\artes.ps1 antes.' }

if (Test-Path $destino) { Remove-Item $destino -Recurse -Force }
Copy-Item $origem $destino -Recurse
foreach ($pasta in 'balls', 'ribbons', 'sprites', 'sprites_shiny', 'types', 'dex\texts') {
    $alvo = Join-Path $destino $pasta
    if (Test-Path $alvo) { Remove-Item $alvo -Recurse -Force }
}

# O make não percebe que só o romfs mudou.
Remove-Item (Join-Path $raiz 'PokeChest.nro') -ErrorAction SilentlyContinue
$unix = '/' + $raiz.Substring(0, 1).ToLower() + $raiz.Substring(2).Replace('\', '/')
& C:\devkitPro\msys2\usr\bin\bash.exe -lc "cd '$unix' && make -j8 ROMFS=romfs-release"
if ($LASTEXITCODE -ne 0) { throw 'O make falhou.' }

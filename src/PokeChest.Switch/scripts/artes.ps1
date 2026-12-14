# Copia as artes e os textos dos jogos (fora do Git) para o romfs, antes do `make`.
# Origem padrão: a cópia do pkHouse em Example-Source (também fora do Git).
param(
    [string]$Origem = (Join-Path $PSScriptRoot '..\..\..\Example-Source\pkHouse\romfs')
)

$ErrorActionPreference = 'Stop'
$destino = Join-Path $PSScriptRoot '..\romfs'

if (-not (Test-Path $Origem)) {
    throw "Origem não encontrada: $Origem"
}

foreach ($pasta in 'balls', 'ribbons', 'sprites', 'sprites_shiny', 'types') {
    Copy-Item -Path (Join-Path $Origem $pasta) -Destination $destino -Recurse -Force
}

New-Item -ItemType Directory -Force -Path (Join-Path $destino 'data') | Out-Null
Copy-Item -Path (Join-Path $Origem 'data\*.txt') -Destination (Join-Path $destino 'data') -Force

# Cenários dos Jardins: os mesmos do app de PC (pixel-art/jardins/build.py grava em web/public/gardens).
$jardins = Join-Path $PSScriptRoot '..\..\..\web\public\gardens'
New-Item -ItemType Directory -Force -Path (Join-Path $destino 'gardens') | Out-Null
Copy-Item -Path (Join-Path $jardins '*.png') -Destination (Join-Path $destino 'gardens') -Force

Write-Host 'Artes e textos copiados para o romfs.'

# Pacote de dados da Pokédex (romfs/dex), gerado pelo núcleo do app de PC.
$raiz = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
Push-Location $raiz
try {
    dotnet run --project tools/PokeChest.DexPack -c Release
    if ($LASTEXITCODE -ne 0) { throw 'O gerador do pacote da Pokédex falhou.' }
} finally {
    Pop-Location
}

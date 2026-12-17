<#
.SYNOPSIS
  Junta as partes do modelo Parakeet TDT v3 (GGUF), confere o SHA-256 e instala na pasta de modelos de voz do Orca.

.DESCRIPTION
  Sem -Partes, baixa cada parte de raw.githubusercontent.com. Com -Partes, usa uma pasta local
  que ja tenha as partes (por exemplo, de um zip ou clone do repositorio).
  Cada parte e conferida pelo tamanho e pelo SHA-256 do manifesto antes da juncao; o arquivo final
  tambem. Nada e gravado na pasta do Orca se alguma conferencia falhar.

  Saidas: 0 instalado | 1 parte faltando ou corrompida | 2 arquivo final com hash errado | 3 pasta do Orca invalida
#>
param(
  [string]$Partes = "",
  [string]$DirModelos = "",
  [string]$Ref = "main"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$ModeloId   = "parakeet-tdt-0.6b-v3-int8"
$Arquivo    = "parakeet-tdt-0.6b-v3-Q8_0.gguf"
$Tamanho    = 739508576
$Sha256     = "5859f77944efcd8eafa23a6350731960b2b55b2203df51f319665c807d802cc7"
$BaseRaw    = "https://raw.githubusercontent.com/nicolascnunes/skills-publicas/$Ref/modelo-voz-orca/partes"

function Get-Sha([string]$Caminho) { (Get-FileHash -Algorithm SHA256 -LiteralPath $Caminho).Hash.ToLower() }

# 1. Pasta de modelos do Orca: parametro > voice.modelsDir nas configuracoes > padrao do Orca.
if (-not $DirModelos) {
  $cfg = Join-Path $env:APPDATA "orca\profiles\local-default\orca-data.json"
  if (Test-Path -LiteralPath $cfg) {
    try {
      $m = [regex]::Match((Get-Content -LiteralPath $cfg -Raw), '"modelsDir"\s*:\s*"((?:[^"\\]|\\.)*)"')
      if ($m.Success -and $m.Groups[1].Value) { $DirModelos = [regex]::Unescape($m.Groups[1].Value) }
    } catch { }
  }
}
if (-not $DirModelos) { $DirModelos = Join-Path $env:APPDATA "orca\speech-models" }
if ($DirModelos -match '[^\x00-\x7F]') {
  Write-Host "A pasta '$DirModelos' tem acento ou caractere fora do ASCII. O Orca troca por C:\ProgramData\Orca\speech-models\<hash>."
  Write-Host "Abra o Orca em Settings > Voice uma vez, ache a pasta que ele criou e rode de novo com -DirModelos '<essa pasta>'."
  exit 3
}

# 2. Manifesto: nome, tamanho e SHA-256 de cada parte.
$trabalho = Join-Path $env:TEMP "modelo-voz-orca"
New-Item -ItemType Directory -Force -Path $trabalho | Out-Null
if ($Partes) {
  $manifesto = Join-Path $Partes "manifesto.txt"
} else {
  $manifesto = Join-Path $trabalho "manifesto.txt"
  Invoke-WebRequest -UseBasicParsing -Uri "$BaseRaw/manifesto.txt" -OutFile $manifesto
}
$itens = Get-Content -LiteralPath $manifesto | Where-Object { $_ -and -not $_.StartsWith("#") } | ForEach-Object {
  $c = $_ -split "\s+"; [pscustomobject]@{ Nome = $c[0]; Tamanho = [int64]$c[1]; Sha = $c[2].ToLower() }
}

# 3. Cada parte: usa a local ou baixa (ate 3 tentativas), e confere tamanho e hash.
$caminhos = @()
foreach ($p in $itens) {
  $destino = if ($Partes) { Join-Path $Partes $p.Nome } else { Join-Path $trabalho $p.Nome }
  $ok = (Test-Path -LiteralPath $destino) -and ((Get-Item -LiteralPath $destino).Length -eq $p.Tamanho) -and ((Get-Sha $destino) -eq $p.Sha)
  for ($t = 1; -not $ok -and -not $Partes -and $t -le 3; $t++) {
    Write-Host "Baixando $($p.Nome) (tentativa $t)"
    try { Invoke-WebRequest -UseBasicParsing -Uri "$BaseRaw/$($p.Nome)" -OutFile $destino } catch { Write-Host "  falhou: $($_.Exception.Message)" }
    $ok = (Test-Path -LiteralPath $destino) -and ((Get-Item -LiteralPath $destino).Length -eq $p.Tamanho) -and ((Get-Sha $destino) -eq $p.Sha)
  }
  if (-not $ok) { Write-Host "Parte faltando ou corrompida: $($p.Nome)"; exit 1 }
  Write-Host "ok $($p.Nome)"
  $caminhos += $destino
}

# 4. Junta em ordem num arquivo temporario e confere o resultado.
$juntado = Join-Path $trabalho "$Arquivo.partial"
$saida = [System.IO.File]::Create($juntado)
try {
  foreach ($c in $caminhos) { $in = [System.IO.File]::OpenRead($c); try { $in.CopyTo($saida) } finally { $in.Dispose() } }
} finally { $saida.Dispose() }
if ((Get-Item -LiteralPath $juntado).Length -ne $Tamanho -or (Get-Sha $juntado) -ne $Sha256) {
  Remove-Item -LiteralPath $juntado -Force
  Write-Host "Arquivo final com tamanho ou SHA-256 diferente do esperado."
  exit 2
}

# 5. Instala onde o Orca procura: <pasta de modelos>\<id do modelo>\<arquivo>.
$dirModelo = Join-Path $DirModelos $ModeloId
New-Item -ItemType Directory -Force -Path $dirModelo | Out-Null
Move-Item -LiteralPath $juntado -Destination (Join-Path $dirModelo $Arquivo) -Force
if (-not $Partes) { Remove-Item -LiteralPath $trabalho -Recurse -Force }
Write-Host "Instalado: $(Join-Path $dirModelo $Arquivo)"
exit 0

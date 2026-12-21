@echo off
rem Instalador del editor automatico de ConteniOS para Windows. Doble clic y sigue lo que dice la ventana.
rem Lo de abajo de la marca es PowerShell: este mismo archivo se lo pasa a PowerShell (sin cambiar nada del sistema).
chcp 65001 >nul
title Instalar el editor automatico de ConteniOS
set "CONTENIOS_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:CONTENIOS_BAT, [Text.Encoding]::UTF8); $i = $t.IndexOf([char]35 + 'PS1-INICIO'); if ($i -lt 0) { Write-Host 'Archivo incompleto: vuelve a descargarlo.'; Read-Host; exit 1 }; Invoke-Expression $t.Substring($i)"
exit /b
#PS1-INICIO
# Instalador del editor automático de ConteniOS para Windows (fase C, 0.15.0). Lo lanza la parte de arriba de este .bat.
# Instala lo que haga falta (Python, ffmpeg, el transcriptor, Git y Claude Code), baja el programa del editor desde la web de
# ConteniOS (comprobando cada archivo), pide el código de la app y lo deja en marcha (tarea al iniciar sesión, sin ventana).
# Se puede repetir: lo que ya está, se salta; el programa se actualiza; el vínculo se conserva si ya lo tenía.
# No guarda secretos: el token del ordenador va al Administrador de credenciales, y lo pone el propio programa.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$WEB = if ($env:CONTENIOS_WEB) { $env:CONTENIOS_WEB } else { 'https://estudio.mohadietista.com' }
$BASE = if ($env:CONTENIOS_CARPETA) { $env:CONTENIOS_CARPETA } else { Join-Path $env:LOCALAPPDATA 'EstudioEditor' }
$PROGRAMA = Join-Path $BASE 'programa'
$PY = Join-Path $BASE 'python\Scripts\python.exe'
$UV = Join-Path $BASE 'uv\uv.exe'
$TOTAL = 8
$env:UV_PYTHON_INSTALL_DIR = Join-Path $BASE 'uv-python'
$env:UV_CACHE_DIR = Join-Path $BASE 'uv-cache'
$env:UV_NO_PROGRESS = '1'
$env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'   # lo que dice el programa, con sus tildes
$script:n = 0

function Paso($t) { $script:n++; Write-Host ''; Write-Host "  [$($script:n)/$TOTAL] $t" -ForegroundColor Cyan }
function Bien($t) { Write-Host "        Hecho: $t" -ForegroundColor Green }
function Dice($t) { Write-Host "        $t" }
function Fallo($t, $que) {
  Write-Host ''
  Write-Host '  ** No se ha podido terminar **' -ForegroundColor Red
  Write-Host "  $t"
  if ($que) { Write-Host "  Qué hacer: $que" }
  Write-Host ''
  Write-Host '  Si no lo consigues, haz una captura de esta ventana y mándasela a quien te pasó el editor.'
  throw 'parar'
}
function Bajar($url, $destino) {
  for ($i = 1; $i -le 3; $i++) {
    try { Invoke-WebRequest -Uri $url -OutFile $destino -UseBasicParsing -TimeoutSec 120; return $true } catch { Start-Sleep -Seconds 3 }
  }
  return $false
}
function Ed { $env:PYTHONPATH = $PROGRAMA; Push-Location $PROGRAMA; try { & $PY -m estudio_editor @args } finally { Pop-Location } }
function Hijo($ps) { & powershell -NoProfile -ExecutionPolicy Bypass -Command $ps *> $null }   # instaladores oficiales, en un PowerShell aparte (no cierran esta ventana)
function Recargar-Ruta { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + (Join-Path $env:USERPROFILE '.local\bin') }

function Instalar {
  Clear-Host
  Write-Host ''
  Write-Host '  Editor automático de ConteniOS · instalación' -ForegroundColor White
  Write-Host '  ============================================'
  Write-Host ''
  Write-Host '  Esta ventana instala tu editor automático en este ordenador. Tarda entre 5 y 20 minutos'
  Write-Host '  la primera vez (descarga unos cientos de MB). No cierres la ventana hasta que diga «Terminado».'
  Write-Host '  Puedes volver a abrir este archivo cuando quieras: lo que ya esté, se salta.'

  New-Item -ItemType Directory -Force -Path $BASE | Out-Null
  try { Invoke-WebRequest -Uri "$WEB/" -UseBasicParsing -TimeoutSec 20 | Out-Null } catch { Fallo "No llego a internet (ni a $WEB)." 'Comprueba la conexión y vuelve a abrir este archivo.' }

  # 1 · uv: el instalador de Python, en su propia carpeta
  Paso 'Herramienta para instalar Python'
  if (Test-Path $UV) { Bien 'ya estaba' } else {
    $env:UV_INSTALL_DIR = Join-Path $BASE 'uv'; $env:INSTALLER_NO_MODIFY_PATH = '1'
    Hijo 'irm https://astral.sh/uv/install.ps1 | iex'
    if (-not (Test-Path $UV)) { Fallo 'No se ha instalado la herramienta de Python.' 'Vuelve a abrir este archivo en un rato.' }
    Bien 'instalada'
  }

  # 2 · Python 3.12, solo para el editor
  Paso 'Python para el editor'
  $vale = (Test-Path $PY) -and ((& $PY -c 'import sys; print(sys.version_info >= (3, 10))' 2>$null) -eq 'True')
  if ($vale) { Bien 'ya estaba' } else {
    Remove-Item -Recurse -Force (Join-Path $BASE 'python') -ErrorAction SilentlyContinue
    & $UV venv --quiet --python 3.12 (Join-Path $BASE 'python') *> $null
    if (-not (Test-Path $PY)) { Fallo 'No he podido instalar Python.' 'Vuelve a abrir este archivo; si se repite, reinicia el ordenador.' }
    Bien ('Python ' + (& $PY -c 'import platform; print(platform.python_version())'))
  }

  # 3 · El transcriptor y el llavero de Windows
  Paso 'Transcriptor de voz (lo más largo: puede tardar varios minutos)'
  & $PY -c 'import faster_whisper, keyring' 2>$null
  if ($LASTEXITCODE -eq 0) { Bien 'ya estaba' } else {
    & $UV pip install --quiet --python $PY faster-whisper keyring *> (Join-Path $BASE 'pip.log')
    & $PY -c 'import faster_whisper, keyring' 2>$null
    if ($LASTEXITCODE -ne 0) { Fallo 'No he podido instalar el transcriptor.' 'Comprueba que hay sitio en el disco (unos 2 GB) y vuelve a abrir este archivo.' }
    Bien 'instalado'
  }

  # 4 · ffmpeg (para montar los vídeos)
  Paso 'ffmpeg (monta los vídeos)'
  $FF = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
  $FP = (Get-Command ffprobe -ErrorAction SilentlyContinue).Source
  if (-not $FF -or -not $FP) {
    & $UV pip install --quiet --python $PY static-ffmpeg *>> (Join-Path $BASE 'pip.log')
    $rutas = @(& $PY -c 'import static_ffmpeg.run as r; a, b = r.get_or_fetch_platform_executables_else_raise(); print(a); print(b)' 2>$null)
    if ($rutas.Count -ge 2) { $FF = $rutas[0]; $FP = $rutas[1] }
  }
  if (-not $FF -or -not (Test-Path $FF) -or -not $FP) { Fallo 'ffmpeg no arranca en este ordenador.' 'Vuelve a abrir este archivo.' }
  & $FF -version *> $null
  if ($LASTEXITCODE -ne 0) { Fallo 'ffmpeg no arranca en este ordenador.' 'Vuelve a abrir este archivo.' }
  Bien 'listo'

  # 5 · El programa del editor, desde la web de ConteniOS (cada archivo, comprobado)
  Paso 'Programa del editor'
  $nuevo = Join-Path $BASE 'programa.nuevo'
  Remove-Item -Recurse -Force $nuevo -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $nuevo | Out-Null
  $man = Join-Path $nuevo 'MANIFIESTO.txt'
  if (-not (Bajar "$WEB/editor/MANIFIESTO.txt" $man)) { Fallo 'No he podido descargar el programa del editor.' 'Vuelve a probar en un rato.' }
  foreach ($l in Get-Content -Path $man -Encoding UTF8) {
    if (-not $l -or $l.StartsWith('#')) { continue }
    $suma, $ruta = $l -split '\s+', 2
    if ($ruta -notmatch '^estudio_editor/[A-Za-z0-9_]+\.py$') { Fallo "La lista del programa no es válida ($ruta)." '' }
    $dest = Join-Path $nuevo ($ruta -replace '/', '\')
    New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
    if (-not (Bajar "$WEB/editor/$ruta" $dest)) { Fallo "No he podido descargar $ruta." 'Vuelve a probar en un rato.' }
    if ((Get-FileHash -Algorithm SHA256 -Path $dest).Hash.ToLower() -ne $suma.ToLower()) { Fallo "El archivo $ruta ha llegado mal." 'Vuelve a abrir este archivo en unos minutos (puede que la web se esté actualizando).' }
  }
  $viejo = Join-Path $BASE 'programa.viejo'
  Remove-Item -Recurse -Force $viejo -ErrorAction SilentlyContinue
  if (Test-Path $PROGRAMA) { Move-Item $PROGRAMA $viejo }
  Move-Item $nuevo $PROGRAMA
  Remove-Item -Recurse -Force $viejo -ErrorAction SilentlyContinue
  Bien (@(Ed estado)[0])

  # 6 · Git para Windows (Claude Code lo necesita en Windows)
  Paso 'Git para Windows (lo necesita Claude Code)'
  Recargar-Ruta
  if (Get-Command git -ErrorAction SilentlyContinue) { Bien 'ya estaba' }
  elseif (Get-Command winget -ErrorAction SilentlyContinue) {
    Dice 'Lo instalo con winget (acepta la licencia de Git, que es libre)…'
    & winget install --id Git.Git -e --source winget --silent --accept-package-agreements --accept-source-agreements *> $null
    Recargar-Ruta
    if (Get-Command git -ErrorAction SilentlyContinue) { Bien 'instalado' } else { Fallo 'No se ha instalado Git.' 'Instálalo desde https://git-scm.com/download/win (todo «Siguiente») y vuelve a abrir este archivo.' }
  } else { Fallo 'Falta Git para Windows.' 'Instálalo desde https://git-scm.com/download/win (todo «Siguiente») y vuelve a abrir este archivo.' }

  # 7 · Claude Code, con tu cuenta de Claude
  Paso 'Claude Code (con tu cuenta de Claude)'
  $CLAUDE = (Get-Command claude -ErrorAction SilentlyContinue).Source
  $local = Join-Path $env:USERPROFILE '.local\bin\claude.exe'
  if (-not $CLAUDE -and (Test-Path $local)) { $CLAUDE = $local }
  if (-not $CLAUDE) {
    Dice 'Lo instalo con el instalador oficial de Claude…'
    Hijo 'irm https://claude.ai/install.ps1 | iex'
    if (Test-Path $local) { $CLAUDE = $local } else { Recargar-Ruta; $CLAUDE = (Get-Command claude -ErrorAction SilentlyContinue).Source }
    if (-not $CLAUDE) { Fallo 'No se ha instalado Claude Code.' 'Vuelve a abrir este archivo.' }
  }
  $dentro = { ((& $CLAUDE auth status --json 2>$null) -join ' ') -match '"loggedIn":\s*true' }
  if ($env:CONTENIOS_SIN_VINCULAR) { Bien 'instalado (sin entrar: modo de prueba)' }
  elseif (& $dentro) { Bien 'ya tenías la sesión abierta' }
  else {
    Dice 'Ahora se abre el navegador para entrar en tu cuenta de Claude (la de tu suscripción).'
    Dice 'Entra, acepta, y vuelve a esta ventana.'
    Read-Host '        Pulsa Intro para abrirlo' | Out-Null
    & $CLAUDE auth login
    if (-not (& $dentro)) { Fallo 'No ha quedado abierta la sesión de Claude.' 'Vuelve a abrir este archivo y entra con tu cuenta cuando se abra el navegador.' }
    Bien 'sesión abierta'
  }

  # 8 · Vincular este ordenador con tu cuenta de ConteniOS y dejarlo en marcha
  Paso 'Vincular con ConteniOS y dejarlo en marcha'
  if ($env:CONTENIOS_SIN_VINCULAR) { Bien 'sin vincular (modo de prueba)'; Write-Host ''; Write-Host '  Terminado (prueba).'; return }
  Ed instalado *> $null
  if ($LASTEXITCODE -eq 0) {
    Dice 'Este ordenador ya estaba vinculado.'
    $r = Read-Host '        ¿Vincularlo con un código nuevo? Escribe s y pulsa Intro; si no, solo Intro'
    if ($r -notin @('s', 'S')) {
      Ed configurar --ffmpeg $FF --ffprobe $FP --python-transcribir $PY *> $null
      Ed arrancar *> $null
      if ($LASTEXITCODE -ne 0) { Fallo 'No he podido volver a arrancar el editor.' 'Reinicia el ordenador; arrancará solo.' }
      Bien 'actualizado y en marcha'
      Write-Host ''; Write-Host '  Terminado. Ya puedes cerrar esta ventana.' -ForegroundColor Green; return
    }
  }
  $DRIVE = $null
  while (-not $DRIVE) {
    $carpetas = @(Ed drives | Where-Object { $_ })
    if ($carpetas.Count -eq 1) { $DRIVE = $carpetas[0] }
    elseif ($carpetas.Count -gt 1) {
      Dice 'Tienes varias cuentas de Google Drive. ¿Cuál usa el editor?'
      for ($i = 0; $i -lt $carpetas.Count; $i++) { Write-Host "          $($i + 1)) $($carpetas[$i])" }
      $r = Read-Host '        Escribe el número y pulsa Intro'
      $k = 0; if ([int]::TryParse($r, [ref]$k) -and $k -ge 1 -and $k -le $carpetas.Count) { $DRIVE = $carpetas[$k - 1] }
    } else {
      Dice 'No encuentro Google Drive en este ordenador.'
      Dice 'Instala «Google Drive para ordenador» (https://www.google.com/drive/download/) y entra con tu cuenta.'
      $r = (Read-Host '        Cuando lo tengas, pulsa Intro (o escribe la ruta de tu carpeta «Mi unidad», p. ej. G:\Mi unidad)').Trim().Trim('"')
      if ($r -and (Test-Path -LiteralPath $r -PathType Container)) { $DRIVE = $r }
    }
  }
  Bien "Drive: $DRIVE"
  Write-Host ''
  Dice 'Ahora, en ConteniOS: Ajustes → «Mi editor automático» → «Instalar en este ordenador».'
  Dice 'Te enseña un código como ABCDE-FGHIJ (vale 10 minutos y una sola vez).'
  for ($intento = 1; $intento -le 3; $intento++) {
    $cod = ((Read-Host '        Escribe el código y pulsa Intro') -replace '\s', '').ToUpper()
    if ($cod -notmatch '^[A-Z0-9]{5}-?[A-Z0-9]{5}$') { Dice 'Eso no parece un código (son 10 letras o números, con un guion en medio).'; continue }
    $cod = $cod -replace '-', ''; $cod = $cod.Substring(0, 5) + '-' + $cod.Substring(5, 5)
    Ed instalar --codigo $cod --drive $DRIVE --python-transcribir $PY --ffmpeg $FF --ffprobe $FP --nombre $env:COMPUTERNAME
    if ($LASTEXITCODE -eq 0) {
      Write-Host ''
      Write-Host '  Terminado. Tu editor automático ya está en marcha y arrancará solo cada vez que enciendas el ordenador.' -ForegroundColor Green
      Write-Host '  Sube los brutos a la carpeta «Estudio\1 · Brutos» de tu Drive. Ya puedes cerrar esta ventana.'
      return
    }
    Dice 'Ese código no ha valido. Pide otro en la app («Instalar en este ordenador») y vuelve a escribirlo.'
  }
  Fallo 'No se ha podido vincular con ConteniOS.' 'Pide un código nuevo en la app y vuelve a abrir este archivo (lo demás ya está instalado).'
}

try { Instalar } catch { if ("$_" -ne 'parar') { Write-Host ''; Write-Host "  Error inesperado: $_" -ForegroundColor Red; Write-Host '  Haz una captura de esta ventana y mándasela a quien te pasó el editor.' } }
Write-Host ''
Read-Host '  Pulsa Intro para cerrar' | Out-Null

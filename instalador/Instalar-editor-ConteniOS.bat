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
# 0.18.0 (revisión de seguridad): versiones fijas de lo que se instala de fuera, y la clave PÚBLICA con la que se comprueba la
# firma de la lista del programa (la pone instalador/preparar.py desde instalador/firma.pub; la privada nunca sale del ordenador de Moha)
$UV_VERSION = '0.14.0'; $CLAUDE_VERSION = '2.1.339'; $PIP_TRANSCRIPTOR = @('faster-whisper==1.2.1', 'av==19.0.2', 'keyring==25.7.0', 'yt-dlp==2026.8.19'); $STATIC_FFMPEG = 'static-ffmpeg==3.0'
$FIRMA_PUB = '78dcf585b6e50d7a9a9c7e5707d5f6a765d1ea89ad07954075018f532954e17e'
# El comprobador de la firma (Ed25519 en Python puro: PowerShell no la comprueba solo). Lo copia instalador/preparar.py de
# instalador/verificar_firma.py; se ejecuta con el Python que instala el paso 2, antes de usar la lista.
$VERIFICADOR = @'
# Comprueba la firma Ed25519 (RFC 8032) de la lista del programa del editor (0.18.0). Python puro, sin nada que instalar: los
# instaladores lo llevan DENTRO (entre sus marcas VERIFICADOR) y lo ejecutan con el Python que acaban de poner, antes de usar
# ninguna línea de la lista. Uso: python verificar_firma.py <clave pública hex> <MANIFIESTO.txt> <MANIFIESTO.txt.firma>
# Sale con 0 si la firma vale; con 1 si no. instalador/preparar.py copia este archivo en los instaladores (no se edita allí).
import base64
import hashlib
import sys

P = 2 ** 255 - 19
Q = 2 ** 252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, P - 2, P) % P
RAIZ_M1 = pow(2, (P - 1) // 4, P)


def _suma(a, b):
    A, B = (a[1] - a[0]) * (b[1] - b[0]) % P, (a[1] + a[0]) * (b[1] + b[0]) % P
    C, E = 2 * a[3] * b[3] * D % P, 2 * a[2] * b[2] % P
    e, f, g, h = B - A, E - C, E + C, B + A
    return (e * f % P, g * h % P, f * g % P, e * h % P)


def _por(s, a):
    r = (0, 1, 1, 0)
    while s > 0:
        if s & 1:
            r = _suma(r, a)
        a, s = _suma(a, a), s >> 1
    return r


def _x(y, signo):
    if y >= P:
        return None
    x2 = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    if x2 == 0:
        return None if signo else 0
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P:
        x = x * RAIZ_M1 % P
    if (x * x - x2) % P:
        return None
    return P - x if (x & 1) != signo else x


def _punto(b):
    if len(b) != 32:
        return None
    y = int.from_bytes(b, "little")
    s, y = y >> 255, y & ((1 << 255) - 1)
    x = _x(y, s)
    return None if x is None else (x, y, 1, x * y % P)


_GY = 4 * pow(5, P - 2, P) % P
G = (_x(_GY, 0), _GY, 1, _x(_GY, 0) * _GY % P)


def _igual(a, b):
    return (a[0] * b[2] - b[0] * a[2]) % P == 0 and (a[1] * b[2] - b[1] * a[2]) % P == 0


def vale(publica, mensaje, firma):
    if len(publica) != 32 or len(firma) != 64:
        return False
    A, R = _punto(publica), _punto(firma[:32])
    s = int.from_bytes(firma[32:], "little")
    if A is None or R is None or s >= Q:
        return False
    h = int.from_bytes(hashlib.sha512(firma[:32] + publica + mensaje).digest(), "little") % Q
    return _igual(_por(s, G), _suma(R, _por(h, A)))


if __name__ == "__main__":
    try:
        pub = bytes.fromhex(sys.argv[1].strip())
        with open(sys.argv[2], "rb") as f:
            msg = f.read()
        with open(sys.argv[3], "rb") as f:
            firma = base64.b64decode(f.read().strip(), validate=True)
        ok = vale(pub, msg, firma)
    except Exception:   # noqa: BLE001  cualquier cosa rara es «no vale»
        ok = False
    print("firma: bien" if ok else "firma: NO VALE")
    sys.exit(0 if ok else 1)
'@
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
# 0.15.2: el editor en marcha tiene abierta su carpeta y no deja cambiarla. Se para la tarea y lo que quede de ella (solo lo que
# lanza nuestro Python con «estudio_editor»). Devuelve si la tarea existía, para volver a arrancarla.
$TAREA = 'ConteniOS - editor automatico'
function Parar-Editor {
  & schtasks.exe /Query /TN $TAREA *> $null
  $habia = ($LASTEXITCODE -eq 0)
  if ($habia) { & schtasks.exe /End /TN $TAREA *> $null }
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessId -ne $PID -and $_.Name -like 'python*' -and $_.CommandLine -match 'estudio_editor\s+bucle' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  return $habia
}
function Arrancar-Tarea($habia) { if ($habia) { & schtasks.exe /Run /TN $TAREA *> $null } }
function Mover($de, $a) {   # con reintentos: Windows tarda un momento en soltar los archivos
  for ($i = 1; $i -le 6; $i++) {
    try { Move-Item -LiteralPath $de -Destination $a -ErrorAction Stop; return $true } catch { Start-Sleep -Seconds 2 }
  }
  return $false
}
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
    Hijo "irm https://astral.sh/uv/$UV_VERSION/install.ps1 | iex"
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
  & $PY -c 'import faster_whisper, keyring, yt_dlp' 2>$null
  if ($LASTEXITCODE -eq 0) { Bien 'ya estaba' } else {
    & $UV pip install --quiet --python $PY @PIP_TRANSCRIPTOR *> (Join-Path $BASE 'pip.log')
    & $PY -c 'import faster_whisper, keyring' 2>$null
    if ($LASTEXITCODE -ne 0) { Fallo 'No he podido instalar el transcriptor.' 'Comprueba que hay sitio en el disco (unos 2 GB) y vuelve a abrir este archivo.' }
    Bien 'instalado'
  }

  # 4 · ffmpeg (para montar los vídeos)
  Paso 'ffmpeg (monta los vídeos)'
  $FF = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
  $FP = (Get-Command ffprobe -ErrorAction SilentlyContinue).Source
  if (-not $FF -or -not $FP) {
    & $UV pip install --quiet --python $PY $STATIC_FFMPEG *>> (Join-Path $BASE 'pip.log')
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
  $firma = Join-Path $nuevo 'MANIFIESTO.txt.firma'
  if (-not (Bajar "$WEB/editor/MANIFIESTO.txt.firma" $firma)) { Fallo 'No he podido descargar la firma del programa del editor.' 'Vuelve a probar en un rato.' }
  # La firma de la lista, antes de usar ninguna línea (0.18.0)
  $ver = Join-Path $BASE 'verificar_firma.py'
  [IO.File]::WriteAllText($ver, $VERIFICADOR, (New-Object Text.UTF8Encoding $false))
  & $PY $ver $FIRMA_PUB $man $firma *> $null
  $firmaBien = ($LASTEXITCODE -eq 0)
  Remove-Item -Force $ver -ErrorAction SilentlyContinue
  if (-not $firmaBien) { Fallo 'La lista del programa no lleva una firma válida de ConteniOS: no la instalo.' 'No sigas. Avisa a quien te pasó el editor (puede que alguien haya cambiado la web).' }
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
  $version = [regex]::Match([IO.File]::ReadAllText((Join-Path $nuevo 'estudio_editor\__init__.py')), 'VERSION = "([0-9.]+)"').Groups[1].Value
  if (-not $version) { Fallo 'El programa descargado no dice su versión: no lo instalo.' 'Avisa a quien te pasó el editor.' }
  Remove-Item -Recurse -Force $viejo -ErrorAction SilentlyContinue
  if (Test-Path $viejo) { Fallo 'No puedo borrar la copia de la versión anterior (programa.viejo).' 'Reinicia el ordenador y vuelve a abrir este archivo.' }
  $enMarcha = $false
  if (Test-Path $PROGRAMA) {
    Dice 'Paro el editor un momento para cambiarlo…'
    $enMarcha = Parar-Editor
    if (-not (Mover $PROGRAMA $viejo)) {
      Arrancar-Tarea $enMarcha
      Fallo 'Algo está usando la carpeta del editor y no he podido cambiarlo. Se queda la versión que tenías.' 'Cierra las ventanas que tengan abierta esa carpeta (o reinicia) y vuelve a abrir este archivo.'
    }
  }
  $puesto = (-not (Test-Path $PROGRAMA)) -and (Mover $nuevo $PROGRAMA)
  $dice = if ($puesto) { [string](@(Ed estado)[0]) } else { '' }
  if (-not $dice.StartsWith("Editor automático $version ")) {   # no es la nueva o no arranca: vuelve la de antes
    if ($puesto) { Remove-Item -Recurse -Force $PROGRAMA -ErrorAction SilentlyContinue }
    if ((Test-Path $viejo) -and -not (Test-Path $PROGRAMA)) { [void](Mover $viejo $PROGRAMA) }
    Arrancar-Tarea $enMarcha
    Fallo "No he podido poner la versión $version." 'Reinicia el ordenador y vuelve a abrir este archivo.'
  }
  Remove-Item -Recurse -Force $viejo -ErrorAction SilentlyContinue
  Arrancar-Tarea $enMarcha
  Bien $dice

  Dice 'Compruebo que transcribe y monta (la primera vez descarga el modelo, unos 500 MB)…'
  if (Test-Path (Join-Path $BASE 'config.json')) { Ed configurar --ffmpeg $FF --ffprobe $FP --python-transcribir $PY *> $null }
  $prueba = [string](@(Ed probar --ffmpeg $FF --ffprobe $FP 2>$null)[-1])
  if ($prueba -notlike 'La transcripción y el montaje funcionan*') { Fallo 'El editor está instalado, pero la prueba no ha salido en este ordenador.' "Manda este error a quien te pasó el editor: $prueba" }
  Bien 'transcribe y monta'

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
    Hijo "& ([scriptblock]::Create((irm https://claude.ai/install.ps1))) $CLAUDE_VERSION"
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
  Dice 'Ahora, en ConteniOS: Ajustes → «Mi editor automático» → «Conseguir código de instalación».'
  Dice 'Te enseña un código como ABCDE-FGHIJ (vale 10 minutos y una sola vez).'
  for ($intento = 1; $intento -le 3; $intento++) {
    $cod = ((Read-Host '        Escribe el código y pulsa Intro') -replace '\s', '').ToUpper()
    if ($cod -notmatch '^[A-Z0-9]{5}-?[A-Z0-9]{5}$') { Dice 'Eso no parece un código (son 10 letras o números, con un guion en medio).'; continue }
    $cod = $cod -replace '-', ''; $cod = $cod.Substring(0, 5) + '-' + $cod.Substring(5, 5)
    Ed instalar --codigo $cod --drive $DRIVE --python-transcribir $PY --ffmpeg $FF --ffprobe $FP --nombre $env:COMPUTERNAME
    if ($LASTEXITCODE -eq 0) {
      Write-Host ''
      Write-Host '  Terminado. Tu editor automático ya está en marcha y arrancará solo cada vez que enciendas el ordenador.' -ForegroundColor Green
      Write-Host '  Sube los brutos a la carpeta «1 · Brutos» de tu Drive. Ya puedes cerrar esta ventana.'
      return
    }
    Dice 'Ese código no ha valido. Pide otro en la app («Pedir otro») y vuelve a escribirlo.'
  }
  Fallo 'No se ha podido vincular con ConteniOS.' 'Pide un código nuevo en la app y vuelve a abrir este archivo (lo demás ya está instalado).'
}

try { Instalar } catch { if ("$_" -ne 'parar') { Write-Host ''; Write-Host "  Error inesperado: $_" -ForegroundColor Red; Write-Host '  Haz una captura de esta ventana y mándasela a quien te pasó el editor.' } }
Write-Host ''
Read-Host '  Pulsa Intro para cerrar' | Out-Null

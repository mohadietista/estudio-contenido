#!/bin/bash
# Instalador del editor automático de ConteniOS para Mac (fase C, 0.15.0).
# Doble clic: instala lo que haga falta (Python, ffmpeg, el transcriptor y Claude Code) en su propia carpeta, baja el
# programa del editor desde la web de ConteniOS (comprobando cada archivo), pide el código de la app y lo deja en marcha.
# Se puede repetir: lo que ya está, se salta; el programa se actualiza; el vínculo se conserva si ya lo tenía.
# No guarda secretos: el token del ordenador va al Llavero, y lo pone el propio programa.
# Pruebas: CONTENIOS_CARPETA=<carpeta vacía> CONTENIOS_SIN_VINCULAR=1 instala solo las herramientas en esa carpeta;
# pruebas/instalador_prueba.py usa además CONTENIOS_SALTAR_HERRAMIENTAS=1 (con CONTENIOS_PY, sin descargar nada de fuera)
# y CONTENIOS_ENTRADA (las respuestas, de un archivo en vez del teclado).
set -u
TTY="${CONTENIOS_ENTRADA:-/dev/tty}"

WEB="${CONTENIOS_WEB:-https://estudio.mohadietista.com}"
BASE="${CONTENIOS_CARPETA:-$HOME/Library/Application Support/EstudioEditor}"
PROGRAMA="$BASE/programa"
PY="${CONTENIOS_PY:-$BASE/python/bin/python}"
UV="$BASE/uv/uv"
TOTAL=7
# 0.18.0 (revisión de seguridad): versiones fijas de lo que se instala de fuera, y la clave PÚBLICA con la que se comprueba la
# firma de la lista del programa (la pone instalador/preparar.py desde instalador/firma.pub; la privada nunca sale del Mac de Moha)
UV_VERSION="0.14.0"; CLAUDE_VERSION="2.1.339"; MLX_WHISPER="mlx-whisper==0.4.3"; FASTER_WHISPER="faster-whisper==1.2.1"; STATIC_FFMPEG="static-ffmpeg==3.0"
FIRMA_PUB="78dcf585b6e50d7a9a9c7e5707d5f6a765d1ea89ad07954075018f532954e17e"
export UV_PYTHON_INSTALL_DIR="$BASE/uv-python" UV_CACHE_DIR="$BASE/uv-cache" UV_NO_PROGRESS=1

clear 2>/dev/null
printf '\n  Editor automático de ConteniOS · instalación\n  ============================================\n\n'
printf '  Esta ventana instala tu editor automático en este ordenador. Tarda entre 5 y 20 minutos\n'
printf '  la primera vez (descarga unos cientos de MB). No cierres la ventana hasta que diga «Terminado».\n'
printf '  Puedes volver a abrir este archivo cuando quieras: lo que ya esté, se salta.\n'

n=0
paso() { n=$((n + 1)); printf '\n  [%d/%d] %s\n' "$n" "$TOTAL" "$1"; }
bien() { printf '        Hecho: %s\n' "$1"; }
dice() { printf '        %s\n' "$1"; }
fallo() {
  printf '\n  ** No se ha podido terminar **\n  %s\n' "$1"
  [ -n "${2:-}" ] && printf '  Qué hacer: %s\n' "$2"
  printf '\n  Si no lo consigues, haz una captura de esta ventana y mándasela a quien te pasó el editor.\n\n'
  read -r -p "  Pulsa Intro para cerrar. " _ <"$TTY"
  exit 1
}
bajar() { rm -f "$2"; curl -fsSL --retry 3 --connect-timeout 20 "$1" -o "$2" && [ -f "$2" ]; }   # 0.18.0: con un 404, curl puede salir con 0 sin dejar el archivo

[ "$(uname -s)" = "Darwin" ] || fallo "Este instalador es para Mac." "En Windows, usa «Instalar-editor-ConteniOS.bat»."
mkdir -p "$BASE" || fallo "No puedo crear la carpeta «$BASE»."
command -v curl >/dev/null || fallo "Falta «curl», que viene con macOS." "Actualiza macOS y vuelve a probar."
curl -fsS --connect-timeout 15 -o /dev/null "$WEB/" || fallo "No llego a internet (ni a $WEB)." "Comprueba la conexión y vuelve a abrir este archivo."

SALTAR="${CONTENIOS_SALTAR_HERRAMIENTAS:-}"
if [ -n "$SALTAR" ]; then
  n=4; FF="$(command -v ffmpeg || echo ffmpeg)"; FP="$(command -v ffprobe || echo ffprobe)"
  printf '\n  [1-4/%d] Python, transcriptor y ffmpeg: saltados (prueba)\n' "$TOTAL"
else
# 1 · uv: el instalador de Python, en su propia carpeta (no toca nada del sistema)
paso "Herramienta para instalar Python"
if [ -x "$UV" ]; then bien "ya estaba"
else
  bajar "https://astral.sh/uv/$UV_VERSION/install.sh" "$BASE/uv-install.sh" || fallo "No he podido descargar el instalador de Python." "Vuelve a probar en un rato."
  env UV_INSTALL_DIR="$BASE/uv" INSTALLER_NO_MODIFY_PATH=1 sh "$BASE/uv-install.sh" >/dev/null 2>&1
  rm -f "$BASE/uv-install.sh"
  [ -x "$UV" ] || fallo "No se ha instalado la herramienta de Python." "Vuelve a abrir este archivo."
  bien "instalada"
fi

# 2 · Python 3.12, solo para el editor
paso "Python para el editor"
if [ -x "$PY" ] && "$PY" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then bien "ya estaba"
else
  rm -rf "$BASE/python"
  "$UV" venv --quiet --python 3.12 "$BASE/python" >/dev/null 2>&1 || fallo "No he podido instalar Python." "Vuelve a abrir este archivo; si se repite, reinicia el ordenador."
  bien "Python $("$PY" -c 'import platform; print(platform.python_version())')"
fi

# 3 · El transcriptor (para saber qué se dice en cada vídeo)
paso "Transcriptor de voz (lo más largo: puede tardar varios minutos)"
if [ "$(uname -m)" = "arm64" ]; then TR="$MLX_WHISPER"; MOD=mlx_whisper; else TR="$FASTER_WHISPER"; MOD=faster_whisper; fi
if "$PY" -c "import $MOD" 2>/dev/null; then bien "ya estaba"
else
  "$UV" pip install --quiet --python "$PY" "$TR" >"$BASE/pip.log" 2>&1 || fallo "No he podido instalar el transcriptor ($TR)." "Comprueba que hay sitio en el disco (unos 2 GB) y vuelve a abrir este archivo."
  "$PY" -c "import $MOD" 2>/dev/null || fallo "El transcriptor se ha instalado pero no arranca." "Vuelve a abrir este archivo."
  bien "instalado"
fi

# 4 · ffmpeg (para montar los vídeos)
paso "ffmpeg (monta los vídeos)"
FF="$(command -v ffmpeg || true)"; FP="$(command -v ffprobe || true)"
if [ -z "$FF" ] || [ -z "$FP" ]; then
  "$UV" pip install --quiet --python "$PY" "$STATIC_FFMPEG" >>"$BASE/pip.log" 2>&1 || fallo "No he podido instalar ffmpeg." "Vuelve a abrir este archivo."
  RUTAS="$("$PY" -c 'import static_ffmpeg.run as r; a, b = r.get_or_fetch_platform_executables_else_raise(); print(a); print(b)' 2>>"$BASE/pip.log")"
  FF="$(printf '%s\n' "$RUTAS" | sed -n 1p)"; FP="$(printf '%s\n' "$RUTAS" | sed -n 2p)"
fi
{ [ -n "$FF" ] && "$FF" -version >/dev/null 2>&1 && "$FP" -version >/dev/null 2>&1; } || fallo "ffmpeg no arranca en este ordenador." "Vuelve a abrir este archivo."
bien "listo"
fi

# 5 · El programa del editor, desde la web de ConteniOS (cada archivo, comprobado)
paso "Programa del editor"
NUEVO="$BASE/programa.nuevo"; rm -rf "$NUEVO"; mkdir -p "$NUEVO"
bajar "$WEB/editor/MANIFIESTO.txt" "$NUEVO/MANIFIESTO.txt" || fallo "No he podido descargar el programa del editor." "Vuelve a probar en un rato."
bajar "$WEB/editor/MANIFIESTO.txt.firma" "$NUEVO/MANIFIESTO.txt.firma" || fallo "No he podido descargar la firma del programa del editor." "Vuelve a probar en un rato."
# La firma de la lista, antes de usar ninguna línea (0.18.0). El comprobador va aquí dentro: lo copia instalador/preparar.py
"$PY" - "$FIRMA_PUB" "$NUEVO/MANIFIESTO.txt" "$NUEVO/MANIFIESTO.txt.firma" >/dev/null <<'VERIFICADOR' || fallo "La lista del programa no lleva una firma válida de ConteniOS: no la instalo." "No sigas. Avisa a quien te pasó el editor (puede que alguien haya cambiado la web)."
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
VERIFICADOR
while read -r suma ruta; do
  case "$suma" in ''|\#*) continue ;; esac
  case "$ruta" in estudio_editor/*.py) ;; *) fallo "La lista del programa no es válida ($ruta)." ;; esac
  mkdir -p "$NUEVO/$(dirname "$ruta")"
  bajar "$WEB/editor/$ruta" "$NUEVO/$ruta" || fallo "No he podido descargar $ruta." "Vuelve a probar en un rato."
  [ "$(shasum -a 256 "$NUEVO/$ruta" | cut -d' ' -f1)" = "$suma" ] || fallo "El archivo $ruta ha llegado mal." "Vuelve a abrir este archivo en unos minutos (puede que la web se esté actualizando)."
done <"$NUEVO/MANIFIESTO.txt"
rm -rf "$BASE/programa.viejo"; [ -d "$PROGRAMA" ] && mv "$PROGRAMA" "$BASE/programa.viejo"
mv "$NUEVO" "$PROGRAMA" || fallo "No he podido colocar el programa."
rm -rf "$BASE/programa.viejo"
ed() { (cd "$PROGRAMA" && PYTHONPATH="$PROGRAMA" "$PY" -m estudio_editor "$@"); }
bien "$(ed estado | head -1)"

# 6 · Claude Code, con tu cuenta de Claude
paso "Claude Code (con tu cuenta de Claude)"
CLAUDE="$(command -v claude || true)"; [ -n "$SALTAR" ] && CLAUDE="true"; [ -z "$CLAUDE" ] && [ -x "$HOME/.local/bin/claude" ] && CLAUDE="$HOME/.local/bin/claude"
if [ -z "$CLAUDE" ]; then
  dice "Lo instalo con el instalador oficial de Claude…"
  bajar "https://claude.ai/install.sh" "$BASE/claude-install.sh" || fallo "No he podido descargar Claude Code." "Vuelve a probar en un rato."
  bash "$BASE/claude-install.sh" "$CLAUDE_VERSION" >"$BASE/claude-install.log" 2>&1; rm -f "$BASE/claude-install.sh"
  [ -x "$HOME/.local/bin/claude" ] && CLAUDE="$HOME/.local/bin/claude"
  [ -n "$CLAUDE" ] || fallo "No se ha instalado Claude Code." "Vuelve a abrir este archivo."
fi
dentro() { "$CLAUDE" auth status --json 2>/dev/null | grep -q '"loggedIn": *true'; }
if [ -n "${CONTENIOS_SIN_VINCULAR:-}$SALTAR" ]; then bien "instalado (sin entrar: modo de prueba)"
elif dentro; then bien "ya tenías la sesión abierta"
else
  dice "Ahora se abre el navegador para entrar en tu cuenta de Claude (la de tu suscripción)."
  dice "Entra, acepta, y vuelve a esta ventana."
  read -r -p "        Pulsa Intro para abrirlo. " _ <"$TTY"
  "$CLAUDE" auth login <"$TTY"
  dentro || fallo "No ha quedado abierta la sesión de Claude." "Vuelve a abrir este archivo y entra con tu cuenta cuando se abra el navegador."
  bien "sesión abierta"
fi

# 7 · Vincular este ordenador con tu cuenta de ConteniOS y dejarlo en marcha
paso "Vincular con ConteniOS y dejarlo en marcha"
if [ -n "${CONTENIOS_SIN_VINCULAR:-}" ]; then
  bien "sin vincular (modo de prueba)"; printf '\n  Terminado (prueba).\n\n'; exit 0
fi
if ed instalado; then
  dice "Este ordenador ya estaba vinculado."
  read -r -p "        ¿Vincularlo con un código nuevo? Escribe s y pulsa Intro; si no, solo Intro: " r <"$TTY"
  if [ "$r" != "s" ] && [ "$r" != "S" ]; then
    ed configurar --ffmpeg "$FF" --ffprobe "$FP" --python-transcribir "$PY" >/dev/null
    ed arrancar >/dev/null || fallo "No he podido volver a arrancar el editor." "Reinicia el ordenador; arrancará solo."
    bien "actualizado y en marcha"
    printf '\n  Terminado. Ya puedes cerrar esta ventana.\n\n'; read -r -p "  Pulsa Intro para cerrar. " _ <"$TTY"; exit 0
  fi
fi
DRIVE=""
while [ -z "$DRIVE" ]; do
  CARPETAS=(); while IFS= read -r l; do [ -n "$l" ] && CARPETAS+=("$l"); done < <(ed drives)
  if [ "${#CARPETAS[@]}" -eq 1 ]; then DRIVE="${CARPETAS[0]}"
  elif [ "${#CARPETAS[@]}" -gt 1 ]; then
    dice "Tienes varias cuentas de Google Drive. ¿Cuál usa el editor?"
    i=1; for c in "${CARPETAS[@]}"; do printf '          %d) %s\n' "$i" "$c"; i=$((i + 1)); done
    read -r -p "        Escribe el número y pulsa Intro: " r <"$TTY"
    case "$r" in ''|*[!0-9]*) ;; *) [ "$r" -ge 1 ] && [ "$r" -le "${#CARPETAS[@]}" ] && DRIVE="${CARPETAS[$((r - 1))]}" ;; esac
  else
    dice "No encuentro Google Drive en este ordenador."
    dice "Instala «Google Drive para ordenador» (https://www.google.com/drive/download/) y entra con tu cuenta."
    read -r -p "        Cuando lo tengas, pulsa Intro (o arrastra aquí tu carpeta «Mi unidad» y pulsa Intro): " r <"$TTY"
    r="${r%"${r##*[![:space:]]}"}"; r="${r#"${r%%[![:space:]]*}"}"; r="${r#\'}"; r="${r%\'}"; r="${r//\\ / }"
    [ -n "$r" ] && [ -d "$r" ] && DRIVE="$r"
  fi
done
bien "Drive: $DRIVE"
printf '\n        Ahora, en ConteniOS: Ajustes → «Mi editor automático» → «Conseguir código de instalación».\n'
printf '        Te enseña un código como ABCDE-FGHIJ (vale 10 minutos y una sola vez).\n'
for intento in 1 2 3; do
  read -r -p "        Escribe el código y pulsa Intro: " COD <"$TTY"
  COD="$(printf '%s' "$COD" | tr -d '[:space:]' | tr '[:lower:]' '[:upper:]')"
  if ! printf '%s' "$COD" | grep -Eq '^[A-Z0-9]{5}-?[A-Z0-9]{5}$'; then dice "Eso no parece un código (son 10 letras o números, con un guion en medio)."; continue; fi
  COD="$(printf '%s' "$COD" | tr -d '-')"; COD="${COD:0:5}-${COD:5:5}"
  if ed instalar --codigo "$COD" --drive "$DRIVE" --python-transcribir "$PY" --ffmpeg "$FF" --ffprobe "$FP" --nombre "$(scutil --get ComputerName 2>/dev/null || hostname -s)"; then
    printf '\n  Terminado. Tu editor automático ya está en marcha y arrancará solo cada vez que enciendas el ordenador.\n'
    printf '  Si macOS pregunta si «Editor ConteniOS» puede acceder a Google Drive, pulsa «Permitir».\n'
    printf '  Sube los brutos a la carpeta «Estudio/1 · Brutos» de tu Drive. Ya puedes cerrar esta ventana.\n\n'
    read -r -p "  Pulsa Intro para cerrar. " _ <"$TTY"; exit 0
  fi
  dice "Ese código no ha valido. Pide otro en la app («Pedir otro») y vuelve a escribirlo."
done
fallo "No se ha podido vincular con ConteniOS." "Pide un código nuevo en la app y vuelve a abrir este archivo (lo demás ya está instalado)."

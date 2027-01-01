#!/usr/bin/env python3
"""Prueba de los instaladores del editor automático (fase C, 0.15.0), sin tocar nada del ordenador ni bajar nada de fuera:
  · lo que se descarga está al día (instalador/preparar.py --comprobar): la lista del programa, el zip de Mac y el .bat;
  · el zip conserva el permiso de ejecutarse y el .bat es CRLF, con la cabecera de cmd en ASCII y el PowerShell completo;
  · el instalador de Mac DE VERDAD (bash 3.2 de macOS) contra una copia local de la web: baja el programa comprobando cada
    archivo, encuentra Drive, pide el código y lo rechaza si no lo es; si un archivo llega mal, no pisa el programa que había;
    y se puede repetir. Python, el transcriptor, ffmpeg y Claude se saltan (CONTENIOS_SALTAR_HERRAMIENTAS), el llavero es
    de prueba y la carpeta del ordenador, una temporal;
  · sin secretos ni rutas privadas en lo que se descarga.
Uso: python3 pruebas/instalador_prueba.py"""
import functools
import http.server
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
RAIZ = Path(__file__).resolve().parent.parent
INST = RAIZ / "instalador"
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


print("Lo que se descarga")
r = subprocess.run([sys.executable, str(INST / "preparar.py"), "--comprobar"], capture_output=True, text=True)
ok(r.returncode == 0, "al día con el programa y los instaladores (si no: python3 instalador/preparar.py) · " + r.stdout.strip())
man = (RAIZ / "editor" / "MANIFIESTO.txt").read_text(encoding="utf-8")
py = sorted(p.name for p in (RAIZ / "editor" / "estudio_editor").glob("*.py"))
ok(sorted(l.split("estudio_editor/")[1] for l in man.splitlines() if l and not l.startswith("#")) == py, "la lista lleva todos los archivos del programa, también __init__ y __main__")
ok((RAIZ / ".nojekyll").exists(), "la web sirve también los archivos que empiezan por «_» (.nojekyll)")
with zipfile.ZipFile(INST / "ConteniOS-editor-Mac.zip") as z:
    i = z.infolist()
    ok(len(i) == 1 and i[0].filename == "Instalar editor ConteniOS.command" and (i[0].external_attr >> 16) & 0o111, "el zip de Mac: el .command, con permiso de ejecutarse")
    ok(z.read(i[0]) == (INST / "Instalar editor ConteniOS.command").read_bytes(), "… y es el mismo que el del repositorio")
b = (INST / "Instalar-editor-ConteniOS.bat").read_bytes()
cab, _, ps = b.partition(b"#PS1-INICIO")
ok(b"\r\n" in b and b.count(b"\n") == b.count(b"\r\n"), "el .bat, con saltos de Windows (CRLF)")
ok(cab.isascii() and b"exit /b" in cab and b"ExecutionPolicy Bypass" in cab and b"%~f0" in cab, "su cabecera de cmd, en ASCII, lanza PowerShell con el resto del archivo y no sigue")
pst = ps.decode("utf-8")
sin_txt = __import__("re").sub(r"'[^'\n]*'|\"[^\"\n]*\"", "", pst)   # sin lo que va entre comillas
ok(sin_txt.count("{") == sin_txt.count("}") and sin_txt.count("(") == sin_txt.count(")"), "el PowerShell, con llaves y paréntesis cerrados")
pasos = [l for l in pst.splitlines() if l.strip().startswith("Paso '")]
ok(len(pasos) == 8 and "$TOTAL = 8" in pst, "Windows: 8 pasos, y lo dice")
ps5 = (INST / "instalar-windows.ps1").read_text(encoding="utf-8").split("Paso 'Programa del editor'")[1].split("# 6 ·")[0]
ok(ps5.index("Parar-Editor") < ps5.index("Mover $PROGRAMA $viejo") < ps5.index("Mover $nuevo $PROGRAMA") < ps5.index('StartsWith("Editor automático $version ")') < ps5.index("Bien $dice") and "Move-Item" not in ps5,
   "Windows: para el editor, lo cambia, comprueba la versión y solo entonces dice «Hecho»")
ok(ps5.count("Arrancar-Tarea $enMarcha") == 3 and "Mover $viejo $PROGRAMA" in ps5, "Windows: si no puede, vuelve la versión anterior y la deja en marcha")
for t in ("Get-FileHash", "/editor/MANIFIESTO.txt", "/editor/MANIFIESTO.txt.firma", "'faster-whisper==1.2.1', 'av==19.0.2', 'keyring==25.7.0'", "static-ffmpeg==3.0", "claude.ai/install.ps1", "astral.sh/uv/$UV_VERSION/install.ps1",
          "auth login", "Ed instalado", "Ed arrancar", "Ed configurar", "Git.Git", "Read-Host '  Pulsa Intro para cerrar'"):
    ok(t in pst, f"Windows: {t}")
cmd = (INST / "Instalar editor ConteniOS.command").read_text(encoding="utf-8")
for t in ("shasum -a 256", "/editor/MANIFIESTO.txt", "/editor/MANIFIESTO.txt.firma", "mlx-whisper==0.4.3", "faster-whisper==1.2.1", "static-ffmpeg==3.0", "claude.ai/install.sh", "astral.sh/uv/$UV_VERSION/install.sh",
          "auth login", "ed instalado", "ed arrancar", "ed configurar"):
    ok(t in cmd, f"Mac: {t}")
todo = cmd + pst + man + (INST / "preparar.py").read_text(encoding="utf-8")
ok(not any(x in todo for x in ("sb_secret", "service_role", "eyJhbGci", "/Users/", "mohadietista@", "estudio-clave-secreta")), "sin secretos, claves ni rutas privadas")
ok(not __import__("re").search(r"\bMac\b", pst) and "osascript" not in cmd, "Windows no habla de Mac; Mac, sin osascript")

print("La firma de la lista (0.18.0)")
import base64  # noqa: E402
sys.path.insert(0, str(INST))
import firma as FIRMA  # noqa: E402
import verificar_firma as VF  # noqa: E402
pub = (INST / "firma.pub").read_text().split()[0]
ok(f'FIRMA_PUB="{pub}"' in cmd and f"$FIRMA_PUB = '{pub}'" in pst, "los dos instaladores llevan la clave pública de instalador/firma.pub")
ver = (INST / "verificar_firma.py").read_text(encoding="utf-8")
ok(ver in cmd and ver in pst.replace("\r\n", "\n"), "… y el comprobador de la firma, el mismo (instalador/verificar_firma.py)")
firma_ = base64.b64decode((RAIZ / "editor/MANIFIESTO.txt.firma").read_text().strip())
ok(VF.vale(bytes.fromhex(pub), man.encode(), firma_), "la lista del programa está firmada con esa clave")
_m = __import__("re").search(r"(?ms)^\$VERIFICADOR = @'\n(.*?)^'@$", pst.replace("\r\n", "\n"))
_v = Path(tempfile.mkdtemp(prefix="contenios-ver-")) / "v.py"
_v.write_text(_m.group(1) if _m else "")
_r = subprocess.run([sys.executable, str(_v), pub, str(RAIZ / "editor/MANIFIESTO.txt"), str(RAIZ / "editor/MANIFIESTO.txt.firma")], capture_output=True, text=True)
_r2 = subprocess.run([sys.executable, str(_v), pub, str(RAIZ / "editor/LEEME.md"), str(RAIZ / "editor/MANIFIESTO.txt.firma")], capture_output=True, text=True)
ok(_r.returncode == 0 and _r2.returncode == 1, "el comprobador que lleva el .bat de Windows, ejecutado: la lista buena vale y otro archivo no")
ok(not VF.vale(bytes.fromhex(pub), man.encode() + b"x", firma_) and not VF.vale(bytes.fromhex(pub), man.encode(), bytes(64)), "una lista cambiada o una firma falsa no valen")
try:
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey  # noqa: PLC0415
    k = Ed25519PrivateKey.generate()
    from cryptography.hazmat.primitives import serialization as _s  # noqa: PLC0415
    pk = k.public_key().public_bytes(_s.Encoding.Raw, _s.PublicFormat.Raw)
    ok(VF.vale(pk, b"hola", k.sign(b"hola")) and not VF.vale(pk, b"hola!", k.sign(b"hola")), "el comprobador en Python puro coincide con una biblioteca de Ed25519")
except ImportError:
    print("  (sin la biblioteca cryptography: no comparo el comprobador con ella)")
ok("conteniOS-firma.key" not in todo.replace("~/.config/mohadietista/conteniOS-firma.key", "") and not any(len(x) == 64 and x != pub for x in __import__("re").findall(r"\b[0-9a-f]{64}\b", cmd + pst)),
   "ni la clave privada ni otra clave en los instaladores")
ok('"$PY" - "$FIRMA_PUB"' in cmd and cmd.index("MANIFIESTO.txt.firma") < cmd.index("while read -r suma ruta") and pst.index("$firmaBien") < pst.index("foreach ($l in Get-Content"),
   "los dos comprueban la firma ANTES de usar ninguna línea de la lista")
ok("UV_VERSION=\"0.14.0\"" in cmd and "CLAUDE_VERSION=\"2.1.339\"" in cmd and "bash \"$BASE/claude-install.sh\" \"$CLAUDE_VERSION\"" in cmd
   and "$UV_VERSION = '0.14.0'" in pst and "$CLAUDE_VERSION = '2.1.339'" in pst and "install.ps1))) $CLAUDE_VERSION" in pst,
   "versiones fijas: uv, Claude Code y los paquetes de Python")

ok("«Conseguir código de instalación»" in cmd and "«Conseguir código de instalación»" in pst and "Instalar en este ordenador" not in cmd + pst, "los instaladores nombran el botón de la app tal cual («Conseguir código de instalación»)")
guia = (RAIZ / "docs/guia/instalar-editor.html").read_text(encoding="utf-8")
ok("Estudio/1 · Brutos" in guia and "«1 · Brutos» de tu Drive" in cmd and "«1 · Brutos» de tu Drive" in pst and "EDITOR DE VIDEOS" not in guia + cmd + pst and "Tu editor automático</b>" not in guia,
   "la guía y los instaladores, la misma carpeta (1 · Brutos) y el mismo sitio de Ajustes")
try:
    import fitz  # noqa: PLC0415
    d = fitz.open(RAIZ / "docs/Instalar-el-editor-automatico.pdf")
    ok(all(len(pg.get_text().strip()) > 200 for pg in d), f"el PDF de la guía, sin páginas en blanco ({d.page_count} páginas)")
except ImportError:
    print("  (sin PyMuPDF: no miro las páginas del PDF)")

print("Instalador de Mac, de verdad (sin herramientas de fuera)")
tmp = Path(tempfile.mkdtemp(prefix="contenios-instalador-"))
web = tmp / "web"
shutil.copytree(RAIZ / "editor", web / "editor", ignore=shutil.ignore_patterns("__pycache__"))
(web / "index.html").write_text("ok")


class Callado(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Callado, directory=str(web)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
casa = tmp / "casa"
(casa / "Library/CloudStorage/GoogleDrive-prueba@ejemplo.test/Mi unidad").mkdir(parents=True)
base = tmp / "base"


VERSION_EDITOR = (INST.parent / "editor/estudio_editor/__init__.py").read_text(encoding="utf-8").split("VERSION = \"")[1].split("\"")[0]


def instalar(respuestas):
    ent = tmp / "entrada.txt"
    ent.write_text(respuestas)
    env = {"PATH": os.environ["PATH"], "HOME": str(casa), "LANG": "es_ES.UTF-8", "CONTENIOS_WEB": f"http://127.0.0.1:{srv.server_port}",
           "CONTENIOS_CARPETA": str(base), "CONTENIOS_SALTAR_HERRAMIENTAS": "1", "CONTENIOS_PY": sys.executable, "CONTENIOS_ENTRADA": str(ent),
           "ESTUDIO_EDITOR_DIR": str(tmp / "app"), "ESTUDIO_EDITOR_LLAVERO_FALSO": "1", "PYTHONDONTWRITEBYTECODE": "1", "TERM": "dumb"}
    return subprocess.run(["/bin/bash", str(INST / "Instalar editor ConteniOS.command")], env=env, capture_output=True, text=True, timeout=120)


r = instalar("hola\n12345\nnada de nada\n\n")
s = r.stdout + r.stderr
ok("[5/7] Programa del editor" in s and "Hecho: Editor automático " + VERSION_EDITOR in s, "baja el programa de la web y lo comprueba (5/7)")
ok(sorted(p.name for p in (base / "programa/estudio_editor").glob("*.py")) == py and all(
    (base / "programa/estudio_editor" / f).read_bytes() == (RAIZ / "editor/estudio_editor" / f).read_bytes() for f in py), "… entero y tal cual")
ok("Drive: " + str(casa / "Library/CloudStorage/GoogleDrive-prueba@ejemplo.test/Mi unidad") in s, "encuentra la carpeta de Google Drive")
ok("Ajustes → «Mi editor automático» → «Conseguir código de instalación»" in s, "explica dónde sacar el código")
ok(s.count("Eso no parece un código") == 3 and "No se ha podido vincular con ConteniOS" in s and r.returncode == 1, "lo que no es un código, no lo manda; a la tercera, lo dice claro y para")
ok("Qué hacer: Pide un código nuevo" in s and cmd.count('read -r -p "  Pulsa Intro para cerrar. "') >= 3, "… con qué hacer, y la ventana no se cierra sola")
ok(not (casa / "Library/LaunchAgents").exists() and not (casa / "Applications").exists(), "sin vincular, no deja nada puesto en el arranque")

print("Repetir, y un archivo que llega mal")
r2 = instalar("\n\n\n")
ok("Hecho: Editor automático " + VERSION_EDITOR in r2.stdout and r2.returncode == 1, "se puede repetir: vuelve a bajar el programa y a pedir el código")
mal = web / "editor/estudio_editor/bucle.py"
mal.write_text(mal.read_text() + "\n# cambiado\n")
r3 = instalar("\n")
ok("El archivo estudio_editor/bucle.py ha llegado mal" in r3.stdout and r3.returncode == 1, "un archivo que no cuadra con su suma: para y lo dice")
ok((base / "programa/estudio_editor/bucle.py").read_bytes() == (RAIZ / "editor/estudio_editor/bucle.py").read_bytes(), "… y el programa que ya había se queda como estaba")
(web / "editor/MANIFIESTO.txt").write_text("0" * 64 + "  ../../malo.py\n")
r4 = instalar("\n")
ok("no lleva una firma válida" in r4.stdout and not (tmp / "malo.py").exists() and r4.returncode == 1, "una lista con rutas raras (y sin firmar), rechazada")
# Quien controlara la web: cambia un archivo y rehace la lista con sus sumas buenas, pero no puede firmarla
mal.write_text(mal.read_text() + "\n# otro cambio\n")
import hashlib  # noqa: E402
lineas = [l if not l.endswith("estudio_editor/bucle.py") else hashlib.sha256(mal.read_bytes()).hexdigest() + "  estudio_editor/bucle.py"
          for l in (RAIZ / "editor/MANIFIESTO.txt").read_text().splitlines()]
(web / "editor/MANIFIESTO.txt").write_text("\n".join(lineas) + "\n")
r5 = instalar("\n")
ok("no lleva una firma válida" in r5.stdout and r5.returncode == 1 and (base / "programa/estudio_editor/bucle.py").read_bytes() == (RAIZ / "editor/estudio_editor/bucle.py").read_bytes(),
   "una lista con las sumas cuadradas pero sin la firma buena: no instala nada y el programa que había se queda (0.18.0)")
(web / "editor/MANIFIESTO.txt.firma").unlink()
r6 = instalar("\n")
ok("No he podido descargar la firma" in r6.stdout and r6.returncode == 1, "sin firma, no sigue · " + r6.stdout[-300:].replace("\n", " "))
srv.shutdown()
shutil.rmtree(tmp, ignore_errors=True)

print(f"\n{n - fallos}/{n} comprobaciones bien")
sys.exit(1 if fallos else 0)

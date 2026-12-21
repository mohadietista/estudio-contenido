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
for t in ("Get-FileHash", "/editor/MANIFIESTO.txt", "faster-whisper keyring", "static-ffmpeg", "claude.ai/install.ps1", "astral.sh/uv/install.ps1",
          "auth login", "Ed instalado", "Ed arrancar", "Ed configurar", "Git.Git", "Read-Host '  Pulsa Intro para cerrar'"):
    ok(t in pst, f"Windows: {t}")
cmd = (INST / "Instalar editor ConteniOS.command").read_text(encoding="utf-8")
for t in ("shasum -a 256", "/editor/MANIFIESTO.txt", "mlx-whisper", "faster-whisper", "static-ffmpeg", "claude.ai/install.sh", "astral.sh/uv/install.sh",
          "auth login", "ed instalado", "ed arrancar", "ed configurar"):
    ok(t in cmd, f"Mac: {t}")
todo = cmd + pst + man + (INST / "preparar.py").read_text(encoding="utf-8")
ok(not any(x in todo for x in ("sb_secret", "service_role", "eyJhbGci", "/Users/", "mohadietista@", "estudio-clave-secreta")), "sin secretos, claves ni rutas privadas")
ok(not __import__("re").search(r"\bMac\b", pst) and "osascript" not in cmd, "Windows no habla de Mac; Mac, sin osascript")

ok("«Conseguir código de instalación»" in cmd and "«Conseguir código de instalación»" in pst and "Instalar en este ordenador" not in cmd + pst, "los instaladores nombran el botón de la app tal cual («Conseguir código de instalación»)")
guia = (RAIZ / "docs/guia/instalar-editor.html").read_text(encoding="utf-8")
ok("Estudio/1 · Brutos" in guia and "Estudio/1 · Brutos" in cmd and "EDITOR DE VIDEOS" not in guia + cmd + pst and "Tu editor automático</b>" not in guia,
   "la guía y los instaladores, la misma carpeta (Estudio/1 · Brutos) y el mismo sitio de Ajustes")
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


def instalar(respuestas):
    ent = tmp / "entrada.txt"
    ent.write_text(respuestas)
    env = {"PATH": os.environ["PATH"], "HOME": str(casa), "LANG": "es_ES.UTF-8", "CONTENIOS_WEB": f"http://127.0.0.1:{srv.server_port}",
           "CONTENIOS_CARPETA": str(base), "CONTENIOS_SALTAR_HERRAMIENTAS": "1", "CONTENIOS_PY": sys.executable, "CONTENIOS_ENTRADA": str(ent),
           "ESTUDIO_EDITOR_DIR": str(tmp / "app"), "ESTUDIO_EDITOR_LLAVERO_FALSO": "1", "PYTHONDONTWRITEBYTECODE": "1", "TERM": "dumb"}
    return subprocess.run(["/bin/bash", str(INST / "Instalar editor ConteniOS.command")], env=env, capture_output=True, text=True, timeout=120)


r = instalar("hola\n12345\nnada de nada\n\n")
s = r.stdout + r.stderr
ok("[5/7] Programa del editor" in s and "Hecho: Editor automático 0.15.0" in s, "baja el programa de la web y lo comprueba (5/7)")
ok(sorted(p.name for p in (base / "programa/estudio_editor").glob("*.py")) == py and all(
    (base / "programa/estudio_editor" / f).read_bytes() == (RAIZ / "editor/estudio_editor" / f).read_bytes() for f in py), "… entero y tal cual")
ok("Drive: " + str(casa / "Library/CloudStorage/GoogleDrive-prueba@ejemplo.test/Mi unidad") in s, "encuentra la carpeta de Google Drive")
ok("Ajustes → «Mi editor automático» → «Conseguir código de instalación»" in s, "explica dónde sacar el código")
ok(s.count("Eso no parece un código") == 3 and "No se ha podido vincular con ConteniOS" in s and r.returncode == 1, "lo que no es un código, no lo manda; a la tercera, lo dice claro y para")
ok("Qué hacer: Pide un código nuevo" in s and cmd.count('read -r -p "  Pulsa Intro para cerrar. "') >= 3, "… con qué hacer, y la ventana no se cierra sola")
ok(not (casa / "Library/LaunchAgents").exists() and not (casa / "Applications").exists(), "sin vincular, no deja nada puesto en el arranque")

print("Repetir, y un archivo que llega mal")
r2 = instalar("\n\n\n")
ok("Hecho: Editor automático 0.15.0" in r2.stdout and r2.returncode == 1, "se puede repetir: vuelve a bajar el programa y a pedir el código")
mal = web / "editor/estudio_editor/bucle.py"
mal.write_text(mal.read_text() + "\n# cambiado\n")
r3 = instalar("\n")
ok("El archivo estudio_editor/bucle.py ha llegado mal" in r3.stdout and r3.returncode == 1, "un archivo que no cuadra con su suma: para y lo dice")
ok((base / "programa/estudio_editor/bucle.py").read_bytes() == (RAIZ / "editor/estudio_editor/bucle.py").read_bytes(), "… y el programa que ya había se queda como estaba")
(web / "editor/MANIFIESTO.txt").write_text("0" * 64 + "  ../../malo.py\n")
r4 = instalar("\n")
ok("La lista del programa no es válida" in r4.stdout and not (tmp / "malo.py").exists(), "una lista con rutas raras, rechazada")
srv.shutdown()
shutil.rmtree(tmp, ignore_errors=True)

print(f"\n{n - fallos}/{n} comprobaciones bien")
sys.exit(1 if fallos else 0)

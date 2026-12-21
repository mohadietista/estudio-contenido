#!/usr/bin/env python3
"""Prepara lo que se descarga desde Ajustes → «Mi editor automático» (0.15.0). Se ejecuta tras cambiar el programa del
editor o un instalador, y la prueba pruebas/instalador_prueba.py comprueba que está al día:

  editor/MANIFIESTO.txt                    la lista del programa con la suma SHA-256 de cada archivo (los instaladores la
                                           bajan de la web y comprueban cada archivo antes de usarlo)
  instalador/ConteniOS-editor-Mac.zip      «Instalar editor ConteniOS.command» dentro de un zip, para que conserve el
                                           permiso de ejecutarse (un .command descargado suelto no se abre con doble clic)
  instalador/Instalar-editor-ConteniOS.bat la cabecera de cmd + instalar-windows.ps1, en un solo archivo con saltos CRLF

Uso: python3 instalador/preparar.py [--comprobar]   (con --comprobar no escribe nada: sale con 1 si algo no está al día)
"""
import hashlib
import io
import sys
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
RAIZ = Path(__file__).resolve().parent.parent
INST = RAIZ / "instalador"
COMMAND = "Instalar editor ConteniOS.command"
ZIP = INST / "ConteniOS-editor-Mac.zip"
BAT = INST / "Instalar-editor-ConteniOS.bat"

# Solo ASCII: cmd lee esta parte con la página de códigos del sistema. Lanza PowerShell con el resto de este mismo archivo.
CABECERA_BAT = r"""@echo off
rem Instalador del editor automatico de ConteniOS para Windows. Doble clic y sigue lo que dice la ventana.
rem Lo de abajo de la marca es PowerShell: este mismo archivo se lo pasa a PowerShell (sin cambiar nada del sistema).
chcp 65001 >nul
title Instalar el editor automatico de ConteniOS
set "CONTENIOS_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:CONTENIOS_BAT, [Text.Encoding]::UTF8); $i = $t.IndexOf([char]35 + 'PS1-INICIO'); if ($i -lt 0) { Write-Host 'Archivo incompleto: vuelve a descargarlo.'; Read-Host; exit 1 }; Invoke-Expression $t.Substring($i)"
exit /b
"""


def manifiesto():
    lineas = ["# Programa del editor automático de ConteniOS: suma SHA-256 y ruta (la generan instalador/preparar.py)"]
    for p in sorted((RAIZ / "editor" / "estudio_editor").glob("*.py")):
        lineas.append(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  estudio_editor/{p.name}")
    return ("\n".join(lineas) + "\n").encode()


def zip_mac():
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        info = zipfile.ZipInfo(COMMAND, date_time=(2026, 12, 21, 0, 0, 0))
        info.external_attr = (0o100755 << 16)   # archivo normal, ejecutable
        info.create_system = 3                  # Unix: así se respeta el permiso al descomprimir
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, (INST / COMMAND).read_bytes())
    return b.getvalue()


def bat():
    ps = (INST / "instalar-windows.ps1").read_text(encoding="utf-8")
    assert ps.startswith("#PS1-INICIO"), "instalar-windows.ps1 tiene que empezar por la marca #PS1-INICIO"
    assert CABECERA_BAT.isascii()
    texto = CABECERA_BAT + ps
    return texto.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")


SALIDAS = {RAIZ / "editor" / "MANIFIESTO.txt": manifiesto, ZIP: zip_mac, BAT: bat}


def main(argv):
    comprobar = "--comprobar" in argv
    viejos = []
    for ruta, hacer in SALIDAS.items():
        datos = hacer()
        if ruta.exists() and ruta.read_bytes() == datos:
            continue
        viejos.append(ruta.relative_to(RAIZ))
        if not comprobar:
            ruta.write_bytes(datos)
    if comprobar:
        print("al día" if not viejos else "sin preparar: " + ", ".join(map(str, viejos)))
        return 1 if viejos else 0
    print("preparado: " + (", ".join(map(str, viejos)) or "nada que cambiar"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

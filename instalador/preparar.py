#!/usr/bin/env python3
"""Prepara lo que se descarga desde Ajustes → «Mi editor automático» (0.15.0). Se ejecuta tras cambiar el programa del
editor o un instalador, y la prueba pruebas/instalador_prueba.py comprueba que está al día:

  editor/MANIFIESTO.txt                    la lista del programa con la suma SHA-256 de cada archivo (los instaladores la
                                           bajan de la web y comprueban cada archivo antes de usarlo)
  editor/MANIFIESTO.txt.firma              su firma Ed25519 (0.18.0), con la clave privada del Mac de Moha
                                           (~/.config/mohadietista/conteniOS-firma.key; instalador/firma.py). Los instaladores no
                                           usan la lista si la firma no vale con la clave pública que llevan dentro
  (y dentro de los instaladores)           la clave pública de instalador/firma.pub y el comprobador instalador/verificar_firma.py
  instalador/ConteniOS-editor-Mac.zip      «Instalar editor ConteniOS.command» dentro de un zip, para que conserve el
                                           permiso de ejecutarse (un .command descargado suelto no se abre con doble clic)
  instalador/Instalar-editor-ConteniOS.bat la cabecera de cmd + instalar-windows.ps1, en un solo archivo con saltos CRLF

Uso: python3 instalador/preparar.py [--comprobar]   (con --comprobar no escribe nada: sale con 1 si algo no está al día; la
firma no se rehace, se comprueba con la clave pública: así vale sin la clave privada)
"""
import base64
import hashlib
import io
import re
import sys
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
RAIZ = Path(__file__).resolve().parent.parent
INST = RAIZ / "instalador"
sys.path.insert(0, str(INST))
import firma as FIRMA  # noqa: E402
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


def _con_firma(texto, ps):
    """El instalador con la clave pública de firma.pub y el comprobador de verificar_firma.py dentro (0.18.0)."""
    pub = FIRMA.PUBLICA.read_text().split()[0]
    ver = (INST / "verificar_firma.py").read_text(encoding="utf-8").rstrip("\n") + "\n"
    if ps:
        texto = re.sub(r"^\$FIRMA_PUB = '[0-9a-f]*'$", f"$FIRMA_PUB = '{pub}'", texto, count=1, flags=re.M)
        return re.sub(r"(?ms)^\$VERIFICADOR = @'\n.*?^'@$", lambda m: "$VERIFICADOR = @'\n" + ver + "'@", texto, count=1)
    texto = re.sub(r'^FIRMA_PUB="[0-9a-f]*"$', f'FIRMA_PUB="{pub}"', texto, count=1, flags=re.M)
    return re.sub(r"(?ms)(<<'VERIFICADOR'[^\n]*\n).*?^VERIFICADOR$", lambda m: m.group(1) + ver + "VERIFICADOR", texto, count=1)


def command():
    return _con_firma((INST / COMMAND).read_text(encoding="utf-8"), False).encode("utf-8")


def ps1():
    return _con_firma((INST / "instalar-windows.ps1").read_text(encoding="utf-8"), True).encode("utf-8")


def firma():
    """La firma de la lista. Con la clave privada, se hace (Ed25519 es determinista: la misma lista, la misma firma); sin
    ella, vale la que hay si cuadra con la lista nueva y la clave pública."""
    man = manifiesto()
    hecha = RAIZ / "editor" / "MANIFIESTO.txt.firma"
    if FIRMA.CLAVE.exists():
        return (base64.b64encode(FIRMA.firmar(FIRMA.leer_semilla(), man)).decode() + "\n").encode()
    if hecha.exists() and FIRMA.vale(FIRMA.publica(), man, base64.b64decode(hecha.read_text().strip())):
        return hecha.read_bytes()
    return b"(sin firmar: falta la clave privada de firma en este ordenador)\n"


def zip_mac():
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        info = zipfile.ZipInfo(COMMAND, date_time=(2026, 12, 21, 0, 0, 0))
        info.external_attr = (0o100755 << 16)   # archivo normal, ejecutable
        info.create_system = 3                  # Unix: así se respeta el permiso al descomprimir
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, command())
    return b.getvalue()


def bat():
    ps = ps1().decode("utf-8")
    assert ps.startswith("#PS1-INICIO"), "instalar-windows.ps1 tiene que empezar por la marca #PS1-INICIO"
    assert CABECERA_BAT.isascii()
    texto = CABECERA_BAT + ps
    return texto.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")


SALIDAS = {INST / COMMAND: command, INST / "instalar-windows.ps1": ps1, RAIZ / "editor" / "MANIFIESTO.txt": manifiesto,
           RAIZ / "editor" / "MANIFIESTO.txt.firma": firma, ZIP: zip_mac, BAT: bat}


def main(argv):
    comprobar = "--comprobar" in argv
    viejos = []
    for ruta, hacer in SALIDAS.items():
        datos = hacer()
        if ruta.name.endswith(".firma") and datos.startswith(b"(sin firmar"):
            viejos.append(ruta.relative_to(RAIZ))
            if not comprobar:
                print("No se puede firmar la lista: falta la clave privada (~/.config/mohadietista/conteniOS-firma.key).")
                return 1
            continue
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

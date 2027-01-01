"""Las carpetas de Drive de la persona (la app «Google Drive para ordenador», en Mac y en Windows), creadas solas."""
import os
import shutil
import string
from pathlib import Path

from .sistema import ES_MAC, ES_WINDOWS

CARPETA = "Estudio"
BRUTOS, EDITADOS, USADOS = "1 · Brutos", "2 · Editados para revisar", "3 · Brutos ya usados"
NOMBRES_UNIDAD = ("Mi unidad", "My Drive")


def buscar():
    """Las carpetas de Drive que hay en este ordenador (puede haber varias cuentas, o ninguna)."""
    vistos = []
    if ES_MAC:
        base = Path.home() / "Library" / "CloudStorage"
        for cuenta in sorted(base.glob("GoogleDrive-*")) if base.is_dir() else []:
            for n in NOMBRES_UNIDAD:
                if (cuenta / n).is_dir():
                    vistos.append(cuenta / n)
    elif ES_WINDOWS:
        for letra in string.ascii_uppercase[3:]:   # D: a Z: (Drive suele montarse como G:)
            for n in NOMBRES_UNIDAD:
                p = Path(f"{letra}:\\") / n
                try:
                    if p.is_dir():
                        vistos.append(p)
                except OSError:
                    pass
        perfil = Path(os.environ.get("USERPROFILE") or Path.home()) / "Google Drive"
        for p in [perfil / n for n in NOMBRES_UNIDAD] + [perfil]:
            if p.is_dir() and p not in vistos:
                vistos.append(p)
                break
    return vistos


def preparar(raiz, carpeta=None):
    """Crea «Estudio/1 · Brutos», «2 · Editados para revisar» y «3 · Brutos ya usados» y devuelve sus rutas. Con `carpeta`
    (0.16.0: la clave «carpeta» de la configuración), esas tres van en esa carpeta de su Drive, compartida con los vídeos que
    edita hablando con Claude, y lo que hubiera en «Estudio» se pasa allí."""
    raiz = Path(raiz)
    if not raiz.is_dir():
        raise RuntimeError(f"No encuentro la carpeta de Drive «{raiz}».")
    nombre = str(carpeta or CARPETA)
    if nombre in (".", "..") or "/" in nombre or "\\" in nombre:
        raise RuntimeError(f"La carpeta de Drive «{nombre}» no vale: tiene que ser un nombre, sin barras.")
    rutas = {k: raiz / nombre / n for k, n in (("brutos", BRUTOS), ("editados", EDITADOS), ("usados", USADOS))}
    for p in rutas.values():
        p.mkdir(parents=True, exist_ok=True)
    if nombre != CARPETA and (raiz / CARPETA).is_dir():
        _traer(raiz / CARPETA, rutas)
    return rutas


def _traer(vieja, rutas):
    """Lo que quedara en «Estudio», a la carpeta única. Solo mueve, sin pisar nada; las carpetas vacías se quitan y, si algo no
    se puede mover (abierto, a medio subir), se queda y se prueba en la vuelta siguiente."""
    for k, n in (("brutos", BRUTOS), ("editados", EDITADOS), ("usados", USADOS)):
        d = vieja / n
        if not d.is_dir():
            continue
        try:
            for x in list(d.iterdir()):
                if x.name.lower() in ("desktop.ini", ".ds_store"):
                    continue
                shutil.move(str(x), str(libre(rutas[k], x.name)))
            d.rmdir()
        except OSError:
            continue
    try:
        vieja.rmdir()
    except OSError:
        pass


def libre(carpeta, nombre):
    """Un nombre que no pise nada en esa carpeta («x.mp4», «x (2).mp4»…)."""
    p = Path(carpeta) / nombre
    n = 2
    while p.exists():
        p = Path(carpeta) / f"{Path(nombre).stem} ({n}){Path(nombre).suffix}"
        n += 1
    return p

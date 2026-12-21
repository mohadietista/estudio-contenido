"""Órdenes del editor automático. Uso: python -m estudio_editor <orden>

  instalar --codigo ABCDE-FGHIJ [--drive RUTA] [--nombre «Mi portátil»] [--url URL] [--python-transcribir RUTA] [--sin-arranque]
           cambia el código de la app (Ajustes → «Mi editor automático») por el token de este ordenador, lo guarda en el
           llavero, crea las carpetas de Drive y deja el arranque puesto
  bucle    la vuelta cada 15 s (lo que lanza el arranque)
  vuelta   una sola vuelta (para probar)
  estado   qué tiene configurado este ordenador
  desinstalar  quita el arranque y el token (los vídeos se quedan); luego, quita el ordenador en la app
"""
import argparse
import sys

from . import VERSION, arranque, drive, llavero
from .bucle import Editor, configuracion
from .cliente import URL_FUNCION, Cliente, ErrorEstudio
from .sistema import carpeta_propia, carpeta_registros, escribir_json, nombre_ordenador, nombre_sistema


def instalar(a, salida=print):
    raices = [a.drive] if a.drive else [str(x) for x in drive.buscar()]
    if not raices:
        salida("No encuentro Google Drive en este ordenador. Instala «Google Drive para ordenador», entra con tu cuenta y vuelve a probar (o di la carpeta con --drive).")
        return 2
    if len(raices) > 1:
        salida("Hay varias carpetas de Drive; di cuál con --drive:\n" + "\n".join(f"  {r}" for r in raices))
        return 2
    url = a.url or URL_FUNCION
    try:
        datos = Cliente(url).canjear(a.codigo, a.nombre or nombre_ordenador(), nombre_sistema())
    except ErrorEstudio as e:
        salida(f"No se ha podido: {e}")
        return 1
    llavero.guardar(datos["token"])
    carpetas = drive.preparar(raices[0])
    cfg = {"url": url, "drive": raices[0], "ordenador": datos.get("ordenador"), "nombre": a.nombre or nombre_ordenador(), "version": VERSION}
    if a.python_transcribir:
        cfg["python_transcribir"] = a.python_transcribir
    escribir_json(carpeta_propia() / "config.json", cfg)
    Cliente(url, datos["token"]).latido(nombre_sistema())
    salida(f"Listo: este ordenador ya es tu editor automático. Sube los brutos a «{carpetas['brutos']}».")
    if not a.sin_arranque:
        ok, donde = arranque.poner()
        salida(("Arrancará solo al iniciar sesión (" + donde + ").") if ok else f"No he podido dejar el arranque puesto: {donde}")
    return 0


def main(argv=None, salida=print):
    p = argparse.ArgumentParser(prog="estudio_editor", description="Editor automático del Estudio de contenido")
    sub = p.add_subparsers(dest="orden")
    i = sub.add_parser("instalar")
    i.add_argument("--codigo", required=True)
    i.add_argument("--drive")
    i.add_argument("--nombre")
    i.add_argument("--url")
    i.add_argument("--python-transcribir", dest="python_transcribir")
    i.add_argument("--sin-arranque", action="store_true")
    sub.add_parser("bucle")
    v = sub.add_parser("vuelta")
    v.add_argument("--esperar", action="store_true")
    sub.add_parser("estado")
    sub.add_parser("desinstalar")
    a = p.parse_args(argv)
    if a.orden == "instalar":
        return instalar(a, salida)
    if a.orden in ("bucle", "vuelta"):
        cfg = configuracion()
        if not cfg.get("drive") or not llavero.leer():
            salida("Este ordenador aún no está instalado: python -m estudio_editor instalar --codigo <el código de la app>")
            return 2
        e = Editor(cfg)
        if a.orden == "bucle":
            e.bucle()
        salida(str(e.vuelta(esperar=a.esperar)))
        return 0
    if a.orden == "estado":
        cfg = configuracion()
        salida(f"Editor automático {VERSION} · {nombre_sistema()}\n  configuración: {carpeta_propia() / 'config.json'}\n  registros: {carpeta_registros()}\n"
               f"  Drive: {cfg.get('drive') or '(sin instalar)'}\n  token en el llavero: {'sí' if llavero.leer() else 'no'}")
        return 0
    if a.orden == "desinstalar":
        arranque.quitar()
        llavero.borrar()
        salida("Quitado el arranque y el token. Los vídeos se quedan. Quita también este ordenador en la app (Ajustes → «Mi editor automático»).")
        return 0
    p.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())

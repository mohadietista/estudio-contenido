"""Órdenes del editor automático. Uso: python -m estudio_editor <orden>

  instalar --codigo ABCDE-FGHIJ [--drive RUTA] [--nombre «Mi portátil»] [--url URL] [--python-transcribir RUTA] [--sin-arranque]
           cambia el código de la app (Ajustes → «Mi editor automático») por el token de este ordenador, lo guarda en el
           llavero, crea las carpetas de Drive y deja el arranque puesto
  bucle    la vuelta cada 15 s (lo que lanza el arranque)
  vuelta   una sola vuelta (para probar)
  estado   qué tiene configurado este ordenador
  estilos CARPETA  carga en tu espacio los estilos escritos en esa carpeta (.md), como borrador
  ficha "TÍTULO"  rehace la ficha de un vídeo grabado y sin editar
  probar      transcribe de verdad dos segundos: dice si funciona
  desinstalar  quita el arranque y el token (los vídeos se quedan); luego, quita el ordenador en la app

Para el instalador (0.15.0):
  drives      las carpetas de Google Drive de este ordenador, una por línea
  instalado   sale con 0 si este ordenador ya está vinculado (configuración y token), con 1 si no
  enlace RUTA  el enlace de Drive de un archivo, y si es el directo o una búsqueda
  montadores  las herramientas de montaje que tienes registradas en tu carpeta, y si valen
  configurar  [--mi-carpeta RUTA] [--ffmpeg RUTA] [--ffprobe RUTA] [--python-transcribir RUTA]  cambia eso sin volver a vincular
  arrancar    vuelve a dejar el arranque puesto y arranca el programa nuevo (tras actualizarlo)
"""
import argparse
import sys
from pathlib import Path

from . import VERSION, arranque, drive, ejemplos, enlaces, estilos, llavero, montaje, propias, transcribir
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
    carpeta = configuracion().get("carpeta")   # la carpeta única, si la tenía: volver a vincular no la pierde
    carpetas = drive.preparar(raices[0], carpeta)
    cfg = {"url": url, "drive": raices[0], "ordenador": datos.get("ordenador"), "nombre": a.nombre or nombre_ordenador(), "version": VERSION}
    if carpeta:
        cfg["carpeta"] = carpeta
    if configuracion().get("mi_carpeta"):
        cfg["mi_carpeta"] = configuracion()["mi_carpeta"]
    for k in ("python_transcribir", "ffmpeg", "ffprobe"):
        if getattr(a, k, None):
            cfg[k] = getattr(a, k)
    escribir_json(carpeta_propia() / "config.json", cfg)
    Cliente(url, datos["token"]).latido(nombre_sistema())
    salida(f"Listo: este ordenador ya es tu editor automático. Sube los brutos a «{carpetas['brutos']}».")
    if not a.sin_arranque:
        ok, donde = arranque.poner()
        salida(("Arrancará solo al iniciar sesión (" + donde + ").") if ok else f"No he podido dejar el arranque puesto: {donde}")
    return 0


def main(argv=None, salida=print):
    p = argparse.ArgumentParser(prog="estudio_editor", description="Editor automático de ConteniOS")
    sub = p.add_subparsers(dest="orden")
    i = sub.add_parser("instalar")
    i.add_argument("--codigo", required=True)
    i.add_argument("--drive")
    i.add_argument("--nombre")
    i.add_argument("--url")
    i.add_argument("--python-transcribir", dest="python_transcribir")
    i.add_argument("--sin-arranque", action="store_true")
    i.add_argument("--ffmpeg")
    i.add_argument("--ffprobe")
    c = sub.add_parser("configurar")
    c.add_argument("--ffmpeg")
    c.add_argument("--ffprobe")
    c.add_argument("--python-transcribir", dest="python_transcribir")
    c.add_argument("--mi-carpeta", dest="mi_carpeta")
    sub.add_parser("montadores")
    en = sub.add_parser("enlace")
    en.add_argument("ruta")
    es = sub.add_parser("estilos")
    es.add_argument("carpeta")
    es.add_argument("--formato", choices=("vertical", "largo"), default="vertical")
    sub.add_parser("drives")
    pr = sub.add_parser("probar")
    pr.add_argument("--ffmpeg")
    pr.add_argument("--ffprobe")
    fi = sub.add_parser("ficha")
    fi.add_argument("titulo")
    sub.add_parser("instalado")
    sub.add_parser("arrancar")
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
    if a.orden == "estilos":
        for f in sorted(Path(a.carpeta).glob("*.md")):
            try:
                e = estilos.leer(f, a.formato)
                clave = Cliente(configuracion().get("url") or URL_FUNCION, llavero.leer()).estilo_importar(e)
            except (ErrorEstudio, RuntimeError) as x:
                salida(f"No se ha podido cargar «{f.stem}»: {x}")
                return 1
            ej = f.with_suffix(".mp4")
            if ej.exists():
                try:
                    c_ = configuracion()
                    ejemplos.subir(Cliente(c_.get("url") or URL_FUNCION, llavero.leer()), ej, carpeta_propia() / "ejemplo", c_.get("ffmpeg") or "ffmpeg", c_.get("ffprobe") or "ffprobe", clave=clave or "nombre:" + e["nombre"], titulo="De tus vídeos", desde=0)
                except (ErrorEstudio, RuntimeError) as x:
                    salida(f"  El vídeo de ejemplo de «{e['nombre']}» no se ha podido subir: {x}")
            salida(f"«{e['nombre']}»: " + ("cargado como borrador; apruébalo en la app." if clave else "ya estaba, no lo he tocado."))
        return 0
    if a.orden == "probar":
        c_ = configuracion()
        try:
            transcribir.probar(carpeta_propia() / "prueba", c_, a.ffmpeg or c_.get("ffmpeg") or "ffmpeg")
        except RuntimeError as x:
            salida(f"NO FUNCIONA la transcripción: {x}")
            return 1
        salida("La transcripción funciona.")
        try:
            montaje.probar(carpeta_propia() / "prueba", a.ffmpeg or c_.get("ffmpeg") or "ffmpeg", a.ffprobe or c_.get("ffprobe") or "ffprobe", c_.get("python_transcribir"))
        except Exception as x:   # noqa: BLE001  (es la prueba: diga lo que diga, tiene que salir)
            salida("NO FUNCIONA el montaje: " + " ".join(str(x).split()))
            return 1
        salida("La transcripción y el montaje funcionan.")
        return 0
    if a.orden == "ficha":
        try:
            Editor(configuracion()).rehacer_ficha(a.titulo)
        except (ErrorEstudio, RuntimeError) as x:
            salida(str(x))
            return 1
        salida(f"Apuntada: el editor rehace la ficha de «{a.titulo}» en un par de minutos.")
        return 0
    if a.orden == "montadores":
        c_ = configuracion()
        if not propias.carpeta(c_):
            salida("No sé cuál es tu carpeta de edición: configurar --mi-carpeta RUTA")
            return 1
        bien, mal = propias.herramientas(c_)
        for x in bien:
            salida(f"Vale: «{x['nombre']}» ({x['archivo'].name}), {x['formato']}, " + ("para " + ", ".join(f"«{e}»" for e in x["estilos"]) if x["estilos"] else "para todos los estilos"))
        for f, no in mal:
            salida(f"NO VALE: {f}: {no}")
        if not bien and not mal:
            salida("No hay ningún montador registrado: se usa el general.")
        return 1 if mal else 0
    if a.orden == "enlace":
        e, ya = enlaces.enlace(a.ruta)
        salida(e)
        salida("Es el enlace directo." if ya else "Es una búsqueda: Drive no dice aquí el identificador de ese archivo (¿ha terminado de subir?).")
        return 0 if ya else 1
    if a.orden == "drives":
        for r in drive.buscar():
            salida(str(r))
        return 0
    if a.orden == "instalado":
        return 0 if configuracion().get("drive") and llavero.leer() else 1
    if a.orden == "configurar":
        cfg = configuracion()
        if not cfg.get("drive"):
            salida("Este ordenador aún no está instalado.")
            return 2
        for k in ("python_transcribir", "ffmpeg", "ffprobe", "mi_carpeta"):
            if getattr(a, k, None):
                cfg[k] = getattr(a, k)
        cfg["version"] = VERSION
        escribir_json(carpeta_propia() / "config.json", cfg)
        salida("Configuración guardada.")
        return 0
    if a.orden == "arrancar":
        if not configuracion().get("drive"):
            salida("Este ordenador aún no está instalado.")
            return 2
        ok, donde = arranque.poner()
        salida(("Arrancado (" + donde + ").") if ok else f"No he podido dejar el arranque puesto: {donde}")
        return 0 if ok else 1
    if a.orden == "desinstalar":
        arranque.quitar()
        llavero.borrar()
        salida("Quitado el arranque y el token. Los vídeos se quedan. Quita también este ordenador en la app (Ajustes → «Mi editor automático»).")
        return 0
    p.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())

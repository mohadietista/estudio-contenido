"""Editar una pieza de la cola, de principio a fin, contando cada paso en ConteniOS (como el editor de siempre)."""
import filecmp
import json
import shutil
from pathlib import Path

from . import brutos as B
from . import claude as C
from . import ejemplos as EJ
from . import graficos as G
from . import metodo
from . import montaje as M
from . import propias as P
from . import transcribir as T
from .cliente import TokenNoVale
from .drive import CARPETA
from .sistema import Cancelada, si_cancelada


class Herramientas:
    """Lo de fuera del programa, para poder cambiarlo en las pruebas: transcribir, Claude, ffmpeg, ffprobe y Hyperframes (None si
    este ordenador no tiene Node: entonces, tarjetas sencillas)."""

    def __init__(self, transcribir=None, lanzar=None, ffmpeg="ffmpeg", ffprobe="ffprobe", graficos="auto"):
        self.transcribir = transcribir or T.transcribir
        self.lanzar = lanzar or C.lanzar
        self.ffmpeg, self.ffprobe = ffmpeg, ffprobe
        self.graficos = (G.renderizar if G.npx() else None) if graficos == "auto" else graficos


def dejar_en_drive(final, pieza, version, carpetas, carpeta):
    """El editado, a la «2 · Editados para revisar». En la carpeta única (0.16.0) va en su propia carpeta, con la cuenta delante
    («Cuenta · Título»): así se sabe a cuál subirlo, y de ahí lo mueve su sistema de edición. Queda solo la última versión; una
    anterior se quita únicamente si hay otra copia idéntica en la carpeta de trabajo."""
    if carpetas["editados"].parent.name == CARPETA:
        destino = B.libre(carpetas["editados"], final.name)
        shutil.copy2(final, destino)
        return destino
    titulo = B.nombre_limpio(pieza.get("titulo") or "pieza")
    nombre = f"{B.nombre_limpio(pieza['canal'], 60)} · {titulo}" if pieza.get("canal") else titulo
    d = carpetas["editados"] / nombre
    d.mkdir(exist_ok=True)
    destino = B.libre(d, f"{nombre} {version}.mp4")
    shutil.copy2(final, destino)
    nuevos, otras = {destino}, P.otras_versiones(final)   # 0.23.3: la de Shorts, la de TikTok…, al lado
    for o in otras:
        x = B.libre(d, f"{destino.stem}{P.SEPARA}{o.stem.split(P.SEPARA)[-1]}{o.suffix}")
        shutil.copy2(o, x)
        nuevos.add(x)
    copias = list((carpeta / "salida").glob("*.mp4"))
    for v in d.glob("*.mp4"):
        if v not in nuevos and any(c != final and c not in otras and filecmp.cmp(c, v, shallow=False) for c in copias):
            v.unlink()
    return destino


def editar(cliente, pieza, cfg, carpetas, trabajo, h=None, registro=print, enlazar=None):
    """Devuelve hecho, dudas, espera o error. `trabajo` es la carpeta de trabajo de este programa: el bruto tiene que estar
    dentro (lo que diga la pieza de otra cosa, no se toca)."""
    h = h or Herramientas()
    pid = pieza["id"]
    carpeta = Path(pieza.get("bruto_ruta") or "")
    try:
        carpeta.resolve().relative_to(Path(trabajo).resolve())
    except ValueError:
        return "fuera"   # el bruto lo recogió otro ordenador: aquí no está
    if not B.hay_bruto(carpeta):
        return "sin_bruto"
    version = f"v{int(pieza.get('version_actual') or 0) + 1}"
    formato = "largo" if pieza.get("formato") == "largo" else "vertical"
    cliente.empezar(pid, version)
    paso = lambda t: (si_cancelada(), cliente.paso(pid, t), registro(f"«{pieza.get('titulo')}»: {t}"))   # noqa: E731
    try:
        if not B.video_de(carpeta):
            paso("Juntando los clips")
        bruto = B.preparar_bruto(carpeta, formato, lambda c, d, fo, td_: M.unir(c, d, fo, td_, h.ffmpeg, h.ffprobe))
        clips = json.loads((carpeta / "clips.json").read_text(encoding="utf-8")) if (carpeta / "clips.json").exists() else []
        paso("Escuchando el bruto")
        palabras = h.transcribir(bruto, carpeta, cfg, h.ffmpeg)
        dur = M.duracion(bruto, h.ffprobe)
        estilo = cliente.estilo(pid)
        def ensenar(video, tipo):
            """La vista previa nunca para la edición."""
            try:
                ligera = M.ligera(video, carpeta / "previa.mp4", formato, h.ffmpeg)
                p = cliente.previa(pid)
                cliente.subir(p["subida"], ligera)
                cliente.previa_lista(pid, p["ruta"], tipo, round(M.duracion(ligera, h.ffprobe), 1))
            except TokenNoVale:
                raise
            except Exception as e:   # noqa: BLE001
                registro(f"vista previa: {e!r}")
        def elegido(clave):
            registro(f"Estilo de «{pieza.get('titulo') or pid}»: «{estilo.get('nombre')}», elegido por el editor")
            try:
                cliente.estilo(pid, clave)
            except TokenNoVale:
                raise
            except Exception as e:   # noqa: BLE001  se edita igual con ese estilo
                registro(f"apuntar el estilo: {e}")
        final, revision = metodo.editar(pieza, estilo, bruto, palabras, dur, clips, carpeta, version, formato,
                                        carpeta / "salida" / f"{B.nombre_limpio(pieza.get('titulo') or 'pieza')} {version}.mp4", h, cfg, paso, ensenar, elegido, registro)
        paso("Subiendo la vista previa")
        ensenar(final, "final")
        si_cancelada()
        en_drive = dejar_en_drive(final, pieza, version, carpetas, carpeta)
        cliente.fin(pid, "hecho", f"El editado está en tu Drive, en «{en_drive.relative_to(carpetas['editados'].parent.parent).as_posix()}»." + (" Al lado está también: " + ", ".join(f"«{x.stem.split(P.SEPARA)[-1]}»" for x in P.otras_versiones(final)) + "." if P.otras_versiones(final) else "") + (f" {pieza['aviso_montador']}" if pieza.get("aviso_montador") else ""), None, f"Editor automático ({version}) · {revision}")
        if enlazar:   # 0.24.0: «Ver en Drive» y «Descargar» en la app
            enlazar(pid, editado=en_drive, otros=[(x.stem.split(P.SEPARA)[-1], x) for x in P.otras_versiones(en_drive)])
        try:
            EJ.subir(cliente, final, carpeta / "ejemplo", h.ffmpeg, h.ffprobe, pieza=pid, titulo=pieza.get("titulo") or "", plan=M.leer_plan(carpeta / "direccion" / "ultimo_plan.json"))
        except Exception as e:   # noqa: BLE001  el vídeo ya está entregado
            registro(f"vídeo de ejemplo del estilo: {e}")
        if pieza.get("correcciones"):
            try:
                reglas = metodo.aprender(pieza, estilo, carpeta, h)
                if reglas and cliente.aprender(pid, reglas):
                    registro(f"Aprendido para el estilo «{estilo.get('nombre')}»: " + " · ".join(x["texto"] for x in reglas))
            except Exception as e:   # noqa: BLE001  el vídeo ya está entregado
                registro(f"aprender: {e!r}")
        return "hecho"
    except Cancelada:   # la app ya la ha quitado: no hay nada que contarle
        registro(f"«{pieza.get('titulo')}»: cancelada desde la app")
        return "cancelada"
    except metodo.Parar as e:
        registro(f"«{pieza.get('titulo')}»: {e.resultado}: {e.texto[:200]}")
        cliente.fin(pid, e.resultado, e.texto)
        return e.resultado
    except Exception as e:   # noqa: BLE001  la pieza no se queda «editando» para siempre
        registro(f"«{pieza.get('titulo')}»: {e!r}")
        try:
            cliente.fin(pid, "error", f"La edición no terminó: {str(e)[:300]}")
        except Exception:   # noqa: BLE001
            pass
        return "error"

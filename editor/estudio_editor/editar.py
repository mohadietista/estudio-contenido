"""Editar una pieza de la cola, de principio a fin, contando cada paso en el Estudio (como el editor de siempre)."""
import shutil
import tempfile
from pathlib import Path

from . import brutos as B
from . import claude as C
from . import montaje as M
from . import transcribir as T


class Herramientas:
    """Lo de fuera del programa, para poder cambiarlo en las pruebas: transcribir, Claude, ffmpeg y ffprobe."""

    def __init__(self, transcribir=None, lanzar=None, ffmpeg="ffmpeg", ffprobe="ffprobe"):
        self.transcribir = transcribir or T.transcribir
        self.lanzar = lanzar or C.lanzar
        self.ffmpeg, self.ffprobe = ffmpeg, ffprobe


def editar(cliente, pieza, cfg, carpetas, trabajo, h=None, registro=print):
    """Devuelve hecho, dudas, espera o error. `trabajo` es la carpeta de trabajo de este programa: el bruto tiene que estar
    dentro (lo que diga la pieza de otra cosa, no se toca)."""
    h = h or Herramientas()
    pid = pieza["id"]
    carpeta = Path(pieza.get("bruto_ruta") or "")
    try:
        carpeta.resolve().relative_to(Path(trabajo).resolve())
    except ValueError:
        return "fuera"   # el bruto lo recogió otro ordenador: aquí no está
    bruto = B.video_de(carpeta)
    if not bruto:
        return "sin_bruto"
    version = f"v{int(pieza.get('version_actual') or 0) + 1}"
    formato = "largo" if pieza.get("formato") == "largo" else "vertical"
    cliente.empezar(pid, version)
    paso = lambda t: (cliente.paso(pid, t), registro(f"«{pieza.get('titulo')}»: {t}"))   # noqa: E731
    try:
        paso("Escuchando el bruto")
        palabras = h.transcribir(bruto, carpeta, cfg, h.ffmpeg)
        dur = M.duracion(bruto, h.ffprobe)
        estilo = cliente.estilo(pid)
        paso(f"Decidiendo el montaje{' con el estilo «' + estilo['nombre'] + '»' if estilo.get('clave') else ''}")
        td = Path(tempfile.mkdtemp(prefix="plan-", dir=str(carpeta)))
        (td / "transcripcion.txt").write_text(T.como_texto(palabras), encoding="utf-8")
        codigo, salida = h.lanzar(C.prompt_plan(pieza, estilo, dur, td, version), td)
        if (td / "dudas.txt").exists():
            dudas = (td / "dudas.txt").read_text(encoding="utf-8").strip()[:4000]
            cliente.fin(pid, "dudas", dudas)
            return "dudas"
        if C.LIMITE.search(salida or "") and not (td / "plan.json").exists():
            cliente.fin(pid, "espera", "En espera: Claude ha llegado al límite de uso de tu cuenta; sigue sola en cuanto se libere.")
            return "espera"
        plan = M.leer_plan(td / "plan.json")
        if plan is None:
            cliente.fin(pid, "error", f"Claude no ha dejado el plan del montaje ({codigo}). " + (salida or "").strip()[-200:])
            return "error"
        plan = M.validar(plan, dur)
        paso("Montando")
        nombre = B.nombre_limpio(plan.get("titulo") or pieza.get("titulo") or "pieza") + f" {version}.mp4"
        final = M.montar(bruto, plan, palabras, carpeta / "salida" / nombre, formato, td, h.ffmpeg)
        paso("Subiendo la vista previa")
        ligera = M.ligera(final, td / "previa.mp4", formato, h.ffmpeg)
        p = cliente.previa(pid)
        cliente.subir(p["subida"], ligera)
        cliente.previa_lista(pid, p["ruta"], "final", round(M.duracion(ligera, h.ffprobe), 1))
        en_drive = B.libre(carpetas["editados"], nombre)
        shutil.copy2(final, en_drive)
        cliente.fin(pid, "hecho", f"El editado está en tu Drive, en «Estudio/2 · Editados para revisar/{en_drive.name}».", None, f"Editor automático ({version})")
        return "hecho"
    except Exception as e:   # noqa: BLE001  la pieza no se queda «editando» para siempre
        registro(f"«{pieza.get('titulo')}»: {e!r}")
        try:
            cliente.fin(pid, "error", f"La edición no terminó: {str(e)[:300]}")
        except Exception:   # noqa: BLE001
            pass
        return "error"

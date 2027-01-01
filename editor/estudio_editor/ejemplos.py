"""Los vídeos de ejemplo de cada estilo (0.22.0), como en los de Moha: clips de 5 segundos, sin sonido, sacados de vídeos ya editados de la
propia persona con ese estilo. Van al cubo privado de ConteniOS, tres por estilo como mucho, y solo los ve su espacio."""
import shutil
from pathlib import Path

from . import montaje as M
from .sistema import correr

SEGUNDOS = 5


def momento(plan, dur):
    """Dónde se ve mejor el estilo: un poco antes de la primera silueta, gráfico o texto; si no hay, al principio."""
    m = M.al_montado(plan) if plan else {}
    ts = sorted(x["desde"] for k in ("tintes", "graficos", "tarjetas", "textos", "zooms") for x in m.get(k) or [])
    return max(0.0, min((ts[0] - 0.8) if ts else 0.5, dur - SEGUNDOS))


def subir(cliente, video, td, ffmpeg="ffmpeg", ffprobe="ffprobe", clave=None, pieza=None, titulo="", desde=None, plan=None):
    """Devuelve True si lo ha subido; False si ese estilo ya tiene los suyos o la pieza no lleva estilo."""
    td = Path(td)
    shutil.rmtree(td, ignore_errors=True)
    td.mkdir(parents=True)
    try:
        d = M.duracion(video, ffprobe)
        t = momento(plan, d) if desde is None else desde
        v, j = td / "e.mp4", td / "e.jpg"
        esc = "scale=854:-2" if M.horizontal(video, ffprobe) else "scale=540:-2"
        r = correr([ffmpeg, "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", Path(video).resolve(), "-t", str(SEGUNDOS), "-an", "-vf", f"{esc},fps=24", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", v], timeout=300)
        r2 = correr([ffmpeg, "-v", "error", "-y", "-ss", "1", "-i", v, "-frames:v", "1", "-q:v", "4", j], timeout=60)
        if r.returncode or r2.returncode or not j.exists() or v.stat().st_size > 5_000_000:
            raise RuntimeError("No he podido hacer el vídeo de ejemplo.")
        p = cliente.ejemplo(clave, pieza)
        if not p:
            return False
        cliente.subir(p["subida_video"], v)
        cliente.subir(p["subida_poster"], j, "image/jpeg")
        cliente.ejemplo_listo(p["clave"], p["video"], p["poster"], titulo, pieza, v.stat().st_size)
        return True
    finally:
        shutil.rmtree(td, ignore_errors=True)

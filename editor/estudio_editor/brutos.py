"""Los brutos que llegan a «Estudio/1 · Brutos» de Drive: esperar a que terminen de subir, saber de qué pieza son y
llevarlos a la carpeta de trabajo (el original pasa a «3 · Brutos ya usados»)."""
import re
import shutil
import time
import unicodedata
from pathlib import Path

from .drive import libre

EXT_VIDEO = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}
QUIETO = 30   # segundos sin cambiar de tamaño ni de fecha para darlo por subido


def _palabras(t):
    t = unicodedata.normalize("NFKD", str(t or "")).encode("ascii", "ignore").decode().lower()
    t = re.sub(r"\bv\d+\b|\bimg_?\d+\b|\bcopia de\b", " ", t)
    return {w for w in re.findall(r"[a-z0-9]+", t) if len(w) > 2 and w not in {"del", "las", "los", "con", "para", "por", "que", "una", "uno"}}


def estables(carpeta, visto, ahora=None):
    """Los vídeos de la carpeta que ya han terminado de subir: mismo tamaño y fecha que en la vuelta anterior y quietos
    desde hace QUIETO segundos. `visto` es el estado entre vueltas ({nombre: [tamaño, fecha]}); se actualiza."""
    ahora = ahora or time.time()
    listos, nuevo = [], {}
    for f in sorted(Path(carpeta).iterdir()) if Path(carpeta).is_dir() else []:
        if not f.is_file() or f.name.startswith((".", "~$")) or f.suffix.lower() not in EXT_VIDEO:
            continue
        st = f.stat()
        firma = [st.st_size, int(st.st_mtime)]
        nuevo[f.name] = firma
        if visto.get(f.name) == firma and ahora - st.st_mtime >= QUIETO and st.st_size > 0:
            listos.append(f)
    visto.clear()
    visto.update(nuevo)
    return listos


def elegir(nombre_archivo, candidatas, cola):
    """De qué pieza es un bruto: la que más se parece por el título (con el título de la pieza en el nombre del archivo); y si
    no se parece a ninguna, la única pieza de su cola que espera bruto. Si hay duda, ninguna (se queda en Drive y lo dice)."""
    pa = _palabras(Path(nombre_archivo).stem)
    puntos = []
    for p in candidatas:
        pt = _palabras(p.get("titulo"))
        if pt:
            puntos.append((len(pa & pt) / len(pt), p["id"]))
    puntos.sort(reverse=True)
    if puntos and puntos[0][0] >= 0.6 and (len(puntos) == 1 or puntos[0][0] - puntos[1][0] >= 0.2):
        return puntos[0][1]
    esperan = [p for p in cola if not p.get("bruto_ruta")]
    if len(esperan) == 1 and not (puntos and puntos[0][0] >= 0.6):
        return esperan[0]["id"]
    return None


def nombre_limpio(t, maximo=70):
    """Un nombre de archivo sin rarezas (en Windows tampoco valen : * ? " < > |)."""
    t = re.sub(r'[\\/:*?"<>|\x00-\x1f$`]', " ", str(t))
    t = re.sub(r"\s+", " ", t).strip(" .")
    return (t[:maximo].strip(" .") or "pieza")


def llevar(archivo, pieza_id, trabajo, usados):
    """Copia el bruto a su carpeta de trabajo (trabajo/<pieza>/bruto/) y pasa el original a «3 · Brutos ya usados»."""
    destino = Path(trabajo) / pieza_id / "bruto"
    destino.mkdir(parents=True, exist_ok=True)
    copia = destino / (nombre_limpio(Path(archivo).stem) + Path(archivo).suffix.lower())
    shutil.copy2(archivo, copia)
    shutil.move(str(archivo), str(libre(usados, Path(archivo).name)))
    return Path(trabajo) / pieza_id, copia


def video_de(carpeta_pieza):
    b = Path(carpeta_pieza) / "bruto"
    vids = sorted([f for f in b.iterdir() if f.suffix.lower() in EXT_VIDEO], key=lambda f: f.stat().st_mtime) if b.is_dir() else []
    return vids[-1] if vids else None

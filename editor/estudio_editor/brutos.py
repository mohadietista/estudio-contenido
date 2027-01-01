"""Los brutos que llegan a «Estudio/1 · Brutos» de Drive: esperar a que terminen de subir, saber de qué pieza son y
llevarlos a la carpeta de trabajo (el original pasa a «3 · Brutos ya usados»)."""
import json
import re
import shutil
import time
import unicodedata
from pathlib import Path

from .drive import libre

EXT_VIDEO = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}
EXT_RECURSO = {".jpg", ".jpeg", ".png", ".webp", ".mp3", ".m4a", ".wav", ".aac"}
QUIETO = 30   # segundos sin cambiar de tamaño ni de fecha para darlo por subido
QUIETO_AVISO = 60   # una carpeta sale en ConteniOS al minuto de no cambiar…
QUIETO_CARPETA = 300   # … pero no se edita hasta los cinco: llega clip a clip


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


def _orden(f):
    """El orden de los clips de una carpeta: por el nombre, contando los números como números (2 antes que 10)."""
    return [(0, int(x), "") if x.isdigit() else (1, 0, x) for x in re.split(r"(\d+)", str(f).lower()) if x]


def clips_de(carpeta):
    c = Path(carpeta)
    if not c.is_dir():
        return []
    return sorted((f for f in c.rglob("*") if f.is_file() and f.suffix.lower() in EXT_VIDEO and not any(x.startswith((".", "~$")) for x in f.relative_to(c).parts)),
                  key=lambda f: _orden(f.relative_to(c).as_posix()))


def carpetas_estables(carpeta, visto, ahora=None, quieto=QUIETO_CARPETA):
    """Las carpetas con clips que llevan `quieto` segundos igual. Cuenta desde que ESTE programa las vio así: la fecha de
    los archivos no sirve (Drive conserva la de la grabación). `visto` = {nombre: [firma, desde]}."""
    ahora = ahora or time.time()
    listas, nuevo = [], {}
    for d in sorted(Path(carpeta).iterdir()) if Path(carpeta).is_dir() else []:
        if not d.is_dir() or d.name.startswith("."):
            continue
        firma = [[f.relative_to(d).as_posix(), f.stat().st_size, int(f.stat().st_mtime)] for f in clips_de(d)]
        if not firma:
            continue
        antes = visto.get(d.name)
        desde = antes[1] if antes and antes[0] == firma else ahora
        nuevo[d.name] = [firma, desde]
        if ahora - desde >= quieto and all(x[1] > 0 for x in firma):
            listas.append(d)
    visto.clear()
    visto.update(nuevo)
    return listas


def elegir_igual(nombre, piezas):
    """La pieza que se llama igual (sin contar tildes, mayúsculas ni signos); que se parezca no basta. Con dos iguales, ninguna."""
    pa = _palabras(nombre)
    ids = {p["id"] for p in piezas if pa and _palabras(p.get("titulo")) == pa}
    return ids.pop() if len(ids) == 1 else None


MESES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def titulo_de(nombre, formato, ahora=None):
    """El título de la pieza nueva a partir del nombre del archivo o la carpeta. Un nombre de cámara («IMG_1234») no dice nada: fecha."""
    t = re.sub(r"[_\s]+", " ", unicodedata.normalize("NFC", str(nombre))).strip()
    t = re.sub(r"^copia de ", "", t, flags=re.I)
    resto = re.sub(r"(?i)\b(img|vid|mov|dsc|pxl|dji|gopr|video|vídeo|wa|whatsapp|at|am|pm|clip|screenrecording)(?=[\W\d_]|$)", " ", t)
    if re.search(r"[^\W\d_]{3,}", resto):
        return t[:200]
    f = time.localtime(ahora or time.time())
    return f"{'Vídeo largo' if formato == 'largo' else 'Reel'} sin título · {f.tm_mday} {MESES[f.tm_mon - 1]} {f.tm_hour}:{f.tm_min:02d}"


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
    final = libre(usados, Path(archivo).name)
    shutil.move(str(archivo), str(final))
    (Path(trabajo) / pieza_id / "original.txt").write_text(str(final), encoding="utf-8")
    return Path(trabajo) / pieza_id, copia


def llevar_carpeta(origen, pieza_id, trabajo, usados):
    """Una carpeta con los clips de un reel: se copia a trabajo/<pieza>/clips/ y la original pasa entera a «3 · Brutos ya
    usados». Los clips se juntan al editar (preparar_bruto), no aquí, para no parar la vuelta."""
    pieza = Path(trabajo) / pieza_id
    nueva = pieza / "clips.nuevo"
    shutil.rmtree(nueva, ignore_errors=True)
    nueva.mkdir(parents=True)
    for i, f in enumerate(clips_de(origen), 1):
        shutil.copy2(f, nueva / f"{i:03d} {nombre_limpio(f.stem)}{f.suffix.lower()}")
    rec = pieza / "recursos"   # las fotos y la música que haya metido con los clips
    shutil.rmtree(rec, ignore_errors=True)
    for f in sorted(Path(origen).rglob("*")):
        if f.is_file() and f.suffix.lower() in EXT_RECURSO and not f.name.startswith((".", "~$")) and f.stat().st_size < 60e6:
            rec.mkdir(exist_ok=True)
            shutil.copy2(f, libre(rec, nombre_limpio(f.stem) + f.suffix.lower()))
    final = libre(usados, Path(origen).name)
    shutil.move(str(origen), str(final))
    (pieza / "original.txt").write_text(str(final), encoding="utf-8")
    for viejo in ("clips", "bruto"):   # copias de un bruto anterior de esta pieza: los originales siguen en Drive, en la 3
        shutil.rmtree(pieza / viejo, ignore_errors=True)
    for x in ("transcripcion.json", "clips.json"):
        (pieza / x).unlink(missing_ok=True)
    nueva.rename(pieza / "clips")
    return pieza


def hay_bruto(carpeta_pieza):
    return bool(video_de(carpeta_pieza) or clips_de(Path(carpeta_pieza) / "clips"))


def preparar_bruto(carpeta_pieza, formato, unir):
    """El bruto de la pieza en un solo vídeo. Si llegó en una carpeta, junta los clips (una vez) y apunta en clips.json dónde
    empieza cada uno, para que Claude lo sepa al decidir el montaje."""
    carpeta = Path(carpeta_pieza)
    v = video_de(carpeta)
    clips = clips_de(carpeta / "clips")
    if v or not clips:
        return v
    (carpeta / "bruto").mkdir(parents=True, exist_ok=True)
    destino = carpeta / "bruto" / "clips juntos.mov"
    tramos = unir(clips, destino, formato, carpeta)
    (carpeta / "clips.json").write_text(json.dumps(tramos, ensure_ascii=False), encoding="utf-8")
    return destino


def video_de(carpeta_pieza):
    b = Path(carpeta_pieza) / "bruto"
    vids = sorted([f for f in b.iterdir() if f.suffix.lower() in EXT_VIDEO], key=lambda f: f.stat().st_mtime) if b.is_dir() else []
    return vids[-1] if vids else None

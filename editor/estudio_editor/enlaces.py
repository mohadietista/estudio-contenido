"""Los enlaces de Drive del bruto y de los editados (0.24.0), para que en la app salgan «Ver en Drive» y «Descargar».

El identificador lo guarda «Google Drive para ordenador» junto a cada archivo, y solo cuando ya lo ha subido: por eso se mira en vueltas
posteriores. Google no lo documenta; si no está, el enlace busca el archivo por su nombre en su Drive, que también sirve para abrirlo."""
import re
import threading
import time
import urllib.parse
from pathlib import Path

from . import brutos as B
from . import propias as P
from .cliente import ErrorEstudio, SinRed, TokenNoVale
from .sistema import ES_MAC, ES_WINDOWS, correr, escribir_json, leer_json

VALE = re.compile(r"^[A-Za-z0-9_-]{19,120}$")
CADA, ESPERA, DEJAR = 60, 180, 3 * 86400   # cada cuánto se mira; cuándo se pone el de búsqueda; cuándo se deja de mirar


def id_drive(ruta):
    """El identificador de Drive de ese archivo o carpeta, o "" si aún no lo tiene."""
    if ES_MAC:
        try:
            r = correr(["/usr/bin/xattr", "-p", "com.google.drivefs.item-id#S", ruta], timeout=10)
            x = (r.stdout or "").strip() if r.returncode == 0 else ""
        except Exception:   # noqa: BLE001
            return ""
        return x if VALE.match(x) and not x.startswith("local") else ""
    if ES_WINDOWS:
        for flujo in ("user.drive.id", "com.google.drivefs.item-id"):
            try:
                with open(f"{ruta}:{flujo}", encoding="utf-8", errors="replace") as f:
                    x = f.read(200).strip().strip("\0")
            except (OSError, ValueError):
                continue
            if VALE.match(x) and not x.startswith("local"):
                return x
    return ""


def enlace(ruta, buscar=True):
    """(enlace, si es el definitivo)."""
    ruta = Path(ruta)
    i = id_drive(ruta) if ruta.exists() else ""
    if i:
        return (f"https://drive.google.com/drive/folders/{i}" if ruta.is_dir() else f"https://drive.google.com/file/d/{i}/view"), True
    return ("https://drive.google.com/drive/search?q=" + urllib.parse.quote(f'"{ruta.stem if ruta.suffix else ruta.name}"') if buscar else None), False


class Enlaces:
    """Lo que falta por enlazar: `enlaces.json`, {pieza: {bruto, editado, otros, desde, puesto}}."""

    def __init__(self, dir_, cliente, log):
        self.archivo, self.marca, self.cliente, self.log, self.ultima = Path(dir_) / "enlaces.json", Path(dir_) / "enlaces-antiguos.ok", cliente, log, 0
        self.cerrojo = threading.RLock()   # lo apunta el hilo que edita y lo manda el de las vueltas

    def apuntar(self, pid, bruto=None, editado=None, otros=()):
        with self.cerrojo:
            xs = leer_json(self.archivo, {}) or {}
            x = xs.setdefault(pid, {})
            if bruto:
                x["bruto"] = str(bruto)
            if editado:
                x["editado"], x["otros"] = str(editado), [[p, str(r)] for p, r in otros]
            x.update(desde=time.time(), puesto="")
            escribir_json(self.archivo, xs)

    def de_antes(self, trabajo, base):
        """Una vez: los de lo que ya estaba hecho. El editado puede estar ya en «4 · Para subir» o en «5 · Subidos»: se busca por su tamaño."""
        if self.marca.exists():
            return
        hay = {}
        for v in Path(base).rglob("*.mp4"):
            try:
                hay.setdefault(v.stat().st_size, []).append(v)
            except OSError:
                continue
        for d in Path(trabajo).iterdir() if Path(trabajo).is_dir() else []:
            if not re.fullmatch(r"[0-9a-f-]{36}", d.name):
                continue
            o, bruto = d / "original.txt", None
            if o.is_file():
                bruto = Path(o.read_text(encoding="utf-8").strip())
            salen = sorted((x for x in (d / "salida").glob("*.mp4") if P.SEPARA not in x.stem), key=lambda x: x.stat().st_mtime) if (d / "salida").is_dir() else []
            donde = lambda x: (hay.get(x.stat().st_size) or [None])[0] if len(hay.get(x.stat().st_size) or []) == 1 else None   # noqa: E731
            editado = donde(salen[-1]) if salen else None
            otros = [(x.stem.split(P.SEPARA)[-1], donde(x)) for x in P.otras_versiones(salen[-1])] if editado else []
            if (bruto and bruto.exists()) or editado:
                self.apuntar(d.name, bruto if bruto and bruto.exists() else None, editado, [(p, r) for p, r in otros if r])
        self.marca.write_text("", encoding="utf-8")

    def vuelta(self, ahora=None):
        ahora = ahora or time.time()
        if ahora - self.ultima < CADA:
            return
        self.ultima = ahora
        with self.cerrojo:
            self._mandar(ahora)

    def _mandar(self, ahora):
        xs = leer_json(self.archivo, {}) or {}
        cambia = False
        for pid, x in list(xs.items()):
            tarde = ahora - x["desde"] > ESPERA
            b, b_ya = enlace(x["bruto"], tarde) if x.get("bruto") else (None, True)
            e, e_ya = enlace(x["editado"], tarde) if x.get("editado") else (None, True)
            os_ = [(p, *enlace(r, tarde)) for p, r in x.get("otros") or []]
            listo = b_ya and e_ya and all(o[2] for o in os_)
            manda = [b, e, [{"para": p, "url": u} for p, u, _ in os_ if u]]
            if (b or e) and repr(manda) != x.get("puesto"):
                try:
                    self.cliente.enlaces(pid, *manda)
                    x["puesto"], cambia = repr(manda), True
                except (TokenNoVale, SinRed):
                    raise
                except ErrorEstudio as er:   # la pieza ya no está, o el servidor aún no lo conoce
                    self.log(f"enlaces de {pid}: {er}")
                    x["fallos"], cambia = x.get("fallos", 0) + 1, True
            if (listo and x.get("puesto")) or x.get("fallos", 0) >= 5 or ahora - x["desde"] > DEJAR:
                xs.pop(pid)
                cambia = True
        if cambia:
            escribir_json(self.archivo, xs)

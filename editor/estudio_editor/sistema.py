"""Lo que cambia de un sistema a otro: carpetas propias, cerrojos entre procesos y lanzar programas sin abrir ventanas."""
import json
import os
import platform
import subprocess
import sys
from pathlib import Path

ES_WINDOWS = os.name == "nt"
ES_MAC = sys.platform == "darwin"
SIN_VENTANA = 0x08000000 if ES_WINDOWS else 0   # CREATE_NO_WINDOW: en Windows, nada de ventanas negras al lanzar ffmpeg o Claude


def nombre_sistema():
    return "windows" if ES_WINDOWS else "mac" if ES_MAC else "linux"


def nombre_ordenador():
    return (platform.node() or "Mi ordenador").split(".")[0][:80] or "Mi ordenador"


def carpeta_propia():
    """Donde vive el programa (configuración, trabajo, estado). ESTUDIO_EDITOR_DIR para las pruebas."""
    if os.environ.get("ESTUDIO_EDITOR_DIR"):
        return Path(os.environ["ESTUDIO_EDITOR_DIR"])
    if ES_WINDOWS:
        return Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local")) / "EstudioEditor"
    if ES_MAC:
        return Path.home() / "Library" / "Application Support" / "EstudioEditor"
    return Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share")) / "estudio-editor"


def carpeta_registros():
    if os.environ.get("ESTUDIO_EDITOR_DIR"):
        return carpeta_propia() / "registros"
    if ES_MAC:
        return Path.home() / "Library" / "Logs" / "EstudioEditor"
    return carpeta_propia() / "registros"


def correr(orden, **kw):
    """subprocess.run sin ventana en Windows y sin shell nunca."""
    kw.setdefault("capture_output", True)
    kw.setdefault("text", True)
    if ES_WINDOWS:
        kw["creationflags"] = kw.get("creationflags", 0) | SIN_VENTANA
    return subprocess.run([str(x) for x in orden], **kw)


# ffmpeg 9 retiró «-filter_complex_script» y «-vsync» (Windows de Amal, 01-01-2027); lo nuevo no lo conocen los ffmpeg antiguos
_ANTES = {"-/filter_complex": ["-filter_complex_script"], "-fps_mode": ["-vsync"]}


def correr_ff(orden, **kw):
    """ffmpeg, con las opciones de ahora; si es uno antiguo y no las conoce, con las de antes."""
    r = correr(orden, **kw)
    if r.returncode and "Unrecognized option" in (r.stderr or "") and any(x in _ANTES for x in orden):
        return correr([y for x in orden for y in (_ANTES.get(x, [x]) if isinstance(x, str) else [x])], **kw)
    return r


class Cerrojo:
    """Un cerrojo entre procesos (el bucle y una orden a mano no editan a la vez): fcntl en Mac y Linux, msvcrt en Windows.
    Uso: with Cerrojo(ruta) as c: if c.tengo: …"""

    def __init__(self, ruta):
        self.ruta, self.f, self.tengo = Path(ruta), None, False

    def __enter__(self):
        self.ruta.parent.mkdir(parents=True, exist_ok=True)
        self.f = open(self.ruta, "a+")
        try:
            if ES_WINDOWS:
                import msvcrt   # noqa: PLC0415
                self.f.seek(0)
                msvcrt.locking(self.f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl   # noqa: PLC0415
                fcntl.flock(self.f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.tengo = True
        except OSError:
            self.tengo = False
        return self

    def __exit__(self, *a):
        try:
            if self.tengo:
                if ES_WINDOWS:
                    import msvcrt   # noqa: PLC0415
                    self.f.seek(0)
                    msvcrt.locking(self.f.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    import fcntl   # noqa: PLC0415
                    fcntl.flock(self.f, fcntl.LOCK_UN)
        finally:
            self.f.close()


def leer_json(ruta, defecto=None):
    try:
        return json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return defecto


def escribir_json(ruta, datos):
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_name("." + ruta.name + ".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, ruta)

"""Lo que cambia de un sistema a otro: carpetas propias, cerrojos entre procesos y lanzar programas sin abrir ventanas."""
import json
import os
import platform
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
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


class Cancelada(BaseException):
    """La persona ha cancelado la edición en la app. No es una Exception: los «si falla, sigue» no la paran."""


_hilo = threading.local()


def cortable(evento):
    """Desde aquí, en este hilo, lo que lance correr() se para en cuanto se active `evento` (None: como siempre)."""
    _hilo.corte = evento


def hilos(n):
    """Un grupo de hilos que también se para si se cancela la edición."""
    return ThreadPoolExecutor(n, initializer=cortable, initargs=(getattr(_hilo, "corte", None),))


def si_cancelada():
    e = getattr(_hilo, "corte", None)
    if e is not None and e.is_set():
        raise Cancelada()


def _matar(pr):
    """Ese programa y los que haya lanzado él."""
    try:
        if ES_WINDOWS:
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(pr.pid)], capture_output=True, creationflags=SIN_VENTANA, timeout=30)
        else:
            os.killpg(pr.pid, signal.SIGKILL)
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        pr.kill()
        pr.communicate(timeout=20)
    except (OSError, subprocess.SubprocessError):
        pass


def _correr_cortable(orden, kw):
    limite, entrada = kw.pop("timeout", None), kw.pop("input", None)
    if kw.pop("capture_output", False):
        kw["stdout"] = kw["stderr"] = subprocess.PIPE
    if entrada is not None:
        kw["stdin"] = subprocess.PIPE
    if not ES_WINDOWS:
        kw["start_new_session"] = True
    si_cancelada()
    pr, t0 = subprocess.Popen(orden, **kw), time.time()
    while True:
        try:
            out, err = pr.communicate(input=entrada, timeout=1)
            return subprocess.CompletedProcess(orden, pr.returncode, out, err)
        except subprocess.TimeoutExpired:
            if _hilo.corte.is_set():
                _matar(pr)
                raise Cancelada() from None
            if limite and time.time() - t0 > limite:
                _matar(pr)
                raise subprocess.TimeoutExpired(orden, limite) from None
        except BaseException:
            _matar(pr)
            raise


def correr(orden, **kw):
    """subprocess.run sin ventana en Windows y sin shell nunca."""
    kw.setdefault("capture_output", True)
    kw.setdefault("text", True)
    if ES_WINDOWS:
        kw["creationflags"] = kw.get("creationflags", 0) | SIN_VENTANA
    if getattr(_hilo, "corte", None) is not None:
        return _correr_cortable([str(x) for x in orden], kw)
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

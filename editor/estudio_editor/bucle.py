"""La vuelta del editor cada 15 s: latido, brutos nuevos de Drive y, si no está editando, la siguiente pieza de su cola
(en un hilo aparte, para que el latido siga mientras edita)."""
import logging
import logging.handlers
import threading
import time
from pathlib import Path

from . import brutos as B
from . import drive as D
from . import llavero
from .cliente import URL_FUNCION, Cliente, ErrorEstudio, SinRed, TokenNoVale
from .editar import Herramientas, editar
from .sistema import Cerrojo, carpeta_propia, carpeta_registros, escribir_json, leer_json, nombre_sistema

CADA = 15
LATIDO_CADA = 100


def registro_a_archivo():
    carpeta_registros().mkdir(parents=True, exist_ok=True)
    log = logging.getLogger("estudio_editor")
    if not log.handlers:
        h = logging.handlers.RotatingFileHandler(carpeta_registros() / "editor.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8")
        h.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
        log.addHandler(h)
        log.setLevel(logging.INFO)
    return log.info


def configuracion():
    return leer_json(carpeta_propia() / "config.json", {}) or {}


class Editor:
    def __init__(self, cfg=None, cliente=None, herramientas=None, registro=None):
        self.cfg = cfg if cfg is not None else configuracion()
        self.cliente = cliente or Cliente(self.cfg.get("url") or URL_FUNCION, llavero.leer())
        self.h = herramientas or Herramientas(ffmpeg=self.cfg.get("ffmpeg") or "ffmpeg", ffprobe=self.cfg.get("ffprobe") or "ffprobe")
        self.log = registro or registro_a_archivo()
        self.dir = carpeta_propia()
        self.trabajo = self.dir / "trabajo"
        self.estado_brutos = leer_json(self.dir / "brutos.json", {}) or {}
        self.ultimo_latido = 0.0
        self.hilo = None
        self.sin_permiso = False

    def carpetas(self):
        return D.preparar(self.cfg["drive"])

    def latido(self, forzar=False):
        if forzar or time.time() - self.ultimo_latido >= LATIDO_CADA:
            self.cliente.latido(nombre_sistema())
            self.ultimo_latido = time.time()

    def recoger(self, carpetas):
        """Los brutos que ya han terminado de subir, a su pieza. Lo que no sabe de quién es, se queda en Drive."""
        listos = B.estables(carpetas["brutos"], self.estado_brutos)
        escribir_json(self.dir / "brutos.json", self.estado_brutos)
        if not listos:
            return []
        candidatas, cola = self.cliente.candidatas(), self.cliente.cola()
        hechos = []
        for f in listos:
            pid = B.elegir(f.name, candidatas, cola)
            if not pid:
                self.log(f"No sé de qué pieza es «{f.name}»: pon el título de la pieza en el nombre del archivo.")
                continue
            carpeta, _ = B.llevar(f, pid, self.trabajo, carpetas["usados"])
            self.cliente.recoger(pid, carpeta)
            self.log(f"Recogido «{f.name}»")
            hechos.append(pid)
            cola = [dict(p, bruto_ruta=str(carpeta)) if p["id"] == pid else p for p in cola]
        return hechos

    def siguiente(self):
        """La primera de su cola con el bruto en ESTE ordenador."""
        for p in self.cliente.cola():
            ruta = Path(p.get("bruto_ruta") or "")
            try:
                ruta.resolve().relative_to(self.trabajo.resolve())
            except ValueError:
                continue
            if B.video_de(ruta):
                return p
        return None

    def _editar(self, p, carpetas):
        with Cerrojo(self.dir / "editando.lock") as c:
            if not c.tengo:
                return
            res = editar(self.cliente, p, self.cfg, carpetas, self.trabajo, self.h, self.log)
            self.log(f"«{p.get('titulo')}»: {res}")

    def vuelta(self, esperar=False):
        """Una vuelta. Devuelve lo que ha hecho (para las pruebas y la orden «vuelta»)."""
        hecho = {"latido": False, "recogidos": [], "editando": None}
        try:
            self.latido()
            hecho["latido"] = True
            carpetas = self.carpetas()
            hecho["recogidos"] = self.recoger(carpetas)
            if not (self.hilo and self.hilo.is_alive()):
                p = self.siguiente()
                if p:
                    hecho["editando"] = p["id"]
                    self.hilo = threading.Thread(target=self._editar, args=(p, carpetas), daemon=True)
                    self.hilo.start()
                    if esperar:
                        self.hilo.join()
        except TokenNoVale as e:
            self.sin_permiso = True
            self.log(str(e))
        except SinRed as e:
            self.log(str(e))
        except ErrorEstudio as e:
            self.log(f"El Estudio dice: {e}")
        return hecho

    def bucle(self):
        self.log("Editor automático en marcha")
        while True:
            self.vuelta()
            time.sleep(600 if self.sin_permiso else CADA)   # sin permiso: lo vuelve a intentar cada 10 min, por si se reinstala

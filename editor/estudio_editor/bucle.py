"""La vuelta del editor cada 15 s: latido, brutos nuevos de Drive y, si no está editando, la siguiente pieza de su cola
(en un hilo aparte, para que el latido siga mientras edita)."""
import logging
import logging.handlers
import threading
import time
import uuid
from pathlib import Path

from . import brutos as B
from . import drive as D
from . import estilos as ES
from . import enlaces as EN
from . import ficha as FI
from . import llavero
from . import montaje as M
from .cliente import URL_FUNCION, Cliente, ErrorEstudio, SinRed, TokenNoVale
from .editar import Herramientas, editar
from .sistema import Cerrojo, carpeta_propia, carpeta_registros, cortable, escribir_json, leer_json, nombre_sistema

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
        self.estado_carpetas = leer_json(self.dir / "carpetas.json", {}) or {}
        self.avisados = set()
        self.ultimo_latido = self.ultimo_estilo = 0.0
        self.hilo = None
        self.hilo_ficha = None
        self.enlaces = EN.Enlaces(self.dir, self.cliente, self.log)
        self.editando, self.corte = None, threading.Event()   # la pieza que se está editando, y el aviso de que la han cancelado
        self.previas = set()   # las que ya han subido su vista previa: un segundo intento de la ficha no la sube otra vez
        self.nombres = []   # (pieza, título nuevo): los renombra la vuelta, que es quien lleva la cuenta de lo que hay en Brutos
        self.sin_permiso = False

    def carpetas(self):
        return D.preparar(self.cfg["drive"], self.unica())

    def unica(self):
        """El nombre de la carpeta única, si la tiene (0.16.0). Se lee en cada vuelta: la pone el sistema de edición de la persona
        sin tener que reiniciar este programa."""
        return configuracion().get("carpeta") or self.cfg.get("carpeta")

    def avisar(self, t):
        """Un aviso al registro, una sola vez (la vuelta es cada 15 s)."""
        if t not in self.avisados:
            self.avisados.add(t)
            self.log(t)

    def latido(self, forzar=False):
        if forzar or time.time() - self.ultimo_latido >= LATIDO_CADA:
            self.cliente.latido(nombre_sistema())
            self.ultimo_latido = time.time()

    def recoger(self, carpetas):
        """Los brutos que ya han terminado de subir, a su pieza. Lo que no sabe de quién es, se queda en Drive."""
        if self.unica():
            return self.recoger_unica(carpetas)
        listos = B.estables(carpetas["brutos"], self.estado_brutos)
        escribir_json(self.dir / "brutos.json", self.estado_brutos)
        if not listos:
            return []
        candidatas, cola = self.cliente.candidatas(), self.cliente.cola()
        hechos = []
        for f in listos:
            pid = B.elegir(f.name, candidatas, cola)
            if not pid:
                self.avisar(f"No sé de qué pieza es «{f.name}»: pon el título de la pieza en el nombre del archivo.")
                continue
            carpeta = self._llevar(f, pid, carpetas)
            hechos.append(pid)
            cola = [dict(p, bruto_ruta=str(carpeta)) if p["id"] == pid else p for p in cola]
        return hechos

    def _llevar(self, x, pid, carpetas):
        carpeta = B.llevar_carpeta(x, pid, self.trabajo, carpetas["usados"]) if x.is_dir() else B.llevar(x, pid, self.trabajo, carpetas["usados"])[0]
        self.cliente.recoger(pid, carpeta)
        self.log(f"Recogido «{x.name}»")
        o = self.trabajo / pid / "original.txt"
        if o.is_file():
            self.enlaces.apuntar(pid, bruto=o.read_text(encoding="utf-8").strip())
        return carpeta

    def recoger_unica(self, carpetas):
        """La carpeta única (0.16.0). Todo lo que sube sale en ConteniOS, en su pieza o en una nueva, para darle instrucciones.
          · Un vídeo suelto de pie (un reel) se recoge ya, como siempre.
          · Una carpeta con clips, o lo tumbado (un vídeo largo), se queda en Brutos hasta que lo manda a editar desde la app: así la
            carpeta termina de subir, y el largo lo puede editar también hablando con Claude.
        `registro.json` recuerda qué pieza es cada cosa que hay en Brutos, aunque luego le cambie el título."""
        self._renombrar(carpetas)
        sueltos = B.estables(carpetas["brutos"], self.estado_brutos)
        dirs = B.carpetas_estables(carpetas["brutos"], self.estado_carpetas, quieto=B.QUIETO_AVISO)
        escribir_json(self.dir / "brutos.json", self.estado_brutos)
        escribir_json(self.dir / "carpetas.json", self.estado_carpetas)
        archivo = self.dir / "registro.json"
        reg = {k: v for k, v in (leer_json(archivo, {}) or {}).items() if (carpetas["brutos"] / k).exists()}
        if not sueltos and not dirs:
            return []
        cola, candidatas, hechos = self.cliente.cola(), None, []
        for x in [*dirs, *sueltos]:
            clips = B.clips_de(x) if x.is_dir() else [x]
            r = reg.setdefault(x.name, {"clave": uuid.uuid4().hex, "pieza": None})
            r.setdefault("largo", M.horizontal(clips[0], self.h.ffprobe) is True)   # como el editor de Moha: manda el primer clip
            directo = not x.is_dir() and not r["largo"]
            if not r["pieza"]:
                if candidatas is None:
                    candidatas = self.cliente.candidatas()
                mias = {v["pieza"] for v in reg.values()}
                del_tipo = [p for p in candidatas if (p.get("formato") == "largo") == r["largo"] and p["id"] not in mias]
                nombre = x.name if x.is_dir() else x.stem
                esperan = [p for p in cola if p.get("formato") != "largo" and p["id"] not in mias]
                pid = B.elegir(x.name, del_tipo, esperan) if directo else B.elegir_igual(nombre, del_tipo)
                formato = "largo" if r["largo"] else "reel"
                escribir_json(archivo, reg)   # la clave, guardada ANTES de crearla: si se corta la red, no sale dos veces
                try:
                    titulo = B.titulo_de(nombre, formato)
                    r["pieza"] = self.cliente.subido(r["clave"], titulo, formato, pid)
                    self._apuntar_ficha(r["pieza"], titulo if not pid else "", formato, x)
                except (TokenNoVale, SinRed):
                    raise
                except ErrorEstudio as e:
                    self.avisar(f"«{x.name}» no ha podido salir en ConteniOS: {e}")
                    continue
                self.log(f"«{x.name}» ya está en ConteniOS")
                self.enlaces.apuntar(r["pieza"], bruto=x)
                escribir_json(archivo, reg)
            en_cola = any(p["id"] == r["pieza"] for p in cola)
            quieta = not x.is_dir() or time.time() - self.estado_carpetas[x.name][1] >= B.QUIETO_CARPETA
            if directo or (en_cola and quieta):
                self._llevar(x, r["pieza"], carpetas)
                hechos.append(r["pieza"])
                reg.pop(x.name, None)
        escribir_json(archivo, reg)
        return hechos

    # ---- el título, la ficha y la vista previa de lo que sube (ficha.py)
    def _apuntar_ficha(self, pid, titulo, formato, donde, rehacer=False):
        f = leer_json(self.dir / "fichas.json", {}) or {}
        f[pid] = {"titulo": titulo, "formato": formato, "donde": str(donde), "veces": 0, "cuando": 0, "rehacer": rehacer}
        escribir_json(self.dir / "fichas.json", f)

    def rehacer_ficha(self, titulo):
        """A petición de la persona («estudio_editor ficha "título"»): otra vez desde el vídeo, cambiando también lo que ya ponga."""
        xs = [p for p in self.cliente.candidatas() if B._palabras(p.get("titulo")) == B._palabras(titulo) and B._palabras(titulo)]
        if len(xs) != 1:
            raise RuntimeError(f"No encuentro «{titulo}» entre lo grabado y sin editar." if not xs else f"Hay {len(xs)} piezas que se llaman «{titulo}».")
        p, reg = xs[0], {v.get("pieza"): k for k, v in (leer_json(self.dir / "registro.json", {}) or {}).items()}
        donde = self.carpetas()["brutos"] / reg[p["id"]] if p["id"] in reg else self.trabajo / p["id"]
        if p["id"] not in reg and not B.hay_bruto(self.trabajo / p["id"]):
            raise RuntimeError(f"El vídeo de «{titulo}» no está en este ordenador.")
        self._apuntar_ficha(p["id"], p["titulo"], p.get("formato") or "reel", donde, True)

    def _sin_titulo_de_antes(self):
        """Una vez: los «Reel sin título» que ya hubiera creado este ordenador antes de la 0.21.0."""
        marca = self.dir / "fichas-antiguas.ok"
        if marca.exists():
            return
        reg = {v.get("pieza"): k for k, v in (leer_json(self.dir / "registro.json", {}) or {}).items()}
        for p in self.cliente.candidatas():
            if FI.SIN_TITULO.match(p.get("titulo") or "") and (p["id"] in reg or B.hay_bruto(self.trabajo / p["id"])):
                self._apuntar_ficha(p["id"], p["titulo"], p.get("formato") or "reel", self.carpetas()["brutos"] / reg[p["id"]] if p["id"] in reg else self.trabajo / p["id"])
        marca.write_text("", encoding="utf-8")

    def _clips_de_ficha(self, pid, f):
        d = Path(f["donde"])
        if d.is_dir() and d.parent != self.trabajo:
            return B.clips_de(d)
        if d.is_file():
            return [d]
        v = B.video_de(self.trabajo / pid)   # ya se ha recogido: está en su carpeta de trabajo
        return [v] if v else B.clips_de(self.trabajo / pid / "clips")

    def fichas(self, esperar=False):
        """La siguiente ficha por hacer, en su propio hilo: no espera a que acabe una edición, que puede durar horas."""
        if self.hilo_ficha and self.hilo_ficha.is_alive():
            return None
        pend = leer_json(self.dir / "fichas.json", {}) or {}
        pid = next((k for k, v in pend.items() if time.time() - v["cuando"] >= 900 * v["veces"]), None)
        if not pid:
            return None
        f = pend[pid]
        f.update(veces=f["veces"] + 1, cuando=time.time())
        if f["veces"] >= 3:
            pend.pop(pid)   # al tercer intento se deja: la pieza sigue ahí, con su nombre de archivo
        escribir_json(self.dir / "fichas.json", pend)
        clips = self._clips_de_ficha(pid, f)
        if not clips:
            return None

        def hilo():
            try:
                nuevo, aviso = FI.hacer(self.cliente, pid, f["titulo"] or "-", clips, f["formato"], self.dir / "fichas" / pid, self.h, self.cfg, pid not in self.previas, f.get("rehacer", False))
                if nuevo:
                    self.nombres.append((pid, nuevo))
                self.log(f"Ficha de «{nuevo or f['titulo'] or pid}» hecha" + (f" ({aviso})" if aviso else ""))
                hechas = leer_json(self.dir / "fichas.json", {}) or {}
                hechas.pop(pid, None)
                escribir_json(self.dir / "fichas.json", hechas)
            except Exception as e:   # noqa: BLE001  se prueba otra vez más tarde; el vídeo se puede editar igual
                self.previas.add(pid)
                self.log(f"La ficha de «{f['titulo'] or pid}» no ha salido ({f['veces']} de 3 intentos): {e}")
        self.hilo_ficha = threading.Thread(target=hilo, daemon=True)
        self.hilo_ficha.start()
        if esperar:
            self.hilo_ficha.join()
        return pid

    def _usado_de(self, pid, usados):
        """De lo que recogió una versión que no apuntaba el original: el único de la 3 que pesa justo lo mismo que la copia de trabajo."""
        v = B.video_de(self.trabajo / pid)
        if not v or (self.trabajo / pid / "clips").exists() or not usados.is_dir():
            return None
        n = v.stat().st_size
        xs = [x for x in usados.iterdir() if x.is_file() and x.suffix.lower() == v.suffix.lower() and x.stat().st_size == n]
        return xs[0] if len(xs) == 1 else None

    def _renombrar(self, carpetas):
        """El archivo o la carpeta pasa a llamarse como su pieza: en Brutos si sigue ahí o, si ya se recogió, en la 3. Sin pisar nada."""
        while self.nombres:
            pid, titulo = self.nombres.pop(0)
            archivo = self.dir / "registro.json"
            reg = leer_json(archivo, {}) or {}
            viejo = next((k for k, v in reg.items() if v.get("pieza") == pid), None)
            try:
                if viejo and (carpetas["brutos"] / viejo).exists():
                    x = carpetas["brutos"] / viejo
                    destino = D.libre(carpetas["brutos"], B.nombre_limpio(titulo) + ("" if x.is_dir() else x.suffix))
                    x.rename(destino)
                    reg[destino.name] = reg.pop(viejo)
                    escribir_json(archivo, reg)
                    for estado in (self.estado_brutos, self.estado_carpetas):
                        if viejo in estado:
                            estado[destino.name] = estado.pop(viejo)
                    continue
                o = self.trabajo / pid / "original.txt"
                x = Path(o.read_text(encoding="utf-8")) if o.exists() else self._usado_de(pid, carpetas["usados"])
                if not x or not x.exists():
                    self.log(f"El vídeo de «{titulo}» sigue con su nombre en Drive: no encuentro cuál es en «{carpetas['usados'].name}».")
                elif x.parent == carpetas["usados"]:
                    destino = D.libre(x.parent, B.nombre_limpio(titulo) + ("" if x.is_dir() else x.suffix))
                    x.rename(destino)
                    o.write_text(str(destino), encoding="utf-8")
                    self.enlaces.apuntar(pid, bruto=destino)   # si se buscaba por su nombre, ahora es otro
            except OSError as e:   # abierto o sincronizándose: se queda con su nombre, no pasa nada
                self.log(f"No he podido renombrar el vídeo de «{titulo}»: {e}")

    def siguiente(self):
        """La primera de su cola con el bruto en ESTE ordenador."""
        for p in self.cliente.cola():
            ruta = Path(p.get("bruto_ruta") or "")
            try:
                ruta.resolve().relative_to(self.trabajo.resolve())
            except ValueError:
                continue
            if B.hay_bruto(ruta):
                return p
        return None

    def _editar(self, p, carpetas):
        with Cerrojo(self.dir / "editando.lock") as c:
            if not c.tengo:
                return
            self.corte.clear()
            self.editando = p["id"]
            cortable(self.corte)
            try:
                res = editar(self.cliente, p, self.cfg, carpetas, self.trabajo, self.h, self.log, self.enlaces.apuntar)
            finally:
                cortable(None)
                self.editando = None
            self.log(f"«{p.get('titulo')}»: {res}")

    def _estilo(self, pet, carpetas):
        with Cerrojo(self.dir / "editando.lock") as c:
            if not c.tengo:
                return
            try:
                self.cliente.estilo_fin(pet["id"], ES.crear(pet.get("datos") or {}, carpetas["brutos"].parent, self.dir / "estilos", self.h, self.cfg, lambda t: self.cliente.estilo_paso(pet["id"], t)))
                self.log(f"Estilo «{(pet.get('datos') or {}).get('nombre')}» listo: " + ("la propuesta está en la app" if (pet.get("datos") or {}).get("actual") else "queda como borrador"))
            except Exception as e:   # noqa: BLE001  la petición no se queda en marcha para siempre
                self.log(f"estilo: {e!r}")
                try:
                    self.cliente.estilo_fin(pet["id"], None, str(e) if isinstance(e, RuntimeError) else "Algo ha fallado en tu ordenador al crearlo.")
                except ErrorEstudio as e2:
                    self.log(f"estilo: {e2}")

    def vuelta(self, esperar=False):
        """Una vuelta. Devuelve lo que ha hecho (para las pruebas y la orden «vuelta»)."""
        hecho = {"latido": False, "recogidos": [], "editando": None}
        nueva = configuracion()   # 0.23.3: lo que cambie «configurar» vale desde la vuelta siguiente, sin reiniciar
        for k in ("mi_carpeta", "python_transcribir"):
            if nueva.get(k):
                self.cfg[k] = nueva[k]
        try:
            self.latido()
            hecho["latido"] = True
            carpetas = self.carpetas()
            hecho["recogidos"] = self.recoger(carpetas)
            if self.unica():
                self._sin_titulo_de_antes()
                hecho["ficha"] = self.fichas(esperar)
                if esperar:
                    self._renombrar(carpetas)
                self.enlaces.de_antes(self.trabajo, carpetas["brutos"].parent)
            self.enlaces.vuelta()
            if self.editando and not self.corte.is_set() and not self.cliente.sigue(self.editando):
                self.corte.set()   # cancelada en la app: se para lo que esté haciendo
            if not (self.hilo and self.hilo.is_alive()):
                p = self.siguiente()
                if p:
                    hecho["editando"] = p["id"]
                    self.hilo = threading.Thread(target=self._editar, args=(p, carpetas), daemon=True)
                    self.hilo.start()
                elif time.time() - self.ultimo_estilo >= 60:   # sin vídeos que editar: los estilos que haya pedido
                    self.ultimo_estilo = time.time()
                    pet = self.cliente.estilo_pedido()
                    if pet:
                        hecho["estilo"] = pet["id"]
                        self.hilo = threading.Thread(target=self._estilo, args=(pet, carpetas), daemon=True)
                        self.hilo.start()
                if esperar and self.hilo:
                    self.hilo.join()
        except TokenNoVale as e:
            self.sin_permiso = True
            self.log(str(e))
        except SinRed as e:
            self.log(str(e))
        except ErrorEstudio as e:
            self.log(f"ConteniOS dice: {e}")
        return hecho

    def bucle(self):
        self.log("Editor automático en marcha")
        while True:
            self.vuelta()
            time.sleep(600 if self.sin_permiso else CADA)   # sin permiso: lo vuelve a intentar cada 10 min, por si se reinstala

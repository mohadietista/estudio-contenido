#!/usr/bin/env python3
"""Trabajador del Mac para el Estudio de contenido (fase 2a, 20-12-2026).

Es el equivalente de en_directo.py (rama `editor` de la app Panel) para el Estudio: cuenta en Supabase qué hace el editor
del Mac (latido, qué hace, cola, actividad) y, de cada edición, sus pasos y la vista previa (al cubo privado «previas»).
La app Panel y el editor de siempre (recoger_brutos.py, en_directo.py) NO cambian: este archivo solo IMPORTA
`ligera()` de en_directo.py para hacer la previa igual, sin tocarlo. Lo pedido en el Estudio lo editará este trabajador
(paso 2b); lo pedido en la Panel, el editor de siempre. Nunca los dos la misma pieza.

Se identifica con la clave secreta del proyecto `estudio-contenido` que Moha guarda en
~/.config/mohadietista/estudio-clave-secreta (permisos 600). Este código solo la LEE; si no está, se para y avisa.
Guía: docs/Cómo crear la clave del trabajador.md. La dirección del proyecto sale de app/config.js (es pública).

Uso (el LaunchAgent llama a `vuelta` cada 30 s; el Claude que edita, a los demás, a través de directo_estudio.py):
  python3 estudio_trabajador.py vuelta                      latido, cola y, si hay trabajo, lanza `trabajo` aparte
  python3 estudio_trabajador.py trabajo [--probar]          recoge UN bruto de «1 · Brutos ESTUDIO» y edita el siguiente pedido
  python3 estudio_trabajador.py cola                        enseña la cola de edición del Estudio (no cambia nada)
  python3 estudio_trabajador.py chat [--probar]             contesta las preguntas a Claude del Estudio (fase 2c)
  python3 estudio_trabajador.py latido
  python3 estudio_trabajador.py editor '{"que":"editando","detalle":"…","pieza_id":"…","evento":"…"}' [espacio]
  python3 estudio_trabajador.py inicio  <pieza_id> [vN]
  python3 estudio_trabajador.py paso    <pieza_id> "Subtítulos"
  python3 estudio_trabajador.py previa  <pieza_id> <video.mp4> [corte|montaje|final]
  python3 estudio_trabajador.py fin     <pieza_id> <hecho|dudas|error|espera>
  python3 estudio_trabajador.py ver [espacio]               enseña el estado (no cambia nada)
  python3 estudio_trabajador.py comprobar                   comprueba clave, conexión y espacios (no cambia nada)
Como en_directo.py, nunca falla hacia fuera durante una edición: si algo va mal lo apunta en el registro y sale con 0.
"""
import fcntl
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path.home()
REPO = Path(__file__).resolve().parent.parent
CLAVE = Path(os.environ.get("ESTUDIO_CLAVE_ARCHIVO", HOME / ".config/mohadietista/estudio-clave-secreta"))
CONFIG_JS = Path(os.environ.get("ESTUDIO_CONFIG_JS", REPO / "app/config.js"))
EDITOR_DIR = Path(os.environ.get("ESTUDIO_EDITOR_DIR", HOME / "Proyectos/Herramientas/editor"))
LOG = Path(os.environ.get("ESTUDIO_LOG", HOME / "Library/Logs/estudio-trabajador.log"))
CACHE = Path(os.environ.get("ESTUDIO_CACHE", HOME / "Library/Caches/estudio-trabajador"))
DUENO = os.environ.get("ESTUDIO_DUENO", "mohadietista@gmail.com")   # el Mac trabaja para los espacios de este dueño
CUBO = "previas"
DIAS_PREVIA = 7          # las previas de más de 7 días se borran (cuota gratuita de 1 GB, compartida con Nutri OS)
MAX_PREVIA = 50e6        # límite por archivo del plan gratuito de Supabase
LATIDO_CADA = 100        # segundos: el latido sube como mucho cada 100 s (la app avisa a los 10 min sin señal)
QUE = ("esperando", "recogiendo", "identificando", "editando", "revisando")
# Paso 2b: brutos y ediciones del Estudio. Carpeta de entrada PROPIA (el editor de siempre no la mira: así nunca coge
# los dos el mismo bruto). La crea Moha en Drive; si no existe, el trabajador no recoge nada.
DRIVE = Path(os.environ.get("ESTUDIO_DRIVE", HOME / "Library/CloudStorage/GoogleDrive-mohadietista@gmail.com/Mi unidad/2. ÁREAS/EDITOR DE VIDEOS"))
ENTRADA = Path(os.environ.get("ESTUDIO_ENTRADA", DRIVE / "1 · Brutos ESTUDIO"))
TRABAJO_DIR = Path(os.environ.get("ESTUDIO_TRABAJO", HOME / "Proyectos/Contenido/Estudio"))
DIRECTO_ESTUDIO = Path(__file__).resolve().parent / "directo_estudio.py"   # mismas órdenes que en_directo.py, hacia el Estudio
ESTABLE = int(os.environ.get("ESTUDIO_ESTABLE", 120))   # segundos sin cambiar de tamaño para dar un bruto por subido
PANEL_MUDO = 15 * 60
PANEL_ESTADO = Path(os.environ.get("ESTUDIO_PANEL_ESTADO", EDITOR_DIR / ".directo/estado.json"))   # lo escribe en_directo.py; solo se lee
R = None   # el módulo recoger_brutos del editor de siempre (se importa al usarlo; las pruebas lo cambian por uno falso)


class SinClave(Exception):
    pass


def log(m):
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a") as f:
            f.write(f"{datetime.now():%F %T} {m}\n")
    except OSError:
        pass


def ahora():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def leer_clave():
    """La clave secreta: solo se lee del archivo de Moha. Nunca se imprime ni se escribe en ningún sitio."""
    if not CLAVE.exists():
        raise SinClave(f"Falta la clave secreta del trabajador en {CLAVE}. Guía: docs/Cómo crear la clave del trabajador.md")
    modo = stat.S_IMODE(CLAVE.stat().st_mode)
    if modo & 0o077:
        raise SinClave(f"{CLAVE} lo pueden leer otros usuarios del Mac (permisos {oct(modo)}): pon `chmod 600` antes de usarla.")
    clave = CLAVE.read_text().strip()
    if not clave or len(clave) < 20 or clave.startswith("sb_publishable_"):
        raise SinClave(f"{CLAVE} no parece una clave secreta de Supabase.")
    return clave


def leer_url():
    url = os.environ.get("ESTUDIO_URL")
    if not url:
        m = re.search(r"url\s*:\s*['\"](https://[^'\"]+)['\"]", CONFIG_JS.read_text())
        url = m.group(1) if m else ""
    if not url.startswith("https://"):
        raise SinClave(f"No encuentro la dirección del proyecto en {CONFIG_JS}.")
    return url.rstrip("/")


class Supa:
    """Lo justo de la API REST y de Storage de Supabase, con la biblioteca estándar. `transporte` permite probarlo sin red."""

    def __init__(self, url, clave, transporte=None):
        self.url, self._clave, self._t = url, clave, transporte or self._red

    def _red(self, metodo, ruta, cuerpo=None, cabeceras=None):
        h = {"apikey": self._clave, "Authorization": f"Bearer {self._clave}", **(cabeceras or {})}
        datos = cuerpo if isinstance(cuerpo, (bytes, type(None))) else json.dumps(cuerpo).encode()
        if datos is not None and "Content-Type" not in h:
            h["Content-Type"] = "application/json"
        req = urllib.request.Request(self.url + ruta, data=datos, method=metodo, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                txt = r.read().decode() or "null"
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{metodo} {ruta.split('?')[0]}: {e.code} {e.read().decode()[:300]}") from None
        try:
            return json.loads(txt)
        except ValueError:
            return txt

    @staticmethod
    def _q(**eq):
        return "&".join(f"{k}=eq.{urllib.parse.quote(str(v))}" for k, v in eq.items())

    def leer(self, tabla, select="*", **eq):
        return self._t("GET", f"/rest/v1/{tabla}?select={select}" + ("&" + self._q(**eq) if eq else "")) or []

    def uno(self, tabla, select="*", **eq):
        filas = self.leer(tabla, select, **eq)
        return filas[0] if filas else None

    def guardar(self, tabla, fila, conflicto):
        return self._t("POST", f"/rest/v1/{tabla}?on_conflict={conflicto}", [fila],
                       {"Prefer": "resolution=merge-duplicates,return=representation"})

    def cambiar(self, tabla, cambios, **eq):
        return self._t("PATCH", f"/rest/v1/{tabla}?" + self._q(**eq), cambios, {"Prefer": "return=representation"})

    def subir(self, ruta, contenido):
        return self._t("POST", f"/storage/v1/object/{CUBO}/{urllib.parse.quote(ruta)}", contenido,
                       {"Content-Type": "video/mp4", "x-upsert": "true", "Cache-Control": "3600"})

    def consulta(self, tabla, q):
        """GET con filtros de PostgREST ya escritos (in., is., order…)."""
        return self._t("GET", f"/rest/v1/{tabla}?{q}") or []

    def insertar(self, tabla, fila):
        r = self._t("POST", f"/rest/v1/{tabla}", [fila], {"Prefer": "return=representation"})
        return r[0] if isinstance(r, list) and r else r

    def cambiar_q(self, tabla, cambios, q):
        return self._t("PATCH", f"/rest/v1/{tabla}?{q}", cambios, {"Prefer": "return=representation"})

    def borrar(self, rutas):
        rutas = [r for r in rutas if r]
        return self._t("DELETE", f"/storage/v1/object/{CUBO}", {"prefixes": rutas}) if rutas else None


def cliente(transporte=None):
    return Supa(leer_url(), leer_clave(), transporte)


def con_cerrojo(fn):
    """El LaunchAgent y el Claude que edita pueden escribir a la vez: leer-cambiar-guardar va de uno en uno."""
    CACHE.mkdir(parents=True, exist_ok=True)
    with open(CACHE / ".cerrojo", "w") as c:
        fcntl.flock(c, fcntl.LOCK_EX)
        return fn()


# ------------------------------------------------------------------ espacios y piezas
FIJADO = Path(os.environ.get("ESTUDIO_FIJADO", HOME / ".config/mohadietista/estudio-fijado"))


def _fijado():
    """Espacios y dueño para los que trabaja este Mac, FIJADOS en un archivo local (21-12-2026, auditoría de seguridad C1:
    antes se buscaban por el correo del dueño en `miembros`, y cualquiera con cuenta podía crear un espacio, invitar ese
    correo como dueño y poner el Mac a trabajar para él). Sin archivo, el Mac no trabaja para nadie."""
    d = {}
    try:
        for linea in FIJADO.read_text().splitlines():
            if "=" in linea:
                k, v = linea.split("=", 1)
                d[k.strip()] = v.strip()
    except OSError:
        pass
    return d


def dueno_id():
    return _fijado().get("dueno_id") or None


def mis_espacios(sb):
    if os.environ.get("ESTUDIO_ESPACIOS"):
        return [x for x in os.environ["ESTUDIO_ESPACIOS"].split(",") if x]
    fij = [x for x in _fijado().get("espacios", "").split(",") if x]
    if not fij:
        return []
    # y además el dueño fijado tiene que ser de verdad dueño (con su cuenta, no una invitación pendiente) de cada uno
    did = dueno_id()
    ok = {f["espacio_id"] for f in sb.leer("miembros", "espacio_id", usuario_id=did, rol="dueno")} if did else set()
    return sorted(e for e in fij if e in ok)


def espacio_de(sb, pieza):
    p = sb.uno("piezas", "id,espacio_id", id=pieza)
    if not p:
        raise RuntimeError(f"no existe la pieza {pieza}")
    return p["espacio_id"]


# ------------------------------------------------------------------ estado del editor (por espacio)
def editor(sb, datos, espacio=None):
    """Como en_directo.editor(): que, detalle, pieza_id, en_drive, en_cola, pedidos; `evento` se añade a la actividad."""
    d = json.loads(datos) if isinstance(datos, str) else dict(datos)
    if d.get("que") and d["que"] not in QUE:
        raise ValueError(f"que desconocido: {d['que']}")
    esps = [espacio] if espacio else ([espacio_de(sb, d["pieza_id"])] if d.get("pieza_id") else mis_espacios(sb))

    def fn():
        for e in esps:
            viejo = sb.uno("editor_estado", espacio_id=e) or {}
            ev = d.get("evento")
            fila = {k: v for k, v in d.items() if k in ("que", "detalle", "pieza_id", "en_drive", "en_cola", "pedidos")}
            if fila.get("que") and fila["que"] != viejo.get("que"):
                fila["desde"] = ahora()
            hecho = viejo.get("hecho") or []
            if ev:
                hecho = ([{"hora": ahora(), "texto": str(ev)[:300], "pieza_id": d.get("pieza_id")}] + hecho)[:30]
            sb.guardar("editor_estado", {"espacio_id": e, **fila, "hecho": hecho, "latido": ahora(), "actualizado": ahora()}, "espacio_id")
        _latido_local()
    con_cerrojo(fn)


def _latido_local(cuando=None):
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / "latido").write_text(cuando or ahora())


def latido(sb, forzar=False):
    """El Mac está encendido. Sin cambios, como mucho cada LATIDO_CADA segundos."""
    try:
        ultimo = datetime.fromisoformat((CACHE / "latido").read_text().strip())
        if not forzar and (datetime.now(timezone.utc) - ultimo).total_seconds() < LATIDO_CADA:
            return False
    except (OSError, ValueError):
        pass
    for e in mis_espacios(sb):
        if sb.uno("editor_estado", "espacio_id", espacio_id=e):
            sb.cambiar("editor_estado", {"latido": ahora()}, espacio_id=e)
        else:
            sb.guardar("editor_estado", {"espacio_id": e, "que": "esperando", "latido": ahora(), "actualizado": ahora()}, "espacio_id")
    _latido_local()
    return True


# ------------------------------------------------------------------ la edición de una pieza
def inicio(sb, pieza, version=None):
    esp = espacio_de(sb, pieza)

    def fn():
        viejo = sb.uno("ediciones", pieza_id=pieza) or {}
        fila = {"pieza_id": pieza, "espacio_id": esp, "inicio": ahora(), "actualizado": ahora(), "version": version, "terminado": False,
                "resultado": None, "pasos": [{"hora": ahora(), "paso": "Empieza la edición" if not version or version == "v1" else f"Empieza la corrección ({version})"}]}
        # la previa anterior se queda hasta que llegue la nueva (se ve la versión que se corrige)
        if viejo.get("previa"):
            fila.update(previa_tipo="anterior")
        sb.guardar("ediciones", fila, "pieza_id")
    con_cerrojo(fn)


def _entrada(sb, pieza):
    e = sb.uno("ediciones", pieza_id=pieza)
    if e:
        return e, False
    return {"pieza_id": pieza, "espacio_id": espacio_de(sb, pieza), "inicio": ahora(), "pasos": []}, True


def paso(sb, pieza, texto):
    def fn():
        e, nueva = _entrada(sb, pieza)
        pasos = (e.get("pasos") or []) + [{"hora": ahora(), "paso": str(texto)[:140]}]
        cambios = {"pasos": pasos[-40:], "actualizado": ahora()}
        sb.guardar("ediciones", {**e, **cambios}, "pieza_id") if nueva else sb.cambiar("ediciones", cambios, pieza_id=pieza)
    con_cerrojo(fn)


def fin(sb, pieza, resultado):
    txt = {"hecho": "Listo para revisar", "dudas": "El editor tiene dudas", "error": "La edición no terminó", "espera": "En espera"}
    if resultado not in txt:
        raise ValueError(f"resultado desconocido: {resultado}")

    def fn():
        e, nueva = _entrada(sb, pieza)
        cambios = {"terminado": True, "resultado": resultado, "actualizado": ahora(),
                   "pasos": ((e.get("pasos") or []) + [{"hora": ahora(), "paso": txt[resultado]}])[-40:]}
        sb.guardar("ediciones", {**e, **cambios}, "pieza_id") if nueva else sb.cambiar("ediciones", cambios, pieza_id=pieza)
    con_cerrojo(fn)


def _ligera(video, destino):
    """La misma previa que la app Panel: en_directo.ligera() importada (sin cambiarla)."""
    sys.path.insert(0, str(EDITOR_DIR))
    antes, sys.dont_write_bytecode = sys.dont_write_bytecode, True   # no dejar cachés en la carpeta del editor
    try:
        import en_directo   # noqa: PLC0415
    finally:
        sys.path.pop(0)
        sys.dont_write_bytecode = antes
    en_directo.ligera(video, destino)
    return en_directo.duracion(destino)


def previa(sb, pieza, video, tipo="final", hacer_ligera=_ligera):
    video = Path(video).expanduser()
    if not video.exists():
        raise RuntimeError(f"no existe {video}")
    esp = espacio_de(sb, pieza)
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d) / "previa.mp4"
        seg = hacer_ligera(video, tmp)
        if tmp.stat().st_size > MAX_PREVIA:
            raise RuntimeError("la vista previa pasa de 50 MB (límite del plan gratuito): no se sube")
        datos = tmp.read_bytes()
    ruta = f"{esp}/{pieza}/{hashlib.sha1(datos).hexdigest()[:16]}.mp4"
    sb.subir(ruta, datos)

    def fn():
        e, nueva = _entrada(sb, pieza)
        anterior = e.get("previa")
        texto = {"corte": "Ya puedes ver el corte (sin acabar)", "montaje": "Montaje listo: lo revisa el director"}.get(tipo, "Vista previa del editado lista")
        cambios = {"previa": ruta, "previa_tipo": tipo, "previa_hora": ahora(), "previa_seg": seg, "actualizado": ahora(),
                   "pasos": ((e.get("pasos") or []) + [{"hora": ahora(), "paso": texto}])[-40:]}
        sb.guardar("ediciones", {**e, **cambios}, "pieza_id") if nueva else sb.cambiar("ediciones", cambios, pieza_id=pieza)
        if anterior and anterior != ruta:      # solo la última previa de cada pieza
            sb.borrar([anterior])
    con_cerrojo(fn)
    return ruta


def limpiar_previas(sb, espacio):
    """Previas de más de DIAS_PREVIA días: fuera del cubo (la fila de la edición se queda, sin previa)."""
    limite = datetime.now(timezone.utc) - timedelta(days=DIAS_PREVIA)
    viejas = [e for e in sb.leer("ediciones", "pieza_id,previa,previa_hora", espacio_id=espacio)
              if e.get("previa") and e.get("previa_hora") and datetime.fromisoformat(str(e["previa_hora"]).replace("Z", "+00:00")) < limite]
    if viejas:
        sb.borrar([e["previa"] for e in viejas])
        for e in viejas:
            sb.cambiar("ediciones", {"previa": None, "previa_tipo": None}, pieza_id=e["pieza_id"])
    return len(viejas)


def vuelta(sb, lanzar_trabajo=None, lanzar_chat=None):
    """Lo que hace el LaunchAgent cada 15 s: latido (como mucho cada 100 s), la cola en el estado del editor, limpieza (una
    vez por hora) y, aparte y cada uno con su cerrojo: el `chat` si hay preguntas a Claude (primero: así una edición de
    horas no lo retrasa) y el `trabajo` si hay algo que recoger o editar."""
    latido(sb)
    if hay_chat(sb) and not chat_en_marcha():
        (lanzar_chat or (lambda: _lanzar("chat")))()
    publicar_cola(sb)
    if hay_trabajo(sb) and not trabajo_en_marcha():
        (lanzar_trabajo or _lanzar_trabajo)()
    marca = CACHE / "limpieza"
    try:
        reciente = (datetime.now().timestamp() - marca.stat().st_mtime) < 3600
    except OSError:
        reciente = False
    if not reciente:
        n = sum(limpiar_previas(sb, e) for e in mis_espacios(sb))
        if n:
            log(f"previas viejas borradas: {n}")
        CACHE.mkdir(parents=True, exist_ok=True)
        marca.write_text(ahora())


# ================================================================== paso 2b: recoger brutos y editar lo pedido en el Estudio
def editor_de_siempre():
    """recoger_brutos.py importado SIN cambiarlo: sus PROMPT, director/montador/revisor, lanzar(), transcribir(), el juez…
    Se usan sus funciones puras; nunca las que escriben en la bóveda, en su cola o en la rama `editor` de la Panel."""
    global R
    if R is None:
        sys.path.insert(0, str(EDITOR_DIR))
        antes, sys.dont_write_bytecode = sys.dont_write_bytecode, True
        try:
            import recoger_brutos   # noqa: PLC0415
        finally:
            sys.path.pop(0)
            sys.dont_write_bytecode = antes
        R = recoger_brutos
    return R


COLS = "id,espacio_id,canal_id,titulo,formato,fase,fecha,idea,guion_gancho,guion_desarrollo,guion_cta,indicaciones,estilo,editar,editar_pedido,orden_edicion,bruto_ruta,bruto_url,version_actual,asignado_claude,editado_url"


def cola(sb, espacio):
    """Pedidos del Estudio por orden: el que pone el dueño con las flechas, luego por fecha de salida y por orden de pedido."""
    xs = sb.consulta("piezas", f"select={COLS}&espacio_id=eq.{espacio}&editar=in.(pedido,corregir)")
    return sorted(xs, key=lambda p: (p.get("orden_edicion") is None, p.get("orden_edicion") or 0, str(p.get("fecha") or "9999"), str(p.get("editar_pedido") or "")))


def publicar_cola(sb):
    """La cola va al estado del editor (la app la enseña también desde las piezas, así que esto es solo informativo)."""
    for e in mis_espacios(sb):
        ped = [{"pieza_id": p["id"], "titulo": p["titulo"], "tipo": "corrección" if p["editar"] == "corregir" else "edición", "bruto": bool(p.get("bruto_ruta"))}
               for p in cola(sb, e)]
        viejo = sb.uno("editor_estado", "pedidos", espacio_id=e) or {}
        if viejo.get("pedidos") != ped:
            sb.cambiar("editor_estado", {"pedidos": ped, "actualizado": ahora()}, espacio_id=e)


def entradas():
    """Brutos en la carpeta de entrada del Estudio: archivos sueltos (un bruto) y subcarpetas (varias tomas de un vídeo)."""
    if not ENTRADA.exists():
        return []
    ext = {".mov", ".mp4", ".m4v"}
    out = []
    for x in sorted(ENTRADA.iterdir()):
        if x.name.startswith("."):
            continue
        if x.is_dir():
            vs = sorted(v for v in x.rglob("*") if v.is_file() and v.suffix.lower() in ext and not any(y.startswith(".") for y in v.relative_to(x).parts))
            if vs:
                out.append((x, vs))
        elif x.suffix.lower() in ext:
            out.append((x, [x]))
    return out


def estables():
    """Solo lo que lleva ESTABLE segundos sin cambiar (Drive sigue subiendo los vídeos grandes un buen rato)."""
    vistos_f = CACHE / "vistos.json"
    try:
        vistos = json.loads(vistos_f.read_text())
    except (OSError, ValueError):
        vistos = {}
    nuevos, listos = {}, []
    for x, vs in entradas():
        firma = [[str(v), v.stat().st_size] for v in vs]
        k = str(x)
        antes = vistos.get(k) or {}
        desde = antes.get("desde") if antes.get("firma") == firma else datetime.now().timestamp()
        nuevos[k] = {"firma": firma, "desde": desde}
        if datetime.now().timestamp() - desde >= ESTABLE:
            listos.append((x, vs))
    CACHE.mkdir(parents=True, exist_ok=True)
    vistos_f.write_text(json.dumps(nuevos))
    return listos


def hay_trabajo(sb):
    if entradas():
        return True
    return any(p.get("bruto_ruta") for e in mis_espacios(sb) for p in cola(sb, e))


def _cerrojo_trabajo():
    CACHE.mkdir(parents=True, exist_ok=True)
    return open(CACHE / "trabajo.lock", "w")


def trabajo_en_marcha():
    f = _cerrojo_trabajo()
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(f, fcntl.LOCK_UN)
        return False
    except OSError:
        return True
    finally:
        f.close()


def _lanzar(orden):
    import subprocess   # noqa: PLC0415
    subprocess.Popen([sys.executable, str(Path(__file__).resolve()), orden], start_new_session=True,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)


def _lanzar_trabajo():
    _lanzar("trabajo")


def panel_ocupado():
    """¿Está el editor de siempre con algo (lo pedido en la Panel)? Se lee su estado (en_directo.py) sin tocarlo: el Mac
    hace las cosas de una en una, como hasta ahora, y lo de la Panel no espera por lo del Estudio más de una edición."""
    try:
        est = json.loads(PANEL_ESTADO.read_text())
        E = est.get("editor") or {}
        vivo = (datetime.now() - datetime.fromisoformat(E.get("latido") or "")).total_seconds() < PANEL_MUDO
        return vivo and E.get("que") in ("editando", "recogiendo", "identificando")
    except (OSError, ValueError, TypeError):
        return False


# ---------- recoger un bruto y unirlo a su pieza (el mismo juez que el editor de siempre) ----------
def candidatos(sb, tipo):
    """Piezas del Estudio sin bruto del mismo tipo (largo con largos; reel, clip o carrusel con reels) y aún sin aprobar."""
    xs = []
    for e in mis_espacios(sb):
        for p in sb.consulta("piezas", f"select={COLS}&espacio_id=eq.{e}&bruto_ruta=is.null&fase=in.(idea,guion,por_grabar,grabado,editando)"):
            if (tipo == "largo") == (p.get("formato") == "largo"):
                xs.append(p)
    return xs


def _como_fichas(piezas):
    """Las piezas con la forma (ruta, texto, propiedades) que esperan por_nombre() y juzgar() del editor de siempre."""
    out = {}
    for p in piezas:
        ruta = Path(f"{p['id']}.md")
        texto = f"---\nfase: {p.get('fase')}\n---\n# {p.get('titulo')}\n\n**Idea:** {(p.get('idea') or p.get('guion_gancho') or '').strip()[:400]}\n"
        out[ruta] = (ruta, texto, {"fase": p.get("fase")}, p)
    return out


def recoger_uno(sb, probar=False):
    """El primer bruto ya subido de «1 · Brutos ESTUDIO»: a su carpeta de trabajo, transcribe el principio, el juez dice de
    qué pieza es y se une (o, si no está claro, se crea una pieza nueva «Grabado» con la propuesta en la idea)."""
    R_ = editor_de_siempre()
    lista = estables()
    if not lista:
        return None
    x, vs = lista[0]
    tipo = "largo" if (R_.medidas(vs[0]) or (0, 1))[0] > (R_.medidas(vs[0]) or (0, 1))[1] else "reel"
    nombre = R_.limpio(x.stem if x.is_file() else x.name)
    if probar:
        log(f"[prueba] recogería {x.name} ({tipo}, {len(vs)} toma(s))")
        return x.name
    editor(sb, {"que": "recogiendo", "detalle": f"{x.name}", "evento": f"Recogiendo {x.name}"})
    # «Estudio - » delante: los editados del Estudio nunca se llaman como los de la Panel en «2 · Editados para revisar»
    # (borrar_viejas() borra las versiones anteriores por nombre: así nunca toca un editado de la Panel)
    trabajo = R_.libre(TRABAJO_DIR / ("Estudio - " + R_.seguro(nombre)))
    (trabajo / "bruto").mkdir(parents=True, exist_ok=True)
    import shutil   # noqa: PLC0415
    copias = []
    for v in vs:
        dest = trabajo / "bruto" / v.name
        shutil.copy2(v, dest)
        copias.append(dest)
    R_.USADOS.mkdir(parents=True, exist_ok=True)
    shutil.move(str(x), str(R_.libre(R_.USADOS / x.name)))   # el original, a «3 · Brutos ya usados» (como hace el editor)
    editor(sb, {"que": "identificando", "detalle": f"{x.name}"})
    tr = R_.transcribir_tomas(copias, trabajo, R_.ESCUCHAR[tipo]) if len(copias) > 1 else R_.transcribir(copias[0], trabajo, R_.ESCUCHAR[tipo])
    fichas = _como_fichas(candidatos(sb, tipo))
    cands = [f[:3] for f in fichas.values()]
    elegida, conf, d = R_.por_nombre(x.name, cands), 1.0, None
    if not elegida:
        d = R_.juzgar(tipo, x.name, tr, cands) or {}
        elegida, conf = d.get("ficha"), d.get("confianza") or 0
    pieza = fichas[elegida][3] if elegida in fichas and conf >= R_.CLARA else None
    if pieza:
        cambios = {"bruto_ruta": str(trabajo)}
        if pieza.get("fase") in ("idea", "guion", "por_grabar"):
            cambios["fase"] = "grabado"
        sb.cambiar("piezas", cambios, id=pieza["id"])
        editor(sb, {"que": "esperando", "detalle": "", "pieza_id": pieza["id"], "evento": f"Recogido {x.name} → «{pieza['titulo']}»"})
        return pieza["id"]
    # Sin pieza clara: una nueva en el primer espacio, «Grabado», en el canal que toque; si hubo propuesta, va en la idea
    esp = mis_espacios(sb)[0]
    plat = "youtube" if tipo == "largo" else "instagram"
    canal = next(iter(sb.consulta("canales", f"select=id&espacio_id=eq.{esp}&plataforma=eq.{plat}&activo=is.true&order=orden")), None)
    dudosa = fichas.get(elegida)[3] if elegida in fichas and conf >= R_.DUDOSA else None
    titulo = (d or {}).get("titulo") or R_.titulo_respaldo(nombre, tr.get("texto", ""))
    nueva = sb.insertar("piezas", {"espacio_id": esp, "canal_id": canal["id"] if canal else None, "titulo": titulo[:200], "formato": "largo" if tipo == "largo" else "reel",
                                   "fase": "grabado", "redes": ["youtube"] if tipo == "largo" else ["instagram", "shorts"], "bruto_ruta": str(trabajo),
                                   "idea": f"¿Es la grabación de «{dudosa['titulo']}»? El editor no está seguro: si lo es, pásale el bruto a esa pieza y borra esta." if dudosa else ""})
    editor(sb, {"que": "esperando", "detalle": "", "pieza_id": nueva.get("id"), "evento": f"Recogido {x.name} → pieza nueva «{titulo}»" + (" (¿es otra?)" if dudosa else "")})
    return nueva.get("id")


# ---------- editar lo pedido: director → montador → revisión, como recoger_brutos.editar() ----------
def ficha_de_trabajo(p, trabajo, corrs):
    """La «ficha» que leen el director y el montador (en la carpeta de trabajo, no en la bóveda): lo de la pieza del Estudio."""
    mm = lambda s: "—" if s is None else f"{int(s) // 60}:{int(s) % 60:02d}"   # noqa: E731
    f = trabajo / "ficha.md"
    f.write_text(
        f"---\npieza_id: {p['id']}\nformato: {p.get('formato')}\nestilo: {p.get('estilo') or ''}\neditar: {p.get('editar')}\n---\n\n"
        f"# {p.get('titulo')}\n\nFicha de una pieza del Estudio de contenido (la original vive en el Estudio, no en la bóveda).\n\n"
        f"**Idea:** {p.get('idea') or ''}\n\n## 🎬 Guion\n\n### Gancho\n\n{p.get('guion_gancho') or ''}\n\n{p.get('guion_desarrollo') or ''}\n\n"
        f"### CTA\n\n{p.get('guion_cta') or ''}\n\n### Indicaciones para el editor\n\n{p.get('indicaciones') or ''}\n\n## Correcciones\n\n"
        + "\n".join(f"- [ ] ({mm(c.get('minuto'))}) {c['texto']}" for c in corrs) + "\n")
    return f


def editar_pieza(sb, p, probar=False):
    """Edita una pieza del Estudio igual que recoger_brutos.editar() edita una ficha de la Panel: mismos PROMPT, mismo
    director (esfuerzo alto) → montador (medio) → revisión del director (alto, hasta 2 rondas de cambios), mismas skills y
    misma carpeta «2 · Editados para revisar». El progreso va al Estudio (directo_estudio.py), no a la rama de la Panel."""
    R_ = editor_de_siempre()
    import shutil   # noqa: PLC0415
    import time     # noqa: PLC0415
    trabajo = Path(p["bruto_ruta"])
    largo = p.get("formato") == "largo"
    corregir = p.get("editar") == "corregir"
    video = R_.video_en(trabajo) if trabajo.exists() else None
    if not video:
        sb.cambiar("piezas", {"editar": "error", "editor_dudas": f"No encuentro el bruto en {trabajo}."}, id=p["id"])
        return "error"
    corrs = sb.consulta("correcciones", f"select=id,minuto,texto&pieza_id=eq.{p['id']}&hecha=is.false&order=minuto.nullsfirst") if corregir else []
    nota = ficha_de_trabajo(p, trabajo, corrs)
    estilo = p.get("estilo") or R_.estilo_de(R_.limpio(video.name)) or ("el del perfil del canal" if largo else "el que toque (dedúcelo)")
    base = trabajo.name
    previas = R_.versiones(base)
    ultima = max([R_.version_de(x.name, base) or 0 for x in previas] + [int(p.get("version_actual") or 0)])
    salida = base + (f" v{ultima + 1}" if ultima else "")
    vn = f"v{ultima + 1}"
    dirv = trabajo / "direccion" / vn
    local = trabajo / "export" / f"{salida}.mp4"
    tr = trabajo / "transcripcion.json"
    quitar = R_.notas_al_editor(json.loads(tr.read_text()).get("segmentos", [])) if tr.exists() else []
    tomas = sorted((trabajo / "bruto").glob("*")) if (trabajo / "bruto").exists() else []
    tomas = [t for t in tomas if t.suffix.lower() in (".mov", ".mp4", ".m4v")]
    bruto = video if len(tomas) < 2 else (f"{len(tomas)} tomas del MISMO reel (Moha las subió juntas en una carpeta: hay que "
                                          f"juntarlas en un único reel): " + "; ".join(str(t) for t in tomas))
    prompt = (R_.PROMPT_LARGO if largo else R_.PROMPT).format(bruto=bruto, trabajo=trabajo, estilo=estilo, editados=R_.EDITADOS, salida=salida,
                                                              nota=nota, directo=DIRECTO_ESTUDIO, local=local)
    extra = ""
    if (p.get("indicaciones") or "").strip():
        extra += R_.EXTRA_INDICACIONES.format(indicaciones=p["indicaciones"].strip())
    if quitar:
        extra += R_.EXTRA_QUITAR.format(tramos="\n".join(f"- {R_.mmss(a)}-{R_.mmss(b)} del bruto: «{t}»" for t, a, b in quitar))
    if corregir:
        extra += R_.EXTRA_CORREGIR.format(trabajo=trabajo, anterior=previas[-1].name if previas else "(mira `export/` de la carpeta de trabajo)",
                                          correcciones="\n".join(f"- ({c.get('minuto') if c.get('minuto') is not None else '—'} s) {c['texto']}" for c in corrs) or "(sin texto)")
        extra += "\nEs una corrección: el plan dice SOLO qué cambia respecto a la versión anterior (lee los planes y revisiones de `" \
                 + str(trabajo / "direccion") + "`) y deja lo demás como estaba.\n"
    skill = ".claude/skills/editar-video-youtube" if largo else ".claude/skills/editar-reel"
    comun = dict(skill=skill, estilo=estilo, perfil=", y el perfil del canal en `canales/`" if largo else "", nota=nota, bruto=bruto,
                 trabajo=trabajo, ffdir=R_.FFMPEG.parent, py=R_.PY_TRANSCRIBIR, tr=R_.TRANSCRIBIR, directo=DIRECTO_ESTUDIO, plan=dirv / "PLAN.md",
                 local=local, dirv=dirv)
    if probar:
        log(f"[prueba] editaría «{p['titulo']}» ({'corrección' if corregir else 'edición'}) → {salida}.mp4\n" + R_.PROMPT_DIRECTOR.format(extra=extra, **comun))
        return "prueba"
    sb.cambiar("piezas", {"editar": "editando", "fase": "editando", "editor_dudas": ""}, id=p["id"])
    editor(sb, {"que": "editando", "detalle": f"{'Corrigiendo' if corregir else 'Editando'} «{p['titulo']}» ({vn})", "pieza_id": p["id"],
                "evento": f"{'Corrige' if corregir else 'Empieza'} «{p['titulo']}» ({vn})"})
    inicio(sb, p["id"], vn)
    t0 = time.time()
    dirv.mkdir(parents=True, exist_ok=True)
    preguntas = trabajo / "PREGUNTAS.md"
    hay_preguntas = lambda: preguntas.exists() and preguntas.stat().st_mtime >= t0 - 60   # noqa: E731
    codigo, salida_txt = R_.lanzar(R_.PROMPT_DIRECTOR.format(extra=extra, **comun), "high", 1 if largo else 0.5, 200)
    plan = dirv / "PLAN.md"
    veredicto, rev, ronda = None, None, 0
    if plan.exists() and not hay_preguntas():
        for ronda in range(3):
            pm = prompt + extra + R_.EXTRA_PLAN.format(plan=plan)
            if rev:
                pm += R_.EXTRA_RONDA.format(local=local, rev=rev, directo=DIRECTO_ESTUDIO, nota=nota)
            codigo, salida_txt = R_.lanzar(pm, "medium", 10 if largo else 4, 900 if largo else 300)
            if hay_preguntas() or not (local.exists() and local.stat().st_mtime >= t0 - 60):
                break
            _previa_segura(sb, p["id"], local, "montaje")
            prev = rev
            rev = dirv / f"REVISION_{ronda + 1}.md"
            R_.lanzar(R_.PROMPT_REVISOR.format(rev=rev, n=ronda + 1, ronda="" if not ronda else f" ({ronda + 1}.ª)",
                                               previas=f" Revisión anterior: `{prev}`." if prev else "", **comun), "high", 1 if largo else 0.5, 200)
            veredicto = "aprobado" if rev.exists() and rev.read_text().lstrip().upper().startswith("VEREDICTO: APROBADO") else "cambios"
            log(f"«{p['titulo']}»: revisión {ronda + 1} del director: {veredicto}")
            if veredicto == "aprobado" or not rev.exists():
                break
        if local.exists() and local.stat().st_mtime >= t0 - 60 and not hay_preguntas():
            R_.EDITADOS.mkdir(parents=True, exist_ok=True)
            shutil.copy(local, R_.EDITADOS / f"{salida}.mp4")
    elif not plan.exists() and not hay_preguntas():
        salida_txt = "el director no dejó el plan. " + (salida_txt or "")
    final = R_.EDITADOS / f"{salida}.mp4"
    if final.exists() and final.stat().st_mtime >= t0 - 60:
        url = R_.enlace_drive(final) or ""
        R_.borrar_viejas(base, final)
        n = int(p.get("version_actual") or 0) + 1
        rv = (" · el director lo aprobó" + (f" tras {ronda} ronda(s) de cambios" if ronda else "")) if veredicto == "aprobado" else \
             " · el director aún pedía cambios tras 2 rondas" if veredicto == "cambios" else ""
        if url.startswith("https://"):
            sb.insertar("versiones", {"pieza_id": p["id"], "n": n, "url": url, "nota": f"Editor del Mac ({vn}){rv}"})
        sb.cambiar("piezas", {"editar": "hecho", "fase": "para_revisar", "version_actual": n, **({"editado_url": url} if url.startswith("https://") else {}),
                              "editor_dudas": "" if url.startswith("https://") else f"El editado está en «2 · Editados para revisar/{final.name}», pero Drive aún no me ha dado su enlace."}, id=p["id"])
        if corrs:
            sb.cambiar_q("correcciones", {"hecha": True, "hecha_en": ahora()}, f"pieza_id=eq.{p['id']}&hecha=is.false")
        _previa_segura(sb, p["id"], final, "final")
        fin(sb, p["id"], "hecho")
        editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"{'Corregido' if corregir else 'Editado'} «{p['titulo']}» ({vn})"})
        return "hecho"
    if hay_preguntas():
        sb.cambiar("piezas", {"editar": "dudas", "fase": "grabado", "editor_dudas": preguntas.read_text().strip()[:4000]}, id=p["id"])
        fin(sb, p["id"], "dudas")
        editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"«{p['titulo']}»: el editor tiene dudas"})
        return "dudas"
    vuelta_ = R_.limite_en(salida_txt)
    if vuelta_:   # límite de uso de Claude: el mismo aviso que usa el editor de siempre (es la misma cuenta)
        R_.LIMITE.write_text(str(vuelta_.timestamp()))
        sb.cambiar("piezas", {"editar": "corregir" if corregir else "pedido", "editor_dudas": f"En espera: Claude llegó al límite de uso; sigue sola a partir de las {vuelta_:%H:%M}."}, id=p["id"])
        paso(sb, p["id"], f"En espera: límite de uso de Claude, sigue a las {vuelta_:%H:%M}")
        fin(sb, p["id"], "espera")
        editor(sb, {"que": "esperando", "detalle": f"Límite de uso de Claude hasta las {vuelta_:%H:%M}", "pieza_id": None})
        return "espera"
    ult = next((x.strip() for x in reversed((salida_txt or "").splitlines()) if x.strip()), "")
    sb.cambiar("piezas", {"editar": "error", "fase": "grabado", "editor_dudas": f"La edición no terminó ({codigo}). {ult[:300]}".strip()}, id=p["id"])
    fin(sb, p["id"], "error")
    editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"«{p['titulo']}»: la edición no terminó"})
    return "error"


def _previa_segura(sb, pieza, video, tipo):
    try:
        previa(sb, pieza, video, tipo)
    except Exception as e:   # noqa: BLE001  la previa nunca para la edición
        log(f"previa {tipo} de {pieza}: {e!r}")


def siguiente(sb):
    """El siguiente pedido con bruto, por el orden de la cola, del primer espacio que tenga alguno."""
    for e in mis_espacios(sb):
        for p in cola(sb, e):
            if p.get("bruto_ruta"):
                return p
    return None


def trabajo(sb, probar=False):
    """Lo lanza `vuelta` aparte. De uno en uno (cerrojo). Primero recoge un bruto; luego edita el siguiente pedido, si el
    editor de siempre no está ocupado con lo de la Panel y no estamos en el límite de uso de Claude."""
    f = _cerrojo_trabajo()
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        return "ocupado"
    try:
        R_ = editor_de_siempre()
        try:
            recoger_uno(sb, probar)
        except Exception as e:   # noqa: BLE001
            log(f"recoger: {e!r}")
            editor(sb, {"que": "esperando", "detalle": "", "evento": f"No pude recoger un bruto: {str(e)[:150]}"})
        p = siguiente(sb)
        if not p:
            return "nada"
        marca = CACHE / "esperando-panel"
        if panel_ocupado():
            if not marca.exists():   # se apunta una vez por espera, no cada 30 s
                log("el editor de siempre está ocupado con lo de la Panel: espero")
                marca.write_text(ahora())
            return "panel"
        marca.unlink(missing_ok=True)
        lim = R_.en_limite()
        if lim:
            return f"límite hasta {lim:%H:%M}"
        return editar_pieza(sb, p, probar)
    finally:
        fcntl.flock(f, fcntl.LOCK_UN)
        f.close()


# ================================================================== paso 2c: el chat con Claude
# Como el chat de la Panel (recoger_brutos.py: PROMPT_CHAT, responder_chat, chat_aparte), pero las preguntas llegan del
# Estudio (mensajes con a_claude) y Claude NO escribe en Supabase: deja un acciones.json que este trabajador comprueba (solo
# lo que el dueño podría hacer en la app) y aplica. Nunca: publicar, escribir a nadie, borrar piezas ni tocar la Panel.
PROMPT_CHAT_ESTUDIO = """Eres Claude, el ayudante de contenido de Moha (@mohadietista), y le respondes en el CHAT de su app \
«Estudio de contenido». Te escribe desde el móvil: contesta como en un chat, corto, claro, en español, sin tablas. Sigue el \
CLAUDE.md de la bóveda (y, si escribes con su voz, el Perfil de voz de `07 Sistema/mohadietista/`).

Conversación: {donde}. Lo último que te ha escrito es el final de esta conversación:
---
{conversacion}
---
{contexto}
Puedes ACTUAR, no solo responder. NO escribas en Supabase ni en la app: pon lo que haya que hacer en `{acciones}`, un JSON con \
una lista de acciones; el Mac lo comprueba y lo aplica, y Moha verá una línea por cada una. Acciones (los id son los de arriba):
- {{"tipo": "correccion", "pieza_id": "…", "minuto": "0:12" o null, "texto": "…"}}: solo en piezas «para_revisar»; la pieza \
vuelve a editarse con ellas si la editó el Mac.
- {{"tipo": "indicaciones", "pieza_id": "…", "texto": "…", "modo": "añadir" o "sustituir"}}
- {{"tipo": "mandar_a_editar", "pieza_id": "…", "estilo": "natural|lista|clon|testimonio|pizarra" o ""}}: la edita el editor del Mac.
- {{"tipo": "aprobar", "pieza_id": "…"}}: solo piezas «para_revisar», y solo si Moha lo pide claramente.
- {{"tipo": "mover", "pieza_id": "…", "fecha": "AAAA-MM-DD" o null, "hora": "HH:MM" o null}}
- {{"tipo": "ordenar_cola", "orden": ["id", "id", …]}}: el orden de edición (solo piezas que ya están en la cola).
- {{"tipo": "crear_pieza", "titulo": "…", "formato": "reel|largo|carrusel|clip", "canal_id": "…", "fase": "idea|guion|por_grabar", \
"fecha": "AAAA-MM-DD" o null, "hora": "HH:MM" o null, "idea": "…", "guion_gancho": "…", "guion_desarrollo": "…", "guion_cta": "…"}}
- {{"tipo": "campo", "pieza_id": "…", "campo": "titulo|idea|guion_gancho|guion_desarrollo|guion_cta|formato", "valor": "…"}}
Si no hay nada que hacer, no crees el archivo (o deja []). No publiques ni programes en redes, no escribas a nadie, no borres \
piezas, no toques la app Panel ni su rama `editor`, ni claves, ni datos de clientes. Si algo necesita su decisión, pregúntaselo. \
No inventes lo que no sepas: míralo (la bóveda está a tu alcance: criterio de edición, sistema de contenido semanal…). Las \
decisiones y el criterio de Moha, con su frase literal, donde dice el CLAUDE.md.

Escribe tu respuesta para el chat en `{respuesta}`: solo el texto que verá Moha (lo que vas a hacer y, si hace falta, una \
pregunta). No repitas la lista de acciones: el Mac añade una línea por cada una que aplique.
"""
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
ESTILOS = ("", "natural", "lista", "clon", "testimonio", "pizarra")
FORMATOS = ("reel", "largo", "carrusel", "clip")
CAMPOS_CHAT = ("titulo", "idea", "guion_gancho", "guion_desarrollo", "guion_cta", "formato")
MAX_ACCIONES = 30


def _cerrojo_chat():
    CACHE.mkdir(parents=True, exist_ok=True)
    return open(CACHE / "chat.lock", "w")


def chat_en_marcha():
    f = _cerrojo_chat()
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(f, fcntl.LOCK_UN)
        return False
    except OSError:
        return True
    finally:
        f.close()


def preguntas(sb, estado="pendiente"):
    out = []
    for e in mis_espacios(sb):
        out += sb.consulta("mensajes", f"select=id,espacio_id,pieza_id,autor_id,texto,creado&espacio_id=eq.{e}&a_claude=is.true&claude_estado=eq.{estado}&order=creado")
    return out


def hay_chat(sb):
    return bool(preguntas(sb))


def _mmss(seg):
    return "—" if seg is None else f"{int(seg) // 60}:{int(seg) % 60:02d}"


def _minuto(v):
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)) and v >= 0:
        return int(round(v))
    m = re.fullmatch(r"\s*(\d{1,3})(?::(\d{1,2}))?\s*", str(v))
    if not m:
        raise ValueError(f"minuto no válido: {v}")
    return int(m.group(1)) * 60 + int(m.group(2)) if m.group(2) is not None else int(m.group(1))


def _fecha_ok(f):
    if f is None:
        return None
    try:
        return datetime.strptime(str(f), "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        raise ValueError(f"fecha no válida: {f}") from None


def _hora_ok(h):
    if h in (None, ""):
        return None
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(h)):
        raise ValueError(f"hora no válida: {h}")
    return str(h)


def _fecha_txt(f):
    try:
        d = datetime.strptime(str(f), "%Y-%m-%d")
        return f"{DIAS[d.weekday()]} {d:%d-%m}"
    except ValueError:
        return str(f)


def contexto_chat(sb, esp, pieza_id):
    """Lo que necesita saber Claude, ya preparado (como hace el chat de la Panel desde el 20-12-2026)."""
    hoy = datetime.now()
    partes = [f"Hoy es {DIAS[hoy.weekday()]} {hoy:%d-%m-%Y, %H:%M}."]
    espacio = sb.uno("espacios", "nombre", id=esp) or {}
    canales = sb.consulta("canales", f"select=id,nombre,plataforma,cuenta,activo&espacio_id=eq.{esp}&order=orden")
    nombre_canal = {c["id"]: f"{c['nombre']} ({c['plataforma']})" for c in canales}
    partes.append(f"Espacio: {espacio.get('nombre', '')}. Canales: " + "; ".join(f"{c['nombre']} · {c['plataforma']} · id {c['id']}" for c in canales if c.get("activo", True)))
    est = sb.uno("editor_estado", "que,detalle,pieza_id", espacio_id=esp) or {}
    if est:
        partes.append(f"Editor del Mac ahora: {est.get('que')} {est.get('detalle') or ''}")
    cl = cola(sb, esp)
    partes.append("Cola de edición (en orden): " + ("; ".join(f"{i}. {p['titulo']} ({p['editar']}, id {p['id']})" for i, p in enumerate(cl, 1)) or "vacía"))
    desde, hasta = hoy.strftime("%Y-%m-%d"), (hoy + timedelta(days=14)).strftime("%Y-%m-%d")
    prox = sb.consulta("piezas", f"select=id,titulo,formato,fase,fecha,hora,canal_id,editar&espacio_id=eq.{esp}&and=(fecha.gte.{desde},fecha.lte.{hasta})&order=fecha,hora")
    revisar = sb.consulta("piezas", f"select=id,titulo,formato,fase,fecha,hora,canal_id,editar&espacio_id=eq.{esp}&fase=in.(grabado,editando,para_revisar)")
    vistas, filas = set(), []
    for p in prox + revisar:
        if p["id"] in vistas:
            continue
        vistas.add(p["id"])
        filas.append(f"- {p['titulo']} · {p.get('formato')} · {nombre_canal.get(p.get('canal_id'), 'sin canal')} · fase {p['fase']} · "
                     f"{_fecha_txt(p['fecha']) + (' ' + p['hora'] if p.get('hora') else '') if p.get('fecha') else 'sin fecha'}"
                     f"{' · editar ' + p['editar'] if p.get('editar') else ''} · id {p['id']}")
    partes.append("Piezas de las próximas 2 semanas y las que están en edición o revisión:\n" + ("\n".join(filas) or "(ninguna)"))
    if pieza_id:
        p = sb.uno("piezas", "*", id=pieza_id) or {}
        campos = ("titulo", "formato", "fase", "fecha", "hora", "redes", "estilo", "editar", "editor_dudas", "idea", "guion_gancho",
                  "guion_desarrollo", "guion_cta", "indicaciones", "bruto_url", "editado_url", "publicado_url", "version_actual", "asignado_claude")
        ficha = "\n".join(f"{k}: {p.get(k)}" for k in campos if p.get(k) not in (None, "", []))
        partes.append(f"La pieza de este chat (id {pieza_id}, canal {nombre_canal.get(p.get('canal_id'), 'sin canal')}):\n```\n{ficha[:14000]}\n```")
        vers = sb.consulta("versiones", f"select=n,url,nota,creado&pieza_id=eq.{pieza_id}&order=n")
        if vers:
            partes.append("Versiones: " + "; ".join(f"v{v['n']} {v.get('nota') or ''} ({v['url']})" for v in vers))
        corrs = sb.consulta("correcciones", f"select=version,minuto,texto,hecha&pieza_id=eq.{pieza_id}&order=version,minuto")
        if corrs:
            partes.append("Correcciones:\n" + "\n".join(f"- v{c['version']} {_mmss(c.get('minuto'))} {'[hecha]' if c.get('hecha') else '[por hacer]'} {c['texto']}" for c in corrs))
        ed = sb.uno("ediciones", "pasos,terminado,resultado", pieza_id=pieza_id)
        if ed:
            partes.append("Edición en el Mac: " + ("terminada (" + str(ed.get("resultado")) + ")" if ed.get("terminado") else "en marcha") + ". Pasos: "
                          + "; ".join(x.get("paso", "") for x in (ed.get("pasos") or [])[-12:]))
        if p.get("bruto_ruta"):
            trabajo_ = Path(p["bruto_ruta"])
            partes.append(f"Carpeta de trabajo del vídeo: `{trabajo_}` (NOTAS.md, export/, direccion/ con PLAN y REVISION).")
            notas = trabajo_ / "NOTAS.md"
            if notas.exists():
                partes.append("NOTAS.md del editor:\n```\n" + notas.read_text()[:6000] + "\n```")
    return "\n\n".join(partes) + "\n"


def conversacion(sb, esp, pieza_id):
    filtro = f"pieza_id=eq.{pieza_id}" if pieza_id else "pieza_id=is.null"
    ms = sb.consulta("mensajes", f"select=autor_id,texto,creado,de_claude&espacio_id=eq.{esp}&{filtro}&order=creado.desc&limit=60")[::-1]
    ids = sorted({m["autor_id"] for m in ms if m.get("autor_id")})
    nombres = {x["id"]: x["nombre"] for x in sb.consulta("perfiles", f"select=id,nombre&id=in.({','.join(ids)})")} if ids else {}
    linea = lambda m: f"{'Claude' if m.get('de_claude') else nombres.get(m.get('autor_id'), 'Moha')} ({str(m.get('creado'))[5:16].replace('T', ' ')}): {m['texto']}"   # noqa: E731
    return "\n".join(linea(m) for m in ms)


def aplicar_acciones(sb, esp, autor, acciones):
    """Comprueba y aplica lo que dejó Claude. Solo lo que el dueño podría hacer en la app, solo en su espacio. Devuelve las
    líneas para el chat («✓ …» lo hecho, «✗ …» lo que no pasó la comprobación y por qué)."""
    if not isinstance(acciones, list):
        return ["✗ No he entendido la lista de acciones: no he cambiado nada."]
    lineas, corregidas = [], {}

    def pieza(pid):
        p = sb.uno("piezas", "*", id=pid, espacio_id=esp) if pid else None
        if not p:
            raise ValueError("esa pieza no es de este espacio")
        return p

    for a in acciones[:MAX_ACCIONES]:
        tipo = a.get("tipo") if isinstance(a, dict) else None
        try:
            if tipo == "correccion":
                p = pieza(a.get("pieza_id"))
                if p["fase"] != "para_revisar":
                    raise ValueError("solo se corrige lo que está «Para revisar»")
                texto = str(a.get("texto") or "").strip()[:4000]
                if not texto:
                    raise ValueError("la corrección está vacía")
                minuto = _minuto(a.get("minuto"))
                sb.insertar("correcciones", {"pieza_id": p["id"], "version": p["version_actual"], "minuto": minuto, "texto": texto, "autor_id": autor})
                corregidas[p["id"]] = p
                lineas.append(f"✓ Corrección añadida en {_mmss(minuto)} («{p['titulo']}»)")
            elif tipo == "indicaciones":
                p = pieza(a.get("pieza_id"))
                texto = str(a.get("texto") or "").strip()
                if not texto:
                    raise ValueError("las indicaciones están vacías")
                nuevo = texto if a.get("modo") == "sustituir" or not (p.get("indicaciones") or "").strip() else p["indicaciones"].rstrip() + "\n" + texto
                sb.cambiar("piezas", {"indicaciones": nuevo[:8000]}, id=p["id"])
                lineas.append(f"✓ Indicaciones {'cambiadas' if a.get('modo') == 'sustituir' else 'añadidas'} («{p['titulo']}»)")
            elif tipo == "mandar_a_editar":
                p = pieza(a.get("pieza_id"))
                estilo = str(a.get("estilo") or "")
                if estilo not in ESTILOS:
                    raise ValueError(f"no conozco el estilo «{estilo}»")
                if p.get("editar") == "editando":
                    raise ValueError("ya se está editando")
                if p["fase"] in ("para_revisar", "listo", "programado", "publicado"):
                    raise ValueError("ya está editada: corrígela o apruébala")
                cambios = {"editar": "corregir" if p.get("editar") == "corregir" else "pedido", "editar_pedido": ahora(), "editor_dudas": "",
                           "asignado_claude": True, "asignado_a": None}
                if estilo:
                    cambios["estilo"] = estilo
                if (p.get("bruto_ruta") or p.get("bruto_url")) and p["fase"] in ("idea", "guion", "por_grabar"):
                    cambios["fase"] = "grabado"
                sb.cambiar("piezas", cambios, id=p["id"])
                lineas.append(f"✓ Mandada a editar «{p['titulo']}»" + (f" (estilo {estilo})" if estilo else "") + ("" if p.get("bruto_ruta") else " · espera el bruto"))
            elif tipo == "aprobar":
                p = pieza(a.get("pieza_id"))
                if p["fase"] != "para_revisar":
                    raise ValueError("solo se aprueba lo que está «Para revisar»")
                sb.cambiar("piezas", {"fase": "listo", **({"editar": "aprobado"} if p.get("editar") else {})}, id=p["id"])
                lineas.append(f"✓ Aprobada «{p['titulo']}»: pasa a Listo")
            elif tipo == "mover":
                p = pieza(a.get("pieza_id"))
                cambios = {}
                if "fecha" in a:
                    cambios["fecha"] = _fecha_ok(a.get("fecha"))
                if "hora" in a:
                    cambios["hora"] = _hora_ok(a.get("hora"))
                if not cambios:
                    raise ValueError("no dice ni fecha ni hora")
                sb.cambiar("piezas", cambios, id=p["id"])
                f, h = cambios.get("fecha", p.get("fecha")), cambios.get("hora", p.get("hora"))
                lineas.append(f"✓ «{p['titulo']}» " + (f"al {_fecha_txt(f)}" if f else "sin fecha") + (f" a las {h}" if h else ""))
            elif tipo == "ordenar_cola":
                orden = [str(x) for x in (a.get("orden") or [])]
                en_cola = {p["id"] for p in cola(sb, esp)}
                if not orden or len(set(orden)) != len(orden) or not set(orden) <= en_cola:
                    raise ValueError("solo se ordenan piezas que ya están en la cola")
                for p in sb.consulta("piezas", f"select=id,orden_edicion&espacio_id=eq.{esp}&orden_edicion=not.is.null"):
                    if p["id"] not in orden:
                        sb.cambiar("piezas", {"orden_edicion": None}, id=p["id"])
                for i, pid in enumerate(orden, 1):
                    sb.cambiar("piezas", {"orden_edicion": i}, id=pid)
                lineas.append(f"✓ Cola reordenada ({len(orden)} {'pieza' if len(orden) == 1 else 'piezas'})")
            elif tipo == "crear_pieza":
                titulo = str(a.get("titulo") or "").strip()[:200]
                if not titulo:
                    raise ValueError("falta el título")
                formato = a.get("formato") or "reel"
                if formato not in FORMATOS:
                    raise ValueError(f"no conozco el formato «{formato}»")
                fase = a.get("fase") or "idea"
                if fase not in ("idea", "guion", "por_grabar"):
                    raise ValueError("una pieza nueva empieza en idea, guion o por grabar")
                activos = sb.consulta("canales", f"select=id,plataforma&espacio_id=eq.{esp}&activo=is.true")
                canal = next((c for c in activos if c["id"] == a.get("canal_id")), None)
                if activos and not canal:
                    raise ValueError("elige uno de los canales activos del espacio")
                redes = {"youtube": ["youtube"], "instagram": ["instagram", "shorts"], "tiktok": ["tiktok"]}.get((canal or {}).get("plataforma"), [])
                nueva = sb.insertar("piezas", {"espacio_id": esp, "canal_id": canal["id"] if canal else None, "titulo": titulo, "formato": formato, "fase": fase,
                                               "fecha": _fecha_ok(a.get("fecha")), "hora": _hora_ok(a.get("hora")), "redes": redes, "creado_por": autor,
                                               **{k: str(a.get(k) or "")[:8000] for k in ("idea", "guion_gancho", "guion_desarrollo", "guion_cta")}})
                lineas.append(f"✓ Pieza nueva «{titulo}»" + (f" para el {_fecha_txt(nueva.get('fecha'))}" if nueva and nueva.get("fecha") else ""))
            elif tipo == "campo":
                p = pieza(a.get("pieza_id"))
                campo, valor = a.get("campo"), str(a.get("valor") if a.get("valor") is not None else "")
                if campo not in CAMPOS_CHAT:
                    raise ValueError(f"el campo «{campo}» no se cambia desde el chat")
                if campo == "formato" and valor not in FORMATOS:
                    raise ValueError(f"no conozco el formato «{valor}»")
                if campo == "titulo" and not valor.strip():
                    raise ValueError("el título no puede quedar vacío")
                sb.cambiar("piezas", {campo: valor.strip()[:200] if campo == "titulo" else valor[:8000]}, id=p["id"])
                lineas.append(f"✓ {campo.replace('_', ' ').capitalize()} cambiado («{p['titulo']}»)")
            else:
                raise ValueError(f"no sé hacer «{tipo}» desde el chat")
        except ValueError as e:
            lineas.append(f"✗ No he podido: {e}" + (f" ({tipo})" if tipo else ""))
    for p in corregidas.values():   # como corregir(): vuelve a editarse; si la editó el Mac desde el Estudio, a su cola
        cambios = {"fase": "editando"}
        if p.get("asignado_claude") and p.get("editar"):
            cambios.update(editar="corregir", editar_pedido=ahora())
        sb.cambiar("piezas", cambios, id=p["id"])
    if len(acciones) > MAX_ACCIONES:
        lineas.append(f"✗ Solo aplico {MAX_ACCIONES} acciones de una vez: el resto, pídemelas otra vez.")
    return lineas


def responder_hilo(sb, esp, pieza_id, pendientes, probar=False):
    """Contesta un hilo (el chat de una pieza o el general) con todas sus preguntas pendientes a la vez."""
    R_ = editor_de_siempre()
    ids = [m["id"] for m in pendientes]
    autor = pendientes[-1].get("autor_id")
    rol = (sb.uno("miembros", "rol", espacio_id=esp, usuario_id=autor) or {}).get("rol") if autor else None
    filtro_ids = f"id=in.({','.join(ids)})"
    if rol != "dueno" or not autor or autor != dueno_id():   # solo contesta al dueño fijado (auditoría C1/C2, 21-12-2026)
        sb.cambiar_q("mensajes", {"claude_estado": "error"}, filtro_ids)
        return "sin permiso"
    donde = (f"el chat de la pieza «{(sb.uno('piezas', 'titulo', id=pieza_id) or {}).get('titulo', '')}» (id {pieza_id})" if pieza_id
             else "el chat GENERAL del espacio: organizar el calendario, el orden de edición y el contenido de la semana")
    conv, ctx = conversacion(sb, esp, pieza_id), contexto_chat(sb, esp, pieza_id)
    if probar:
        log(f"[prueba] respondería en {donde}:\n{conv[-500:]}")
        return "prueba"
    sb.cambiar_q("mensajes", {"claude_estado": "pensando"}, filtro_ids)   # la app enseña «Claude está escribiendo…»
    with tempfile.TemporaryDirectory(prefix="estudio-chat-") as td:
        resp, acc = Path(td) / "respuesta.md", Path(td) / "acciones.json"
        codigo, salida = R_.lanzar(PROMPT_CHAT_ESTUDIO.format(donde=donde, conversacion=conv, contexto=ctx, respuesta=resp, acciones=acc), "medium", 0.4, 80)
        texto = resp.read_text().strip() if resp.exists() else ""
        acciones, mal = [], ""
        if acc.exists() and acc.read_text().strip():
            try:
                acciones = json.loads(acc.read_text())
            except ValueError:
                mal = "✗ La lista de acciones no era válida: no he cambiado nada."
    if not texto and not acciones:
        sb.cambiar_q("mensajes", {"claude_estado": "error"}, filtro_ids)
        log(f"chat sin respuesta ({codigo}): {str(salida)[-200:]}")
        return "error"
    lineas = aplicar_acciones(sb, esp, autor, acciones) if acciones else []
    if mal:
        lineas.append(mal)
    cuerpo = (texto + ("\n\n" + "\n".join(lineas) if lineas else "")).strip()
    sb.insertar("mensajes", {"espacio_id": esp, "pieza_id": pieza_id, "texto": cuerpo[:4000], "de_claude": True})
    sb.cambiar_q("mensajes", {"claude_estado": "hecho"}, filtro_ids)
    return "hecho"


def chat(sb, probar=False):
    """Lo lanza `vuelta` aparte, con su cerrojo (independiente del de `trabajo`: una edición larga no lo retrasa)."""
    f = _cerrojo_chat()
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return "ocupado"
    try:
        # Si el chat anterior se cortó (Mac dormido, cierre), lo que quedó «pensando» vuelve a la cola
        huerfanas = [m["id"] for m in preguntas(sb, "pensando")]
        if huerfanas and not probar:
            sb.cambiar_q("mensajes", {"claude_estado": "pendiente"}, f"id=in.({','.join(huerfanas)})")
        hilos = {}
        for m in preguntas(sb):
            hilos.setdefault((m["espacio_id"], m.get("pieza_id")), []).append(m)
        res = []
        for (esp, pid), ms in hilos.items():
            try:
                res.append(responder_hilo(sb, esp, pid, ms, probar))
            except Exception as e:   # noqa: BLE001  un hilo que falla no para los demás
                log(f"chat {pid or 'general'}: {e!r}")
                sb.cambiar_q("mensajes", {"claude_estado": "error"}, f"id=in.({','.join(m['id'] for m in ms)})")
                res.append("error")
        return ", ".join(res) or "nada"
    finally:
        fcntl.flock(f, fcntl.LOCK_UN)
        f.close()


def ver(sb, espacio=None):
    for e in [espacio] if espacio else mis_espacios(sb):
        print(json.dumps({"espacio": e, "editor": sb.uno("editor_estado", espacio_id=e),
                          "ediciones": sb.leer("ediciones", "pieza_id,version,terminado,resultado,previa,actualizado", espacio_id=e)},
                         ensure_ascii=False, indent=1, default=str))


def comprobar(sb):
    esps = mis_espacios(sb)
    print(f"Clave: leída de {CLAVE} (no se enseña). Proyecto: {sb.url}")
    print(f"Espacios de {DUENO}: {len(esps)}")
    for e in esps:
        nombre = (sb.uno("espacios", "nombre", id=e) or {}).get("nombre")
        print(f"  {nombre} ({e}): estado del editor {'sí' if sb.uno('editor_estado', 'espacio_id', espacio_id=e) else 'todavía no'}")


def main(a, transporte=None):
    orden = a[0] if a else ""
    if orden not in ("vuelta", "latido", "editor", "inicio", "paso", "previa", "fin", "ver", "comprobar", "trabajo", "cola", "chat"):
        print(__doc__)
        return 0
    try:
        sb = cliente(transporte)
    except SinClave as e:
        # Sin clave no se hace nada. El aviso va al registro como mucho una vez por hora (el LaunchAgent llama cada 15 s).
        marca = CACHE / "aviso-sin-clave"
        try:
            reciente = (datetime.now().timestamp() - marca.stat().st_mtime) < 3600
        except OSError:
            reciente = False
        if not reciente:
            log(str(e))
            CACHE.mkdir(parents=True, exist_ok=True)
            marca.write_text(ahora())
        print(e, file=sys.stderr)
        return 2
    try:
        if orden == "vuelta":
            vuelta(sb)
        elif orden == "latido":
            latido(sb, forzar=True)
        elif orden == "editor":
            editor(sb, a[1], a[2] if len(a) > 2 else None)
        elif orden == "inicio":
            inicio(sb, a[1], a[2] if len(a) > 2 else None)
        elif orden == "paso":
            paso(sb, a[1], " ".join(a[2:]))
        elif orden == "previa":
            previa(sb, a[1], a[2], a[3] if len(a) > 3 else "final")
        elif orden == "fin":
            fin(sb, a[1], a[2] if len(a) > 2 else "hecho")
        elif orden == "ver":
            ver(sb, a[1] if len(a) > 1 else None)
        elif orden == "comprobar":
            comprobar(sb)
        elif orden == "trabajo":
            print(trabajo(sb, probar="--probar" in a))
        elif orden == "chat":
            print(chat(sb, probar="--probar" in a))
        elif orden == "cola":
            for e in mis_espacios(sb):
                for i, p in enumerate(cola(sb, e), 1):
                    print(f"{i}. {p['titulo']} · {p['editar']} · {'con bruto' if p.get('bruto_ruta') else 'esperando el bruto'}")
    except Exception as e:   # noqa: BLE001  nunca para una edición
        log(f"{orden}: {e!r}")
        if orden in ("ver", "comprobar", "cola", "trabajo", "chat"):
            print(f"Falla: {e}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

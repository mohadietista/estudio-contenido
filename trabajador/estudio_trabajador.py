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

Uso (el LaunchAgent llama a `vuelta` cada 30 s; el Claude que edita, a los demás):
  python3 estudio_trabajador.py vuelta                      latido de cada espacio de Moha y limpieza de previas viejas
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
def mis_espacios(sb):
    if os.environ.get("ESTUDIO_ESPACIOS"):
        return [x for x in os.environ["ESTUDIO_ESPACIOS"].split(",") if x]
    filas = sb.leer("miembros", "espacio_id", email=DUENO, rol="dueno")
    return sorted({f["espacio_id"] for f in filas})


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


def vuelta(sb):
    """Lo que hace el LaunchAgent cada 30 s en el paso 2a: latido y limpieza (una vez por hora). Los pedidos llegan en el 2b."""
    latido(sb)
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
    if orden not in ("vuelta", "latido", "editor", "inicio", "paso", "previa", "fin", "ver", "comprobar"):
        print(__doc__)
        return 0
    try:
        sb = cliente(transporte)
    except SinClave as e:
        # Sin clave no se hace nada. El aviso va al registro como mucho una vez por hora (el LaunchAgent llama cada 30 s).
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
    except Exception as e:   # noqa: BLE001  nunca para una edición
        log(f"{orden}: {e!r}")
        if orden in ("ver", "comprobar"):
            print(f"Falla: {e}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

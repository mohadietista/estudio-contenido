"""Lo que la persona tiene en SU carpeta de edición, para que «Mandar a editar» y su Claude sean el mismo editor (0.23.0).

Moha: «conteniOS es la parte gráfica o la interfaz de su claude». Aquí se leen sus reglas, sus guías y sus skills, y se ejecutan SUS
herramientas (su montador). Claude sigue sin terminal: deja las órdenes escritas en `ordenes.json` y este programa ejecuta solo lo que la
persona ha registrado, dentro de la carpeta de esa edición. En Windows, Claude Code no tiene sandbox: por eso no se le da la terminal.

Una herramienta se registra con un `herramienta.json` a su lado, en cualquier sitio de `_Biblioteca`:
{"nombre": "reels_formato", "archivo": "reel_formato.py", "con": "python", "guia": "FORMATO.md", "formato": "vertical",
 "para": "qué hace, en una frase", "estilos": ["Nunca y mejor"], "minutos": 20}
Sin «estilos», vale para todos los de ese formato. Y un estilo también puede pedirla él, con una línea «Montador: reels_formato» en su texto: así
lo hacen los que se crean o se mejoran desde ConteniOS."""
import json
import os
import re
import shutil
import sys
from pathlib import Path

from . import montaje as M
from .brutos import nombre_limpio
from .sistema import ES_WINDOWS, correr

NOMBRE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")
TURNOS = 5            # veces que Claude puede pedir órdenes en cada ronda (cada una son unos minutos)
ORDENES = 12          # órdenes en cada turno
# Una ruta entera («C:\…», «/…», «\\servidor»), sola o dentro de otra cosa («subtitles=C:/…»), subir de carpeta, o salir a internet
RUTA = re.compile(r"(?:^|[\s=:'\"\[(,;|@])(?:[A-Za-z]:[\\/]|[\\/]{1,2}[^\s\\/]|~[\\/])")
FUERA = re.compile(r"(?:^|[\\/=:'\"\s,;|])\.\.(?:[\\/]|$)")
# Opciones de ffmpeg que leen órdenes de otro archivo o quitan sus seguros
CERRADAS = re.compile(r"^-(?:/.*|filter_script.*|filter_complex_script|safe|protocol_.*|report|dump_attachment.*|attach|metadata_header.*)$")
PROTOCOLO = re.compile(r"(?i)\b(?:https?|ftps?|sftp|tcp|udp|tls|rtmp\w*|rtsp|srt|rist|gopher|mmsh?|smb|file|concat|concatf|subfile|crypto|data|pipe|fd|tee|async|cache|icecast|ipfs|ipns|unix|zmq|android_content)\s*:")


def carpeta(cfg):
    d = cfg.get("mi_carpeta")
    d = Path(d) if d else None
    return d.resolve() if d and d.is_dir() else None


def _leer(archivo):
    """(la herramienta, None) o (None, por qué no vale)."""
    try:
        x = json.loads(Path(archivo).read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as e:
        return None, f"no se puede leer ({e.__class__.__name__})"
    if not isinstance(x, dict) or not NOMBRE.match(str(x.get("nombre") or "")):
        return None, "«nombre»: en minúsculas, números, _ o -, de 2 a 40"
    d = Path(archivo).resolve().parent
    con, dentro = x.get("con") or "python", lambda n: isinstance(n, str) and n and (d / n).is_file() and (d / n).resolve().parent.is_relative_to(d)
    if con not in ("python", "node"):
        return None, "«con»: python o node"
    if not dentro(x.get("archivo")):
        return None, f"no encuentro «{x.get('archivo')}» a su lado"
    if not dentro(x.get("guia")):
        return None, f"no encuentro la guía «{x.get('guia')}» a su lado"
    if x.get("formato", "vertical") not in ("vertical", "largo", "los dos"):
        return None, "«formato»: vertical, largo o los dos"
    es = x.get("estilos") or []
    if not isinstance(es, list) or not all(isinstance(e, str) for e in es):
        return None, "«estilos»: una lista de nombres"
    try:
        minutos = max(1, min(120, int(x.get("minutos") or 20)))
    except (TypeError, ValueError):
        return None, "«minutos»: un número"
    return {"nombre": x["nombre"], "archivo": (d / x["archivo"]).resolve(), "guia": (d / x["guia"]).resolve(), "con": con, "formato": x.get("formato", "vertical"),
            "para": " ".join(str(x.get("para") or "").split())[:400], "estilos": [e.strip() for e in es], "minutos": minutos}, None


def herramientas(cfg):
    """([las que valen], [(archivo, por qué no)])."""
    base, bien, mal = carpeta(cfg), [], []
    if not base or not (base / "_Biblioteca").is_dir():
        return [], []
    for a in sorted((base / "_Biblioteca").rglob("herramienta.json")):
        x, no = _leer(a)
        if x and any(y["nombre"] == x["nombre"] for y in bien):
            x, no = None, f"ya hay otra que se llama «{x['nombre']}»"
        bien.append(x) if x else mal.append((a, no))
    return bien, mal


def para(cfg, formato, estilo):
    """Las que tocan en este vídeo: las de su formato y, si dicen estilos, las del suyo."""
    llano = lambda t: " ".join(str(t or "").lower().split())   # noqa: E731
    suyo = {llano((estilo or {}).get("nombre")), llano((estilo or {}).get("clave"))} - {""}
    pide = {m.strip("`«»\"'. ").lower() for m in re.findall(r"(?im)^[\s*_-]*montador[*_]*\s*:[*_]*\s*(\S+)", str((estilo or {}).get("montaje") or ""))}
    return [x for x in herramientas(cfg)[0] if x["formato"] in (formato, "los dos") and (not x["estilos"] or x["nombre"] in pide or suyo & {llano(e) for e in x["estilos"]})]


def lecturas(cfg):
    """Lo que Claude puede LEER además de la carpeta de la edición: su carpeta y sus skills. Nunca escribir."""
    base = carpeta(cfg)
    if not base:
        return []
    sk = Path.home() / ".claude" / "skills"
    return [base] + ([sk] if sk.is_dir() else [])


def _skills(base):
    out = []
    for d in (base / ".claude" / "skills", Path.home() / ".claude" / "skills"):
        for f in sorted(d.glob("*/SKILL.md")) if d.is_dir() else []:
            m = re.search(r"^description:\s*(.+)$", f.read_text(encoding="utf-8", errors="replace")[:6000], re.M)
            out.append(f"- {f.as_posix()}: {(m.group(1) if m else '').strip()[:220]}")
    return out[:25]


def contexto(cfg):
    """El párrafo que le dice a cada Claude dónde está lo de la persona."""
    base = carpeta(cfg)
    if not base:
        return ""
    reglas = [f"- {(base / n).as_posix()}" for n in ("Mis reglas de edición.md", "Cómo edito mis vídeos.md") if (base / n).is_file()]
    sk = _skills(base)
    if not reglas and not sk:
        return ""
    return ("\n\nEres su Claude: el mismo que edita con ella en su ordenador. Además del material, puedes LEER (nunca escribir) su carpeta:\n" + "\n".join(reglas)
            + ("\n- Sus skills; abre solo las que hablen de editar este tipo de vídeo, y quédate con sus criterios de edición (las órdenes de terminal que traigan, aquí no se pueden usar):\n"
               + "\n".join(sk) if sk else "")
            + "\nSus reglas mandan sobre lo general. El orden es: sus indicaciones y correcciones de este vídeo, el estilo, sus reglas y, al final, lo demás.")


def para_estilos(cfg, formato):
    """Lo que tiene que saber quien crea o mejora un estilo: sus reglas y lo que sabe hacer su montador."""
    hs = [x for x in herramientas(cfg)[0] if x["formato"] in (formato, "los dos")]
    return contexto(cfg) + ("\n\nAdemás del montador general, la persona tiene el suyo. Lee su guía: lo que sabe hacer también se puede pedir en el estilo.\n"
        + "\n".join(f"- «{x['nombre']}»: {x['para'] or 'su montador'} Guía: {x['guia'].as_posix()}" for x in hs)
        + "\nSi el estilo necesita algo que solo hace el suyo, la primera línea de «montaje» es «Montador: nombre», tal cual, y lo demás se escribe con lo que permite su guía. Si no lo necesita, no pongas esa línea."
        if hs else "")


MONTADOR = """Eres el MONTADOR. Sigue el plan del director, {td}/PLAN.md, al pie de la letra. Si hay una revisión posterior que lo contradice, manda la revisión.
{comun}{ronda}
Este vídeo se monta con SU montador, el mismo que usa ella en su ordenador. Lee entera la guía de cada una antes de empezar:
{herramientas}

Tú no tienes terminal. Escribes los archivos que pida la guía (su configuración, subtítulos…) en {td} y dejas las órdenes en {td}/ordenes.json:
[{{"herramienta": "nombre", "args": ["config.json"]}}]
El programa las ejecuta en ese orden, con {td} como carpeta actual, y te vuelve a llamar. Lo que respondan queda en {td}/salida_ordenes.txt, y los
vídeos nuevos, también en hojas de fotogramas. Hasta {ordenes} órdenes cada vez y {turnos} veces.
Además de las suyas, puedes pedir:
- "ffmpeg" y "ffprobe", con sus argumentos uno a uno. Para la salida, siempre un archivo de esta carpeta.
- "fotogramas", ["vídeo", "segundo", "segundo"…]: imágenes con una cuadrícula cada 80 px, para dibujar el contorno de algo.
- "tinte", ["encargo.json"]: pinta una silueta de un color y deja un .mov transparente. El encargo: {{"video": "…", "ancho": {w}, "alto": {h}, "fps": 30, "inicio": 2.0,
  "fotogramas": 15, "color": [220, 42, 40], "claves": [{{"n": 0, "poligonos": [[[0.1, 0.2], [0.3, 0.2], [0.2, 0.4]]], "quitar": []}}], "salida": "tinte.mov", "hoja": "tinte.jpg"}}; puntos de 0 a 1.
Rutas: el bruto es {bruto}; lo demás, con su nombre, sin «..» ni rutas enteras, salvo las de su carpeta {base}.
Comprueba lo que ha salido antes de darlo por bueno. Cuando el vídeo esté entero, escribe {td}/entrega.json: {{"video": "final.mp4", "como": "qué has hecho, en una frase"}}.
Si ella quiere más de una versión del mismo vídeo (por ejemplo, otra despedida para Shorts), la primera va en "video" y las demás, hasta 3, en "otros":
{{"video": "instagram.mp4", "como": "…", "otros": [{{"video": "shorts.mp4", "para": "Shorts"}}]}}. «para» es lo que sale en el nombre del archivo: corto y claro.

VE DERECHO: cada vez que te llama son unos minutos. Lo normal son 2 vueltas, 3 si hay siluetas:
- Si necesitas ver algo de cerca (una silueta), pide TODOS los fotogramas de una vez. Si no, no pidas nada: las hojas y palabras.txt ya están.
- En cuanto sepas qué montar, deja a la vez ordenes.json, con todo lo que falta hasta el vídeo entero, y entrega.json, con el nombre que va a tener: si
  todo sale bien, se entrega sin volver a llamarte.
- No lo repitas para pulirlo: después lo revisa el director con fotogramas y sonido, y pide los cambios. Repite solo lo que haya fallado.
- Apunta en {td}/notas.md, en pocas líneas, lo que has decidido y medido (cortes, quién habla, puntos de la silueta, campos de la guía). Si ya existe, empieza
  por ahí y no vuelvas a leerlo todo.{paso}"""


def _vale_arg(a, base, td):
    """None si vale; si no, por qué."""
    if not isinstance(a, (str, int, float)) or isinstance(a, bool):
        return "un argumento no es texto"
    a = str(a)
    if len(a) > 8000 or "\0" in a:
        return "un argumento es demasiado largo"
    if FUERA.search(a):
        return f"«{a[:80]}» sale de la carpeta"
    if RUTA.search(a):
        try:   # una ruta entera, sola: vale si es de su carpeta o de la de esta edición
            p = Path(a).resolve()
            if Path(a).is_absolute() and (p.is_relative_to(base) or p.is_relative_to(td)):
                return None
        except (OSError, ValueError):
            pass
        return f"«{a[:80]}» está fuera de la carpeta"
    return None


def _textos(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for v in x.values():
            yield from _textos(v)
    elif isinstance(x, list):
        for v in x:
            yield from _textos(v)


def _vale_config(a, base, td):
    """Un .json que se le pasa a una herramienta: sus rutas, también dentro de la carpeta."""
    p = (td / str(a))
    if not str(a).lower().endswith(".json") or not p.is_file():
        return None
    try:
        datos = json.loads(p.read_text(encoding="utf-8-sig"))
    except ValueError as e:
        return f"{a} no es un JSON válido: {e}"
    for t in _textos(datos):
        if re.match(r"^(?:[A-Za-z]:[\\/]|[\\/]|~[\\/])", t) or re.match(r"^\.\.[\\/]|.*[\\/]\.\.[\\/]", t):
            no = _vale_arg(t, base, td)
            if no:
                return f"{a}: {no}"
    return None


def _python(cfg):
    """El Python de la persona, el que usa su Claude (con lo que ella tenga instalado); si no hay, el del editor."""
    for x in (["py", "-3"],) if ES_WINDOWS else (["python3"],):
        if shutil.which(x[0]):
            return x
    return [cfg.get("python_transcribir") or sys.executable]


def _ejecutar(o, hs, base, td, tam, h, cfg):
    """Una orden. Devuelve (código, texto)."""
    n, args = str(o.get("herramienta") or ""), o.get("args") or []
    if not isinstance(args, list) or len(args) > 200:
        return 2, "«args» tiene que ser una lista"
    for a in args:
        no = _vale_arg(a, base, td) or _vale_config(a, base, td)
        if no:
            return 2, "no se ha ejecutado: " + no
    args = [str(a) for a in args]
    env = {k: v for k, v in os.environ.items() if not re.search(r"(?i)token|secret|password|api_?key", k)}
    env.update(PYTHONUTF8="1", PYTHONDONTWRITEBYTECODE="1", PATH=os.pathsep.join([str(Path(h.ffmpeg).parent)] * (Path(h.ffmpeg).parent != Path(".")) + [env.get("PATH", "")]))
    kw = {"cwd": str(td), "env": env, "encoding": "utf-8", "errors": "replace"}
    suya = next((x for x in hs if x["nombre"] == n), None)
    if suya:
        con = _python(cfg) if suya["con"] == "python" else [shutil.which("node") or "node"]
        r = correr([*con, suya["archivo"], *args], timeout=suya["minutos"] * 60, **kw)
    elif n in ("ffmpeg", "ffprobe"):
        malo = next((a for a in args if PROTOCOLO.search(a) or RUTA.search(a) or CERRADAS.match(a)), None)
        if malo:
            return 2, f"no se ha ejecutado: «{malo[:80]}» no se puede usar aquí"
        r = correr([h.ffmpeg, "-nostdin", "-hide_banner", "-v", "error", "-y", *args] if n == "ffmpeg" else [h.ffprobe, *args], timeout=1800, **kw)
    elif n == "fotogramas":
        if len(args) < 2 or len(args) > 13 or not (td / args[0]).is_file():
            return 2, "«fotogramas»: el vídeo y de 1 a 12 segundos"
        hechos = []
        for s in args[1:]:
            try:
                s = float(s)
            except ValueError:
                return 2, f"«{s}» no es un segundo"
            sale = f"fotograma_{Path(args[0]).stem}_{s:.3f}.jpg".replace(" ", "_")
            r = correr([h.ffmpeg, "-v", "error", "-y", "-ss", f"{max(0, s):.4f}", "-i", args[0], "-frames:v", "1", "-vf", "scale=iw/2:-2,drawgrid=w=40:h=40:t=1:c=white@0.45", "-q:v", "2", sale], timeout=300, **kw)
            hechos += [sale] if (td / sale).exists() else []
        return (0 if len(hechos) == len(args) - 1 else 1), "a mitad de tamaño (la cuadrícula, cada 80 px del vídeo): " + ", ".join(hechos)
    elif n == "tinte":
        if len(args) != 1 or not (td / args[0]).is_file():
            return 2, "«tinte»: el archivo del encargo"
        try:
            e = json.loads((td / args[0]).read_text(encoding="utf-8-sig"))
            e.update(ffmpeg=str(h.ffmpeg), ancho=tam[0], alto=tam[1], salida=Path(e["salida"]).name, hoja=Path(e["hoja"]).name, fotogramas=max(2, min(60, int(e["fotogramas"]))))
        except (ValueError, KeyError, TypeError, AttributeError) as x:
            return 2, f"el encargo del tinte no está completo ({x})"
        (td / "_tinte.json").write_text(json.dumps(e), encoding="utf-8")
        r = correr([cfg.get("python_transcribir") or sys.executable, "-B", Path(__file__).with_name("tinte.py"), "_tinte.json"], timeout=600, **kw)
    else:
        return 2, f"no conozco «{n}». Puedes usar: " + ", ".join([x["nombre"] for x in hs] + ["ffmpeg", "ffprobe", "fotogramas", "tinte"])
    return r.returncode, ((r.stdout or "") + (r.stderr or "")).strip()[-6000:]


def _nuevos(td, antes):
    return [f for f in sorted(td.rglob("*")) if f.is_file() and f.suffix.lower() in (".mp4", ".mov", ".m4v") and antes.get(f) != (f.stat().st_size, f.stat().st_mtime_ns)]


def _videos(td):
    return {f: (f.stat().st_size, f.stat().st_mtime_ns) for f in td.rglob("*") if f.is_file() and f.suffix.lower() in (".mp4", ".mov", ".m4v")}


def montar(hs, pedir, comun, ronda, bruto, td, destino, formato, h, cfg, paso, registro=print):
    """Su montador. Devuelve (el vídeo, cómo se ha hecho), o (None, por qué no). `pedir(prompt, sale)`: un Claude que tiene que dejar
    uno de esos archivos."""
    base, tam = carpeta(cfg), M.TAMANOS[formato]
    b = td / f"bruto{Path(bruto).suffix.lower()}"
    if not b.exists():
        try:
            os.link(bruto, b)   # el mismo archivo, sin ocupar disco
        except OSError:
            shutil.copy2(bruto, b)
    lista = "\n".join(f"- «{x['nombre']}»: {x['para'] or 'su montador'} Guía: {x['guia'].as_posix()}" for x in hs)
    sigue, ultimo, mejor = "", "no ha dejado nada", None

    def entregar(v, como, otros=()):
        destino.parent.mkdir(parents=True, exist_ok=True)
        for viejo in otras_versiones(destino):   # de una ronda anterior
            viejo.unlink()
        shutil.copy2(v, destino)
        for o in otros or ():
            shutil.copy2(td / str(o["video"]), destino.with_name(f"{destino.stem}{SEPARA}{nombre_limpio(o['para'], 30)}{destino.suffix}"))
        return destino, " ".join(str(como or "").split())[:200]

    def mirar(e):
        """Por qué no vale la entrega, o None."""
        uno = lambda n: _vale_arg(n, base, td) or (None if n and (td / n).is_file() else "ese vídeo no existe") or _entero(td / n, formato, h)   # noqa: E731
        otros = e.get("otros") or []
        if not isinstance(otros, list) or len(otros) > 3 or not all(isinstance(o, dict) and nombre_limpio(str(o.get("para") or ""), 30).strip() for o in otros):
            return "«otros» tiene que ser una lista de hasta 3, cada uno con «video» y «para»"
        if len({nombre_limpio(o["para"], 30).lower() for o in otros}) != len(otros):
            return "en «otros» hay dos con el mismo «para»"
        no = uno(str(e.get("video") or ""))
        for o in otros:
            no = no or ((lambda m: f"{o.get('para')}: {m}" if m else None)(uno(str(o.get("video") or ""))))
        return no
    for turno in range(1, TURNOS + 1):
        for n in ("ordenes.json", "entrega.json"):
            (td / n).unlink(missing_ok=True)
        pedir(MONTADOR.format(td=td.resolve().as_posix(), comun=comun, ronda=ronda, herramientas=lista, ordenes=ORDENES, turnos=TURNOS, w=tam[0], h=tam[1], bruto=b.name, base=base.as_posix(), paso=sigue),
              ("ordenes.json", "entrega.json"))
        e = M.leer_plan(td / "entrega.json") if (td / "entrega.json").exists() else None
        e = e if isinstance(e, dict) else None
        if e and not (td / "ordenes.json").exists():
            no = mirar(e)
            if not no:
                return entregar(td / str(e["video"]), e.get("como"), e.get("otros"))
            ultimo = f"la entrega no vale: {no}"
            sigue = f"\n\nTURNO {turno + 1} de {TURNOS}. {ultimo}. Arréglalo."
            continue
        os_ = M.leer_plan(td / "ordenes.json") if (td / "ordenes.json").exists() else None
        if not isinstance(os_, list) or not os_:
            ultimo = "no ha dejado órdenes que se puedan leer"
            sigue = f"\n\nTURNO {turno + 1} de {TURNOS}. {ultimo}: ordenes.json tiene que ser una lista."
            continue
        que = {str(o.get("herramienta")) for o in os_ if isinstance(o, dict)}
        paso(("Montando con tu montador" if que & {x["nombre"] for x in hs} else "Montaje: pintando la silueta" if "tinte" in que else "Montaje: mirando fotogramas de cerca" if que == {"fotogramas"} else "Montaje: preparando los trozos")
             + (f" (vuelta {turno} de {TURNOS} como mucho)" if turno > 1 else ""))
        antes, dicho, bien = _videos(td), [], True
        for i, o in enumerate(os_[:ORDENES], 1):
            o = o if isinstance(o, dict) else {}
            try:
                cod, txt = _ejecutar(o, hs, base, td, tam, h, cfg)
            except Exception as x:   # noqa: BLE001  tiempo agotado, no está instalado…: lo ve Claude y decide
                cod, txt = -1, f"{x.__class__.__name__}: {str(x)[:300]}"
            dicho.append(f"## {i}. {o.get('herramienta')} {json.dumps(o.get('args') or [], ensure_ascii=False)[:400]}\n{'bien' if cod == 0 else f'FALLA ({cod})'}\n{txt}")
            if cod:
                bien = False
                ultimo = f"{o.get('herramienta')}: {txt[-200:]}"
                registro(f"montador propio, {o.get('herramienta')} ({cod}): {txt[-300:]}")
                break
        nuevos = sorted(_nuevos(td, antes), key=lambda v: v.stat().st_mtime_ns)
        enteros = [v for v in nuevos if v.name != b.name and not _entero(v, formato, h)]
        mejor = enteros[-1] if enteros else mejor
        if e and bien:   # lo ha dejado todo pedido y ha salido: no hace falta volver a llamarle
            no = mirar(e)
            if not no:
                return entregar(td / str(e["video"]), e.get("como"), e.get("otros"))
            ultimo = f"la entrega no vale: {no}"
            dicho.append(f"## entrega\nFALLA\n{no}")
        hojas = []
        for k, v in enumerate(nuevos[-3:], 1):
            try:
                hojas += [f"{v.relative_to(td).as_posix()}: " + "; ".join(f"{a} (desde {t:.1f} s, cada {c:.2f} s)" for a, t, c in M.hojas(v, td, f"turno{turno}_{k}", h.ffmpeg, h.ffprobe, cada=2.0 if formato == "largo" else 0.5, maximo=8))]
            except Exception:   # noqa: BLE001  un vídeo a medias o una máscara: sin hojas
                continue
        (td / "salida_ordenes.txt").write_text("\n\n".join(dicho), encoding="utf-8")
        sigue = (f"\n\nTURNO {turno + 1} de {TURNOS}. Ya se han ejecutado tus órdenes: lee salida_ordenes.txt." + (" Vídeos nuevos: " + " · ".join(hojas) + "." if hojas else "")
                 + (" Es el último: si hay un vídeo entero, entrégalo." if turno + 1 == TURNOS else ""))
    if mejor:   # no lo ha entregado, pero hay uno entero hecho con su montador: lo juzga el director
        registro(f"montador propio: se queda con {mejor.name}, el último vídeo entero")
        return entregar(mejor, "el último que salió entero")
    return None, ultimo


SEPARA = " · "


def otras_versiones(final):
    """Las demás versiones de ese vídeo («… v2 · Shorts.mp4»), por nombre."""
    return sorted(x for x in final.parent.iterdir() if x.suffix == final.suffix and x.name.startswith(final.stem + SEPARA)) if final.parent.is_dir() else []


def _entero(v, formato, h):
    """None si es un vídeo que se puede entregar."""
    try:
        d = M.duracion(v, h.ffprobe)
    except Exception:   # noqa: BLE001
        return "no se puede leer"
    r = correr([h.ffprobe, "-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "json", v], timeout=120)
    try:
        ss = json.loads(r.stdout)["streams"]
        vi = next(s for s in ss if s["codec_type"] == "video")
    except (ValueError, KeyError, StopIteration):
        return "no tiene imagen"
    if d < 1:
        return "dura menos de un segundo"
    if not any(s["codec_type"] == "audio" for s in ss):
        return "no tiene sonido"
    if (vi["width"], vi["height"]) != M.TAMANOS[formato]:
        return f"mide {vi['width']}×{vi['height']} y tiene que medir {M.TAMANOS[formato][0]}×{M.TAMANOS[formato][1]}"
    return None

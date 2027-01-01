"""El montaje con ffmpeg a partir del plan que decide Claude: los trozos que se quedan, los subtítulos y los textos, al
tamaño del formato (1080×1920 vertical, 1920×1080 largo), y la vista previa ligera para ConteniOS."""
import json
import re
import shutil
import struct
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .sistema import carpeta_propia, correr, correr_ff

TAMANOS = {"vertical": (1080, 1920), "largo": (1920, 1080)}
EXT_IMAGEN, EXT_AUDIO = {".jpg", ".jpeg", ".png", ".webp"}, {".mp3", ".m4a", ".wav", ".aac"}
MAX_PREVIA = 50e6   # el límite por archivo del plan gratuito de Supabase


class PlanNoVale(ValueError):
    pass


def duracion(video, ffprobe="ffprobe"):
    r = correr([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", video], timeout=120)
    try:
        return float(r.stdout.strip())
    except ValueError:
        raise RuntimeError("No he podido leer la duración del vídeo.") from None


def horizontal(video, ffprobe="ffprobe"):
    """¿Se ve más ancho que alto? Contando el giro con el que graba el móvil. None si no se puede saber."""
    r = correr([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_tags=rotate:stream_side_data=rotation", "-of", "json", video], timeout=120)
    try:
        s = json.loads(r.stdout)["streams"][0]
        ancho, alto = int(s["width"]), int(s["height"])
        giro = next((x["rotation"] for x in s.get("side_data_list") or [] if "rotation" in x), (s.get("tags") or {}).get("rotate") or 0)
        return alto > ancho if round(float(giro)) % 180 else ancho > alto
    except (ValueError, KeyError, IndexError, TypeError):
        return None


def unir(clips, destino, formato, carpeta, ffmpeg="ffmpeg", ffprobe="ffprobe"):
    """Los clips de una carpeta, uno detrás de otro, al tamaño del formato, a 30 fps y con sonido (en silencio el que no tenga).
    Devuelve dónde empieza y acaba cada uno: [{archivo, desde, hasta}]."""
    ancho, alto = TAMANOS[formato]
    td = Path(carpeta) / "uniendo"
    shutil.rmtree(td, ignore_errors=True)
    td.mkdir(parents=True)
    tramos, base = [], 0.0
    try:
        for i, c in enumerate(clips):
            hay = correr([ffprobe, "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", c], timeout=120).stdout.strip()
            parte = td / f"{i:03d}.mov"
            r = correr([ffmpeg, "-v", "error", "-y", "-i", c, *([] if hay else ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
                        "-map", "0:v:0", "-map", "0:a:0" if hay else "1:a:0",
                        "-vf", f"scale={ancho}:{alto}:force_original_aspect_ratio=decrease,pad={ancho}:{alto}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p",
                        "-af", "aresample=48000:async=1:first_pts=0,apad", "-t", f"{duracion(c, ffprobe):.3f}", "-ac", "2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14",
                        "-video_track_timescale", "30000", "-c:a", "pcm_s16le", parte], timeout=3 * 3600)
            if r.returncode or not parte.exists():
                raise RuntimeError(f"No he podido leer el clip «{Path(c).name}»: " + (r.stderr or "").strip()[-200:])
            d = duracion(parte, ffprobe)
            tramos.append({"archivo": Path(c).name, "desde": round(base, 2), "hasta": round(base + d, 2)})
            base += d
        (td / "lista.txt").write_text("".join(f"file '{i:03d}.mov'\n" for i in range(len(clips))), encoding="utf-8")
        tmp = td / "junto.mov"
        r = correr([ffmpeg, "-v", "error", "-y", "-f", "concat", "-i", "lista.txt", "-c", "copy", tmp.resolve()], cwd=str(td), timeout=3 * 3600)
        if r.returncode or not tmp.exists():
            raise RuntimeError("No he podido juntar los clips: " + (r.stderr or "").strip()[-200:])
        shutil.move(str(tmp), str(destino))
    finally:
        shutil.rmtree(td, ignore_errors=True)
    return tramos


def nombre_grafico(t):
    return re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", str(t or "")).encode("ascii", "ignore").decode().lower()).strip("-")[:36] or "grafico"


def validar(plan, dur, largo=False):
    """El plan de Claude, limpio: trozos dentro del vídeo, en orden, sin solaparse y de 0,3 s o más; textos cortos."""
    if not isinstance(plan, dict):
        raise PlanNoVale("El plan no es un objeto.")
    cortes = []
    for c in (plan.get("cortes") or [])[:1500]:
        try:
            a, b = (round(x * 30) / 30 for x in (max(0.0, float(c["desde"])), min(dur, float(c["hasta"]))))   # en el fotograma: así no se acumula desfase
        except (KeyError, TypeError, ValueError):
            continue
        if b - a >= 0.3:
            cortes.append([a, b])
    libre = plan.get("orden") == "libre"   # el gancho, sacado de más adelante; o el vídeo contado en otro orden
    if not libre:
        cortes.sort()
    juntos = []
    for a, b in cortes:
        if not libre and juntos and a < juntos[-1][1]:
            juntos[-1][1] = max(juntos[-1][1], b)
        else:
            juntos.append([a, b])
    if not juntos:
        raise PlanNoVale("El plan no deja ningún trozo del bruto.")
    es = plan.get("estilo_subtitulos") or {}
    try:
        tam = int(es.get("tamano") or 64)
    except (TypeError, ValueError):
        tam = 64
    textos = []
    for t in (plan.get("textos") or [])[:120 if largo else 40]:
        try:
            textos.append({"desde": float(t["desde"]), "hasta": float(t["hasta"]), "texto": str(t["texto"])[:80], "posicion": t.get("posicion") if t.get("posicion") in ("arriba", "centro", "abajo") else "arriba", "en_gancho": t.get("en_gancho") is True})
        except (KeyError, TypeError, ValueError):
            continue
    def num(v, a, b, d):
        try:
            return max(a, min(b, float(v)))
        except (TypeError, ValueError):
            return d

    def tramo(x, maximo):
        a = float(x["desde"])
        b = min(float(x["hasta"]), a + maximo)
        if not (0 <= a < b <= dur + 1):
            raise ValueError
        return a, b
    zooms, planos, tarjetas = [], [], []
    for z in (plan.get("zooms") or [])[:80 if largo else 12]:
        try:
            a, b = tramo(z, 8)
            zooms.append({"en_gancho": z.get("en_gancho") is True, "desde": a, "hasta": b, "escala": num(z.get("escala"), 1.03, 1.6, 1.12), "x": num(z.get("x"), 0, 1, .5), "y": num(z.get("y"), 0, 1, .4)})
        except (KeyError, TypeError, ValueError):
            continue
    for p in (plan.get("planos") or [])[:80 if largo else 20]:
        try:
            a, b = tramo(p, 10)
            if p.get("imagen"):
                if not re.fullmatch(r"[^/\\:]{1,120}", str(p["imagen"])) or str(p["imagen"]).startswith("."):
                    continue
                planos.append({"en_gancho": p.get("en_gancho") is True, "desde": a, "hasta": b, "imagen": str(p["imagen"])})
            else:
                f = float(p["bruto_desde"])
                if 0 <= f and f + (b - a) <= dur + 0.1:
                    planos.append({"en_gancho": p.get("en_gancho") is True, "desde": a, "hasta": b, "bruto_desde": f})
        except (KeyError, TypeError, ValueError):
            continue
    for t in (plan.get("tarjetas") or [])[:30 if largo else 12]:
        try:
            a, b = tramo(t, 20)
            tipo = t.get("tipo") if t.get("tipo") in ("titulo", "dato", "lista") else "titulo"
            puntos = []
            for x in (t.get("puntos") or [])[:6] if tipo == "lista" else []:
                puntos.append({"desde": max(a, min(b, float(x.get("desde", a)))), "texto": str(x["texto"])[:60]})
            if tipo == "lista" and not puntos:
                continue
            tarjetas.append({"en_gancho": t.get("en_gancho") is True, "desde": a, "hasta": b, "tipo": tipo, "texto": str(t.get("texto") or "")[:80], "detalle": str(t.get("detalle") or "")[:80], "puntos": puntos})
        except (KeyError, TypeError, ValueError):
            continue
    graficos, vistos = [], set()
    for g in (plan.get("graficos") or [])[:24 if largo else 8]:
        try:
            a, b = tramo(g, 12)
            # el nombre va a un archivo: solo letras, números y guiones, lo escriba como lo escriba («error_puntera», «Así sí»)
            n = nombre_grafico(g.get("nombre"))
            if n in vistos:
                n = f"{n}-{len(vistos) + 1}"
            if not str(g.get("encargo") or "").strip():
                continue
            vistos.add(n)
            graficos.append({"en_gancho": g.get("en_gancho") is True, "nombre": n, "desde": a, "hasta": b, "encargo": str(g["encargo"])[:1200],
                             "momentos": [{"desde": max(a, min(b, float(x["desde"]))), "texto": str(x["texto"])[:120]} for x in (g.get("momentos") or [])[:8]]})
        except (KeyError, TypeError, ValueError):
            continue
    tintes, vistos = [], set()
    for x in (plan.get("tintes") or [])[:6]:
        try:
            a = float(x["desde"])
            b = a + num(float(x["hasta"]) - a, 0.27, 1.0, 0.5)
            c = {"rojo": "#DC2A28", "verde": "#22C21E"}.get(str(x.get("color")).lower()) or (x["color"] if re.fullmatch(r"#[0-9A-Fa-f]{6}", str(x.get("color"))) else None)
            if not c or not str(x.get("que") or "").strip() or not any(p <= a and b <= q + 0.05 for p, q in juntos):
                continue   # entero dentro de un mismo trozo: a caballo de un corte, la silueta saltaría
            n = nombre_grafico(x.get("nombre"))
            n = f"{n}-{len(vistos) + 1}" if n in vistos else n
            vistos.add(n)
            tintes.append({"en_gancho": x.get("en_gancho") is True, "nombre": n, "desde": a, "hasta": b, "color": c, "que": str(x["que"])[:300], "nota": str(x.get("nota") or "")[:500]})
        except (KeyError, TypeError, ValueError):
            continue
    ma = plan.get("marca") if isinstance(plan.get("marca"), dict) else {}
    color = lambda k, d: ma[k] if re.fullmatch(r"#[0-9A-Fa-f]{6}", str(ma.get(k) or "")) else d   # noqa: E731
    marca = {"fondo": color("fondo", "#111111"), "texto": color("texto", "#FFFFFF"), "acento": color("acento", "#FFFFFF"),
             "letra": ma["letra"] if re.fullmatch(r"[A-Za-z0-9 ]{2,40}", str(ma.get("letra") or "")) else "Arial"}
    mu = plan.get("musica") if isinstance(plan.get("musica"), dict) else {}
    musica = {"archivo": str(mu["archivo"]), "volumen": num(mu.get("volumen"), -40, -12, -24)} if re.fullmatch(r"[^/\\:.][^/\\:]{0,119}", str(mu.get("archivo") or "")) else None
    return {"tintes": tintes, "graficos": graficos, "zooms": zooms, "planos": planos, "tarjetas": tarjetas, "marca": marca, "musica": musica, "encuadre": "llenar" if plan.get("encuadre") == "llenar" else "entero",
            "cortes": juntos, "orden": "libre" if libre else "", "subtitulos": plan.get("subtitulos", not largo) is True, "textos": textos,
            "sub": {"tamano": max(28, min(120, tam)), "posicion": es.get("posicion") if es.get("posicion") in ("pecho", "abajo") else "pecho", "mayusculas": bool(es.get("mayusculas"))},
            "titulo": str(plan.get("titulo") or "")[:70]}


def remapear(palabras, cortes):
    """Las palabras que quedan, con su tiempo en el vídeo montado."""
    out, base = [], 0.0
    for a, b in cortes:
        for w in palabras:
            if w["t0"] >= a - 0.05 and w["t1"] <= b + 0.05:
                out.append({"t0": max(0.0, w["t0"] - a) + base, "t1": min(b, w["t1"]) - a + base, "w": w["w"]})
        base += b - a
    return out


def silencios(video, ffmpeg="ffmpeg"):
    """Las pausas de verdad del bruto (0,3 s o más), medidas contra su propio volumen: el ruido de una cuadra no baja de -40 dB."""
    r = correr([ffmpeg, "-hide_banner", "-nostats", "-i", video, "-vn", "-af", "volumedetect", "-f", "null", "-"], timeout=3600)
    m = re.search(r"mean_volume: (-?[\d.]+) dB", r.stderr or "")
    umbral = max(-50.0, min(-24.0, float(m.group(1)) - 12)) if m else -38.0
    r = correr([ffmpeg, "-hide_banner", "-nostats", "-i", video, "-vn", "-af", f"silencedetect=n={umbral:.1f}dB:d=0.3", "-f", "null", "-"], timeout=3600)
    return [(max(0.0, float(a)), float(b)) for a, b in re.findall(r"silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)", r.stderr or "")]


def ajustar_cortes(plan, palabras, dur, pausas=()):
    """Ningún corte a mitad de palabra, lo diga quien lo diga: si cae dentro de una, se lleva a su borde más cercano, con un poco de aire y sin
    llegar a pisar la palabra vecina. Un corte que cae en una pausa de verdad no se toca: la transcripción a veces alarga una palabra por encima
    del silencio. Devuelve cuántos ha movido."""
    ws = sorted((w for w in palabras if w["t1"] > w["t0"]), key=lambda w: w["t0"])
    movidos = 0

    def borde(t, es_final):
        if any(p - 0.05 <= t <= q + 0.05 for p, q in pausas):
            return t
        for i, w in enumerate(ws):
            if w["t0"] + 0.03 < t < w["t1"] - 0.03:
                antes = ws[i - 1]["t1"] if i else 0.0
                despues = ws[i + 1]["t0"] if i + 1 < len(ws) else dur
                tras = min(w["t1"] + 0.12, max(w["t1"], despues - 0.02))
                previo = max(w["t0"] - 0.08, min(w["t0"], antes + 0.02))
                dentro = (t - w["t0"]) / (w["t1"] - w["t0"])
                return (tras if dentro > 0.35 else previo) if es_final else (previo if dentro < 0.65 else tras)
        return t
    antes_ = [list(c) for c in plan["cortes"]]
    for c in plan["cortes"]:
        a, b = (round(x * 30) / 30 for x in (borde(c[0], False), min(dur, borde(c[1], True))))
        if b - a >= 0.3:
            movidos += (abs(a - c[0]) > 0.001) + (abs(b - c[1]) > 0.001)
            c[0], c[1] = a, b
    for i in range(len(antes_) - 1):   # dos trozos que iban seguidos no pueden acabar pisándose: la palabra se oiría dos veces
        x, y = plan["cortes"][i], plan["cortes"][i + 1]
        if antes_[i][1] <= antes_[i + 1][0] and y[0] < x[1] <= y[1]:
            y[0] = x[1]
    plan["cortes"] = [c for c in plan["cortes"] if c[1] - c[0] >= 0.1]
    return movidos


def en_montado(t, cortes, primero=False):
    """El segundo del vídeo montado que corresponde a un segundo del bruto. Si ese momento sale dos veces (en el gancho y en su sitio), el de su
    sitio, salvo `primero`. Si se ha cortado, el del trozo siguiente."""
    base, dentro, siguiente = 0.0, [], None
    for a, b in cortes:
        if a <= t <= b:
            dentro.append(base + t - a)
        elif t < a and (siguiente is None or a < siguiente[0]):
            siguiente = (a, base)
        base += b - a
    if dentro:
        return dentro[0] if primero else dentro[-1]
    return siguiente[1] if siguiente else base


def al_montado(plan):
    """El plan con todo lo que va encima (textos, zooms, planos, tarjetas) en el tiempo del vídeo montado. Claude lo escribe en
    segundos del bruto, que es lo que lee en la transcripción. Lo que cae entero en un trozo cortado, fuera."""
    c, out = plan["cortes"], dict(plan)
    for k in ("textos", "zooms", "planos", "tarjetas", "graficos", "tintes"):
        out[k] = []
        for x in plan[k]:
            g = x.get("en_gancho", False)
            a, b = en_montado(x["desde"], c, g), en_montado(x["hasta"], c, g)
            if b - a >= (0.2 if k == "tintes" else 0.3):
                n = {**x, "desde": a, "hasta": b}
                if x.get("puntos"):
                    n["puntos"] = [{**p, "desde": max(a, min(b, en_montado(p["desde"], c, g)))} for p in x["puntos"]]
                if x.get("momentos"):
                    n["momentos"] = [{**p, "desde": max(a, min(b, en_montado(p["desde"], c, g)))} for p in x["momentos"]]
                out[k].append(n)
    return out


def _alto_letra(letra):
    """Por cuánto hay que multiplicar el tamaño para que salga el que pide el estilo: ASS mide la línea entera (con sus márgenes de
    arriba y abajo) y no la letra, y eso cambia de una a otra. Arial, 1,15; Poppins, 1,6."""
    for f in sorted((carpeta_propia() / "letras").glob("*.ttf")):
        if f.stem.split("-")[0].lower() != letra.replace(" ", "").lower():
            continue
        try:
            d = f.read_bytes()
            t = {d[12 + 16 * i:16 + 16 * i]: struct.unpack(">I", d[20 + 16 * i:24 + 16 * i])[0] for i in range(struct.unpack(">H", d[4:6])[0])}
            em = struct.unpack(">H", d[t[b"head"] + 18:t[b"head"] + 20])[0]
            sube, baja = struct.unpack(">HH", d[t[b"OS/2"] + 74:t[b"OS/2"] + 78])
            return max(1.0, min(2.0, (sube + baja) / em))
        except (OSError, KeyError, struct.error, ZeroDivisionError):
            break
    return 1.15


def _ass_color(h):
    return f"&H{h[5:7]}{h[3:5]}{h[1:3]}&".upper()


def _partir(t, n):
    lineas, actual = [], ""
    for w in str(t).split():
        if actual and len(actual) + 1 + len(w) > n:
            lineas.append(actual)
            actual = w
        else:
            actual = (actual + " " + w).strip()
    return lineas + [actual] if actual else lineas


def _tarjeta(t, marca, ancho, alto):
    """Una tarjeta gráfica en ASS: caja redondeada con los colores de la marca, que entra con un fundido, y su texto. Las listas
    enseñan cada punto cuando se nombra."""
    u = min(ancho, alto) / 1080
    w, x0, y0, pad = int(900 * u), int(ancho / 2 - 450 * u), int(alto * (0.10 if alto > ancho else 0.12)), int(44 * u)
    filas = []   # (texto, tamaño, color, desde)
    if t["tipo"] == "dato":
        filas += [(x, 150, "acento", t["desde"]) for x in _partir(t["texto"], 10)] + [(x, 50, "texto", t["desde"]) for x in _partir(t["detalle"], 30)]
    else:
        filas += [(x, 72, "acento" if t["tipo"] == "lista" else "texto", t["desde"]) for x in _partir(t["texto"], 21)]
        filas += [(x, 46, "texto", t["desde"]) for x in _partir(t["detalle"], 33)]
        for i, p in enumerate(t["puntos"], 1):
            filas += [(("" if j else f"{i}. ") + x, 54, "texto", p["desde"]) for j, x in enumerate(_partir(p["texto"], 27))]
    if not filas:
        return []
    h = pad * 2 + sum(int(f[1] * 1.25 * u) for f in filas)
    r = int(36 * u)
    caja = (f"m {r} 0 l {w - r} 0 b {w} 0 {w} 0 {w} {r} l {w} {h - r} b {w} {h} {w} {h} {w - r} {h} l {r} {h} b 0 {h} 0 {h} 0 {h - r} l 0 {r} b 0 0 0 0 {r} 0")
    fin = _t(t["hasta"])
    out = [f"Dialogue: 2,{_t(t['desde'])},{fin},Texto,,0,0,0,,{{\\an7\\pos({x0},{y0})\\bord0\\shad0\\1c{_ass_color(marca['fondo'])}\\1a&H18&\\fad(180,150)\\p1}}{caja}"]
    y = y0 + pad
    for txt, tam, col, desde in filas:
        out.append(f"Dialogue: 3,{_t(desde)},{fin},Texto,,0,0,0,,{{\\an7\\pos({x0 + pad},{y})\\bord0\\shad0\\fs{int(tam * u * 1.15)}\\1c{_ass_color(marca[col])}\\fad(180,150)}}{_esc(txt)}")
        y += int(tam * 1.25 * u)
    return out


def _t(s):
    s = max(0.0, s)
    return f"{int(s // 3600)}:{int(s % 3600 // 60):02d}:{s % 60:05.2f}"


def _esc(t):
    return str(t).replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def ass(palabras, plan, formato):
    """Los subtítulos (de 2-3 palabras) y los textos, en ASS al tamaño del vídeo final."""
    ancho, alto = TAMANOS[formato]
    letra = plan["marca"]["letra"]
    fl = _alto_letra(letra)
    sub = {**plan["sub"], "tamano": round(plan["sub"]["tamano"] * fl)}
    margen_sub = int(alto * (0.30 if (sub["posicion"] == "pecho" and formato == "vertical") else 0.08))
    cab = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {ancho}
PlayResY: {alto}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,{letra},{sub['tamano']},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,3,2,2,60,60,{margen_sub},1
Style: Texto,{letra},{int(sub['tamano'] * 1.1)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,4,2,8,60,60,{int(alto * 0.08)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lineas = []
    if plan["subtitulos"]:
        grupo = []
        for i, w in enumerate(palabras):
            grupo.append(w)
            fin_frase = w["w"].endswith((".", "?", "!", ","))
            pausa = i + 1 < len(palabras) and palabras[i + 1]["t0"] - w["t1"] > 0.35
            if len(grupo) >= 3 or fin_frase or pausa or i == len(palabras) - 1:
                txt = " ".join(x["w"] for x in grupo)
                txt = txt.upper() if sub["mayusculas"] else txt.lower()
                fin = max(grupo[-1]["t1"], grupo[0]["t0"] + 0.4)
                lineas.append(f"Dialogue: 0,{_t(grupo[0]['t0'])},{_t(fin)},Sub,,0,0,0,,{_esc(txt)}")
                grupo = []
    alineacion = {"arriba": 8, "centro": 5, "abajo": 2}
    for t in plan["textos"]:
        if t["hasta"] > t["desde"]:
            lineas.append(f"Dialogue: 1,{_t(t['desde'])},{_t(t['hasta'])},Texto,,0,0,0,,{{\\an{alineacion[t['posicion']]}}}{_esc(t['texto'])}")
    for t in plan["tarjetas"]:
        lineas += _tarjeta(t, plan["marca"], ancho, alto)
    return cab + "\n".join(lineas) + "\n"


def _cortes(plan, encuadre):
    f, ins = [], []
    for i, (a, b) in enumerate(plan["cortes"]):
        f.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}];[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}]")
        ins.append(f"[v{i}][a{i}]")
    f.append(f"{''.join(ins)}concat=n={len(plan['cortes'])}:v=1:a=1[vj][aj]")
    f.append(f"[vj]{encuadre},fps=30,format=yuv420p[b0]")
    return ";".join(f)


def _encuadre(plan, formato):
    ancho, alto = TAMANOS[formato]
    return (f"scale={ancho}:{alto}:force_original_aspect_ratio=increase,crop={ancho}:{alto},setsar=1" if plan["encuadre"] == "llenar" else
            f"scale={ancho}:{alto}:force_original_aspect_ratio=decrease,pad={ancho}:{alto}:(ow-iw)/2:(oh-ih)/2,setsar=1")


def _trozo(bruto, a, d, filtro, destino, ffmpeg, sonido=True):
    r = correr([ffmpeg, "-v", "error", "-y", "-ss", f"{a:.4f}", "-i", Path(bruto).resolve(), "-t", f"{d:.4f}", "-map", "0:v:0", *(["-map", "0:a:0", "-af", "aresample=48000:async=1:first_pts=0,apad", "-ac", "2", "-c:a", "pcm_s16le"] if sonido else ["-an"]),
                "-vf", f"{filtro},fps=30,tpad=stop_mode=clone:stop_duration=1,format=yuv420p", "-frames:v", str(max(1, round(d * 30))), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-g", "15", "-video_track_timescale", "30000", destino], timeout=3600)
    if r.returncode or not Path(destino).exists():
        raise RuntimeError("No he podido cortar un trozo del vídeo: " + (r.stderr or "").strip()[-300:])


def unir_cortes(bruto, plan, destino, formato, carpeta, ffmpeg="ffmpeg"):
    """Los cortes unidos y encuadrados, sin nada encima, en el orden del plan. Trozo a trozo y no en un solo filtro: un vídeo de 30 minutos, o un
    gancho sacado del final, no llenan la memoria. Sobre estos fotogramas exactos se dibujan las siluetas de los tintes."""
    td = Path(carpeta) / "trozos"
    shutil.rmtree(td, ignore_errors=True)
    td.mkdir(parents=True)
    try:
        enc = _encuadre(plan, formato)
        with ThreadPoolExecutor(3) as hilos:
            list(hilos.map(lambda x: _trozo(bruto, x[1][0], x[1][1] - x[1][0], enc, td / f"{x[0]:04d}.mov", ffmpeg), enumerate(plan["cortes"])))
        (td / "lista.txt").write_text("".join(f"file '{i:04d}.mov'\n" for i in range(len(plan["cortes"]))), encoding="utf-8")
        r = correr([ffmpeg, "-v", "error", "-y", "-f", "concat", "-i", "lista.txt", "-c", "copy", Path(destino).resolve()], cwd=str(td), timeout=3600)
        if r.returncode or not Path(destino).exists():
            raise RuntimeError("No he podido unir los cortes: " + (r.stderr or "").strip()[-300:])
    finally:
        shutil.rmtree(td, ignore_errors=True)
    return Path(destino)


def _sonido(m, recursos, total, k):
    """La voz a -14 LUFS y, si hay, la música debajo. `k`: el número que le toca a la entrada de la música. Parte de [aj] y deja [ao]."""
    voz = "[aj]aresample=48000,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000"
    mus = Path(recursos) / m["musica"]["archivo"] if m["musica"] else None
    if not (mus and mus.suffix.lower() in EXT_AUDIO and mus.is_file()):
        return [], voz + "[ao]"
    return ["-stream_loop", "-1", "-i", mus.resolve()], (
        f"{voz}[voz];[{k}:a]aresample=48000,atrim=end={total:.3f},loudnorm=I={m['musica']['volumen'] - 14:.1f}:TP=-3,aresample=48000,"
        f"afade=t=out:st={max(0, total - 1.5):.3f}:d=1.5[mus];[voz][mus]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.9[ao]")


def _tramos(m, total, ideal=60.0):
    """Dónde partir el vídeo para montarlo: cada minuto más o menos, en un fotograma en el que no haya nada puesto encima."""
    ocupado = [(x["desde"] - 0.1, x["hasta"] + 0.1) for k in ("zooms", "planos", "graficos", "tintes") for x in m[k]]
    out, a = [], 0.0
    while total - a > ideal * 1.5:
        libre = next((c for d in range(0, int(ideal * 15)) for c in (a + ideal + d / 30, a + ideal - d / 30) if not any(p < c < q for p, q in ocupado)), a + ideal)
        b = round(libre * 30) / 30
        out.append((a, b))
        a = b
    return out + [(a, round(total * 30) / 30)]


def _por_tramos(bruto, plan, palabras, destino, formato, carpeta, ffmpeg, recursos, graficos, base, tintes, m):
    """Un vídeo largo, por tramos de un minuto: con todo en un solo filtro, ffmpeg guarda en memoria lo que va a poner más adelante y se come la
    del ordenador. La imagen, tramo a tramo; el sonido, entero y de una vez; y se juntan sin volver a comprimir."""
    td = carpeta / "tramos"
    shutil.rmtree(td, ignore_errors=True)
    td.mkdir()
    total = sum(b - a for a, b in plan["cortes"])
    try:
        ts = _tramos(m, total)
        for i, v in enumerate(ts):
            montar(bruto, plan, palabras, td / f"{i:03d}.mp4", formato, td / f"t{i:03d}", ffmpeg, recursos, graficos, base, tintes, v)
            shutil.rmtree(td / f"t{i:03d}", ignore_errors=True)
        (td / "lista.txt").write_text("".join(f"file '{i:03d}.mp4'\n" for i in range(len(ts))), encoding="utf-8")
        mas, sonido = _sonido(m, recursos or carpeta, total, 2)
        (td / "sonido.txt").write_text("[1:a]anull[aj];" + sonido, encoding="utf-8")
        r = correr_ff([ffmpeg, "-v", "error", "-y", "-f", "concat", "-i", "lista.txt", "-i", Path(base).resolve(), *mas, "-/filter_complex", "sonido.txt", "-map", "0:v", "-map", "[ao]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-t", f"{total:.3f}", "-movflags", "+faststart", destino.resolve()], cwd=str(td), timeout=3 * 3600)
        if r.returncode or not destino.exists():
            raise RuntimeError("No he podido juntar los tramos del vídeo: " + (r.stderr or "").strip()[-300:])
    finally:
        shutil.rmtree(td, ignore_errors=True)
    return destino


def montar(bruto, plan, palabras, destino, formato, carpeta, ffmpeg="ffmpeg", recursos=None, graficos=None, base=None, tintes=None, ventana=None):
    """Corta, junta y encuadra; pone los zooms, los planos encima de la voz, los subtítulos, los textos y las tarjetas; y deja la voz a
    -14 LUFS con la música debajo. ffmpeg corre en `carpeta` (rutas cortas y sin «C:» en el filtro de subtítulos, que en Windows da
    guerra). `recursos`: la carpeta con las imágenes y la música de esa pieza; lo que no esté ahí, no se pone. `graficos`: {nombre: .mov transparente} de Hyperframes.
    `base`: los cortes ya unidos y encuadrados (ver `unir_cortes`), cuando hay `tintes` ({nombre: .mov transparente}).
    `ventana` (desde, hasta): solo ese tramo y sin sonido. Un vídeo de más de 100 s se monta así, por tramos (`_por_tramos`)."""
    carpeta, destino = Path(carpeta), Path(destino)
    carpeta.mkdir(parents=True, exist_ok=True)
    destino.parent.mkdir(parents=True, exist_ok=True)
    m = al_montado(plan)
    if base and not ventana and sum(b - a for a, b in plan["cortes"]) > 100:
        return _por_tramos(bruto, plan, palabras, destino, formato, carpeta, ffmpeg, recursos, graficos, base, tintes, m)
    v0 = ventana[0] if ventana else 0.0
    if ventana:
        for k_ in ("zooms", "planos", "graficos", "tintes"):
            m[k_] = [{**x, "desde": x["desde"] - v0, "hasta": x["hasta"] - v0} for x in m[k_] if x["desde"] < ventana[1] and x["hasta"] > v0]
    (carpeta / "subs.ass").write_text(ass(remapear(palabras, plan["cortes"]), m, formato), encoding="utf-8")
    ancho, alto = TAMANOS[formato]
    total = sum(b - a for a, b in plan["cortes"])
    llenar = f"scale={ancho}:{alto}:force_original_aspect_ratio=increase,crop={ancho}:{alto},setsar=1"
    entero = f"scale={ancho}:{alto}:force_original_aspect_ratio=decrease,pad={ancho}:{alto}:(ow-iw)/2:(oh-ih)/2,setsar=1"
    entradas = ["-i", Path(bruto).resolve()]
    n, k = 0, 1
    if base:
        entradas += [*(["-ss", f"{v0:.4f}", "-t", f"{ventana[1] - v0:.4f}"] if ventana else []), "-i", Path(base).resolve()]
        f, k = ["[1:v]null[b0]" + ("" if ventana else ";[1:a]anull[aj]")], 2
    else:
        f = [_cortes(plan, llenar if plan["encuadre"] == "llenar" else entero)]
    for x in m["tintes"]:   # antes que el zoom: así la silueta y lo que tiñe se mueven juntos
        mov = (tintes or {}).get(x["nombre"])
        if mov:
            t0 = round(x["desde"] * 30) / 30
            entradas += ["-i", Path(mov).resolve()]
            f.append(f"[{k}:v]setpts=PTS-STARTPTS+{t0:.4f}/TB[s{n}];[b{n}][s{n}]overlay=format=auto:eof_action=pass:enable='between(t,{t0 - 0.01:.4f},{x['hasta'] + 0.02:.4f})',format=yuv420p[b{n + 1}]")
            n, k = n + 1, k + 1
    if m["zooms"]:   # todos en un filtro: uno por zoom repasaría el vídeo entero cada vez
        def si(valor, normal):
            x = str(normal)
            for z in reversed(m["zooms"]):
                x = f"if(between(t\\,{z['desde']:.3f}\\,{z['hasta'] - 0.001:.3f})\\,{valor(z)}\\,{x})"
            return x
        par = lambda v: int(round(v / 2) * 2)   # noqa: E731
        f.append(f"[b{n}]scale=w='{si(lambda z: par(ancho * z['escala']), ancho)}':h='{si(lambda z: par(alto * z['escala']), alto)}':eval=frame,"
                 f"crop={ancho}:{alto}:x='{si(lambda z: par((par(ancho * z['escala']) - ancho) * z['x']), 0)}':y='{si(lambda z: par((par(alto * z['escala']) - alto) * z['y']), 0)}',setsar=1[b{n + 1}]")
        n += 1
    for p in m["planos"]:
        d = p["hasta"] - p["desde"]
        if p.get("imagen"):
            img = Path(recursos or carpeta) / p["imagen"]
            if img.suffix.lower() not in EXT_IMAGEN or not img.is_file():
                continue
            entradas += ["-loop", "1", "-framerate", "30", "-t", f"{d:.3f}", "-i", img.resolve()]
            origen, k = f"[{k}:v]", k + 1
        elif base:
            trozo = carpeta / f"plano_{n}.mov"
            _trozo(bruto, p["bruto_desde"], d, llenar, trozo, ffmpeg, False)
            entradas += ["-i", trozo.resolve()]
            origen, k = f"[{k}:v]", k + 1
        else:
            origen = f"[0:v]trim=start={p['bruto_desde']:.3f}:end={p['bruto_desde'] + d:.3f},"
        f.append(f"{origen}{llenar},fps=30,format=yuv420p,setpts=PTS-STARTPTS+{p['desde']:.3f}/TB[s{n}];"
                 f"[b{n}][s{n}]overlay=eof_action=pass:enable='between(t,{p['desde']:.3f},{p['hasta']:.3f})'[b{n + 1}]")
        n += 1
    for g in m["graficos"]:
        mov = (graficos or {}).get(g["nombre"])
        if not mov:
            continue
        entradas += ["-i", Path(mov).resolve()]
        f.append(f"[{k}:v]setpts=PTS-STARTPTS+{g['desde']:.3f}/TB[s{n}];[b{n}][s{n}]overlay=format=auto:eof_action=pass:enable='between(t,{g['desde']:.3f},{g['hasta']:.3f})',format=yuv420p[b{n + 1}]")
        n, k = n + 1, k + 1
    letras = carpeta_propia() / "letras"   # las letras de su marca (.ttf), si las tiene: libass no las baja
    if letras.is_dir():
        (carpeta / "letras").mkdir(exist_ok=True)
        for x in letras.glob("*.ttf"):
            shutil.copy2(x, carpeta / "letras" / x.name)
    sub_ = "subtitles=subs.ass" + (":fontsdir=letras" if letras.is_dir() else "")
    f.append(f"[b{n}]setpts=PTS+{v0:.4f}/TB,{sub_},setpts=PTS-{v0:.4f}/TB[vo]" if ventana else f"[b{n}]{sub_}[vo]")
    if ventana:
        (carpeta / "filtro.txt").write_text(";".join(f), encoding="utf-8")
        r = correr_ff([ffmpeg, "-v", "error", "-y", *entradas, "-/filter_complex", "filtro.txt", "-map", "[vo]", "-an", "-frames:v", str(round((ventana[1] - v0) * 30)),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-video_track_timescale", "30000", destino.resolve()], cwd=str(carpeta), timeout=3 * 3600)
        if r.returncode or not destino.exists():
            raise RuntimeError("El montaje con ffmpeg no ha salido: " + (r.stderr or "").strip()[-300:])
        return destino
    mas, sonido = _sonido(m, recursos or carpeta, total, k)
    entradas += mas
    f.append(sonido)
    (carpeta / "filtro.txt").write_text(";".join(f), encoding="utf-8")
    r = correr_ff([ffmpeg, "-v", "error", "-y", *entradas, "-/filter_complex", "filtro.txt", "-map", "[vo]", "-map", "[ao]",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                destino.resolve()], cwd=str(carpeta), timeout=6 * 3600)
    if r.returncode or not destino.exists():
        raise RuntimeError("El montaje con ffmpeg no ha salido: " + (r.stderr or "").strip()[-300:])
    return destino


def hojas(video, carpeta, nombre, ffmpeg="ffmpeg", ffprobe="ffprobe", cada=None, maximo=8):
    """Hojas de fotogramas de 6×5 para que Claude VEA el vídeo sin terminal. Devuelve [(archivo, primer segundo, cada cuántos)]."""
    d = duracion(video, ffprobe)
    cada = max(cada or 1.0, d / (30 * maximo))
    carpeta = Path(carpeta)
    r = correr([ffmpeg, "-v", "error", "-y", "-i", Path(video).resolve(), "-vf", f"fps=1/{cada:.4f}:start_time=0,scale=230:-2,tile=6x5:padding=4", "-q:v", "4", f"{nombre}_%02d.jpg"], cwd=str(carpeta), timeout=3600)
    if r.returncode:
        raise RuntimeError("No he podido sacar los fotogramas del vídeo.")
    return [(x.name, i * 30 * cada, cada) for i, x in enumerate(sorted(carpeta.glob(f"{nombre}_*.jpg")))]


def medir(video, ffmpeg="ffmpeg", ffprobe="ffprobe"):
    """Lo que se puede comprobar sin opinar: duración, volumen, silencios y trozos en negro."""
    r = correr([ffmpeg, "-hide_banner", "-nostats", "-i", video, "-vf", "blackdetect=d=0.15:pix_th=0.08", "-af", "silencedetect=n=-38dB:d=0.7,ebur128", "-f", "null", "-"], timeout=3600)
    t = r.stderr or ""
    vol = re.findall(r"I:\s+(-?[\d.]+) LUFS", t)
    return {"duracion": round(duracion(video, ffprobe), 1), "lufs": float(vol[-1]) if vol else None,
            "silencios": [[round(float(a), 1), round(float(b), 1)] for a, b in re.findall(r"silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)", t)],
            "negros": [[round(float(a), 1), round(float(b), 1)] for a, b in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", t)]}


def ligera(video, destino, formato, ffmpeg="ffmpeg"):
    """La vista previa para ConteniOS: 720 px de alto (o de ancho en vertical), sin pasar de 50 MB."""
    esc = "scale=720:-2" if formato == "vertical" else "scale=-2:720"
    for crf in (28, 32, 36):
        r = correr([ffmpeg, "-v", "error", "-y", "-i", video, "-vf", esc, "-c:v", "libx264", "-preset", "veryfast", "-crf", str(crf), "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", destino], timeout=3 * 3600)
        if r.returncode == 0 and Path(destino).exists() and Path(destino).stat().st_size <= MAX_PREVIA:
            return Path(destino)
    d = duracion(video)   # un largo no cabe ni así: 480 px y el caudal justo para que quepa
    kb = int(44e6 * 8 / 1000 / max(1, d)) - 48
    if kb >= 90:
        r = correr([ffmpeg, "-v", "error", "-y", "-i", video, "-vf", "scale=-2:480,fps=24" if formato == "largo" else "scale=480:-2,fps=24", "-c:v", "libx264", "-preset", "fast", "-b:v", f"{kb}k", "-maxrate", f"{int(kb * 1.3)}k", "-bufsize", f"{kb * 3}k",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "48k", "-ac", "1", "-movflags", "+faststart", destino], timeout=3 * 3600)
        if r.returncode == 0 and Path(destino).stat().st_size <= MAX_PREVIA:
            return Path(destino)
    raise RuntimeError("La vista previa no baja de 50 MB (el límite del plan gratuito): no se sube.")


def fotogramas(video, desde, cuales, filtro, patron, carpeta, ffmpeg="ffmpeg"):
    """Saca justo esos fotogramas (contados desde `desde`), uno por archivo."""
    sel = "+".join(f"eq(n,{i})" for i in cuales)
    r = correr_ff([ffmpeg, "-v", "error", "-y", "-ss", f"{max(0, desde):.4f}", "-i", Path(video).resolve(), "-vf", f"select='{sel}',{filtro}",
                   "-fps_mode", "passthrough", "-frames:v", str(len(cuales)), "-q:v", "2", patron], cwd=str(carpeta), timeout=300)
    return r.returncode == 0 and (Path(carpeta) / (patron % len(cuales))).exists()


def probar(carpeta, ffmpeg="ffmpeg", ffprobe="ffprobe", python=None):
    """Monta de verdad un vídeo de cuatro segundos con cada paso de una edición: que ffmpeg arranque no demuestra que conozca las opciones."""
    td = Path(carpeta) / "montaje"
    shutil.rmtree(td, ignore_errors=True)
    td.mkdir(parents=True)
    try:
        r = correr([ffmpeg, "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=300:duration=4", "-shortest",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", td / "bruto.mp4"], timeout=300)
        if r.returncode:
            raise RuntimeError("ffmpeg no ha podido hacer el vídeo de prueba: " + (r.stderr or "").strip()[-200:])
        silencios(td / "bruto.mp4", ffmpeg)
        palabras = [{"w": "hola", "t0": 0.3, "t1": 0.8}, {"w": "prueba", "t0": 2.3, "t1": 2.8}]
        plan = al_montado(validar({"cortes": [{"desde": 0, "hasta": 1.5}, {"desde": 2, "hasta": 3.5}], "subtitulos": True, "textos": [{"desde": 0.2, "hasta": 1, "texto": "Prueba"}],
                                   "tintes": [{"nombre": "t", "desde": 2.2, "hasta": 2.7, "color": "rojo", "que": "prueba"}]}, 4))
        base = unir_cortes(td / "bruto.mp4", plan, td / "base.mov", "vertical", td, ffmpeg)
        if not fotogramas(base, 0, [0, 10], "scale=180:-2", "f_%d.jpg", td, ffmpeg):
            raise RuntimeError("ffmpeg no ha podido sacar los fotogramas de prueba.")
        x, tinte = plan["tintes"][0], td / "tinte.mov"
        (td / "t.json").write_text(json.dumps({"video": str(base.resolve()), "ffmpeg": str(ffmpeg), "ancho": 1080, "alto": 1920, "fps": 30, "inicio": x["desde"], "fotogramas": 15, "color": [220, 42, 40],
                                               "claves": [{"n": k, "poligonos": [[[.3, .3], [.7, .3], [.7, .7], [.3, .7]]], "quitar": []} for k in (0, 14)],
                                               "salida": str(tinte.resolve()), "hoja": str((td / "t.jpg").resolve())}), encoding="utf-8")
        r = correr([python or sys.executable, "-B", Path(__file__).with_name("tinte.py"), (td / "t.json").resolve()], timeout=300)
        if r.returncode or not tinte.exists():
            raise RuntimeError("No se puede pintar de rojo y verde: " + (r.stderr or "").strip()[-200:])
        for n, b, ti in (("directo", None, None), ("unido", base, {"t": tinte})):
            (td / n).mkdir()
            final = montar(td / "bruto.mp4", plan, palabras, td / f"{n}.mp4", "vertical", td / n, ffmpeg, base=b, tintes=ti)
            if abs(duracion(final, ffprobe) - 3) > 0.2:
                raise RuntimeError("El vídeo de prueba no dura lo que tiene que durar.")
        (td / "largo").mkdir()
        _por_tramos(td / "bruto.mp4", plan, palabras, td / "largo.mp4", "vertical", td / "largo", ffmpeg, td, None, base, {"t": tinte}, plan)
        hojas(final, td, "hoja", ffmpeg, ffprobe, cada=1.0, maximo=1)
        medir(final, ffmpeg, ffprobe)
        ligera(final, td / "ligera.mp4", "vertical", ffmpeg)
    finally:
        shutil.rmtree(td, ignore_errors=True)


def leer_plan(ruta):
    try:
        return json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None

#!/usr/bin/env python3
"""ConteniOS 0.22.0 · Monta un clip de un vídeo largo en uno de los formatos nuevos (1080×1920):
  · «vertical»: él a pantalla completa y subtítulos del tamaño de sus reels (Poppins Bold 64).
  · «pizarra»: él abajo y arriba una pizarra que se va dibujando según habla (o vídeos y fotos de recurso).
Moha (24-12-2026): «no quiero que los subtitulos sean tan grandes que sean como los reels que hacemos de normal» y «que salga yo en la
parte de abajo y arriba que salgan o bien videos de recursos o pizarra que se va escribiendo o algo relacionado al video».

Lo ejecuta el trabajador, fuera del sandbox, con una espec que escribe el Claude que edita y que aquí se comprueba ENTERA: son datos
(nombres de dibujos, textos cortos, segundos y rutas de su carpeta), nunca órdenes ni filtros.

Uso:  python3 formato_clip.py ESPEC.json CARPETA_DE_TRABAJO
ESPEC.json (todos los segundos, los del vídeo de entrada):
  {"formato": "pizarra", "video": "bruto/clip.mp4", "palabras": "palabras.txt", "salida": "export/clip.mp4",
   "tramos": [[0.0, 12.4], [12.9, 30.2]],     # opcional: lo que se queda (para quitar pausas); sin esto, entero
   "centro_x": 0.55,                          # dónde está él a lo ancho (0-1)
   "escala": 0.86,                            # opcional, solo vertical (0.8-1): él más pequeño y más abajo, para que el título quepa encima
   "sub_y": 1330,                             # opcional, solo vertical: altura de los subtítulos (el pecho)
   "reemplazos": {"chucharías": "chucherías"}, "quitar": [13.4],   # palabras mal transcritas
   "gancho_pantalla": "¿Más proteína, más músculo?",   # los 3 primeros segundos, en dos líneas (« | » = dónde partir); en la pizarra, su título
   "tapados": [[3.0, 9.5]],                   # donde el vídeo ya lleva un gráfico a pantalla completa: se enseña entero, sin recortar
   "arriba": [{"desde": 4, "hasta": 7, "archivo": "recursos/arroz.mp4"}],   # opcional, pizarra: un recurso en su sitio
   "pizarra": {"titulo": "",
     "celdas": [{"fila": 1, "col": 1, "dibujo": "batido", "pie": "proteína", "nota": "no tanta", "color": "tinta", "t": 1.2}, …],
     "flechas": [{"fila": 1, "de": 1, "t": 2.3}, …]}}   # de la columna `de` a la siguiente
  Una celda puede llevar, en vez de `dibujo`, sus `trazos`: hasta 12 trazos SVG en una caja de 200×200 (solo M L H V C Q Z, absolutos).
Deja la salida y, al lado, `<salida>_control.jpg` (una hoja con 10 fotogramas para revisarla).
"""
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
LETRAS = AQUI / "letras"
W, H, MEDIO = 1080, 1920, 1100   # MEDIO: hasta dónde llega la pizarra
# Lo que se ve en Reels y Shorts a pantalla completa (medido el 25-12-2026 en dos capturas de Moha: editor/subtitulos/simular_movil.py):
# títulos, dibujos y subtítulos van dentro. Arriba tapan los botones de Instagram; abajo, el pie; a los lados, el móvil recorta.
SEGURO_Y, SEGURO_X = (288, 1382), (100, 980)
TITULO_DURA = 3.5   # en la pizarra, el título va grande al principio y luego deja sitio a los dibujos
COLORES = {"tinta": (29, 36, 51), "azul": (0, 119, 182), "rojo": (211, 58, 44)}
PAPEL = (251, 250, 246)


def _bin(n):
    return shutil.which(n) or next((str(p) for p in (Path.home() / ".local/bin" / n, Path("/opt/homebrew/bin") / n) if p.exists()), n)


def _fondo(f):
    """El color del borde de un dibujo, para que no se note dónde acaba (el del papel, si es transparente)."""
    from PIL import Image   # noqa: PLC0415
    c = Image.open(f).convert("RGBA").getpixel((2, 2))
    return "%02x%02x%02x" % (c[:3] if c[3] > 200 else PAPEL)


class Mal(ValueError):
    pass


# ---------------------------------------------------------------- los dibujos (caja de 200×200)
def _circulo(cx, cy, r):
    k = r * .5523
    return f"M{cx} {cy - r} C{cx + k} {cy - r} {cx + r} {cy - k} {cx + r} {cy} C{cx + r} {cy + k} {cx + k} {cy + r} {cx} {cy + r} C{cx - k} {cy + r} {cx - r} {cy + k} {cx - r} {cy} C{cx - r} {cy - k} {cx - k} {cy - r} {cx} {cy - r}"


DIBUJOS = {
    "batido": ["M36 40 L50 184 Q52 196 66 196 L134 196 Q148 196 150 184 L164 40", "M24 40 L176 40", "M58 40 L66 6 L134 6 L142 40", "M46 112 L154 112"],
    "reloj": [_circulo(100, 100, 92), "M100 100 L100 42", "M100 100 L144 122"],
    "cara_mal": [_circulo(100, 100, 92), "M58 76 L84 86", "M142 76 L116 86", "M62 144 Q100 114 138 144"],
    "cara_bien": [_circulo(100, 100, 92), "M68 74 L68 88", "M132 74 L132 88", "M58 122 Q100 164 142 122"],
    "cuenco": ["M8 104 L192 104 Q188 192 100 192 Q12 192 8 104 Z", "M26 98 Q32 50 72 60 Q98 18 128 58 Q170 50 176 98", "M70 86 L78 76", "M102 72 L112 80", "M136 86 L144 76"],
    "rayo": ["M120 6 L42 112 L98 112 L76 196 L160 84 L104 84 Z"],
    "bascula": ["M14 36 L186 36 L170 176 L30 176 Z", "M68 92 Q100 58 132 92", "M100 90 L118 68"],
    "plato": [_circulo(100, 100, 76), _circulo(100, 100, 46), "M8 30 L8 170", "M192 30 L192 170"],
    "botella": ["M78 6 L122 6 L122 40 Q148 58 148 86 L148 178 Q148 194 132 194 L68 194 Q52 194 52 178 L52 86 Q52 58 78 40 Z", "M54 112 L146 112"],
    "gota": ["M100 8 Q166 92 166 130 Q166 194 100 194 Q34 194 34 130 Q34 92 100 8 Z", "M64 134 Q66 164 92 168"],
    "pesa": ["M50 100 L150 100", "M50 52 L50 148", "M150 52 L150 148", "M26 68 L26 132", "M174 68 L174 132", "M8 88 L8 112", "M192 88 L192 112"],
    "musculo": ["M22 178 Q14 110 46 40 Q56 14 86 24 Q96 34 82 48 L68 58 Q70 86 82 96 Q126 62 164 96 Q196 134 172 178 Z", "M96 112 Q116 120 120 140"],
    "cama": ["M8 60 L8 172", "M8 142 L192 142 L192 172", "M192 142 L192 116 Q192 98 172 98 L76 98 L76 142", _circulo(42, 112, 16), "M122 28 L156 28 L122 64 L156 64"],
    "corazon": ["M100 184 Q8 116 12 66 Q18 20 60 20 Q88 22 100 52 Q112 22 140 20 Q182 20 188 66 Q192 116 100 184 Z"],
    "medalla": [_circulo(100, 134, 56), "M66 88 L36 8 L76 8 L100 66", "M134 88 L164 8 L124 8 L100 66", "M100 108 L100 160"],
    "calendario": ["M16 34 L184 34 L184 186 L16 186 Z", "M16 76 L184 76", "M58 14 L58 52", "M142 14 L142 52", "M54 128 L86 156 L146 102"],
    "manzana": ["M100 60 Q60 34 32 70 Q10 116 48 172 Q72 200 100 182 Q128 200 152 172 Q190 116 168 70 Q140 34 100 60 Z", "M100 60 Q98 30 114 10", "M114 32 Q142 6 162 24 Q142 50 114 32"],
    "verdura": ["M100 196 L100 112", "M100 150 L68 122", "M100 142 L134 116", "M62 122 Q12 120 22 78 Q18 36 62 42 Q80 2 118 22 Q162 14 164 58 Q196 82 170 108 Q154 126 134 118 Q100 128 62 122 Z"],
    "carne": ["M30 120 Q14 60 70 34 Q132 8 170 54 Q196 96 158 132 Q118 158 92 150 Q48 156 30 120 Z", _circulo(120, 82, 22), "M64 106 Q70 84 88 80"],
    "cerebro": ["M96 28 Q62 8 46 42 Q12 50 24 92 Q6 124 38 146 Q46 184 96 172 Z", "M104 28 Q138 8 154 42 Q188 50 176 92 Q194 124 162 146 Q154 184 104 172 Z", "M56 78 Q74 80 74 98", "M144 78 Q126 80 126 98"],
    "persona": [_circulo(100, 40, 32), "M100 72 L100 136", "M50 96 L150 96", "M100 136 L62 194", "M100 136 L138 194"],
    "pregunta": ["M54 62 Q56 12 102 12 Q150 14 148 62 Q146 92 104 108 L104 138", "M104 176 L104 182"],
    "bien": ["M18 108 L76 168 L184 32"],
    "mal": ["M28 28 L172 172", "M172 28 L28 172"],
    "sube": ["M100 190 L100 18", "M42 76 L100 14 L158 76"],
    "baja": ["M100 10 L100 182", "M42 124 L100 186 L158 124"],
    "termometro": ["M80 118 L80 32 Q80 8 100 8 Q120 8 120 32 L120 118", _circulo(100, 152, 40), "M100 152 L100 66", "M136 40 L156 40", "M136 70 L156 70"],
}


def trazo_a_puntos(d):
    """Un trazo SVG sencillo (M L H V C Q Z, absolutos) → listas de puntos. Cualquier otra cosa: Mal."""
    if not isinstance(d, str) or len(d) > 600 or not re.fullmatch(r"[MLHVCQZ0-9 .,\-]+", d):
        raise Mal("un trazo solo lleva M L H V C Q Z y números")
    toks = re.findall(r"[MLHVCQZ]|-?\d+(?:\.\d+)?", d)
    if not toks or toks[0] != "M":
        raise Mal("un trazo empieza por M")
    subs, x, y, i, orden = [], 0.0, 0.0, 0, None

    def toma(n):
        nonlocal i
        v = toks[i:i + n]
        if len(v) < n or any(re.fullmatch("[A-Z]", q) for q in v):
            raise Mal("a un trazo le faltan números")
        i += n
        v = [float(q) for q in v]
        if any(abs(q) > 400 for q in v):
            raise Mal("un trazo se sale de su caja")
        return v
    while i < len(toks):
        if re.fullmatch("[A-Z]", toks[i]):
            orden = toks[i]
            i += 1
            if orden == "Z":
                if subs and len(subs[-1]) > 1:
                    subs[-1].append(subs[-1][0])
                    x, y = subs[-1][0]
                orden = None
                continue
        if orden is None:
            raise Mal("trazo sin orden")
        if orden == "M":
            x, y = toma(2)
            subs.append([(x, y)])
            orden = "L"
            continue
        if orden == "L":
            x, y = toma(2)
        elif orden == "H":
            x = toma(1)[0]
        elif orden == "V":
            y = toma(1)[0]
        elif orden in "CQ":
            v = toma(6 if orden == "C" else 4)
            p0 = (x, y)
            if orden == "Q":
                a, b, c, e = v
                v = [p0[0] + 2 / 3 * (a - p0[0]), p0[1] + 2 / 3 * (b - p0[1]), c + 2 / 3 * (a - c), e + 2 / 3 * (b - e), c, e]
            for k in range(1, 17):
                t = k / 16
                s = 1 - t
                subs[-1].append(tuple(s ** 3 * p0[j] + 3 * s * s * t * v[j] + 3 * s * t * t * v[2 + j] + t ** 3 * v[4 + j] for j in (0, 1)))
            x, y = v[4], v[5]
            continue
        subs[-1].append((x, y))
    return [s for s in subs if len(s) > 1]


def a_mano(pts, semilla):
    """Puntos cada ~6 px con un temblor suave, para que no parezca hecho con regla."""
    r = random.Random(semilla)
    f = [(r.uniform(.012, .022), r.uniform(0, 6.28), r.uniform(1.2, 2.4)) for _ in range(4)]
    out, s = [], 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        d = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(d / 6))
        for k in range(n):
            q = k / n
            u = s + d * q
            out.append((x0 + (x1 - x0) * q + f[0][2] * math.sin(f[0][0] * u + f[0][1]) + .5 * f[1][2] * math.sin(3 * f[1][0] * u + f[1][1]),
                        y0 + (y1 - y0) * q + f[2][2] * math.sin(f[2][0] * u + f[2][1]) + .5 * f[3][2] * math.sin(3 * f[3][0] * u + f[3][1])))
        s += d
    out.append(pts[-1])
    return out


# ---------------------------------------------------------------- comprobar la espec
def _num(v, a, b, que):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not a <= v <= b:
        raise Mal(f"{que}: un número entre {a} y {b}")
    return float(v)


def _txt(v, n, que):
    if v is None:
        return ""
    if not isinstance(v, str) or len(v) > n:
        raise Mal(f"{que}: un texto de {n} letras como mucho")
    return re.sub(r"\s+", " ", re.sub(r"[{}\\\x00-\x1f]", " ", v)).strip()


def _ruta(trabajo, v, que, exts, existe=True):
    if not isinstance(v, str) or not v:
        raise Mal(f"falta «{que}»")
    p = (trabajo / v).resolve()
    if not p.is_relative_to(trabajo) or ".directo" in p.relative_to(trabajo).parts:
        raise Mal(f"«{que}» está fuera de la carpeta de trabajo")
    if p.suffix.lower() not in exts:
        raise Mal(f"«{que}» tiene que ser {', '.join(exts)}")
    if existe and not p.is_file():
        raise Mal(f"no existe «{que}»: {v[:80]}")
    return p


def _pares(v, dur, que, maximo):
    if v is None:
        return []
    if not isinstance(v, list) or len(v) > maximo:
        raise Mal(f"«{que}»: una lista de [desde, hasta]")
    out = []
    for x in v:
        if not isinstance(x, list) or len(x) != 2:
            raise Mal(f"«{que}»: cada uno, [desde, hasta]")
        a, b = _num(x[0], 0, dur + .5, que), min(dur, _num(x[1], 0, dur + 5, que))
        if b - a < .1:
            raise Mal(f"«{que}»: un trozo dura menos de una décima")
        out.append((a, b))
    return out


def medidas(video):
    r = subprocess.run([_bin("ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration",
                        "-of", "json", str(video)], capture_output=True, text=True, timeout=60)
    try:
        j = json.loads(r.stdout)
        s = j["streams"][0]
        a, b = s["r_frame_rate"].split("/")
        return int(s["width"]), int(s["height"]), min(60.0, float(a) / float(b)), float(j["format"]["duration"])
    except (KeyError, IndexError, ValueError, ZeroDivisionError):
        raise Mal("no se puede leer el vídeo") from None


def comprobar(e, trabajo):
    if not isinstance(e, dict) or e.get("formato") not in ("vertical", "pizarra"):
        raise Mal("formato: vertical o pizarra")
    V = (".mp4", ".mov", ".m4v")
    o = {"trabajo": trabajo, "formato": e["formato"], "video": _ruta(trabajo, e.get("video"), "video", V), "salida": _ruta(trabajo, e.get("salida"), "salida", (".mp4",), False)}
    if o["salida"] == o["video"]:
        raise Mal("la salida no puede ser el vídeo de entrada")
    o["w"], o["h"], o["fps"], o["dur"] = medidas(o["video"])
    if o["dur"] > 180:
        raise Mal("un clip dura 3 minutos como mucho")
    o["palabras"] = _ruta(trabajo, e.get("palabras"), "palabras", (".txt",))
    o["tramos"] = _pares(e.get("tramos"), o["dur"], "tramos", 60) or [(0.0, o["dur"])]
    if any(b[0] < a[1] - .001 for a, b in zip(o["tramos"], o["tramos"][1:])):
        raise Mal("«tramos»: en orden y sin pisarse")
    o["tapados"] = _pares(e.get("tapados"), o["dur"], "tapados", 20)
    o["centro_x"] = _num(e.get("centro_x", .5), 0, 1, "centro_x")
    o["sub_y"] = int(_num(e.get("sub_y", 1330), 900, 1560, "sub_y"))
    o["gancho"] = _txt(e.get("gancho_pantalla"), 90, "gancho_pantalla")
    re_ = e.get("reemplazos") or {}
    if not isinstance(re_, dict) or len(re_) > 60:
        raise Mal("reemplazos: {mal: bien}")
    o["reemplazos"] = {_txt(k, 60, "reemplazos").lower(): _txt(v, 60, "reemplazos") for k, v in re_.items()}
    q = e.get("quitar") or []
    if not isinstance(q, list) or len(q) > 60:
        raise Mal("quitar: una lista de segundos")
    o["escala"] = _num(e.get("escala", 1), .8, 1, "escala")   # vertical: él más pequeño y más abajo, para que el título quepa encima
    o["quitar"] = [_num(x, 0, o["dur"], "quitar") for x in q]
    o["arriba"], o["celdas"], o["flechas"], o["titulo"] = [], [], [], ""
    if o["formato"] == "vertical":
        return o
    for x in (e.get("arriba") or [])[:12]:
        if not isinstance(x, dict):
            raise Mal("arriba: {desde, hasta, archivo}")
        (a, b), = _pares([[x.get("desde"), x.get("hasta")]], o["dur"], "arriba", 1)
        o["arriba"].append((a, b, _ruta(trabajo, x.get("archivo"), "arriba", V + (".jpg", ".jpeg", ".png"))))
    p = e.get("pizarra") or {}
    if not isinstance(p, dict) or not isinstance(p.get("celdas") or [], list) or not isinstance(p.get("flechas") or [], list):
        raise Mal("pizarra: {titulo, celdas, flechas}")
    o["titulo"] = _txt(p.get("titulo"), 60, "titulo") or o["gancho"][:60]
    vistas = set()
    for c in p.get("celdas") or []:
        if not isinstance(c, dict):
            raise Mal("cada celda es {fila, col, dibujo, pie, t}")
        f, k = c.get("fila"), c.get("col")
        if f not in (1, 2) or k not in (1, 2, 3) or (f, k) in vistas:
            raise Mal("celdas: fila 1 o 2 y columna 1 a 3, sin repetir")
        vistas.add((f, k))
        if c.get("trazos") is not None:
            if not isinstance(c["trazos"], list) or not 1 <= len(c["trazos"]) <= 12:
                raise Mal("trazos: de 1 a 12")
            trazos = c["trazos"]
        elif c.get("dibujo") in DIBUJOS:
            trazos = DIBUJOS[c["dibujo"]]
        else:
            raise Mal(f"no tengo ese dibujo ({str(c.get('dibujo'))[:30]}). Hay: {', '.join(DIBUJOS)}; o pon sus «trazos»")
        if c.get("color", "tinta") not in COLORES:
            raise Mal("color: tinta, azul o rojo")
        o["celdas"].append({"fila": f, "col": k, "trazos": [s for d in trazos for s in trazo_a_puntos(d)], "pie": _txt(c.get("pie"), 22, "pie"),
                            "nota": _txt(c.get("nota"), 18, "nota"), "color": c.get("color", "tinta"), "t": _num(c.get("t"), 0, o["dur"], "t")})
    for x in p.get("flechas") or []:
        if not isinstance(x, dict) or (x.get("fila"), x.get("de")) not in vistas or (x.get("fila"), (x.get("de") or 0) + 1) not in vistas:
            raise Mal("flechas: {fila, de, t}, entre dos celdas seguidas que existan")
        o["flechas"].append({"fila": x["fila"], "de": x["de"], "t": _num(x.get("t"), 0, o["dur"], "t")})
    if not o["celdas"] and not o["arriba"]:
        raise Mal("la pizarra está vacía: pon celdas o recursos arriba")
    return o


# ---------------------------------------------------------------- tiempos y subtítulos
def en_salida(o, t, borde=False):
    """El segundo `t` de la entrada, en la salida (None si se ha quitado; con `borde`, el corte más cercano)."""
    ac = 0.0
    for a, b in o["tramos"]:
        if t < a:
            return ac if borde else None
        if t <= b:
            return ac + t - a
        ac += b - a
    return ac if borde else None


def leer_palabras(o):
    ws = []
    for l in o["palabras"].read_text(encoding="utf-8").splitlines():
        m = re.match(r"\s*(\d+(?:\.\d+)?)\s+\S+\s+(\S.*)$", l)
        if m:
            ws.append((float(m.group(1)), m.group(2).strip()))
    out = []
    for t, w in ws:
        s = en_salida(o, t)
        if s is None or any(abs(t - q) < .06 for q in o["quitar"]):
            continue
        base = re.sub(r"[^\wáéíóúüñ]", "", w.lower())
        if base in o["reemplazos"]:
            n = o["reemplazos"][base]
            w = (n + (re.search(r"[.,?!…]*$", w).group(0))) if n else ""
        w = re.sub(r"[{}\\]", "", w)
        if w:
            out.append((s, w))
    return out


def grupos(ws, total):
    """2-3 palabras y 16 letras como mucho; una frase que acaba no se junta con la siguiente."""
    g = []
    for t, w in ws:
        if g and g[-1][2] < 3 and len(g[-1][1]) + 1 + len(w) <= 16 and not re.search(r"[.,?!…]$", g[-1][1]) and t - g[-1][3] < 1.0:
            g[-1] = [g[-1][0], g[-1][1] + " " + w, g[-1][2] + 1, t]
        else:
            g.append([t, w, 1, t])
    return [(a, min(g[i + 1][0] if i + 1 < len(g) else total, ult + 1.6, total), re.sub(r"[.,…]+$", "", s)) for i, (a, s, _, ult) in enumerate(g)]


def _ts(s):
    c = int(round(max(0, s) * 100))
    return f"{c // 360000}:{c // 6000 % 60:02d}:{c // 100 % 60:02d}.{c % 100:02d}"


def escribir_ass(ruta, o, total):
    y = MEDIO + 54 if o["formato"] == "pizarra" else min(o["sub_y"], SEGURO_Y[1] - 32)
    L = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "WrapStyle: 2", "", "[V4+ Styles]",
         "Format: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
         "Style: S,Poppins,64,&H00FFFFFF,&H00000000,&H70000000,-1,1,3.5,2,5,60,60,0,1",
         "", "[Events]",
         "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text"]
    for a, b, t in grupos(leer_palabras(o), total):
        if b - a > .04 and t:
            L.append(f"Dialogue: 0,{_ts(a)},{_ts(b)},S,,0,0,0,,{{\\pos(540,{y})}}{t}")
    ruta.write_text("\n".join(L) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- el título de arriba
def en_dos_lineas(texto, mide):
    """El texto partido en dos líneas de ancho parecido (la letra sale lo más grande posible). Con « | » se parte donde diga."""
    if "|" in texto:
        a, b = (x.strip() for x in texto.split("|", 1))
        return [x for x in (a, b) if x]
    ws = texto.split()
    if len(ws) < 3:
        return [texto]
    k = min(range(1, len(ws)), key=lambda n: max(mide(" ".join(ws[:n])), mide(" ".join(ws[n:]))))
    dos = [" ".join(ws[:k]), " ".join(ws[k:])]
    if len(ws) < 6 or max(map(mide, dos)) <= mide("m" * 13):
        return dos
    # muy largo: tres líneas, para que la letra no se quede pequeña ni se salga
    i, j = min(((i, j) for i in range(1, len(ws) - 1) for j in range(i + 1, len(ws))), key=lambda q: max(mide(" ".join(x)) for x in (ws[:q[0]], ws[q[0]:q[1]], ws[q[1]:])))
    return [" ".join(ws[:i]), " ".join(ws[i:j]), " ".join(ws[j:])]


def titulo_vertical(o, ruta):
    """El gancho en pantalla de «vertical»: dos líneas grandes en cajas redondeadas, la primera blanca y la segunda azul.
    Moha (27-12-2026), del de antes (54 px y dos cajas pegadas): «los titulos están mal son feos y demasiado pequeños»."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont   # noqa: PLC0415
    E, tam = 2, 112
    letra = lambda n: ImageFont.truetype(str(LETRAS / "Poppins-Bold.ttf"), n * E)   # noqa: E731
    lineas = en_dos_lineas(o["gancho"], letra(100).getlength)
    while tam > 60 and max(letra(tam).getlength(x) / E + tam * .62 for x in lineas) > SEGURO_X[1] - SEGURO_X[0]:
        tam -= 2
    f, alto, sep = letra(tam), round(tam * 1.2), 8
    im, y = Image.new("RGBA", (W * E, H * E), (0, 0, 0, 0)), SEGURO_Y[0] + 8
    cajas = []
    for n, x in enumerate(lineas):
        an = f.getlength(x) / E + tam * .62
        cajas.append((x, (540 - an / 2, y, 540 + an / 2, y + alto), n))
        y += alto + sep
    sombra = Image.new("L", im.size, 0)
    for _, (a, b, c, d), _ in cajas:
        ImageDraw.Draw(sombra).rounded_rectangle([a * E, (b + 8) * E, c * E, (d + 8) * E], tam * .26 * E, fill=95)
    im.paste((0, 0, 0, 255), (0, 0), sombra.filter(ImageFilter.GaussianBlur(14 * E)))
    dib = ImageDraw.Draw(im)
    for x, (a, b, c, d), n in cajas:
        dib.rounded_rectangle([a * E, b * E, c * E, d * E], tam * .26 * E, fill=COLORES["azul"] if n == len(lineas) - 1 and n else (255, 255, 255))
        dib.text((540 * E, (b + d) / 2 * E), x, font=f, fill=(255, 255, 255) if n == len(lineas) - 1 and n else (17, 20, 28), anchor="mm")
    im.resize((W, H), Image.LANCZOS).save(ruta)


# ---------------------------------------------------------------- la pizarra
class Pizarra:
    """Pinta el segundo `t`: el mismo segundo, la misma imagen. Se dibuja al doble y se reduce (bordes suaves)."""
    ESC = 2

    def __init__(self, o):
        from PIL import Image, ImageDraw, ImageFont   # noqa: PLC0415
        self.I, self.D = Image, ImageDraw
        letra = lambda n: ImageFont.truetype(str(LETRAS / "Kalam-Bold.ttf"), n * self.ESC)   # noqa: E731
        self.cosas = []   # (t, dura, "trazo", puntos, color, grosor) | (t, dura, "texto", texto, x, y, letra, color)
        en = lambda t: en_salida(o, t, borde=True)   # noqa: E731
        filas = {c["fila"] for c in o["celdas"]}
        cols = max([c["col"] for c in o["celdas"]] or [1])
        self.titulo = []
        lineas = en_dos_lineas(o["titulo"], letra(80).getlength) if o["titulo"] else []
        arriba = SEGURO_Y[0] + 6
        alto = (MEDIO - 20 - arriba) / max(1, len(filas))
        xs = {1: [540], 2: [320, 760], 3: [240, 540, 840]}[cols]
        caja = min(200.0, alto - 175) if len(filas) == 2 else min(300.0, alto - 220, 880 / cols - 70)
        if o["titulo"]:
            tam = 124   # grande, en dos líneas y la segunda en azul (Moha, 27-12-2026: «demasiado pequeños»)
            while tam > 56 and max(letra(tam).getlength(x) for x in lineas) / self.ESC > SEGURO_X[1] - SEGURO_X[0]:
                tam -= 2
            self.titulo = [(x, SEGURO_Y[0] + 62 + n * round(tam * 1.02), letra(tam), COLORES["azul" if n and n == len(lineas) - 1 else "tinta"]) for n, x in enumerate(lineas)]
        orden = {f: i for i, f in enumerate(sorted(filas))}
        cy = lambda f: arriba + alto * orden[f] + (alto - 30) / 2   # noqa: E731
        # Nunca una pizarra vacía al empezar (Moha, 27-12-2026): sin un recurso en el segundo 0, el primer dibujo ya está hecho
        primera = min(range(len(o["celdas"])), key=lambda k: en(o["celdas"][k]["t"]), default=None)
        if any(en(a) <= .05 for a, _, _ in o["arriba"]):
            primera = None
        for n, c in enumerate(o["celdas"]):
            t, color, x, y = en(c["t"]), COLORES[c["color"]], xs[c["col"] - 1], cy(c["fila"])
            k = caja / 200
            tr = [[(x + (px - 100) * k, y + (py - 100) * k) for px, py in s] for s in c["trazos"]]
            tr = [a_mano(s, n * 37 + i) for i, s in enumerate(tr)]
            largo = [self._largo(s) for s in tr]
            dura, ac = min(1.1, .45 + sum(largo) / 2600), 0.0
            if n == primera:
                t = -(dura + .6)   # con su pie; la nota, si la hay, se escribe enseguida
            for s, q in zip(tr, largo):
                parte = dura * q / max(1, sum(largo))
                self.cosas.append((t + ac, parte, "trazo", s, color, 8))
                ac += parte
            hueco = 880 / cols - 12
            if c["pie"]:
                self.cosas.append((t + dura * .7, .5, "texto", c["pie"], x, y + caja / 2 + 52, self._cabe(letra, c["pie"], hueco, 58 if cols == 3 else 70), color))
            if c["nota"]:
                ny = y - caja / 2 - 40
                fn = self._cabe(letra, c["nota"], hueco, 52)
                self.cosas.append((t + dura + .3, .5, "texto", c["nota"], x, ny, fn, COLORES["rojo"]))
                an = fn.getlength(c["nota"]) / self.ESC / 2
                self.cosas.append((t + dura + .8, .3, "trazo", a_mano([(x - an, ny + 30), (x, ny + 34), (x + an, ny + 28)], n), COLORES["rojo"], 9))
        for n, fl in enumerate(o["flechas"]):
            t, y = en(fl["t"]), cy(fl["fila"])
            a, b = xs[fl["de"] - 1] + caja / 2 + 22, xs[fl["de"]] - caja / 2 - 22
            c = next(q["color"] for q in o["celdas"] if (q["fila"], q["col"]) == (fl["fila"], fl["de"] + 1))
            self.cosas += [(t, .25, "trazo", a_mano([(a, y), (b, y)], 90 + n), COLORES[c], 9), (t + .25, .12, "trazo", a_mano([(b - 26, y - 24), (b, y), (b - 26, y + 24)], 95 + n), COLORES[c], 9)]
        self.portada = []   # el primer dibujo, en grande, bajo el título
        if self.titulo and primera is not None:
            c = o["celdas"][primera]
            self.portada = [a_mano([(540 + (px - 100) * 1.7, 730 + (py - 100) * 1.7) for px, py in s], primera * 37 + i) for i, s in enumerate(c["trazos"])]
            self.pie = (c["pie"], self._cabe(letra, c["pie"], 860, 84), COLORES[c["color"]]) if c["pie"] else None
        self.ultima = None

    def _portada(self, d):
        E = self.ESC
        for texto, y, f, color in self.titulo:
            d.text((540 * E, y * E), texto, font=f, fill=color, anchor="mm")
        for s in self.portada:
            d.line([(x * E, y * E) for x, y in s], fill=self.pie[2] if self.pie else COLORES["tinta"], width=12 * E, joint="curve")
        if self.portada and self.pie:
            d.text((540 * E, 980 * E), self.pie[0], font=self.pie[1], fill=self.pie[2], anchor="mm")

    @staticmethod
    def _largo(s):
        return sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(s, s[1:]))

    def _cabe(self, letra, texto, ancho, tam):
        while tam > 28 and letra(tam).getlength(texto) / self.ESC > ancho:
            tam -= 2
        return letra(tam)

    def pintar(self, t):
        E = self.ESC
        if self.titulo and t < TITULO_DURA:
            if not self.ultima or self.ultima[0] != "portada":
                im = self.I.new("RGB", (W * E, MEDIO * E), PAPEL)
                self._portada(self.D.Draw(im))
                self.ultima = ("portada", im.resize((W, MEDIO), self.I.LANCZOS).tobytes())
            return self.ultima[1]
        ks = tuple(round(min(1, max(0, (t - c[0]) / max(.01, c[1]))), 3) for c in self.cosas)
        if self.ultima and self.ultima[0] == ks:
            return self.ultima[1]
        im = self.I.new("RGB", (W * E, MEDIO * E), PAPEL)
        d = self.D.Draw(im)
        for k, c in zip(ks, self.cosas):
            if k <= 0:
                continue
            k = 2 * k * k if k < .5 else 1 - (2 - 2 * k) ** 2 / 2
            if c[2] == "trazo":
                pts, meta = [(x * E, y * E) for x, y in c[3]], self._largo(c[3]) * k * E
                ver, ac = [pts[0]], 0.0
                for a, b in zip(pts, pts[1:]):
                    q = math.hypot(b[0] - a[0], b[1] - a[1])
                    if ac + q >= meta:
                        if q:
                            u = (meta - ac) / q
                            ver.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
                        break
                    ver.append(b)
                    ac += q
                g = c[5] * E
                if len(ver) > 1:
                    d.line(ver, fill=c[4], width=g, joint="curve")
                for x, y in (ver[0], ver[-1]):
                    d.ellipse([x - g / 2, y - g / 2, x + g / 2, y + g / 2], fill=c[4])
            else:
                _, _, _, texto, x, y, f, color = c
                an = f.getlength(texto)
                capa = self.I.new("L", (int(an) + 40, int(f.size * 1.9)), 0)
                self.D.Draw(capa).text((20, capa.height / 2), texto, font=f, fill=255, anchor="lm")
                if k < 1:
                    capa.paste(0, (int(20 + (an + 20) * k), 0, capa.width, capa.height))
                im.paste(color, (int(x * E - an / 2 - 20), int(y * E - capa.height / 2)), capa)
        crudo = im.resize((W, MEDIO), self.I.LANCZOS).tobytes()
        self.ultima = (ks, crudo)
        return crudo


# ---------------------------------------------------------------- montar
def montar(o):
    fps, total = o["fps"], sum(b - a for a, b in o["tramos"])
    n = max(1, int(total * fps))
    piz = o["formato"] == "pizarra"
    with tempfile.TemporaryDirectory(prefix="formato-") as td:
        td = Path(td)
        escribir_ass(td / "s.ass", o, total)
        shutil.copytree(LETRAS, td / "letras")
        ent, fc = ["-i", str(o["video"])], ""
        for i, (a, b) in enumerate(o["tramos"]):
            fc += f"[0:v]trim={a:.3f}:{b:.3f},setpts=PTS-STARTPTS[v{i}];[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st={max(0, b - a - .02):.3f}:d=0.02[a{i}];"
        k = len(o["tramos"])
        fc += "".join(f"[v{i}][a{i}]" for i in range(k)) + f"concat=n={k}:v=1:a=1[vv][aa];[vv]fps={fps:.5f},setsar=1[base];"
        alto = H - MEDIO if piz else round(H * o["escala"]) // 2 * 2
        # el recorte de él: la caja más grande con la forma de la salida, centrada en él
        cw = min(o["w"], int(o["h"] * W / alto)) // 2 * 2
        ch = min(o["h"], int(cw * alto / W)) // 2 * 2
        x = int(min(max(o["centro_x"] * o["w"] - cw / 2, 0), o["w"] - cw))
        y = (o["h"] - ch) // 2
        recorte = f"crop={cw}:{ch}:{x}:{y},scale={W}:{alto}:flags=lanczos,setsar=1"
        falta = 0 if piz else H - alto
        tap = [(en_salida(o, a, True), en_salida(o, b, True)) for a, b in o["tapados"]]
        tap = [(a, b) for a, b in tap if b - a > .05]
        if tap:
            cuando = "+".join(f"between(t,{a:.3f},{b:.3f})" for a, b in tap)
            fc += (f"[base]split=3[b1][b2][b3];[b1]{recorte}[r];[b2]scale={W}:{alto}:force_original_aspect_ratio=increase,crop={W}:{alto},gblur=sigma=40,eq=brightness=-0.15[f];"
                   f"[b3]scale={W}:{alto}:force_original_aspect_ratio=decrease:flags=lanczos[g];[f][g]overlay=(W-w)/2:(H-h)/2,setsar=1[e];[r][e]overlay=0:0:enable='{cuando}'[el];")
        else:
            fc += f"[base]{recorte}[el];"
        if falta:   # la pared sigue hacia arriba: se estiran sus primeras filas (el fondo tiene que ser liso)
            fc += f"[el]split=2[e1][e2];[e1]crop={W}:6:0:0,scale={W}:{falta}:flags=bilinear,gblur=sigma=12,setsar=1[pared];[pared][e2]vstack[elx];"
        el = "elx" if falta else "el"
        if piz:
            ent += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{MEDIO}", "-r", f"{fps:.5f}", "-i", "pipe:0"]
            fc += "[1:v]setsar=1[p0];"
            ult, j = "p0", 2
            for a, b, f in o["arriba"]:
                a, b = en_salida(o, a, True), en_salida(o, b, True)
                if b - a < .1:
                    continue
                ent += (["-loop", "1"] if f.suffix.lower() in (".jpg", ".jpeg", ".png") else ["-stream_loop", "-1"]) + ["-t", f"{b - a:.3f}", "-i", str(f)]
                caja = (f"scale={SEGURO_X[1] - SEGURO_X[0]}:{MEDIO - SEGURO_Y[0]}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad={W}:{MEDIO}:(ow-iw)/2:{SEGURO_Y[0]}+(oh-{SEGURO_Y[0]}-ih)/2:color=0x{_fondo(f)}"
                        if f.suffix.lower() == ".png" else f"scale={W}:{MEDIO}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{MEDIO}")
                fc += (f"[{j}:v]{caja},setsar=1,fps={fps:.5f},setpts=PTS-STARTPTS+{a:.3f}/TB[q{j}];"
                       f"[{ult}][q{j}]overlay=0:0:eof_action=pass:enable='between(t,{a:.3f},{b:.3f})'[p{j}];")
                ult, j = f"p{j}", j + 1
            fc += f"[{ult}][el]vstack,drawbox=x=0:y={MEDIO - 3}:w={W}:h=6:color=0x0077B6:t=fill[t];"
        elif o["gancho"]:
            titulo_vertical(o, td / "titulo.png")
            ent += ["-loop", "1", "-t", "3", "-i", str(td / "titulo.png")]
            fc += f"[1:v]format=rgba,fps={fps:.5f},fade=t=out:st=2.75:d=0.25:alpha=1[tit];[{el}][tit]overlay=0:0:eof_action=pass[t];"
        else:
            fc += f"[{el}]null[t];"
        fc += "[t]ass=s.ass:fontsdir=letras,format=yuv420p[vo]"
        o["salida"].parent.mkdir(parents=True, exist_ok=True)
        tmp = td / "sale.mp4"
        cmd = [_bin("ffmpeg"), "-v", "error", "-y", *ent, "-filter_complex", fc, "-map", "[vo]", "-map", "[aa]", "-frames:v", str(n), "-c:v", "libx264", "-crf", "17",
               "-preset", "medium", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp)]
        errores = open(td / "err.txt", "w+")   # a un archivo: con una tubería llena, ffmpeg se quedaría parado
        pr = subprocess.Popen(cmd, cwd=str(td), stdin=subprocess.PIPE if piz else subprocess.DEVNULL, stderr=errores)
        try:
            if piz:
                P = Pizarra(o)
                for i in range(n):
                    pr.stdin.write(P.pintar(i / fps))
                pr.stdin.close()
        except BrokenPipeError:
            pass
        cod = pr.wait(timeout=3600)
        errores.seek(0)
        txt = errores.read()
        errores.close()
        if cod != 0 or not tmp.exists():
            raise RuntimeError(f"ffmpeg no ha montado el clip: {txt.strip()[-400:]}")
        hoja_td = td / "hoja.jpg"
        subprocess.run([_bin("ffmpeg"), "-v", "error", "-y", "-i", str(tmp), "-vf", f"fps={10 / total:.5f},scale=324:-2,tile=5x2", "-frames:v", "1", "-q:v", "3", str(hoja_td)], capture_output=True, timeout=300)
        # montar tarda: antes de dejar nada, se mira otra vez que la carpeta de salida siga siendo la suya (y no un enlace a otra)
        hoja = o["salida"].with_name(o["salida"].stem + "_control.jpg")
        if o["salida"].parent.resolve() != o["salida"].parent or not o["salida"].parent.is_relative_to(o["trabajo"]):
            raise RuntimeError("la carpeta de salida ha cambiado mientras se montaba")
        for de, a in ((tmp, o["salida"]), (hoja_td, hoja)):
            if de.exists():
                if a.is_symlink():
                    a.unlink()
                shutil.move(str(de), str(a))
    return o["salida"], hoja, total


def main(a):
    if len(a) != 2:
        sys.exit(__doc__)
    trabajo = Path(a[1]).resolve()
    try:
        e = json.loads(Path(a[0]).read_text(encoding="utf-8"))
        o = comprobar(e, trabajo)
    except (Mal, OSError, ValueError, UnicodeDecodeError) as ex:
        sys.exit(f"Espec no válida: {ex}")
    s, h, d = montar(o)
    print(f"ok {os.path.relpath(s, trabajo)} · {d:.1f} s · hoja de control: {os.path.relpath(h, trabajo)}")


if __name__ == "__main__":
    main(sys.argv[1:])

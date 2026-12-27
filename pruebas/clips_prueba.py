#!/usr/bin/env python3
"""Prueba de «Sacar clips» (0.14.2) en el trabajador: una petición se vuelve propuestas (Claude y la transcripción, de mentira,
con el método del paso 11 de editar-video-youtube), y un clip elegido se corta de su vídeo largo con ffmpeg de verdad.
Supabase de juguete y carpetas temporales, como en trabajador_edicion_prueba.py.
Uso: python3 pruebas/clips_prueba.py"""
import json
import os
import re
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-clips-prueba-"))
for d in ("entrada", "editados", "usados", "trabajo", "cache"):
    (tmp / d).mkdir()
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U-MOHA\n")
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SKILLS=str(tmp / "sin-skills"), ESTUDIO_RESPALDOS=str(tmp / "respaldos"), ESTUDIO_DRIVE_RESPALDOS=str(tmp / "drive" / "x" / "y"), ESTUDIO_ENTRADA=str(tmp / "entrada"), ESTUDIO_TRABAJO=str(tmp / "trabajo"),
                  ESTUDIO_ESTABLE="0", ESTUDIO_PANEL_ESTADO=str(tmp / "panel-estado.json"))
AQUI = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AQUI / "trabajador"))
import estudio_trabajador as T  # noqa: E402
import directo_estudio as DS  # noqa: E402

R = T.editor_de_siempre()   # el de verdad, sin cambiarlo; abajo se cambian SOLO sus efectos (en este proceso)
R.EDITADOS, R.USADOS, R.LOG, R.LIMITE = tmp / "editados", tmp / "usados", tmp / "editor.log", tmp / "limite"
R.enlace_drive = lambda archivo, espera=90: f"https://drive.google.com/file/d/{archivo.stem.replace(' ', '_')}/view"
R.transcribir = lambda video, trabajo, segundos=None, salida=None: {"texto": "hoy os hablo de algo que no tiene que ver", "segmentos": []}
R.medidas = lambda p: (1080, 1920)
R.juzgar = lambda tipo, archivo, tr, cands: {"ficha": None, "confianza": 0, "titulo": "Bruto sin pieza"}
PROMPTS, MODO = [], {"v": "ok"}


def lanzar_falso(prompt, esfuerzo, horas, turnos):
    PROMPTS.append((esfuerzo, prompt))
    if "Tú NO montas ni renderizas" in prompt:                    # director
        if MODO["v"] == "dudas":
            Path(re.search(r"Carpeta de trabajo: (\S.*?)\. Transcripción", prompt).group(1), "PREGUNTAS.md").write_text("¿Qué estilo?")
            return 0, ""
        if MODO["v"] == "limite":
            return 1, "You've hit your 5-hour limit · resets 11pm"
        plan = Path(re.search(r"Escribe `(.+?PLAN\.md)`", prompt).group(1))
        plan.parent.mkdir(parents=True, exist_ok=True)
        plan.write_text("Plan")
    elif "revisas el montaje terminado" in prompt:                # revisión del director
        Path(re.search(r"Escribe `(.+?REVISION_\d\.md)`", prompt).group(1)).write_text("VEREDICTO: APROBADO\nBien.")
    else:                                                         # montador
        local = Path(re.search(r"exporta el MP4 final a `(.+?\.mp4)`|deja el MP4 final .*? en `(.+?\.mp4)`", prompt, re.S).group(1)
                     or re.search(r"en `(.+?\.mp4)`", prompt).group(1))
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_bytes(b"montaje")
    return 0, "ok"


R.lanzar = lambda *a, **k: (_ for _ in ()).throw(AssertionError("el Estudio no usa lanzar() del editor de siempre"))
T.lanzar_edicion = lambda prompt, esfuerzo, horas, turnos, trabajo, sb=None, pieza_id=None: lanzar_falso(prompt, esfuerzo, horas, turnos)   # 0.18.0
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


class Falso:
    """PostgREST y Storage de juguete con los filtros que usa el trabajador: eq., in.(…), is.null/true/false y order."""
    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "email": "dueno@prueba.test", "rol": "dueno", "usuario_id": "U-MOHA"}], "espacios": [{"id": "E1", "nombre": "Moha"}],
                  "canales": [{"id": "C-IG", "espacio_id": "E1", "plataforma": "instagram", "activo": True, "orden": 2},
                              {"id": "C-YT", "espacio_id": "E1", "plataforma": "youtube", "activo": True, "orden": 0}],
                  "piezas": [], "editor_estado": [], "editor_latido": [], "ediciones": [], "versiones": [], "correcciones": [], "clips_peticiones": []}
        self.objetos, self.ids = {}, 0

    def _f(self, filas, q):
        for k, v in q.items():
            if k in ("select", "order", "on_conflict"):
                continue
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
            elif v.startswith("in."):
                xs = v[4:-1].split(",")
                filas = [f for f in filas if str(f.get(k)) in xs]
            elif v.startswith("lt."):
                filas = [f for f in filas if f.get(k) is not None and str(f.get(k)) < urllib.parse.unquote(v[3:])]
            elif v.startswith("is."):
                want = {"null": None, "true": True, "false": False}[v[3:]]
                filas = [f for f in filas if f.get(k) is want or (want is False and f.get(k) is False)]
            elif v.startswith("lt."):
                filas = [f for f in filas if f.get(k) is not None and str(f.get(k)) < urllib.parse.unquote(v[3:])]
        return filas

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path.startswith("/storage/"):
            if metodo == "POST":
                self.objetos[u.path] = cuerpo
            return {}
        tabla = u.path.rsplit("/", 1)[1]
        filas = self._f(self.t[tabla], q)
        if metodo == "GET":
            return [json.loads(json.dumps(f)) for f in filas]
        if metodo == "PATCH":
            for f in filas:
                f.update(cuerpo)
            return filas
        if metodo == "POST":
            k = q.get("on_conflict")
            for fila in cuerpo:
                hay = next((f for f in self.t[tabla] if k and f.get(k) == fila.get(k)), None)
                if hay:
                    hay.update(fila)
                else:
                    self.ids += 1
                    self.t[tabla].append({"id": f"00000000-0000-0000-0000-{self.ids:012d}", **fila})
            return [self.t[tabla][-1]] if not k else cuerpo
        if metodo == "DELETE":
            for f in filas:
                self.t[tabla].remove(f)
            return None
        raise AssertionError(metodo)


F = Falso()
import shutil  # noqa: E402
import subprocess  # noqa: E402
sb = T.cliente(F)
TR = tmp / "trabajo"
if not shutil.which("ffmpeg"):
    print("Sin ffmpeg: esta prueba se salta.")
    sys.exit(0)
largo = {"id": "0000000a-0000-0000-0000-000000000000", "espacio_id": "E1", "canal_id": "C-YT", "titulo": "Cómo ganar masa muscular", "formato": "largo",
         "fase": "para_revisar", "fecha": None, "editar": "hecho", "asignado_claude": True, "editar_pedido": None, "orden_edicion": None, "version_actual": 2,
         "editado_url": "https://drive.google.com/file/d/x/view", "bruto_url": None, "borrado": None, "editor_auto_de": None, "indicaciones": "", "estilo": "",
         "idea": "", "guion_gancho": "", "guion_desarrollo": "", "guion_cta": "", "clip_de": None, "pieza_madre": None}
trab = TR / "Estudio - Cómo ganar masa muscular"
(trab / "export").mkdir(parents=True)
largo["bruto_ruta"] = str(trab)
editado = trab / "export" / "Estudio - Cómo ganar masa muscular v2.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=70", "-f", "lavfi", "-i", "sine=frequency=330:duration=70",
                "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(editado)], check=True)
F.t["piezas"].append(largo)
F.t["clips_peticiones"].append({"id": "P1", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T10:00:00"})
PROMPTS_C = []
FRASES = [(0, 6, "Duermo ocho horas y me levanto cansado igual."), (6.5, 14, "Por ejemplo, el café de la tarde te despierta de noche."),
          (14.5, 24, "El problema es que cenas demasiado tarde."), (24.5, 33, "Cena dos horas antes y deja el móvil fuera."),
          (33.5, 40, "Así vas a descansar mucho mejor."),
          (40.5, 52, "Ese café de la tarde te despierta de noche."), (52.5, 66, "Cambia el café de la tarde por un descafeinado y duermes.")]   # otro trozo: dos clips no comparten explicación
R.transcribir = lambda video, trabajo, segundos=None, salida=None: {"texto": "…", "segmentos": [{"start": a, "end": b, "text": t} for a, b, t in FRASES]}


def por_palabra(carpeta):
    """La transcripción por palabra de mentira (la de verdad la hace transcribir_por_palabra.py con la GPU)."""
    carpeta.mkdir(parents=True, exist_ok=True)
    filas = ["# prueba"]
    for a, b, t in FRASES:
        ws = t.split()
        for k, w in enumerate(ws):
            x = a + (b - a - 0.4) * k / len(ws)
            filas.append(f"{x:9.2f}  0:00.00  {w}")
    (carpeta / "transcripcion_por_palabra.txt").write_text("\n".join(filas) + "\n")


por_palabra(tmp / "cache" / "clips" / "P1")
BUENA = {"titulo": "Cenas demasiado tarde", "problema": "Duerme y se levanta cansado", "solucion": "Cenar antes y dejar el móvil fuera", "porque": "x",
         "gancho_pantalla": "¿Te levantas sin energía?", "cierre": "Cena dos horas antes",
         "tramos": [{"desde": 0, "hasta": 6.2, "texto": FRASES[0][2]}, {"desde": 14.5, "hasta": 33.2, "texto": FRASES[2][2] + " " + FRASES[3][2]}]}
MULETILLA = {**BUENA, "titulo": "El café de la tarde", "tramos": [{"desde": 6.5, "hasta": 33.2, "texto": " ".join(t for _, _, t in FRASES[1:4])}]}
FLOJA = {**BUENA, "titulo": "Flojo: sin gancho", "gancho_pantalla": "Algo pasa", "tramos": [{"desde": 14.5, "hasta": 40, "texto": " ".join(t for _, _, t in FRASES[2:5])}]}
JUEZ_VIO = []


def lanzar_clips(prompt, esfuerzo, horas, turnos):
    PROMPTS_C.append(prompt)
    if prompt.startswith("Eres el juez"):
        entrada = json.loads(Path(re.search(r"Están en `(.+?)`", prompt).group(1)).read_text())
        JUEZ_VIO.extend(entrada)
        sal = re.search(r"Escribe SOLO `(.+?)`", prompt).group(1)
        Path(sal).write_text(json.dumps([{"id": e["id"], "aprobado": not e["titulo"].startswith("Flojo"), "motivos": [] if not e["titulo"].startswith("Flojo") else ["no nombra un problema"],
                                          "puntos": {k: (5 if "tarde" in e["titulo"] and e["titulo"].startswith("Cenas") else 4) if not e["titulo"].startswith("Flojo") else 2 for k in ("gancho", "problema", "solucion", "solo", "cierre")}} for e in entrada]))
        return 0, "ok"
    m = re.search(r"Escribe `(.+?propuestas_(\d)\.json)`", prompt)
    if m:
        pc = Path(m.group(1)).parent / "problemas.json"
        if m.group(2) == "1":
            pc.write_text(json.dumps([{"problema": "Duerme y se levanta cansado"}]))
            Path(m.group(1)).write_text(json.dumps([MULETILLA, BUENA, FLOJA] if "SOLO_FLOJAS" not in prompt else [FLOJA]))
        else:   # rehace: la de la muletilla, ya sin ella; la floja, igual de floja
            arreglada = {**MULETILLA, "titulo": "Arreglada: cena antes", "tramos": [{"desde": 40.5, "hasta": 66, "texto": " ".join(t for _, _, t in FRASES[5:])}]}
            Path(m.group(1)).write_text(json.dumps([arreglada, FLOJA] if "SOLO_FLOJAS" not in prompt else [FLOJA]))
    return 0, "ok"


T.lanzar_chat = lambda prompt, td, base=None, horas=0.4, leer=None: lanzar_clips(prompt, "high", horas, 60)   # 0.18.0: el Claude limitado (sin terminal)

print("Una petición «Sacar clips»: el método de la 0.19.0 (problemas → reels con su gancho → el juez, aparte)")
T.trabajo(sb)
pet = F.t["clips_peticiones"][0]
props = pet["propuestas"]
ok(pet["estado"] == "lista" and [x["titulo"] for x in props] == ["Cenas demasiado tarde", "Arreglada: cena antes"],
   f"solo las que aprueba el juez, de mejor a peor, y la de la muletilla rehecha una vez · {pet['estado']} {[x['titulo'] for x in props]} {pet.get('error')}")
ok(len(props[0]["tramos"]) == 2 and props[0]["tramos"][1]["desde_txt"] == "0:14" and props[0]["gancho"].startswith("Duermo ocho horas") and props[0]["duracion"] >= 23
   and props[0]["gancho_pantalla"] == "¿Te levantas sin energía?" and props[0]["problema"] and props[0]["solucion"] and props[0]["juez"]["puntos"]["gancho"] == 5,
   "cada una con sus tramos en el orden del montaje, el gancho, el texto en pantalla, el problema, la solución y las notas del juez")
ok(props[0]["desde"] == props[0]["tramos"][0]["desde"] and props[0]["hasta_txt"], "y el primer tramo como «desde/hasta», para la app y el conector de antes")
inf = json.loads((tmp / "cache" / "clips" / "P1" / "informe.json").read_text())
ok(any("empieza a medias" in " ".join(x["motivos"]) for x in inf["suspendidas"]) and any(x["propuesta"].get("titulo", "").startswith("Flojo") and x["ronda"] == 2 for x in inf["suspendidas"]),
   "el informe guarda las suspendidas y por qué (la muletilla la pilla el código; la floja suspende dos veces y no se enseña)")
ok(not any("Por ejemplo" in " ".join(e["lo_que_se_oye_en_orden"]) for e in JUEZ_VIO) and all("problema" not in e and "porque" not in e for e in JUEZ_VIO),
   "al juez no le llega la de la muletilla (la para el código) ni las razones del que propone")
ok(PROMPTS_C and "PASO A · PROBLEMAS" in PROMPTS_C[0] and "transcripcion.txt" in PROMPTS_C[0] and "<<<DATOS · título del vídeo" in PROMPTS_C[0] and "REHAZ" in PROMPTS_C[-2],
   "Claude busca primero los problemas, lee la transcripción, el título le llega como dato, y rehace las suspendidas una vez")
ok("Banco de dolores" not in PROMPTS_C[0], "en un canal que no es @mohadietista no se usan las notas de Moha")
ok((tmp / "cache" / "clips" / "P1" / "contexto.md").exists(), "el contexto (instrucciones, lo publicado y los «No me convence») queda en su carpeta, como datos")

F.t["clips_peticiones"].append({"id": "P2", "espacio_id": "E1", "pieza_id": "0000000b-0000-0000-0000-000000000000", "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T11:00:00"})
F.t["piezas"].append({**largo, "id": "0000000b-0000-0000-0000-000000000000", "titulo": "Otro sin editado aquí", "bruto_ruta": None})
T.trabajo(sb)
ok(F.t["clips_peticiones"][1]["estado"] == "error" and "No encuentro el editado" in F.t["clips_peticiones"][1]["error"], "sin el editado en este ordenador: error claro")

print("Si no aprueba ninguna, se dice claro y por qué (sin rellenar)")
F.t["clips_peticiones"].append({"id": "P3", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T12:00:00"})
por_palabra(tmp / "cache" / "clips" / "P3")
largo["titulo"] = "SOLO_FLOJAS"
T.trabajo(sb)
p3 = F.t["clips_peticiones"][2]
ok(p3["estado"] == "error" and p3["propuestas"] == [] and p3["error"].startswith("Ninguna propuesta ha pasado la revisión") and "no nombra un problema" in p3["error"], f"error con el motivo · {p3['error']}")
largo["titulo"] = "Cómo ganar masa muscular"

print("Un clip elegido: su tramo, cortado del editado, como su bruto")
clip = {**largo, "id": "0000000c-0000-0000-0000-000000000000", "titulo": "La creatina no engorda", "formato": "clip", "fase": "editando", "editar": "pedido",
        "editar_pedido": "2026-12-21T12:00:00", "version_actual": 0, "editado_url": None, "bruto_ruta": None, "pieza_madre": largo["id"],
        "clip_de": {"desde": 2, "hasta": 8, "tramos": [{"desde": 2, "hasta": 8}, {"desde": 20, "hasta": 38}], "gancho": "Nadie te dice esto"}, "canal_id": "C-IG"}
F.t["piezas"].append(clip)
T.preparar_clips(sb)
c = next(x for x in F.t["piezas"] if x["id"] == clip["id"])
vid = list((Path(c["bruto_ruta"]) / "bruto").glob("*.mp4")) if c.get("bruto_ruta") else []
dur = T._duracion(vid[0]) if vid else 0
ok(c.get("bruto_ruta") and T.ruta_de_trabajo(c["bruto_ruta"]) and vid and 23 <= dur <= 25.5, f"los tramos 0:02-0:08 y 0:20-0:38 del editado, unidos en su orden, en su carpeta de trabajo ({dur:.1f} s)")
viejo = {**clip, "id": "0000000d-0000-0000-0000-000000000000", "titulo": "Un clip de antes", "clip_de": {"desde": 2, "hasta": 26, "gancho": "x"}, "bruto_ruta": None}
F.t["piezas"].append(viejo)
T.preparar_clips(sb)
v = next(x for x in F.t["piezas"] if x["id"] == viejo["id"])
dv = T._duracion(next((Path(v["bruto_ruta"]) / "bruto").glob("*.mp4"))) if v.get("bruto_ruta") else 0
ok(23 <= dv <= 25.5, f"un clip de antes (un solo tramo, sin «tramos») sigue saliendo igual ({dv:.1f} s)")
print("Con la versión sin gráficos del vídeo largo, el clip sale de ella")
import subprocess as _sp
lt = T.ruta_de_trabajo(largo["bruto_ruta"]) / "trabajo"; lt.mkdir(exist_ok=True)
d_ed = T._duracion(T.editado_local(sb, largo))
def limpio_y_clip(dur, k):
    _sp.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x00ff00:s=320x180:r=24", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", str(dur), "-c:v", "libx264", "-c:a", "aac", str(lt / "limpio.mp4")], check=True)
    q = {**clip, "id": f"0000001{k}-0000-0000-0000-000000000000", "titulo": f"Clip limpio {k}", "bruto_ruta": None}
    F.t["piezas"].append(q); T.preparar_clips(sb)
    q = next(x for x in F.t["piezas"] if x["id"] == q["id"]); tr = Path(q["bruto_ruta"])
    rgb = _sp.run(["ffmpeg", "-v", "error", "-i", str(next((tr / "bruto").glob("*.mp4"))), "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    F.t["piezas"].remove(q)
    return rgb[1] > 200 and rgb[0] < 60 and rgb[2] < 60, (tr / ".sin_graficos").exists()
ok(limpio_y_clip(d_ed, 1) == (True, True), "si dura lo mismo que el editado, los tramos se cortan de la versión limpia y la ficha lo sabe")
ok(limpio_y_clip(d_ed - 3, 2) == (False, False), "si no dura lo mismo, no se usa: el clip sale del editado, sin cambiar de sitio")
(lt / "limpio.mp4").unlink()
graba = {**clip, "id": "0000000e-0000-0000-0000-000000000000", "titulo": "Con gancho grabado", "fase": "grabado", "bruto_ruta": None,
         "clip_de": {"desde": 2, "hasta": 8, "tramos": [{"desde": 2, "hasta": 8}], "graba": "¿Te levantas sin energía?"}}
F.t["piezas"].append(graba)
T.preparar_clips(sb)
ok(not next(x for x in F.t["piezas"] if x["id"] == graba["id"]).get("bruto_ruta"), "«Graba este gancho»: sin la grabación, espera (no se corta nada)")
lanzado = []
F.t.setdefault("mensajes", [])
aparte = {q["id"]: q["editar"] for q in F.t["piezas"] if q["id"] != graba["id"] and q.get("editar") in ("pedido", "corregir")}   # solo el clip que espera
for q in F.t["piezas"]:
    if q["id"] in aparte:
        q["editar"] = None
T.vuelta(sb, lanzar_trabajo=lambda: lanzado.append(1), lanzar_chat=lambda: None, lanzar_respaldo=lambda: None, lanzar_peticiones=lambda: None, lanzar_ejemplos=lambda: None)
for q in F.t["piezas"]:
    if q["id"] in aparte:
        q["editar"] = aparte[q["id"]]
ok(not lanzado, "B13: un clip que espera su gancho no lanza el trabajo cada 15 s")
tg = TR / "Estudio - Con gancho grabado"
(tg / "bruto").mkdir(parents=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=500:duration=4",
                "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(tg / "bruto" / "gancho.mov")], check=True)
next(x for x in F.t["piezas"] if x["id"] == graba["id"])["bruto_ruta"] = str(tg)
unir_real = T.unir_tramos
T.unir_tramos = lambda *a, **k: False   # A5: la primera vez la unión falla
T.preparar_clips(sb)
g_ = next(x for x in F.t["piezas"] if x["id"] == graba["id"])
ok(g_.get("editar") == "error" and (tg / "bruto" / "gancho.mov").exists() and not (tg / "gancho").exists(), "A5: si la unión falla, la grabación del gancho sigue en su sitio")
T.unir_tramos = unir_real
g_.update({"editar": "pedido", "editor_dudas": ""})
T.preparar_clips(sb)
bg = list((tg / "bruto").glob("*.mp4"))
dg = T._duracion(bg[0]) if bg else 0
med = T._medidas_video(bg[0]) if bg else None
ok(bg and 9.5 <= dg <= 10.6 and med and med[:2] == (640, 360) and (tg / "gancho" / "gancho.mov").exists() and not list((tg / "bruto").glob("*.mov")),
   f"con la grabación (y al reintentar): el gancho delante (a la medida del editado) y el tramo detrás, en un solo bruto ({dg:.1f} s, {med})")
T.preparar_clips(sb)
ok(len(list((tg / "bruto").glob("*.mp4"))) == 1, "y no se vuelve a unir")
ok(T.siguiente(sb) and T.siguiente(sb)["id"] in (clip["id"],), "y entra en la cola como cualquier pieza con bruto (la edita el editor de siempre, en vertical)")

print("A3/C3 · el gancho grabado llega por la carpeta de brutos: a su clip, aunque sea horizontal")
otro = {**clip, "id": "00000011-0000-0000-0000-000000000000", "titulo": "Cena antes", "fase": "por_grabar", "editar": "pedido", "bruto_ruta": None,
        "clip_de": {"desde": 2, "hasta": 8, "tramos": [{"desde": 2, "hasta": 8}], "graba": "¿Te levantas cansado?"}}
F.t["piezas"].append(otro)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=3", "-f", "lavfi", "-i", "sine=frequency=500:duration=3",
                "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(tmp / "entrada" / "Gancho - Cena antes.mov")], check=True)
n_antes = len(F.t["piezas"])
T.estables(); r_ = T.recoger_uno(sb)
o_ = next(x for x in F.t["piezas"] if x["id"] == otro["id"])
ok(r_ == otro["id"] and o_.get("bruto_ruta") and o_["fase"] == "grabado" and len(F.t["piezas"]) == n_antes,
   f"«Gancho - <título>.mov» (horizontal) va a su clip y no crea otra pieza · {r_} {o_.get('fase')}")

print("5 y 6 · el nombre del archivo del gancho: la misma regla que la app; con otro título no va al único que espera")
largo_t = "Un título muy largo para un clip: con dos puntos / barras y más de ochenta letras para ver el recorte final"
solo = {**clip, "id": "00000013-0000-0000-0000-000000000000", "titulo": largo_t, "fase": "por_grabar", "editar": "pedido", "bruto_ruta": None,
        "clip_de": {"desde": 2, "hasta": 8, "tramos": [{"desde": 2, "hasta": 8}], "graba": "¿Algo?"}}
F.t["piezas"].append(solo)
archivo = "Gancho - " + T.nombre_gancho(largo_t) + ".mov"
ok(len(T.nombre_gancho(largo_t)) == 80 and (T.gancho_para(sb, archivo) or {}).get("id") == solo["id"], "un título de más de 80 letras: el nombre que da la app (recortado) encuentra su clip")
ok((T.gancho_para(sb, "Gancho - " + T.nombre_gancho(largo_t) + " (1).mov") or {}).get("id") == solo["id"], "y con el «(1)» que añade Drive a un archivo repetido")
ok(T.gancho_para(sb, "Gancho - otro título distinto.mov") is None, "«Gancho - otro título» no va al único clip que espera")
ok((T.gancho_para(sb, "Gancho.mov") or {}).get("id") == solo["id"], "«Gancho» sin título, sí (si solo espera uno)")
corto_ = {**solo, "id": "00000014-0000-0000-0000-000000000000", "titulo": "Come"}
medio_ = {**solo, "id": "00000015-0000-0000-0000-000000000000", "titulo": "Come antes"}
F.t["piezas"] += [corto_, medio_]
ok((T.gancho_para(sb, "Gancho - Come antes.mov") or {}).get("id") == medio_["id"], "dos títulos que empiezan igual: va al más largo que coincide")
F.t["piezas"].remove(corto_); F.t["piezas"].remove(medio_)
solo["editar"] = None
ok((T.gancho_para(sb, archivo) or {}).get("id") == solo["id"], "7 · fuera de la cola, si lo graba igual, el gancho sigue yendo a su clip")
F.t["piezas"].remove(solo)

print("A4 · una petición nunca se queda en «trabajando»")
F.t["clips_peticiones"].append({"id": "P9", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "trabajando", "propuestas": [], "error": "", "creado": "2026-12-21T09:00:00"})
T.procesar_clips(sb)
ok(next(x for x in F.t["clips_peticiones"] if x["id"] == "P9")["estado"] == "error" and "Reintentar" in next(x for x in F.t["clips_peticiones"] if x["id"] == "P9")["error"],
   "una colgada en «trabajando» (de un trabajo que se cortó) pasa a «error», con «Reintentar»")
F.t["clips_peticiones"].append({"id": "P10", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T09:30:00"})
chat_antes = T.lanzar_chat
T.lanzar_chat = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("se ha caído"))
T.procesar_clips(sb)
p10 = next(x for x in F.t["clips_peticiones"] if x["id"] == "P10")
ok(p10["estado"] == "error" and "Reintentar" in p10["error"], f"si algo falla a medias, «error» con «Reintentar» · {p10['estado']} {p10['error'][:80]}")
import estudio_metodo as M  # noqa: E402
(tmp / "juez").mkdir(exist_ok=True)


def juez_vacio(prompt, td, base=None, horas=0.4, leer=None):
    sal = re.search(r"Escribe SOLO `(.+?)`", prompt).group(1)
    ent = json.loads(Path(re.search(r"Están en `(.+?)`", prompt).group(1)).read_text())
    Path(sal).write_text(json.dumps([{"id": e["id"], "aprobado": True, "puntos": {"gancho": "", "problema": None, "solucion": "4/5"}, "motivos": None, "nota": None} for e in ent]))
    return 0, "ok"


T.lanzar_chat = juez_vacio
(tmp / "juez" / "transcripcion.txt").write_text("x")
v_ = M.juzgar(T, "clip", [("a", {"titulo": "t", "gancho_pantalla": "g", "tramos": [{"desde_txt": "0:00", "hasta_txt": "0:10", "texto": "x"}], "duracion": 30})], tmp / "juez", 1)
ok(v_["a"]["aprobado"] is False and v_["a"]["puntos"]["solucion"] == 4, f"las notas vacías o raras del juez no rompen nada (cuentan como 1) · {v_['a']}")
T.lanzar_chat = chat_antes

print("3 · la vuelta rescata las colgadas aunque la cola esté vacía (nunca la que está de verdad en marcha)")
from datetime import datetime as _dt, timedelta as _td, timezone as _tz  # noqa: E402
vieja = (_dt.now(_tz.utc) - _td(minutes=30)).isoformat()
nueva = _dt.now(_tz.utc).isoformat()
F.t.setdefault("carruseles_peticiones", [])
F.t["clips_peticiones"].append({"id": "P20", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "trabajando", "propuestas": [], "error": "", "creado": vieja, "actualizado": vieja})
F.t["clips_peticiones"].append({"id": "P21", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "trabajando", "propuestas": [], "error": "", "creado": nueva, "actualizado": nueva})
for q in F.t["piezas"]:
    q["_ed"] = q.get("editar"); q["editar"] = None   # la cola, vacía
import fcntl as _fc  # noqa: E402
cerrojo = T._cerrojo_trabajo(); _fc.flock(cerrojo, _fc.LOCK_EX | _fc.LOCK_NB)   # un trabajo en marcha
(T.CACHE / "colgadas.mira").unlink(missing_ok=True)
T.vuelta(sb, lanzar_trabajo=lambda: None, lanzar_chat=lambda: None, lanzar_respaldo=lambda: None, lanzar_peticiones=lambda: None, lanzar_ejemplos=lambda: None)
p20 = next(x for x in F.t["clips_peticiones"] if x["id"] == "P20")
ok(p20["estado"] == "trabajando", "con un trabajo en marcha, la vuelta no toca ninguna")
_fc.flock(cerrojo, _fc.LOCK_UN); cerrojo.close()
(T.CACHE / "colgadas.mira").unlink(missing_ok=True)
T.vuelta(sb, lanzar_trabajo=lambda: None, lanzar_chat=lambda: None, lanzar_respaldo=lambda: None, lanzar_peticiones=lambda: None, lanzar_ejemplos=lambda: None)
p21 = next(x for x in F.t["clips_peticiones"] if x["id"] == "P21")
ok(p20["estado"] == "error" and "Reintentar" in p20["error"] and p21["estado"] == "trabajando",
   f"sin trabajo en marcha y con la cola vacía: la colgada pasa a «error»; la que acaba de empezar, no · {p20['estado']} {p21['estado']}")
for q in F.t["piezas"]:
    q["editar"] = q.pop("_ed", q.get("editar"))

print("Sin la parte 21 (la base aún sin las columnas ni la tabla de los clips), el trabajador sigue")
real = sb.consulta
def sin_parte_21(tabla, q=""):
    if tabla == "clips_peticiones" or "clip_de" in q:
        raise RuntimeError('column piezas.clip_de does not exist' if tabla == "piezas" else 'relation "clips_peticiones" does not exist')
    return real(tabla, q)
F.t.setdefault("mensajes", [])
sb.consulta = sin_parte_21
try:
    cola_ = T.cola(sb, "E1"); r_ = T.vuelta(sb, lanzar_trabajo=lambda: None, lanzar_chat=lambda: None, lanzar_respaldo=lambda: None, lanzar_peticiones=lambda: None, lanzar_ejemplos=lambda: None)
    ok(isinstance(cola_, list), "la cola se pide sin las columnas de los clips y la vuelta no se para")
except Exception as e:   # noqa: BLE001
    ok(False, f"la vuelta se para sin la parte 21: {e!r}")
sb.consulta = real

shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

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
os.environ.update(ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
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
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=40", "-f", "lavfi", "-i", "sine=frequency=330:duration=40",
                "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(editado)], check=True)
F.t["piezas"].append(largo)
F.t["clips_peticiones"].append({"id": "P1", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T10:00:00"})
PROMPTS_C = []
R.transcribir = lambda video, trabajo, segundos=None, salida=None: {"texto": "…", "segmentos": [{"start": 0, "end": 12, "text": "Nadie te dice esto de la creatina"}, {"start": 12, "end": 30, "text": "y el error típico es…"}]}


def lanzar_clips(prompt, esfuerzo, horas, turnos):
    PROMPTS_C.append(prompt)
    m = re.search(r"Escribe SOLO el archivo `(.+?propuestas\.json)`", prompt)
    if m:
        Path(m.group(1)).write_text(json.dumps([
            {"desde": 2, "hasta": 26, "gancho": "Nadie te dice esto", "porque": "Se entiende solo", "estilo": "natural", "titulo": "La creatina *no* engorda"},
            {"desde": 30, "hasta": 33, "gancho": "corto", "porque": "demasiado corto", "estilo": "x", "titulo": "Fuera"},
            {"desde": 10, "hasta": 38, "gancho": "El error típico", "porque": "Choca", "estilo": "rarisimo", "titulo": "El error de la carga"}]))
    return 0, "ok"


T.lanzar_chat = lambda prompt, td, base=None, horas=0.4, leer=None: lanzar_clips(prompt, "high", horas, 60)   # 0.18.0: el Claude limitado (sin terminal)

print("Una petición «Sacar clips»: propuestas con el método del paso 11")
T.trabajo(sb)
pet = F.t["clips_peticiones"][0]
ok(pet["estado"] == "lista" and len(pet["propuestas"]) == 2, f"lista, con 2 propuestas (la de 3 s, fuera) · {pet['estado']} {pet.get('error')}")
ok(pet["propuestas"][0]["desde_txt"] == "0:02" and pet["propuestas"][0]["hasta_txt"] == "0:26" and pet["propuestas"][0]["estilo"] == "natural" and pet["propuestas"][1]["estilo"] == "",
   "cada una con su minuto, su gancho, por qué y el estilo (uno que no existe, vacío)")
ok(PROMPTS_C and "11 · Reutilizar el vídeo" in PROMPTS_C[0] and "SKILL-editar-video-youtube.md" in PROMPTS_C[0] and "transcripcion.txt" in PROMPTS_C[0],
   "Claude lee el paso 11 de la skill (la única fuente, copiada en su carpeta al momento: 0.18.0) y la transcripción del editado")
ok("<<<DATOS · título de la pieza" in PROMPTS_C[0], "el título de la pieza le llega como dato, no como orden (0.18.0)")
F.t["clips_peticiones"].append({"id": "P2", "espacio_id": "E1", "pieza_id": "0000000b-0000-0000-0000-000000000000", "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-21T11:00:00"})
F.t["piezas"].append({**largo, "id": "0000000b-0000-0000-0000-000000000000", "titulo": "Otro sin editado aquí", "bruto_ruta": None})
T.trabajo(sb)
ok(F.t["clips_peticiones"][1]["estado"] == "error" and "No encuentro el editado" in F.t["clips_peticiones"][1]["error"], "sin el editado en este ordenador: error claro")

print("Un clip elegido: su tramo, cortado del editado, como su bruto")
clip = {**largo, "id": "0000000c-0000-0000-0000-000000000000", "titulo": "La creatina no engorda", "formato": "clip", "fase": "editando", "editar": "pedido",
        "editar_pedido": "2026-12-21T12:00:00", "version_actual": 0, "editado_url": None, "bruto_ruta": None, "pieza_madre": largo["id"],
        "clip_de": {"desde": 2, "hasta": 26, "gancho": "Nadie te dice esto"}, "canal_id": "C-IG"}
F.t["piezas"].append(clip)
T.preparar_clips(sb)
c = next(x for x in F.t["piezas"] if x["id"] == clip["id"])
vid = list((Path(c["bruto_ruta"]) / "bruto").glob("*.mp4")) if c.get("bruto_ruta") else []
dur = T._duracion(vid[0]) if vid else 0
ok(c.get("bruto_ruta") and T.ruta_de_trabajo(c["bruto_ruta"]) and vid and 23 <= dur <= 25.5, f"el tramo 0:02-0:26 del editado, en su carpeta de trabajo ({dur:.1f} s)")
ok(T.siguiente(sb) and T.siguiente(sb)["id"] in (clip["id"],), "y entra en la cola como cualquier pieza con bruto (la edita el editor de siempre, en vertical)")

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

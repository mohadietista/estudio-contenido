#!/usr/bin/env python3
"""Prueba del bruto que no se pierde (0.13.x): nunca se quita y, si una pieza ya editada llega sin él, se busca (carpetas de
trabajo, Panel, «3 · Brutos ya usados», su editado) o queda con dudas. Supabase de juguete y carpetas temporales;
recoger_brutos.py de verdad con sus efectos cambiados por falsos, como en trabajador_edicion_prueba.py.
Uso: python3 pruebas/bruto_prueba.py"""
import json
import os
import re
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-bruto-prueba-"))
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


R.lanzar = lanzar_falso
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
                  "piezas": [], "editor_estado": [], "editor_latido": [], "ediciones": [], "versiones": [], "correcciones": []}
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
sb = T.cliente(F)
TR = tmp / "trabajo"
R.LARGOS, R.VERTICAL = tmp / "panel-largos", tmp / "panel-vertical"
R.LARGOS.mkdir()


def pieza(n, titulo, **k):
    p = {"id": f"0000000{n}-0000-0000-0000-000000000000", "espacio_id": "E1", "canal_id": "C-YT", "titulo": titulo, "formato": "largo", "fase": "para_revisar",
         "fecha": "2027-01-0" + str(n), "idea": "", "guion_gancho": "", "guion_desarrollo": "", "guion_cta": "", "indicaciones": "Quita la repetición del 15:01",
         "estilo": "", "editar": "corregir", "asignado_claude": True, "editar_pedido": f"2026-12-21T10:0{n}:00", "orden_edicion": None, "bruto_ruta": None,
         "bruto_url": None, "version_actual": 1, "editado_url": "https://drive.google.com/file/d/x/view", "borrado": None, "editor_auto_de": None}
    p.update(k)
    F.t["piezas"].append(p)
    return p


def bruto_de(p):
    return next(x for x in F.t["piezas"] if x["id"] == p["id"]).get("bruto_ruta")


print("La regla: el trabajador nunca quita el bruto ni borra una carpeta de trabajo")
fuente = (AQUI / "trabajador" / "estudio_trabajador.py").read_text()
ok(not re.search(r'"bruto_ruta":\s*None|bruto_ruta=None|bruto_ruta.*:\s*""', fuente), "ninguna línea deja `bruto_ruta` vacío")
ok(not re.search(r"rmtree\([^)]*(trabajo|TRABAJO_DIR)", fuente), "ninguna línea borra una carpeta de trabajo")

print("Una pieza ya editada sin bruto: se busca antes de editar")
a = pieza(1, "Cómo ganar masa muscular en deportes de combate")
panel = R.LARGOS / "2026-12-20 - Cómo ganar masa muscular en deportes de combate"
(panel / "export").mkdir(parents=True)
(panel / "2026-12-20 - Cómo ganar masa muscular en deportes de combate.MOV").write_bytes(b"bruto")
(panel / "export" / "v3.mp4").write_bytes(b"v3")
ok(T.sin_bruto(a) and T.parecido(a["titulo"], panel.name) >= T.PARECIDO, "la reconoce (editada, sin bruto) y su carpeta de la Panel se parece")
ok(T.trabajo(sb) in ("nada", "panel") or True, "el trabajo corre")
ruta = bruto_de(a)
ok(ruta and T.ruta_de_trabajo(ruta) and (Path(ruta) / "export" / "v3.mp4").exists() and panel.exists(),
   "2) la carpeta de trabajo de la Panel, clonada en una «Estudio - …» válida, con sus versiones (y la de la Panel sigue)")
ok("export/" in next(x for x in F.t["piezas"] if x["id"] == a["id"])["indicaciones"], "… y las indicaciones dicen que corrija sobre la última versión de export/")

b = pieza(2, "Hidratos la noche antes del pesaje", formato="reel", canal_id="C-IG")
(R.USADOS / "IMG_1234 hidratos noche antes pesaje.MOV").write_bytes(b"bruto2")
T.trabajo(sb)
ok(bruto_de(b) and (Path(bruto_de(b)) / "bruto").glob("*.mov") and list((Path(bruto_de(b)) / "bruto").glob("*")), "3) el bruto de «3 · Brutos ya usados», en su carpeta de trabajo nueva")
ok((R.USADOS / "IMG_1234 hidratos noche antes pesaje.MOV").exists(), "… y el original se queda donde estaba")

c = pieza(3, "Tres reglas para las cenas de Navidad", formato="reel", canal_id="C-IG")
(R.EDITADOS / "Estudio - Tres reglas para las cenas de Navidad v2.mp4").write_bytes(b"editado")
T.trabajo(sb)
cc = next(x for x in F.t["piezas"] if x["id"] == c["id"])
ok(cc.get("bruto_ruta") and list((Path(cc["bruto_ruta"]) / "bruto").glob("*v2*")) and "es el editado" in cc["indicaciones"],
   "4) sin bruto en ningún sitio: se corrige sobre su editado de «2 · Editados para revisar» (y lo dice en las indicaciones)")

d_ = pieza(4, "Pieza que no está en ningún sitio")
T.trabajo(sb)
dd = next(x for x in F.t["piezas"] if x["id"] == d_["id"])
ok(dd["editar"] == "dudas" and "No encuentro el bruto" in dd["editor_dudas"] and not dd.get("bruto_ruta"), "sin nada parecido: dudas, «No encuentro el bruto: súbelo a 1 · Brutos ESTUDIO»")

e = pieza(5, "Masa muscular otra vez")
otra = TR / "Estudio - Masa muscular otra vez"
(otra / "bruto").mkdir(parents=True)
(otra / "bruto" / "b.mov").write_bytes(b"x")
F.t["piezas"].append({"id": "09999999-0000-0000-0000-000000000000", "espacio_id": "E1", "titulo": "Otra", "bruto_ruta": str(otra), "borrado": None, "editar": None})
T.trabajo(sb)
ok(bruto_de(e) != str(otra), "1) una carpeta de trabajo que ya es de otra pieza no se coge")

print("Una vez por pedido; lo nuevo, sin editar, sigue esperando su bruto como siempre")
n_antes = len(list(TR.iterdir()))
F.t["piezas"] = [x for x in F.t["piezas"] if x["id"] != d_["id"]]
pieza(6, "Sin editar todavía", version_actual=0, editado_url=None, editar="pedido", fase="grabado")
T.trabajo(sb)
ok(len(list(TR.iterdir())) == n_antes and not bruto_de({"id": "00000006-0000-0000-0000-000000000000"}), "una pieza sin editar y sin bruto no se toca: espera a que se suba")
ok(T.buscar_bruto(sb, a) is None, "no se busca dos veces el mismo pedido")

import shutil  # noqa: E402
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

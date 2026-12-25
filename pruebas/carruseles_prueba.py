#!/usr/bin/env python3
"""Prueba de «Sacar carruseles» (0.19.0, parte 24) en el trabajador, sin Supabase y sin Claude:
  · una petición se vuelve propuestas (Claude, de mentira) y aquí se comprueban: las frases tienen que estar en la
    transcripción y las cifras decirse en el vídeo (las que no, fuera);
  · un carrusel «frase» elegido se monta DE VERDAD (ffmpeg y Chrome) con fotogramas del vídeo, va a Drive y al cubo, y la pieza
    pasa a «Para revisar»; uno «guardar», igual;
  · una corrección del dueño cambia el texto (Claude, de mentira) y se vuelve a montar: versión 2, la 1 se borra del cubo;
  · sin el vídeo largo, un error claro; y sin la parte 24 el trabajador sigue.
Uso: python3 pruebas/carruseles_prueba.py"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-carruseles-prueba-"))
for d in ("entrada", "editados", "usados", "trabajo", "cache", "biblioteca"):
    (tmp / d).mkdir()
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U-MOHA\n")
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SKILLS=str(tmp / "sin-skills"), ESTUDIO_RESPALDOS=str(tmp / "respaldos"), ESTUDIO_DRIVE_RESPALDOS=str(tmp / "drive" / "x" / "y"),
                  ESTUDIO_ENTRADA=str(tmp / "entrada"), ESTUDIO_TRABAJO=str(tmp / "trabajo"), ESTUDIO_ESTABLE="0", ESTUDIO_PANEL_ESTADO=str(tmp / "panel-estado.json"),
                  ESTUDIO_BIBLIOTECA=str(tmp / "biblioteca"))
AQUI = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AQUI / "trabajador"))
import estudio_trabajador as T  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


CHROME = os.environ.get("ESTUDIO_CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
if not shutil.which("ffmpeg") or not Path(CHROME).exists():
    print("Sin ffmpeg o sin Chrome: esta prueba se salta.")
    sys.exit(0)

R = T.editor_de_siempre()   # el de verdad, sin cambiarlo; abajo se cambian SOLO sus efectos (en este proceso)
R.EDITADOS, R.USADOS, R.LOG, R.LIMITE = tmp / "editados", tmp / "usados", tmp / "editor.log", tmp / "limite"
SEGS = [{"start": 0, "end": 8, "text": "Si quieres ganar músculo tienes que comer más."}, {"start": 8, "end": 16, "text": "Pero no a lo loco, con cabeza."},
        {"start": 16, "end": 24, "text": "Entrena fuerza dos días a la semana."}, {"start": 24, "end": 32, "text": "Y duerme bien, que ahí es donde creces."},
        {"start": 32, "end": 40, "text": "Ese es el secreto que nadie te cuenta."}]
R.transcribir = lambda video, trabajo, segundos=None, salida=None: {"texto": " ".join(s["text"] for s in SEGS), "segmentos": SEGS}
R.lanzar = lambda *a, **k: (_ for _ in ()).throw(AssertionError("el Estudio no usa lanzar() del editor de siempre"))
EC = T._carruseles()
EC.enlace_carpeta = lambda carpeta, espera=60: "https://drive.google.com/drive/folders/carpeta-" + Path(carpeta).name.split()[0]
REVISIONES = []


class Falso:
    """PostgREST y Storage de juguete con los filtros que usa el trabajador (como en clips_prueba.py)."""
    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "email": "dueno@prueba.test", "rol": "dueno", "usuario_id": "U-MOHA"}], "espacios": [{"id": "E1", "nombre": "Moha"}],
                  "canales": [{"id": "C-IG", "espacio_id": "E1", "plataforma": "instagram", "activo": True, "orden": 2, "nombre": "Instagram", "cuenta": "@mohadietista"},
                              {"id": "C-MZ", "espacio_id": "E1", "plataforma": "instagram", "activo": True, "orden": 3, "nombre": "Otra cuenta", "cuenta": "@otracuenta"}],
                  "piezas": [], "editor_estado": [], "editor_latido": [], "ediciones": [], "versiones": [], "correcciones": [], "clips_peticiones": [],
                  "carruseles_peticiones": [], "mensajes": []}
        self.objetos, self.borrados, self.ids = {}, [], 0

    def _f(self, filas, q):
        for k, v in q.items():
            if k in ("select", "order", "on_conflict", "limit", "or"):
                continue
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
            elif v.startswith("in."):
                filas = [f for f in filas if str(f.get(k)) in v[4:-1].split(",")]
            elif v.startswith("is."):
                want = {"null": None, "true": True, "false": False}[v[3:]]
                filas = [f for f in filas if f.get(k) is want]
            elif v.startswith("lt."):
                filas = [f for f in filas if f.get(k) is not None and str(f.get(k)) < v[3:]]
        return filas

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path.startswith("/storage/"):
            if metodo == "POST" and "/object/list/" not in u.path:
                self.objetos[urllib.parse.unquote(u.path.split("/object/", 1)[1])] = cuerpo
            if metodo == "DELETE":
                for r_ in (cuerpo or {}).get("prefixes", []):
                    self.borrados.append(r_)
                    self.objetos.pop(u.path.rsplit("/", 1)[1] + "/" + r_, None)
            return {} if metodo != "POST" or "/object/list/" not in u.path else []
        tabla = u.path.rsplit("/", 1)[1]
        filas = self._f(self.t[tabla], q)
        if metodo == "GET":
            return [json.loads(json.dumps(f)) for f in filas]
        if metodo == "PATCH":
            for f in filas:
                f.update(json.loads(json.dumps(cuerpo)))
            return filas
        if metodo == "POST":
            for fila in cuerpo:
                self.ids += 1
                self.t[tabla].append({"id": f"00000000-0000-0000-0000-{self.ids:012d}", **fila})
            return [self.t[tabla][-1]]
        if metodo == "DELETE":
            for f in filas:
                self.t[tabla].remove(f)
            return None
        raise AssertionError(metodo)


F = Falso()
sb = T.cliente(F)
TR = tmp / "trabajo"
largo = {"id": "0000000a-0000-0000-0000-000000000000", "espacio_id": "E1", "canal_id": "C-YT", "titulo": "Cómo ganar masa muscular", "formato": "largo",
         "fase": "listo", "fecha": None, "editar": "hecho", "asignado_claude": True, "editar_pedido": None, "orden_edicion": None, "version_actual": 2,
         "editado_url": "https://drive.google.com/file/d/x/view", "bruto_url": None, "borrado": None, "editor_auto_de": None, "indicaciones": "", "estilo": "",
         "idea": "", "guion_gancho": "", "guion_desarrollo": "", "guion_cta": "", "clip_de": None, "pieza_madre": None, "carrusel": None}
trab = TR / "Estudio - Cómo ganar masa muscular"
(trab / "export").mkdir(parents=True)
largo["bruto_ruta"] = str(trab)
editado = trab / "export" / "Estudio - Cómo ganar masa muscular v2.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25:duration=40", "-f", "lavfi", "-i", "sine=frequency=330:duration=40",
                "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(editado)], check=True)
F.t["piezas"].append(largo)
# 0.19.0 (diseño 2) · lo que deja mejores_caras.py (sin la GPU): 200 fotogramas reales (5 por segundo) y sus puntuaciones de mentira,
# con algunos malos: parpadeo (40), a media palabra (60-70) y mirando a otro lado (150)
CARAS = tmp / "cache" / "caras" / largo["id"]
(CARAS / "f").mkdir(parents=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(editado), "-vf", "fps=5,scale=1920:1080", "-q:v", "6", str(CARAS / "f" / "%05d.jpg")], check=True)
filas = []
for k in range(1, 201):
    ojos, boca, giro, son = .4, .04 + (k % 7) * .002, 0.0, 0.0
    if k == 40:
        son, ojos = -10.0, .1
    if 60 <= k <= 70:
        boca = .3
    if k == 150:
        giro = .7
    filas.append(f"{k:05d}.jpg,{.5 + (k % 5) * .02},{ojos},{boca},{giro},9,0.0,{son},{.38 + (k % 11) * .025},{.6 - (k % 3) * .04}")
(CARAS / "q.csv").write_text("\n".join(filas) + "\n")
(CARAS / "elegidos.txt").write_text("serio:\nsonrisa:\n")
F.t["carruseles_peticiones"].append({"id": "K1", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-22T10:00:00"})

PROMPTS = []
JUEZ = []
CRUDAS = [
    {"tipo": "frase", "titulo": "Comer más, con cabeza", "problema": "No sabe cómo ganar músculo", "solucion": "Comer más con cabeza, entrenar fuerza y dormir", "porque": "Se entiende solo", "pie": "Guárdalo.", "diapos": [
        {"arriba": "Si quieres ganar músculo", "abajo": "tienes que comer más", "t_arriba": 1, "t_abajo": 4},
        {"arriba": "Pero no a lo loco", "abajo": "con cabeza", "t_arriba": 9, "t_abajo": 12},
        {"arriba": "Entrena fuerza", "abajo": "dos días a la semana", "t_arriba": 17, "t_abajo": 20},
        {"arriba": "Y duerme bien", "abajo": "que ahí es donde creces", "t_arriba": 25, "t_abajo": 28},
        {"arriba": "Ese es el secreto", "abajo": "que nadie te cuenta", "t_arriba": 33, "t_abajo": 36}]},
    {"tipo": "frase", "titulo": "Inventada", "problema": "x", "solucion": "x", "porque": "x", "pie": "", "diapos": [
        {"arriba": "La proteína de suero", "abajo": "es imprescindible siempre", "t_arriba": 1, "t_abajo": 4},
        {"arriba": "y la creatina", "abajo": "engorda muchísimo", "t_arriba": 9, "t_abajo": 12},
        {"arriba": "eso dicen", "abajo": "los expertos", "t_arriba": 17, "t_abajo": 20}]},
    {"tipo": "guardar", "titulo": "Con una cifra inventada", "problema": "x", "solucion": "x", "porque": "x", "pie": "", "diapos": [
        {"titulo": "Gana masa", "texto": "en 30 días", "t": 2}, {"titulo": "Come", "texto": "más", "t": 3}, {"titulo": "Entrena", "texto": "fuerza", "t": 18}, {"titulo": "Fin", "texto": "ya", "t": 30}]},
    {"tipo": "guardar", "titulo": "Las claves para ganar masa", "problema": "No gana masa", "solucion": "Comer más, fuerza y dormir", "porque": "Para guardar", "pie": "Guárdalo para tu próximo volumen.", "diapos": [
        {"titulo": "¿Quieres ganar músculo?", "texto": "Tienes que comer más.", "t": 2}, {"titulo": "Come más, pero con cabeza", "texto": "no a lo loco.", "t": 10},
        {"titulo": "Entrena fuerza dos días", "texto": "a la semana.", "t": 18}, {"titulo": "Duerme bien", "texto": "ahí es donde creces.", "t": 26},
        {"titulo": "Ese es el secreto", "texto": "que nadie te cuenta.", "t": 34}]}]


def chat_falso(prompt, td, base=None, horas=0.4, leer=None):
    PROMPTS.append(prompt)
    if prompt.startswith("Mira "):   # la revisión de las caras: descarta la 3 («ojos cerrados»)
        hojas = re.findall(r"`([^`]+hoja_\d+\.jpg)`", prompt)
        REVISIONES.append(hojas)
        sal = Path(re.search(r"Escribe SOLO `(.+?revision\.json)`", prompt).group(1))
        base = 100 * int(sal.parent.name)   # dos pasadas: 101, 102… y 201, 202…
        mala = base + 3 if base == 100 else None   # la primera descarta la 3; la segunda, ninguna
        sal.write_text(json.dumps({"notas": {str(base + k): (1 if base + k == mala else 4 + (k % 2)) for k in range(1, 145)}, "motivos": {str(mala): "ojos cerrados"} if mala else {}}))
        return 0, "ok"
    if prompt.startswith("Eres el juez"):   # 0.19.0: el juez, aparte; aprueba las dos buenas (la de frase, mejor)
        entrada = json.loads(Path(re.search(r"Están en `(.+?)`", prompt).group(1)).read_text())
        JUEZ.extend(entrada)
        Path(re.search(r"Escribe SOLO `(.+?)`", prompt).group(1)).write_text(json.dumps(
            [{"id": e["id"], "aprobado": True, "motivos": [], "puntos": {k: 5 if "cabeza" in e["titulo"] else 4 for k in ("gancho", "problema", "solucion", "solo", "cierre")}} for e in entrada]))
        return 0, "ok"
    m = re.search(r"Escribe `(.+?propuestas_(\d)\.json)`", prompt)
    if m:
        Path(m.group(1)).write_text(json.dumps(CRUDAS if m.group(2) == "1" else [], ensure_ascii=False))
    m = re.search(r"Escribe SOLO el archivo `(.+?carrusel_nuevo\.json)`", prompt)
    if m:
        actual = json.loads(Path(re.search(r"Su texto actual está en\n?`(.+?carrusel_actual\.json)`", prompt).group(1)).read_text())
        if "texto negro" in prompt:   # «hazlo en texto negro»
            Path(m.group(1)).write_text(json.dumps({"tipo": "guardar", "diapos": [{"titulo": d["arriba"], "texto": d["abajo"]} for d in actual["diapos"]], "pie": actual.get("pie", "")}, ensure_ascii=False))
            return 0, "ok"
        for k, d in enumerate(actual["diapos"], 1):
            d["de"] = k   # de qué diapositiva de antes viene cada una
        if "quita la 2" in prompt:   # B12: quitar una del medio
            actual["diapos"].pop(1)
            Path(m.group(1)).write_text(json.dumps(actual, ensure_ascii=False))
            return 0, "ok"
        actual["diapos"][1]["abajo"] = "con cabeza, siempre"
        actual["diapos"].pop()   # «quita la última»
        Path(m.group(1)).write_text(json.dumps({**actual, "cambiar_foto": [1]}, ensure_ascii=False))
    return 0, "ok"


T.lanzar_chat = chat_falso

print("Una petición «Sacar carruseles»: el método de la 0.19.0 (problemas → carruseles → el juez, aparte)")
T.trabajo(sb)
pet = F.t["carruseles_peticiones"][0]
ok(pet["estado"] == "lista" and [x["titulo"] for x in pet["propuestas"]] == ["Comer más, con cabeza", "Las claves para ganar masa"],
   f"lista, con las 2 que valen: fuera la que inventa frases y la de una cifra que no se dice · {pet['estado']} {pet.get('error')} {[x['titulo'] for x in pet['propuestas']]}")
fr = pet["propuestas"][0]
ok(len(fr["diapos"]) == 5 and fr["diapos"][0]["t_arriba"] == 1 and fr["pie"] == "Guárdalo.", "cada una con su tipo, su texto por diapositiva, su minuto y el texto de la publicación")
ok(PROMPTS and "FICHA-pantalla-dividida.md" in PROMPTS[0] and "transcripcion.txt" in PROMPTS[0] and "<<<DATOS · título del vídeo" in PROMPTS[0]
   and "tiene que ser coherente el carrusel" in PROMPTS[0] and "SIN añadir ideas, cifras" in PROMPTS[0] and "PANTALLA DIVIDIDA" in PROMPTS[0] and "TEXTO EN NEGRO" in PROMPTS[0],
   "Claude lee la ficha y la transcripción; el título, como dato; una idea de principio a fin, con sus palabras retocadas y nada de cifras inventadas")
ok(len(JUEZ) == 2 and all("problema" not in e and "porque" not in e for e in JUEZ), "al juez solo le llegan las dos que pasan el código, y sin las razones del que propone")
ok(fr.get("problema") and fr.get("solucion") and fr.get("juez", {}).get("puntos"), "cada una con su problema, su solución y las notas del juez")
F.t["carruseles_peticiones"].append({"id": "K2", "espacio_id": "E1", "pieza_id": "0000000b-0000-0000-0000-000000000000", "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-22T11:00:00"})
F.t["piezas"].append({**largo, "id": "0000000b-0000-0000-0000-000000000000", "titulo": "Otro sin editado aquí", "bruto_ruta": None})
T.trabajo(sb)
ok(F.t["carruseles_peticiones"][1]["estado"] == "error" and "No encuentro el editado" in F.t["carruseles_peticiones"][1]["error"], "sin el editado en este ordenador: error claro")

print("Las caras: solo fotogramas reales que pasan los dos filtros")
R_caras = EC.filas_caras(CARAS)
cands = [n for n, _ in EC.candidatas(R_caras)]
ok(cands and 40 not in cands and not any(59 <= n <= 71 for n in cands) and not any(149 <= n <= 151 for n in cands),
   f"fuera los que parpadean, hablan (y sus vecinos: la cara tiene que estar quieta) o miran a otro lado · {len(cands)} candidatas")
ok(all(abs(a - b) >= 4 for a in cands for b in cands if a != b), "separadas al menos 1 s")
print("Un carrusel de pantalla dividida elegido: se monta de verdad y pasa a «Para revisar»")
base = {k: largo[k] for k in ("espacio_id", "fecha", "editor_auto_de", "indicaciones", "estilo", "idea", "guion_gancho", "guion_desarrollo", "guion_cta", "clip_de", "bruto_url", "borrado")}
car1 = {**base, "id": "0000000c-0000-0000-0000-000000000000", "titulo": "Comer más, con cabeza", "formato": "carrusel", "fase": "editando", "editar": "pedido",
        "asignado_claude": True, "editar_pedido": "2026-12-22T12:00:00", "orden_edicion": None, "version_actual": 0, "editado_url": None, "bruto_ruta": None,
        "pieza_madre": largo["id"], "canal_id": "C-IG", "carrusel": {"tipo": "frase", "diapos": fr["diapos"], "pie": fr["pie"]}}
F.t["piezas"].append(car1)
ok(not T.sin_bruto(car1), "un carrusel con su texto no espera ningún bruto")
T.trabajo(sb)
c1 = next(x for x in F.t["piezas"] if x["id"] == car1["id"])
imgs = (c1.get("carrusel") or {}).get("imagenes") or []
dest = tmp / "editados" / "Comer más, con cabeza (carrusel)"
ok(c1["fase"] == "para_revisar" and c1["editar"] == "hecho" and c1["version_actual"] == 1, f"«Para revisar», versión 1 · {c1['fase']} {c1['editar']} {c1.get('editor_dudas')}")
ok(len(imgs) == 5 and all(r.startswith(f"E1/{car1['id']}/v1-") for r in imgs) and all(f"carruseles/{r}" in F.objetos for r in imgs), "sus 5 diapositivas, en el cubo «carruseles» (<espacio>/<pieza>/v1-NN.jpg)")
tam = [len(F.objetos[f"carruseles/{r}"]) for r in imgs]
ok(all(20_000 < t < 600_000 for t in tam), f"ligeras: JPEG de {min(tam) // 1000}-{max(tam) // 1000} KB")
ok(sorted(x.name for x in dest.glob("*.jpg")) == [f"{i:02d}.jpg" for i in range(1, 6)] and c1["editado_url"].startswith("https://drive.google.com/drive/folders/")
   and c1["carrusel"]["drive"] == c1["editado_url"], "y en Drive, «2 · Editados para revisar/<título> (carrusel)/», con el enlace de la carpeta en la pieza")
ok(any(v["pieza_id"] == car1["id"] and v["n"] == 1 for v in F.t["versiones"]), "con su versión")
rev = json.loads((CARAS / "revisadas.json").read_text())
ok(REVISIONES and all(Path(h).exists() for h in REVISIONES[0]) and rev["malas"] and rev["malas"][0]["n"] == cands[2] and all(b["n"] != cands[2] for b in rev["buenas"]),
   "Claude mira la hoja de contacto numerada y la que descarta no se usa")
espec1 = json.loads((tmp / "cache" / "carruseles-piezas" / car1["id"] / "espec.json").read_text())
nums = c1["carrusel"]["fotos"]
ok(len(set(nums)) == len(nums) == 10 and set(nums) <= {b["n"] for b in rev["buenas"]} and all(abs(nums[i] - nums[i + 1]) >= 120 for i in range(0, 10, 2)) and all(abs(a - b) >= 8 for a in nums for b in nums if a != b),
   f"10 fotogramas, ninguno repetido, todos de los buenos y las dos mitades de cada diapositiva, de momentos distintos · {nums}")
ok(all(0 < d["ya"] < 1 and 0 < d["yb"] < 1 for d in espec1["diapos"]) and not any("t_arriba" in d for d in espec1["diapos"]), "la plantilla sabe dónde está la cara (la frase va debajo, sin taparla)")
ok(len(REVISIONES) == 2, "la revisión de las caras: dos pasadas independientes, una vez por vídeo (vale la que aprueban las dos)")
from PIL import Image  # noqa: E402  (la misma que usa cortar_clips.py)
im = Image.open(dest / "01.jpg")
ligera = Image.open(tmp / "cache" / "carruseles-piezas" / car1["id"] / "v1" / "01.jpg")
ok(im.size == (2160, 2700) and ligera.size == (1080, 1350), f"a Drive, en alta (2160×2700); en la app, la ligera (1080×1350) · {im.size} {ligera.size}")

crudo = (dest / "01.jpg").read_bytes()
ok(crudo[6:10] == b"JFIF" and [c[1:3] for c in im.layer] == [(2, 2), (1, 1), (1, 1)] and not im.info.get("progressive"), f"JPEG normal (JFIF, 4:2:0): Instagram lo reconoce · {crudo[6:10]} {im.layer}")

print("Uno de texto en negro, en otro canal: con su cuenta abajo, sin fotos y sin reglas de marca")
car2 = {**car1, "fase": "editando", "editar": "pedido", "version_actual": 0, "editado_url": None, "id": "0000000d-0000-0000-0000-000000000000", "titulo": "Las claves para ganar masa", "canal_id": "C-MZ", "editar_pedido": "2026-12-22T12:30:00",
        "carrusel": {"tipo": "guardar", "diapos": pet["propuestas"][1]["diapos"], "pie": "x"}}
F.t["piezas"].append(car2)
T.trabajo(sb)
c2 = next(x for x in F.t["piezas"] if x["id"] == car2["id"])
espec = json.loads((tmp / "cache" / "carruseles-piezas" / car2["id"] / "espec.json").read_text())
ok(c2["fase"] == "para_revisar" and len(c2["carrusel"]["imagenes"]) == 5 and "marca" not in espec and espec["cuenta"] == "@otracuenta" and espec["fotos"] == [] and espec["perfil"] == {"nombre": "", "foto": ""},
   f"montado con la cuenta de ese canal, sin fotos ni marca · {c2['fase']} {espec.get('cuenta')} {c2.get('editor_dudas')}")
im2 = Image.open(tmp / "editados" / "Las claves para ganar masa (carrusel)" / "02.jpg").convert("RGB").resize((1080, 1350))
fondo = [im2.getpixel((x, y)) for x, y in ((10, 10), (1070, 10), (10, 1340), (1070, 700), (540, 30))]
ok(all(max(px) < 12 for px in fondo), f"fondo negro liso · {fondo}")
blancos = sum(1 for x in range(0, 1080, 6) for y in range(150, 1180, 6) if min(im2.getpixel((x, y))) > 235)
ok(200 < blancos < 900, f"con el texto blanco, legible y contenido (no enorme) · {blancos} puntos blancos")

print("La última diapositiva: «Comenta PALABRA y te mando el vídeo completo»")
CTA_P = "👉 Comenta VOLUMEN y te mando el vídeo completo por privado."
g5, f5 = {"tipo": "guardar", "diapos": pet["propuestas"][1]["diapos"]}, {"tipo": "frase", "diapos": fr["diapos"]}
r = EC.con_palabra(g5, "", "Enlace a mi WhatsApp.\n" + CTA_P, titulo="Mi vídeo")
ok(len(r["diapos"]) == 6 and r["diapos"][-1] == {"titulo": "Comenta VOLUMEN y te mando el vídeo completo por privado.", "texto": "Se llama «Mi vídeo»."} and len(g5["diapos"]) == 5,
   f"en texto negro, con la palabra del vídeo largo · {r['diapos'][-1]}")
ok(EC.con_palabra(f5, CTA_P)["diapos"][-1] == {"arriba": "Comenta VOLUMEN", "abajo": "y te mando el vídeo completo por privado."}, "en pantalla dividida, partida en dos mitades")
ok(EC.con_palabra(r, CTA_P) is r and EC.con_palabra(g5, "Comenta por aquí abajo", None) is g5 and EC.con_palabra({**g5, "diapos": g5["diapos"] * 2}, CTA_P)["diapos"] == g5["diapos"] * 2,
   "no se repite, sin palabra no se inventa y nunca pasa de 10")
car5 = {**car2, "id": "00000015-0000-0000-0000-000000000000", "titulo": "Con palabra", "guion_cta": CTA_P, "fase": "editando", "editar": "pedido", "version_actual": 0, "editado_url": None,
        "editar_pedido": "2026-12-22T12:40:00", "carrusel": {"tipo": "guardar", "diapos": pet["propuestas"][1]["diapos"], "pie": "x"}}
F.t["piezas"].append(car5)
T.trabajo(sb)
c5 = next(x for x in F.t["piezas"] if x["id"] == car5["id"])
ok(c5["fase"] == "para_revisar" and len(c5["carrusel"]["imagenes"]) == len(c5["carrusel"]["diapos"]) == 6, f"montado de verdad, con una más · {c5['fase']} {c5.get('editor_dudas')}")

print("Una corrección del dueño: el texto cambia y se vuelve a montar")
F.t["correcciones"].append({"id": "R1", "pieza_id": car1["id"], "texto": "En la 2, abajo: «con cabeza, siempre». Quita la última y cambia la foto de la 1.", "autor_id": "U-MOHA",
                            "hecha": False, "version": 1, "minuto": None, "creado": "2026-12-22T13:00:00"})
c1.update({"editar": "corregir", "fase": "editando", "editar_pedido": "2026-12-22T13:00:01"})
T.trabajo(sb)
ok(c1["version_actual"] == 2 and c1["fase"] == "para_revisar" and len(c1["carrusel"]["diapos"]) == 4 and c1["carrusel"]["diapos"][1]["abajo"] == "con cabeza, siempre",
   f"versión 2 con el texto cambiado y una diapositiva menos · v{c1['version_actual']} {len(c1['carrusel']['diapos'])} {c1.get('editor_dudas')}")
ok(any("Aplica SOLO estas correcciones" in p and "con cabeza, siempre" in p for p in PROMPTS), "las correcciones le llegan al Claude limitado")
ok(all(r.startswith(f"E1/{car1['id']}/v2-") for r in c1["carrusel"]["imagenes"]) and set(imgs) <= set(F.borrados) and len(list(dest.glob("*.jpg"))) == 4,
   "las imágenes de la versión 1 se borran del cubo y de Drive (nada de versiones viejas)")
ok(all(c["hecha"] for c in F.t["correcciones"] if c["pieza_id"] == car1["id"]), "y la corrección queda hecha")
ok(c1["carrusel"]["fotos"][2:] == nums[2:8] and c1["carrusel"]["fotos"][:2] != nums[:2], f"la foto pedida cambia; las demás, no · {nums} → {c1['carrusel']['fotos']}")

fotos_v2 = list(c1["carrusel"]["fotos"])
F.t["correcciones"].append({"id": "R3", "pieza_id": car1["id"], "texto": "quita la 2", "autor_id": "U-MOHA", "hecha": False, "version": 2, "minuto": None, "creado": "2026-12-22T13:10:00"})
c1.update({"editar": "corregir", "fase": "editando", "editar_pedido": "2026-12-22T13:10:01"})
T.trabajo(sb)
ok(len(c1["carrusel"]["diapos"]) == 3 and c1["carrusel"]["fotos"] == fotos_v2[:2] + fotos_v2[4:8],
   f"B12: al quitar una diapositiva del medio, las demás se quedan con sus fotos · {fotos_v2} → {c1['carrusel']['fotos']}")

print("Sin bastantes caras buenas: no se monta, y se ofrece hacerlo en texto negro")
pocas = {**largo, "id": "0000000f-0000-0000-0000-000000000000", "titulo": "Pocas caras"}
F.t["piezas"].append(pocas)
(tmp / "cache" / "caras" / pocas["id"]).mkdir(parents=True)
(tmp / "cache" / "caras" / pocas["id"] / "revisadas.json").write_text(json.dumps({"buenas": [{"n": 1, "cx": .5, "cy": .4, "son": 0}, {"n": 200, "cx": .5, "cy": .4, "son": 0}]}))
car3 = {**car1, "id": "00000010-0000-0000-0000-000000000000", "titulo": "Con pocas caras", "pieza_madre": pocas["id"], "fase": "editando", "editar": "pedido", "version_actual": 0,
        "editado_url": None, "editar_pedido": "2026-12-22T13:30:00", "carrusel": {"tipo": "frase", "diapos": fr["diapos"], "pie": ""}}
F.t["piezas"].append(car3)
T.trabajo(sb)
c3 = next(x for x in F.t["piezas"] if x["id"] == car3["id"])
ok(c3["editar"] == "dudas" and "solo hay 2" in (c3.get("editor_dudas") or "") and "Hacerlo en texto negro" in c3["editor_dudas"] and not c3.get("version_actual"),
   f"sin montar (ni fotogramas sueltos del momento): lo dice y ofrece texto negro · {c3['editar']} {c3.get('editor_dudas')}")
F.t["correcciones"].append({"id": "R2", "pieza_id": car3["id"], "texto": "hazlo en texto negro", "autor_id": "U-MOHA", "hecha": False, "version": 0, "minuto": None, "creado": "2026-12-22T13:40:00"})
c3.update({"editar": "corregir", "fase": "editando", "editar_pedido": "2026-12-22T13:40:01"})
T.trabajo(sb)
ok(c3["fase"] == "para_revisar" and c3["carrusel"]["tipo"] == "guardar" and not c3["carrusel"].get("fotos") and len(c3["carrusel"]["imagenes"]) == 5,
   f"con «hazlo en texto negro», se monta en texto negro · {c3['fase']} {c3['carrusel']['tipo']} {c3.get('editor_dudas')}")

print("Sin el vídeo largo en este ordenador, un error claro (no una espera eterna)")
huerfano = {**car1, "fase": "editando", "editado_url": None, "id": "0000000e-0000-0000-0000-000000000000", "titulo": "Sin vídeo", "pieza_madre": "0000000b-0000-0000-0000-000000000000", "version_actual": 0, "editar": "pedido",
            "editar_pedido": "2026-12-22T14:00:00", "carrusel": {"tipo": "frase", "diapos": fr["diapos"], "pie": ""}}
F.t["piezas"].append(huerfano)
T.trabajo(sb)
h = next(x for x in F.t["piezas"] if x["id"] == huerfano["id"])
ok(h["editar"] == "error" and "No encuentro el vídeo largo" in (h.get("editor_dudas") or ""), f"«No encuentro el vídeo largo…» · {h['editar']} {h.get('editor_dudas')}")

print("A4 · nada se queda colgado: el montaje que se pasa de tiempo y la petición que falla a medias")
lento = {**car1, "id": "00000012-0000-0000-0000-000000000000", "titulo": "Se pasa de tiempo", "fase": "editando", "editar": "pedido", "version_actual": 0, "editado_url": None,
         "editar_pedido": "2026-12-22T15:00:00", "carrusel": {"tipo": "guardar", "diapos": pet["propuestas"][1]["diapos"], "pie": ""}}
F.t["piezas"].append(lento)
mu = EC.montar_uno
EC.montar_uno = lambda *a, **k: (_ for _ in ()).throw(subprocess.TimeoutExpired("chrome", 900))
T.trabajo(sb)
EC.montar_uno = mu
l_ = next(x for x in F.t["piezas"] if x["id"] == lento["id"])
ok(l_["editar"] == "error" and "se pasó de tiempo" in (l_.get("editor_dudas") or ""), f"el montaje que se pasa de tiempo: «error», con el motivo · {l_['editar']} {l_.get('editor_dudas')}")
l_["editar"] = None
F.t["carruseles_peticiones"].append({"id": "K8", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "trabajando", "propuestas": [], "error": "", "creado": "2026-12-22T15:01:00"})
F.t["carruseles_peticiones"].append({"id": "K9", "espacio_id": "E1", "pieza_id": largo["id"], "estado": "pedida", "propuestas": [], "error": "", "creado": "2026-12-22T15:02:00"})
ch = T.lanzar_chat
T.lanzar_chat = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("se ha caído"))
EC.procesar(sb, T)
T.lanzar_chat = ch
k8, k9 = (next(x for x in F.t["carruseles_peticiones"] if x["id"] == i) for i in ("K8", "K9"))
ok(k8["estado"] == "error" and k9["estado"] == "error" and "Reintentar" in k9["error"], f"la colgada y la que falla a medias, a «error» con «Reintentar» · {k8['estado']} {k9['estado']}")

print("C · al borrar del todo un carrusel (la papelera, a los 30 días) se borran sus imágenes; mandarlo a la papelera no")
c2_ = next(x for x in F.t["piezas"] if x["id"] == car2["id"])
imgs2 = list(c2_["carrusel"]["imagenes"])
c2_["borrado"] = "2026-12-22T10:00:00+00:00"
F.borrados = []
T.purgar_papelera(sb, "E1")
ok(not any(r in F.borrados for r in imgs2) and any(x["id"] == car2["id"] for x in F.t["piezas"]), "en la papelera (menos de 30 días): las imágenes se quedan (se puede recuperar)")
c2_["borrado"] = "2026-10-01T10:00:00+00:00"
T.purgar_papelera(sb, "E1")
ok(all(f"carruseles/{r}" in F.borrados or r in F.borrados for r in imgs2), f"borrado del todo: sus imágenes, fuera del cubo · {F.borrados[:2]}")

print("4 · una captura a medio pintar (la franja negra) no se da por buena: solo cuando dos seguidas salen iguales")
import importlib.util as _iu  # noqa: E402
_sp = _iu.spec_from_file_location("montar_carrusel", AQUI / "trabajador/carruseles/montar_carrusel.py"); MC = _iu.module_from_spec(_sp); _sp.loader.exec_module(MC)
_hashes = iter(["mala", "buena", "buena"])
MC._una_captura = lambda url, png, n: next(_hashes)
MC.capturar("x", tmp / "x.png", 1)
ok(next(_hashes, "fin") == "fin", "la primera distinta, se repite hasta que salen dos iguales")
MC._una_captura = lambda url, png, n, _c=iter(range(99)): str(next(_c))
try:
    MC.capturar("x", tmp / "x.png", 1); ok(False, "si nunca salen dos iguales, error (no se sube una a medio pintar)")
except RuntimeError as e_:
    ok("dos veces seguidas" in str(e_), "si nunca salen dos iguales, error (no se sube una a medio pintar)")
gh2 = (AQUI / "trabajador/carruseles/guardar.html").read_text()
ok("body{position:relative}" in gh2 and "--window-size=1080,1650" in (AQUI / "trabajador/carruseles/montar_carrusel.py").read_text(), "ventana más alta y recorte; el texto en negro, colocado respecto a la diapositiva (no a la ventana)")

print("Una propuesta con HTML no rompe la plantilla (el texto es un dato)")
espec_html = {"tipo": "guardar", "marca": "mohadietista", "cuenta": "x", "fotos": [],
              "diapos": [{"titulo": "<img src=x onerror=alert(1)>", "texto": "<b>hola</b>"}, {"titulo": "Paso", "texto": "uno"}, {"titulo": "Fin", "texto": "</script>"}]}
(tmp / "html.json").write_text(json.dumps(espec_html))
r = subprocess.run([sys.executable, str(AQUI / "trabajador/carruseles/montar_carrusel.py"), str(tmp / "html.json"), str(tmp / "html")], capture_output=True, text=True, timeout=300)
ok(r.returncode == 0 and len(list((tmp / "html").glob("*.jpg"))) == 3, "se monta igual (lo de dentro sale como texto)")
plant = (AQUI / "trabajador/carruseles/guardar.html").read_text() + (AQUI / "trabajador/carruseles/frase.html").read_text()
ok("textContent" in plant and "innerHTML" not in plant, "las plantillas ponen el texto con textContent (ningún innerHTML)")
gh = (AQUI / "trabajador/carruseles/guardar.html").read_text()
ok("#000" in gh and "radial-gradient" not in gh and "Paso" not in gh and "Guarda" not in gh and "foto" not in gh.split("<script>")[1], "texto en negro: sin degradado, sin «Paso», sin «Guarda / Comparte» y sin foto")
for malo in ({"tipo": "otro", "diapos": []}, {"tipo": "frase", "diapos": [{"arriba": "a"}]}, {"tipo": "frase", "diapos": [{"arriba": "a"}, {"arriba": "b"}], "fotos": ["/etc/passwd"]},
             {"tipo": "guardar", "diapos": [{"titulo": "x" * 500}, {"titulo": "y"}]}):
    (tmp / "malo.json").write_text(json.dumps(malo))
    r = subprocess.run([sys.executable, str(AQUI / "trabajador/carruseles/montar_carrusel.py"), str(tmp / "malo.json"), str(tmp / "malo")], capture_output=True, text=True, timeout=60)
    ok(r.returncode != 0 and "no válida" in r.stderr, f"una especificación mala se rechaza: {str(malo)[:60]}")

print("Sin la parte 24 (sin la tabla ni la columna de los carruseles), el trabajador sigue")
real = sb.consulta


def sin_parte_24(tabla, q=""):
    if tabla == "carruseles_peticiones" or (tabla == "piezas" and "carrusel" in q):
        raise RuntimeError('column piezas.carrusel does not exist' if tabla == "piezas" else 'relation "carruseles_peticiones" does not exist')
    return real(tabla, q)


sb.consulta = sin_parte_24
try:
    T.vuelta(sb, lanzar_trabajo=lambda: None, lanzar_chat=lambda: None, lanzar_respaldo=lambda: None, lanzar_peticiones=lambda: None, lanzar_ejemplos=lambda: None)
    T.trabajo(sb)
    ok(True, "la vuelta y el trabajo, sin errores")
except Exception as ex:   # noqa: BLE001
    ok(False, f"la vuelta y el trabajo, sin errores · {ex!r}")
sb.consulta = real
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

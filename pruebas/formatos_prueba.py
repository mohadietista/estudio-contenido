#!/usr/bin/env python3
"""0.22.0 · Los formatos de un clip (formato_clip.py), las miniaturas a Drive y la ruta de ffmpeg. Sin red, Claude ni Drive.
Uso: python3 pruebas/formatos_prueba.py   (medio minuto; monta dos clips cortos de mentira con ffmpeg)"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
tmp = Path(tempfile.mkdtemp(prefix="estudio-formatos-prueba-")).resolve()
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U-MOHA\n")
(tmp / "drive").mkdir()
os.environ.update(ESTUDIO_DOCS_BOVEDA=str(tmp / "docs"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co",
                  ESTUDIO_LOG=str(tmp / "log"), ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_DRIVE=str(tmp / "drive"), ESTUDIO_EDITADOS=str(tmp / "drive/editados"), ESTUDIO_RESPALDOS=str(tmp / "resp"),
                  ESTUDIO_DRIVE_RESPALDOS=str(tmp / "x/y/z"), PATH="/usr/bin:/bin:/usr/sbin:/sbin")   # la ruta con la que lo lanza macOS
sys.path[:0] = [str(RAIZ / "trabajador"), str(RAIZ / "trabajador/clips")]
import estudio_trabajador as T  # noqa: E402
import formato_clip as F  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


print("La ruta de los programas")
import shutil  # noqa: E402
ok(shutil.which("ffmpeg") and shutil.which("ffprobe"), "con la ruta mínima de macOS, el trabajador encuentra ffmpeg y ffprobe")

print("formato_clip: la espec")
t = tmp / "trabajo"
(t / "bruto").mkdir(parents=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=5", "-f", "lavfi", "-i", "sine=f=300:d=5", "-c:v", "libx264", "-preset", "ultrafast",
                "-c:a", "aac", str(t / "bruto/c.mp4")], check=True)
(t / "p.txt").write_text("# x\n" + "\n".join(f"{i * .4:.2f}  0:00  {w}" for i, w in enumerate("hola esto es una prueba, chucharías de subtítulos {malo} fin.".split())))
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=green:s=600x600", "-frames:v", "1", str(t / "r.jpg")], check=True)
base = {"formato": "pizarra", "video": "bruto/c.mp4", "palabras": "p.txt", "salida": "export/z.mp4",
        "pizarra": {"celdas": [{"fila": 1, "col": 1, "dibujo": "batido", "pie": "proteína", "nota": "no tanta", "t": .3}, {"fila": 1, "col": 2, "trazos": ["M10 10 L190 190"], "t": 1.4, "color": "azul"}],
                    "flechas": [{"fila": 1, "de": 1, "t": 1.0}]}}


def mal(cambio, que):
    e = json.loads(json.dumps(base))
    cambio(e)
    try:
        F.comprobar(e, t)
        ok(False, que)
    except F.Mal:
        ok(True, que)


mal(lambda e: e.update(video="../../etc/hosts"), "rechaza un vídeo fuera de la carpeta")
mal(lambda e: e.update(salida="/tmp/x.mp4"), "rechaza una salida fuera de la carpeta")
mal(lambda e: e.update(salida="bruto/c.mp4"), "no pisa el vídeo de entrada")
mal(lambda e: e["pizarra"]["celdas"][0].update(dibujo="no-existe"), "un dibujo que no existe: lo dice")
mal(lambda e: e["pizarra"]["celdas"][1].update(trazos=["M0 0 L10 10 <script>"]), "un trazo con otra cosa")
mal(lambda e: e["pizarra"]["celdas"][1].update(trazos=["M0 0 L9999 10"]), "un trazo que se sale de su caja")
mal(lambda e: e["pizarra"]["celdas"][1].update(col=1), "dos dibujos en el mismo sitio")
mal(lambda e: e["pizarra"]["celdas"][0].update(t=float("nan")), "un segundo que no es un número")
mal(lambda e: e.update(arriba=[{"desde": 1, "hasta": 2, "archivo": "/etc/hosts"}]), "un recurso de fuera")
mal(lambda e: e.update(tramos=[[2, 4], [0, 1]]), "tramos desordenados")
ok(all(F.trazo_a_puntos(d) for ds in F.DIBUJOS.values() for d in ds), f"los {len(F.DIBUJOS)} dibujos se leen")
o = F.comprobar({**base, "tramos": [[0, 1.2], [2, 5]], "reemplazos": {"chucharías": "chucherías"}}, t)
g = F.grupos(F.leer_palabras(o), 4.2)
txt = " | ".join(x[2] for x in g)
ok("chucherías" in txt and "{" not in txt and all(len(x[2]) <= 16 for x in g) and abs(F.en_salida(o, 2.5) - 1.7) < 1e-6 and F.en_salida(o, 1.5) is None, f"subtítulos corregidos, cortos y a su tiempo tras quitar una pausa · {txt}")

print("formato_clip: montar de verdad, como lo pide el buzón")
for nombre, e in (("pizarra", {**base, "tapados": [[3, 4]], "arriba": [{"desde": 3, "hasta": 4, "archivo": "r.jpg"}], "gancho_pantalla": "Una prueba"}),
                  ("vertical", {"formato": "vertical", "video": "bruto/c.mp4", "palabras": "p.txt", "salida": "export/v.mp4", "tramos": [[0, 2], [2.5, 5]], "gancho_pantalla": "Una prueba de texto en pantalla"})):
    (t / f"{nombre}.json").write_text(json.dumps(e))
    T.hacer_gpu(t, "ab" if nombre == "pizarra" else "cd", ["formato_clip", f"{nombre}.json"])
    log = (t / ".directo" / f"gpu-{'ab' if nombre == 'pizarra' else 'cd'}.log").read_text()
    s = t / e["salida"]
    w, h, fps, d = F.medidas(s) if s.exists() else (0, 0, 0, 0)
    ok((w, h) == (1080, 1920) and abs(d - (5 if nombre == "pizarra" else 4.5)) < .15 and s.with_name(s.stem + "_control.jpg").exists(), f"{nombre}: 1080×1920, {d:.2f} s y su hoja de control · {log.strip()[-160:]}")
from PIL import Image  # noqa: E402


def foto(s, seg):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(seg), "-i", str(s), "-frames:v", "1", str(tmp / "f.png")], check=True)
    return Image.open(tmp / "f.png").convert("RGB")


im = foto(t / "export/z.mp4", 2.7)
ok(min(im.getpixel((20, 20))) > 235 and sum(1 for x in range(0, 1080, 4) for y in range(150, 900, 4) if max(im.getpixel((x, y))) < 110) > 150, "la pizarra es clara y a los 2,7 s ya hay dibujos")
r_ = foto(t / "export/z.mp4", 3.5).getpixel((540, 480))
ok(r_[1] > 90 and r_[0] < 60, f"el recurso sale arriba en su momento · {r_}")
(t / "mala.json").write_text(json.dumps({**base, "video": "/etc/hosts"}))
T.hacer_gpu(t, "ef", ["formato_clip", "mala.json"])
ok((t / ".directo/gpu-ef.fin").read_text() != "0" and "Espec no válida" in (t / ".directo/gpu-ef.log").read_text(), "una espec mala no se monta y dice por qué")

(tmp / "fuera").mkdir()
(t / "salta").mkdir()
_run = F.subprocess.run


def cambiazo(cmd, *a, **k):   # mientras se monta, la carpeta de salida pasa a ser un enlace a otra
    r = _run(cmd, *a, **k)
    if "tile=5x2" in " ".join(map(str, cmd)) and not (t / "salta").is_symlink():
        (t / "salta").rmdir()
        (t / "salta").symlink_to(tmp / "fuera")
    return r


F.subprocess.run = cambiazo
try:
    F.montar(F.comprobar({"formato": "vertical", "video": "bruto/c.mp4", "palabras": "p.txt", "salida": "salta/x.mp4", "tramos": [[0, 1]]}, t))
    ok(False, "no debería dejar nada fuera")
except RuntimeError:
    ok(not list((tmp / "fuera").iterdir()), "si cambian la carpeta de salida por un enlace mientras monta, no escribe fuera")
F.subprocess.run = _run
(t / "salta").unlink()

print("La ficha del clip, con su formato")
E, P = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
clip = {"id": P, "formato": "clip", "estilo": "clip-vertical", "indicaciones": "Clip del vídeo. En vertical, con subtítulos grandes.", "clip_de": {"desde": 1, "hasta": 9}}
f1 = T.ficha_de_trabajo(clip, t, []).read_text()
ok("estilos/clip-vertical.md" in f1 and "subtítulos grandes" not in f1, "con formato: su estilo manda y ya no pide subtítulos grandes")
f2 = T.ficha_de_trabajo({**clip, "estilo": "natural"}, t, []).read_text()
ok("paso 11" in f2 and "subtítulos grandes" in f2, "sin formato: como antes")

print("Las miniaturas, a Drive")


class SB:
    def __init__(self):
        self.p = {"id": P, "espacio_id": E, "titulo": "Cómo ganar masa: guía / 2026", "borrado": None, "actualizado": "1",
                  "miniaturas": [{"id": "abc123", "nota": "", "ruta": f"{E}/{P}/a.jpg", "alta": f"{E}/{P}/a-alta.jpg", "elegida": True}, {"id": "zzz", "nota": "idea"}]}
        self.antes = None
        self.cubo, self.bajadas = {f"{E}/{P}/a-alta.jpg": b"\xff\xd8" + b"x" * 5000}, 0

    consultas = 0

    def consulta(self, tabla, q):
        self.consultas += 1
        return [json.loads(json.dumps(self.p))] if tabla == "piezas" else []

    def bajar(self, cubo, ruta):
        self.bajadas += 1
        return self.cubo[ruta]

    def borrar_de(self, cubo, rutas):
        for x in rutas:
            self.cubo.pop(x, None)

    def cambiar_si(self, tabla, cambios, q):
        if self.antes:   # Moha guarda algo justo entre la lectura y la escritura
            f, self.antes = self.antes, None
            f(self.p)
            self.p["actualizado"] = str(int(self.p["actualizado"]) + 1)
        if not q.endswith("actualizado=eq." + self.p["actualizado"]):
            return 0
        self.p.update(cambios, actualizado=str(int(self.p["actualizado"]) + 1))
        return 1


sb = SB()
T.mis_espacios = lambda _s: [E]
ids = {}
sin_id = [True]
T._id_drive = lambda x: "" if sin_id[0] else ids.setdefault(Path(x).name, "id" + "0" * 9 + str(len(ids)))
ok(T.miniaturas_a_drive(sb) == 0 and sb.p["miniaturas"][0].get("alta") and len(sb.cubo) == 1 and len(list((tmp / "drive/editados").glob("*/Miniaturas/*.jpg"))) == 1,
   "guardada, pero sin enlace de Drive todavía: no se borra nada del cubo y se vuelve a mirar")
sin_id[0] = False
(tmp / "cache/miniaturas-pendientes.json").write_text(json.dumps({f"{E}/{P}/a-alta.jpg": {"n": 1, "primera": 1, "cuando": 0}}))   # ya le toca
sb.antes = lambda p: (p["miniaturas"][0].update(nota="escrita entre medias"), p["miniaturas"].append({"id": "nueva", "nota": "la acaba de añadir Moha"}))
ok(T.miniaturas_a_drive(sb) == 1 and sb.bajadas == 1, "con enlace: hecha, sin bajarla otra vez")
m = sb.p["miniaturas"]
ok(m[0]["nota"] == "escrita entre medias" and m[0]["url"].startswith("https://drive.google.com/file/d/id") and "alta" not in m[0] and m[0]["ruta"] and m[0]["elegida"] and len(m) == 3 and not sb.cubo, "se apunta el enlace sin perder lo que Moha guardó a la vez, se quita la grande del cubo y las demás no se tocan")
hecha = next((tmp / "drive/editados").glob("*/Miniaturas/*.jpg"))
hecha.rename(hecha.with_name("la buena.jpg"))
ids["la buena.jpg"] = ids[hecha.name]
os.utime(hecha.with_name("la buena.jpg"), (1, 1))

d1 = T.carpeta_video(sb.p)
ok(T.carpeta_video({**sb.p, "titulo": "Otro título"}) == d1 and T.carpeta_video({"id": "33333333-0000-0000-0000-000000000000", "titulo": sb.p["titulo"]}) != d1,
   f"la carpeta del vídeo es siempre la misma, y otro vídeo con igual título tiene la suya · {d1.name}")
(tmp / "cache/miniaturas.desde").unlink(missing_ok=True)
sb.p["miniaturas"] = [{"id": "x", "alta": f"{E}/99999999-9999-9999-9999-999999999999/a-alta.jpg"}, {"id": "y", "alta": "../../x.jpg"}]
ok(T.miniaturas_a_drive(sb) == 0 and sb.bajadas == 1, "una ruta de otra pieza, o rara, no se baja")

print("La carpeta de cada vídeo: lo que deja Moha")
import time  # noqa: E402
T.MAX_MINIATURAS = 4   # para probar qué pasa cuando no caben
sb = SB()
sb.p.update(miniaturas=[], titulo="Mi vídeo: de prueba")
(tmp / "cache/carpetas-videos.json").unlink()   # otro vídeo, sin carpeta todavía
viejos_ids, subidas = dict(ids), {}
sb.subir_a = lambda cubo, ruta, datos, tipo: subidas.update({ruta: datos})
ids = {}
c = T.EDITADOS_DRIVE / "Mi vídeo de prueba"
(c / "Recursos").mkdir(parents=True)
(c / "Miniaturas").mkdir()
viejo = time.time() - 300


def deja(x, tam="1600x900"):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color=blue:s={tam}", "-frames:v", "1", str(x)], check=True)
    os.utime(x, (viejo, viejo))


for k in range(5):
    deja(c / (f"Gemini {k}.png" if k % 2 else f"Miniaturas/otra {k}.jpg"))
deja(c / "Recursos/arroz (1).jpg")
_ahora = T.datetime


class Luego(_ahora):   # como si hubieran pasado dos minutos (el ctime no se puede falsear)
    @classmethod
    def now(cls, tz=None):
        return _ahora.now(tz) + T.timedelta(minutes=2)


T.datetime = Luego
antes_ms = [{"id": "ya", "ruta": "r", "url": f"https://drive.google.com/file/d/{viejos_ids['la buena.jpg']}/view"}]
sb0 = SB()
sb0.p.update(titulo="Cómo ganar masa: guía / 2026", miniaturas=list(antes_ms), id="44444444-4444-4444-4444-444444444444")
sb0.subir_a = lambda *a: ok(False, "no tenía que subir nada")
otros = [d for d in T.EDITADOS_DRIVE.iterdir() if d.name.startswith("Mi vídeo")]
for d in otros:
    d.rename(tmp / d.name)
ok(T.recoger_miniaturas(sb0) == 0 and sb0.p["miniaturas"] == antes_ms, "una subida desde ConteniOS y luego renombrada en Drive no se duplica")
for d in otros:
    (tmp / d.name).rename(d)
ok(T.recoger_miniaturas(sb) == 4 and len(subidas) == 4 and all(r_.startswith(f"{E}/{P}/") and len(b) < 200_000 for r_, b in subidas.items()), "las imágenes sueltas o en «Miniaturas» van a la ficha, ligeras (4 como mucho; la quinta espera)")
m = sb.p["miniaturas"]
ok(not any(x.get("elegida") for x in m) and all(x["url"].startswith("https://drive.google.com/") and "alta" not in x for x in m), "cada una con su enlace, y ninguna elegida: la elige Moha")
sb.consultas = 0
ok(T.recoger_miniaturas(sb) == 0 and len(subidas) == 4 and sb.consultas == 0, "no entran dos veces, y la que no cabe no gasta consultas cada vez")
(tmp / "cache/miniaturas-espera.json").unlink()   # ha pasado una hora
sb.p["miniaturas"] = m[1:]
ok(T.recoger_miniaturas(sb) == 1 and len({x["ruta"] for x in sb.p["miniaturas"]} & {m[0]["ruta"]}) == 0, "si quita una, entra la que esperaba (y la quitada no vuelve)")
(c / "Gemini 1.png").rename(c / "Miniaturas/Gemini 1.png")
sb.p["miniaturas"] = []
ok(T.recoger_miniaturas(sb) == 0, "una que solo ha cambiado de sitio no vuelve a entrar")
deja(T.EDITADOS_DRIVE / "Mi vídeo de prueba/a medias.png")
T.datetime = _ahora
ok(T.recoger_miniaturas(sb) == 0, "la que está llegando, se espera")
c.rename(T.EDITADOS_DRIVE / "V20 lo que sea")
ids["V20 lo que sea"] = ids["Mi vídeo de prueba"]
ok(T.carpeta_video(sb.p, crear=False) == T.EDITADOS_DRIVE / "V20 lo que sea", "si Moha renombra la carpeta, se la sigue reconociendo")
c = T.EDITADOS_DRIVE / "V20 lo que sea"
(c / "Estudio - Mi vídeo de prueba v3.mp4").write_bytes(b"x")
(c / "cocina suelta.mp4").write_bytes(b"z")
(c / "Recursos/toma.mp4").write_bytes(b"y")
ok([x.name for x in T.editados_de(sb.p)] == ["Estudio - Mi vídeo de prueba v3.mp4"], "el editado se encuentra en su carpeta (ni los de «Recursos» ni uno suelto con otro nombre)")
(c / "Recursos/b").mkdir()
deja(c / "Recursos/b/arroz (1).jpg", "300x300")
t2 = tmp / "trabajo2"
t2.mkdir()
ok(T.copiar_recursos(sb.p, t2) == 3 and (t2 / "recursos/b - arroz 1.jpg").exists() and T.copiar_recursos(sb.p, t2) == 0 and (t2 / "recursos/arroz 1.jpg").exists(), "los recursos, a la carpeta de trabajo, una sola vez")
ok("arroz 1.jpg" in T.ficha_de_trabajo({**sb.p, "formato": "largo"}, t2, []).read_text(), "y el editor sabe que los tiene")

# 27-12-2026 · nada importante fuera de lo que se ve en Reels (Moha: «ten en cuenta las medidas de pantalla de reels»)
from PIL import Image as _I  # noqa: E402
for _g in ("Cocido y jiu-jitsu: | mala idea", "Por qué recomiendo batido de cacao después de entrenar"):
    F.titulo_vertical({"gancho": _g}, tmp / "tit.png")
    _x0, _y0, _x1, _y1 = _I.open(tmp / "tit.png").getchannel("A").point(lambda v: 255 if v > 200 else 0).getbbox()
    ok(_x0 >= F.SEGURO_X[0] - 1 and _x1 <= F.SEGURO_X[1] + 1 and _y0 >= F.SEGURO_Y[0] and _y1 < 620, f"el título «{_g[:18]}…» cae en la zona visible · {_x0}-{_x1}, {_y0}-{_y1}")
_o = {"tramos": [(0, 20)], "titulo": "Comer «sano» te impide subir de peso", "arriba": [], "flechas": [],
      "celdas": [{"fila": f_, "col": c_, "trazos": [s_ for d_ in F.DIBUJOS["bascula"] for s_ in F.trazo_a_puntos(d_)], "pie": "poco calórica", "nota": "", "color": "tinta", "t": 1} for f_ in (1, 2) for c_ in (1, 2, 3)]}
_p = F.Pizarra(_o)
for _t in (0, 10):
    _im = _I.frombytes("RGB", (F.W, F.MEDIO), _p.pintar(_t)).convert("L").point(lambda v: 255 if v < 200 else 0).getbbox()
    ok(_im and _im[0] >= F.SEGURO_X[0] - 12 and _im[2] <= F.SEGURO_X[1] + 12 and _im[1] >= F.SEGURO_Y[0], f"la pizarra en el segundo {_t}, dentro de la zona visible y sin estar vacía · {_im}")

print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

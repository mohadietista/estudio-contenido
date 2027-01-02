#!/usr/bin/env python3
"""Prueba de «5 · Subidos» (0.25.0) sin red ni Drive: carpetas inventadas, ids de mentira y un Supabase de juguete.
Uso: python3 pruebas/subidos_prueba.py"""
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-subidos-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
D = tmp / "drive"
DOS, CUATRO = D / "2 · Editados para revisar", D / "4 · Para subir (lo programas tú en Meta)"
for d in (DOS, CUATRO):
    d.mkdir(parents=True)
os.environ.update(ESTUDIO_DRIVE=str(D), ESTUDIO_EDITADOS=str(DOS), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co",
                  ESTUDIO_LOG=str(tmp / "log"), ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_TRABAJO=str(tmp / "trabajo"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_trabajador as T  # noqa: E402
import subidos as S  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


IDS = {}   # el id va con el contenido del archivo (o con el LEEME de la carpeta), como en Drive: no cambia al mover


def deja(ruta, texto, ident=None, viejo=True):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto)
    if ident:
        IDS[ruta.stat().st_ino] = ident
    return ruta


T._id_drive = lambda x: IDS.get(Path(x).stat().st_ino, "")
S.REPOSO = -1


class SB:
    def __init__(self):
        self.ps, self.reloj, self.leidas = [], 0, 0

    def consulta(self, tabla, q):
        if q.startswith("select=actualizado"):
            return [{"actualizado": self.reloj}]
        self.leidas += 1
        return [dict(p) for p in self.ps if p["fase"] in ("listo", "programado", "publicado")]

    def leer(self, tabla, campos, **k):
        return [{"id": "CI", "nombre": "@mohadietista"}, {"id": "CY", "nombre": "@mohadietista"}, {"id": "CZ", "nombre": "Moha / Zouri"}]


sb = SB()
T.mis_espacios = lambda _: ["E1"]


def pieza(i, titulo, **k):
    p = {"id": i, "titulo": titulo, "formato": "reel", "fase": "listo", "fecha": "2027-01-05", "hora": "19:30", "canal_id": "CI", "redes": ["instagram", "shorts"], "subido": [], "editado_url": None, "editar": None, **k}
    sb.ps.append(p)
    return p


def pasa(**k):
    sb.reloj += 1
    return T.ordenar_subidos(sb, **k)


def url(i):
    return f"https://drive.google.com/file/d/{i}/view"


REELS = D / "5 · Subidos/@mohadietista/Reels y clips"
# 1 · carpeta de la 4 por el título, aunque Drive guarde las tildes de otra forma, y casillas
a = pieza("A", "¿La mejor receta: de roscón?")
ca = CUATRO / "2027-01-05 mar · 19.30 · Reel · La mejor receta de roscón"
deja(ca / "roscon.mp4", "A"); deja(ca / "LEEME.txt", "texto")
ok(pasa() == 0 and ca.exists(), "en «Listo» no se mueve")
a.update(fase="publicado", subido=["instagram"])
ok(pasa() == 0 and ca.exists(), "con una red sin marcar, se queda en la 4")
a["subido"] = ["instagram", "shorts"]
pasa()
da = REELS / "2027-01-05 · ¿La mejor receta de roscón"
da = next(iter(REELS.iterdir()), da)
ok(not ca.exists() and (da / "roscon.mp4").read_text() == "A" and (da / "LEEME.txt").exists(), "en todas, a «5 · Subidos/@mohadietista», con su texto")
ok(":" not in da.name and "?" not in da.name and da.name.startswith("2027-01-05 · "), "el nombre, con la fecha y sin signos raros")
ok(pasa() == 0, "otra vuelta no hace nada")
antes = sb.leidas
T.ordenar_subidos(sb); T.ordenar_subidos(sb)
ok(sb.leidas == antes, "si nada cambia, no se leen las piezas")
a["subido"] = ["instagram"]
pasa()
ok((ca / "roscon.mp4").exists() and not da.exists(), "si se desmarca una red, vuelve a la 4 con su nombre de antes")
a["subido"] = []
pasa()
ok(da.exists(), "publicada sin redes apuntadas (de antes de las casillas): cuenta como subida")
a["fase"] = "listo"
pasa()
ok(ca.exists() and not da.exists(), "si deja de estar publicada, vuelve")

# 2 · copia en la 2 (la que enlaza la ficha) y en la 4
b = pieza("B", "No acabes las pesas", fecha="2027-01-06", editado_url=url("idB0000000"), fase="publicado")
deja(DOS / "Estudio - pesas v3.mp4", "igual" * 2000, "idB0000000"); deja(DOS / "Estudio - pesas v2.mp4", "vieja", "idBviejo00")
deja(CUATRO / "2027-01-06 mié · 12.00 · Clip · No acabes las pesas/pesas.mp4", "igual" * 2000, "idBcopia00")
pasa()
db = REELS / "2027-01-06 · No acabes las pesas"
ok([x.name for x in db.iterdir()] == ["Estudio - pesas v3.mp4"], "de dos copias idénticas se queda la que enlaza la ficha")
ok((DOS / "Estudio - pesas v2.mp4").exists(), "una versión distinta no se toca")

# 3 · suelto en la 2, sin carpeta en la 4, de otra cuenta
c = pieza("C", "Mi historia", canal_id="CZ", editado_url=url("idC0000000"), fase="publicado", redes=["instagram"], subido=["instagram"])
deja(DOS / "Estudio - IMG_1.mp4", "C", "idC0000000")
pasa()
dc = D / "5 · Subidos/Moha Zouri/Reels y clips/2027-01-05 · Mi historia"
ok((dc / "Estudio - IMG_1.mp4").exists(), "un editado suelto, a la cuenta de su canal")
c.update(fase="listo", subido=[])
pasa()
ok((DOS / "Estudio - IMG_1.mp4").exists() and not dc.exists(), "y vuelve suelto a la 2")

# 4 · vídeo largo y carrusel
largo = pieza("L", "Cómo ganar masa", formato="largo", canal_id="CY", redes=["youtube"], editado_url=url("idL0000000"), fase="publicado")
deja(DOS / "Cómo ganar masa/Estudio - masa v4.mp4", "L", "idL0000000"); deja(DOS / "Cómo ganar masa/Miniaturas/m.jpg", "m")
carr = pieza("K", "Errores", formato="carrusel", redes=["instagram"], editado_url="https://drive.google.com/drive/folders/idK0000000", fase="publicado")
(DOS / "Errores (carrusel)").mkdir(); deja(DOS / "Errores (carrusel)/01.jpg", "1"); IDS[(DOS / "Errores (carrusel)").stat().st_ino] = "idK0000000"
pasa()
dl = D / "5 · Subidos/@mohadietista/Vídeos largos/2027-01-05 · Cómo ganar masa"
ok((dl / "Miniaturas/m.jpg").exists() and (dl / "Estudio - masa v4.mp4").exists(), "el largo, con sus miniaturas, a «Vídeos largos»")
ok((D / "5 · Subidos/@mohadietista/Carruseles/2027-01-05 · Errores/01.jpg").exists(), "el carrusel, a «Carruseles»")
v = S.video_subido(largo, D, T._json_cache("subidos-drive.json"), T._id_drive)
ok(v and v.name == "Estudio - masa v4.mp4" and S.video_subido(largo, D, {}, T._id_drive) == v, "se encuentra después, para sacarle clips (también si se movió a mano)")

# 5 · dudas: no se adivina
e1 = pieza("E", "Merendar antes de entrenar", fecha="2027-01-12", fase="publicado")
x1, x2 = (CUATRO / f"2027-01-12 mar · {h} · Reel · Merendar antes de entrenar" for h in ("12.00", "19.30"))
deja(x1 / "a.mp4", "1"); deja(x2 / "a.mp4", "2")
pasa()
ok(x1.exists() and x2.exists(), "con dos carpetas iguales no elige")
f = pieza("F", "Si te cuesta subir de peso, no llenes medio plato de verdura", fecha="2027-01-28", hora="12:00", fase="publicado")
g = CUATRO / "2027-01-28 jue · 12.00 · Clip · Si te cuesta subir de peso, menos verdura"
deja(g / "v.mp4", "v")
otra = CUATRO / "2027-01-29 vie · 12.00 · Clip · Otra cosa distinta"
deja(otra / "o.mp4", "o"); pieza("G", "Nada que ver con eso", fecha="2027-01-29", hora="12:00", fase="publicado")
pasa()
ok(not g.exists(), "con el título retocado, por el día, la hora y las palabras")
ok(otra.exists(), "mismo día y hora pero otro título: no se toca")
h = pieza("H", "Ya existe", fecha="2027-02-01", fase="publicado")
deja(REELS / "2027-02-01 · Ya existe/suyo.mp4", "de Moha"); deja(CUATRO / "2027-02-01 lun · 19.30 · Reel · Ya existe/n.mp4", "n")
pasa()
ok((REELS / "2027-02-01 · Ya existe/suyo.mp4").read_text() == "de Moha" and (CUATRO / "2027-02-01 lun · 19.30 · Reel · Ya existe/n.mp4").exists(), "si el sitio está ocupado, no pisa nada")
k = pieza("M", "Editándose", fecha="2027-02-02", fase="publicado", editar="editando")
ck = deja(CUATRO / "2027-02-02 mar · 19.30 · Reel · Editándose/n.mp4", "n")
pasa()
ok(ck.exists(), "mientras se edita, no se mueve")
S.REPOSO = 60
k["editar"] = None
pasa()
ok(ck.exists(), "recién llegado, espera")
S.REPOSO = -1
T.ordenar_subidos(sb)
ok(not ck.exists(), "… y lo mueve en la siguiente vuelta, aunque no cambie nada más")
del k["subido"]
ok(S.esta_subida(k), "sin la parte 27 (no hay «subido») manda la fase")
DOS.rename(D / "x")
ok(pasa() == 0, "sin Drive montado, nada")

# 6 · lo que detecta solo
r = {"estado": "publicado", "url": "https://x", "redes": ["shorts"]}
base = {"fase": "listo", "publicado_url": None, "fecha": "2027-01-01", "hora": "12:00", "redes": ["instagram", "shorts"]}
ok(T.cambios_de_publicadas({**base, "subido": []}, r).get("subido") == ["shorts"], "detectada en Shorts: se marca esa casilla")
ok("subido" not in T.cambios_de_publicadas({**base, "fase": "publicado", "subido": []}, r), "una ya publicada a mano no se queda a medias")
ok("subido" not in T.cambios_de_publicadas(base, r), "sin la parte 27, no escribe «subido»")
shutil.rmtree(tmp)
# 02-01-2027 · dos despedidas, dos vídeos: la de YouTube va con la suya
deja(DOS / "Estudio - Dos finales v2.mp4", "ig", "idD2000000")
deja(DOS / "Estudio - Dos finales v2 (YT).mp4", "yt")
deja(DOS / "Estudio - Otra cosa (YT).mp4", "otra")
pieza("D2", "Dos finales", editado_url=url("idD2000000"), fase="publicado", subido=["instagram", "shorts"])
pasa()
ok(len(list((D / "5 · Subidos").rglob("Estudio - Dos finales v2*.mp4"))) == 2 and not list(DOS.glob("Estudio - Dos finales*")) and (DOS / "Estudio - Otra cosa (YT).mp4").exists(), "las dos versiones de un vídeo se archivan juntas; las de otros no se tocan")
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(bool(fallos))

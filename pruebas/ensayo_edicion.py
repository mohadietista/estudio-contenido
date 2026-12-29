#!/usr/bin/env python3
"""Ensayo manual (gasta Claude, ~1 h): una edición ENTERA (reel o largo, como la original), con el código de esta carpeta y desde el bruto, sin tocar
ConteniOS, Drive ni las skills. Uso: ensayo_edicion.py "<carpeta de una pieza ya editada>" <estilo o ""> "<indicaciones, o @archivo>" [nombre]
Trabaja en «Estudio - ensayo …»; el resultado queda en su `export/` y lo que va pasando, en la salida."""
import re
import subprocess
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_trabajador as T  # noqa: E402

R = T.editor_de_siempre()
O, estilo, indicaciones = T.TRABAJO_DIR / sys.argv[1], sys.argv[2], sys.argv[3]
if indicaciones.startswith("@"):
    indicaciones = Path(indicaciones[1:]).read_text(encoding="utf-8")
D = T.TRABAJO_DIR / ("Estudio - " + (sys.argv[4] if len(sys.argv) > 4 else "ensayo " + O.name.replace("Estudio - ", "")))
(D / "bruto").mkdir(parents=True)
for f in (O / "bruto").iterdir():
    subprocess.run(["cp", "-c", str(f), str(D / "bruto" / f.name)], check=True)
if (O / "recursos").is_dir():
    subprocess.run(["cp", "-Rc", str(O / "recursos"), str(D / "recursos")], check=True)
for f in ("transcripcion.json", "transcripcion_completa.json"):
    if (O / f).exists():
        (D / f).write_bytes((O / f).read_bytes())
R.EDITADOS = D / "salida"
R.EDITADOS.mkdir()
R.enlace_drive = lambda f: ""
R.borrar_viejas = lambda *a: None
t0 = time.time()


def di(*a):
    print(f"{(time.time() - t0) / 60:5.1f} min", *a, flush=True)


T.aprender_de = lambda *a, **k: 0
T.previa = T.inicio = T.fin = T.editor = lambda *a, **k: None
T.paso = lambda sb, i, x: di("paso:", x)
T.log = lambda x: di("log:", str(x)[:300])
T.estilo_para_editar = lambda sb, p: estilo
ficha = (O / "ficha.md").read_text(encoding="utf-8")
largo = "formato: largo" in ficha
saca = lambda q: (re.search(q + r" de la pieza\n(.*?)\n?<<<FIN", ficha, re.S) or [None, ""])[1]   # noqa: E731


class SB:
    def consulta(self, *a, **k):
        return []

    def uno(self, *a, **k):
        return None

    def cambiar(self, t, c, **k):
        di("cambia", t, {x: str(v)[:200] for x, v in c.items()})

    insertar = cambiar_q = cambiar_si = lambda self, *a, **k: None


pieza = dict(
    id="00000000-0000-4000-8000-000000000000", espacio_id="x", titulo=saca("título"), formato="largo" if largo else "reel", fase="editando", estilo=estilo, editar="pedido",
    idea=saca("idea"), guion_gancho="", guion_desarrollo=saca("guion"), guion_cta="", indicaciones=indicaciones, bruto_ruta=str(D), version_actual=0)
while (como := T.editar_pieza(SB(), pieza)) == "espera":   # límite de uso de Claude: se espera y se sigue
    di("límite de uso: espero")
    while R.en_limite():
        time.sleep(120)
di("resultado:", como)

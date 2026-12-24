#!/usr/bin/env python3
"""Prueba de la fase 2e (0.8.0) sin red: la orden `estudio` (CLI) y la copia de las piezas en Obsidian.
Supabase de juguete (PostgREST): eq., is., gte., lte., order, limit, POST con representación y PATCH.
Uso: python3 pruebas/fuente_prueba.py"""
import io
import json
import os
import shutil
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-fuente-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
pkm = tmp / "pkm"
otra = pkm / "04 Proyectos/@mohadietista/Contenido vertical/2026-12"
otra.mkdir(parents=True)
(otra / "Reel de la Panel.md").write_text("---\ntipo: contenido\nfase: idea\n---\nNota de la Panel: no se toca.\n")
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SKILLS=str(tmp / "sin-skills"),
                  ESTUDIO_ENTRADA=str(tmp / "no-existe"), ESTUDIO_PKM=str(pkm))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_cli as CLI  # noqa: E402
import estudio_trabajador as T  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


def pz(i, **o):
    return {"id": f"{i:08d}-0000-0000-0000-000000000000", "espacio_id": "E1", "canal_id": "CI", "titulo": f"Pieza {i}", "formato": "reel", "fase": "idea",
            "fecha": None, "hora": None, "redes": ["instagram"], "idea": "", "guion_gancho": "", "guion_desarrollo": "", "guion_cta": "", "indicaciones": "",
            "asignado_a": None, "asignado_claude": False, "editar": None, "publicado_url": None, "borrado": None, "version_actual": 0,
            "bruto_url": None, "bruto_ruta": None, "creado": "2026-12-01T10:00:00Z", "actualizado": "2026-12-01T10:00:00Z", **o}


class Falso:
    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "usuario_id": "U1", "rol": "dueno"}],
                  "canales": [{"id": "CI", "espacio_id": "E1", "nombre": "@mohadietista", "cuenta": "@mohadietista", "plataforma": "instagram", "activo": True},
                              {"id": "CY", "espacio_id": "E1", "nombre": "Moha Zouri", "cuenta": "@mohazouri", "plataforma": "youtube", "activo": True},
                              {"id": "CX", "espacio_id": "E2", "nombre": "Ajeno", "cuenta": "@ajeno", "plataforma": "youtube", "activo": True}],
                  "piezas": [pz(1, titulo="Creatina en 30 segundos", fecha="2026-12-23", hora="20:00", guion_gancho="¿Creatina sí o no?"),
                             pz(2, titulo="Corte de peso seguro", formato="largo", canal_id="CY", fase="guion", fecha="2026-12-26"),
                             pz(3, titulo="Corte de peso: errores", fase="publicado", fecha="2026-12-10", publicado_url="https://www.instagram.com/reel/ABC/"),
                             pz(4, titulo="De otro espacio", espacio_id="E2"),
                             pz(5, titulo="En la papelera", borrado="2026-12-20T00:00:00Z")],
                  "correcciones": [], "clips_peticiones": []}
        self.escrituras = []

    def _f(self, filas, q):
        for k, v in q.items():
            if k in ("select", "order", "limit", "offset", "on_conflict"):
                continue
            for op, fn in (("eq.", lambda a, b: str(a) == b), ("gte.", lambda a, b: a is not None and str(a) >= b), ("lte.", lambda a, b: a is not None and str(a) <= b)):
                if v.startswith(op):
                    filas = [f for f in filas if fn(f.get(k), v[len(op):])]
            if v == "is.null":
                filas = [f for f in filas if f.get(k) is None]
            if v == "is.true":
                filas = [f for f in filas if f.get(k) is True]
            if v == "not.is.null":
                filas = [f for f in filas if f.get(k) is not None]
            if k == "or" and v.startswith("("):   # or=(col.eq.X,col.is.null)
                conds = v[1:-1].split(",")
                def vale(f, conds=conds):
                    for c in conds:
                        col, op, val = c.split(".", 2)
                        if (op == "eq" and str(f.get(col)) == val) or (op == "is" and val == "null" and f.get(col) is None):
                            return True
                    return False
                filas = [f for f in filas if vale(f)]
        return filas

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        tabla = u.path.rsplit("/", 1)[1]
        if metodo == "GET":
            return json.loads(json.dumps(self._f(self.t[tabla], q)))
        self.escrituras.append((metodo, tabla, cuerpo))
        if metodo == "PATCH":
            for f in self._f(self.t[tabla], q):
                f.update(cuerpo)
                f["actualizado"] = "2026-12-21T12:%02d:00Z" % len(self.escrituras)
            return None
        if metodo == "POST":
            fila = dict(cuerpo[0])
            if tabla == "piezas":
                fila = {**pz(900 + len(self.t["piezas"])), **fila}
            self.t[tabla].append(fila)
            return [fila]
        raise AssertionError(metodo + " " + ruta)


F = Falso()


def estudio(*args):
    out = io.StringIO()
    code = CLI.main(list(args), F, out)
    return code, out.getvalue()


print("Leer")
c, o = estudio("piezas")
ok(c == 0 and "Creatina en 30 segundos" in o and "De otro espacio" not in o and "En la papelera" not in o and "3 piezas" in o, "piezas: solo las del espacio de Moha y sin la papelera")
c, o = estudio("piezas", "--desde", "2026-12-20", "--canal", "instagram")
ok(c == 0 and "Creatina" in o and "Corte de peso seguro" not in o and "errores" not in o, "piezas por fecha y canal (por plataforma, si solo hay uno)")
c, o = estudio("piezas", "--canal", "ajeno")
ok(c == 1 and "no encuentro" in o, "un canal de otro espacio no vale")
c, o = estudio("pieza", "creatina")
ok(c == 0 and "## Gancho" in o and "¿Creatina sí o no?" in o, "pieza por parte del título, con su guion")
c, o = estudio("pieza", "corte de peso")
ok(c == 1 and "hay varias" in o, "si el título cuadra con varias, pide el id y las enseña")
c, o = estudio("pieza", "00000002")
ok(c == 0 and "Corte de peso seguro" in o, "pieza por el principio del id")
c, o = estudio("pieza", "00000004")
ok(c == 1, "la de otro espacio no se encuentra")

print("Crear")
c, o = estudio("crear", "--titulo", "Hidratos el día del pesaje", "--canal", "@mohadietista", "--fecha", "2026-12-28", "--hora", "20:00",
               "--idea", "Qué comer", "--gancho", "Error típico", "--indicaciones", "Natural, subtítulos grandes")
nueva = F.t["piezas"][-1]
ok(c == 0 and "✓ Pieza nueva" in o and "id: " in o and nueva["titulo"] == "Hidratos el día del pesaje" and nueva["canal_id"] == "CI"
   and nueva["guion_gancho"] == "Error típico" and nueva["indicaciones"] == "Natural, subtítulos grandes" and nueva["creado_por"] == "U1" and nueva["fase"] == "idea",
   "crear con flags: canal por su nombre, guion, indicaciones y el dueño como autor")
c, o = estudio("crear", "--json", json.dumps({"titulo": "Desde JSON", "formato": "largo", "canal": "youtube", "fase": "guion", "desarrollo": "1. …"}))
ok(c == 0 and F.t["piezas"][-1]["guion_desarrollo"] == "1. …" and F.t["piezas"][-1]["canal_id"] == "CY", "crear desde JSON (con los nombres cortos: gancho, desarrollo, cta)")
antes = len(F.t["piezas"])
c, o = estudio("crear", "--titulo", "Mala", "--fase", "publicado")
ok(c == 1 and "empieza en idea" in o and len(F.t["piezas"]) == antes, "no se crea nada publicado: empieza en idea, guion o por grabar")
c, o = estudio("crear", "--titulo", "Sin canal")
ok(c == 1 and "Usa --canal con uno de estos: @mohadietista (instagram), Moha Zouri (youtube)" in o and len(F.t["piezas"]) == antes, "sin canal: no se crea y dice cuáles valen")
c, o = estudio("crear", "--titulo", "Mala", "--canal", "instagram", "--fecha", "28-12-2026")
ok(c == 1 and "fecha no válida" in o and len(F.t["piezas"]) == antes, "fecha mal escrita: no se crea")
c, o = estudio("crear", "--json", json.dumps({"titulo": "x", "asignado_claude": True}))
ok(c == 1 and "no se ponen al crear" in o, "campos fuera de la lista: no se crea")

print("Actualizar, mover y mandar a editar")
p2 = F.t["piezas"][1]["id"]
c, o = estudio("actualizar", p2, "--gancho", "Nuevo gancho", "--fase", "por_grabar", "--fecha", "2026-12-27")
p = F.t["piezas"][1]
ok(c == 0 and p["guion_gancho"] == "Nuevo gancho" and p["fase"] == "por_grabar" and p["fecha"] == "2026-12-27", "actualizar: guion, fase (antes de editar) y fecha")
c, o = estudio("actualizar", "00000003", "--fase", "idea")
ok(c == 1 and "no se cambia a mano" in o and F.t["piezas"][2]["fase"] == "publicado", "una publicada no vuelve a idea a mano")
c, o = estudio("actualizar", p2, "--fase", "listo")
ok(c == 1 and "con sus botones" in o, "a mano no se pone «listo» (ni editar, revisar o publicar)")
c, o = estudio("actualizar", p2, "--formato", "podcast")
ok(c == 1 and "formato" in o, "formato que no existe: no")
c, o = estudio("actualizar", p2, "--añadir-indicaciones", "Música suave")
ok(c == 0 and F.t["piezas"][1]["indicaciones"].endswith("Música suave"), "añadir indicaciones (sin borrar las de antes)")
c, o = estudio("mover", "creatina", "--fecha", "2026-12-24", "--hora", "19:30")
ok(c == 0 and F.t["piezas"][0]["fecha"] == "2026-12-24" and F.t["piezas"][0]["hora"] == "19:30", "mover por el título")
c, o = estudio("mover", "creatina", "--hora", "25:00")
ok(c == 1 and "hora no válida" in o and F.t["piezas"][0]["hora"] == "19:30", "hora imposible: no se mueve")
c, o = estudio("mandar-editar", "creatina", "--estilo", "natural")
ok(c == 0 and F.t["piezas"][0]["editar"] == "pedido" and F.t["piezas"][0]["asignado_claude"] is True, "mandar a editar (con estilo)")
c, o = estudio("mandar-editar", "00000003")
ok(c == 1 and "ya está publicada" in o, "lo publicado no se manda a editar")
c, o = estudio("actualizar", "creatina", "--fase", "guion")
ok(c == 1 and "cola del editor" in o, "lo que está en la cola del editor no cambia de fase a mano")

print("Papelera (nunca borra)")
c, o = estudio("papelera", "00000003")
ok(c == 1 and "repite con --si" in o and F.t["piezas"][2]["borrado"] is None, "sin --si, solo avisa")
c, o = estudio("papelera", "00000003", "--si")
ok(c == 0 and F.t["piezas"][2]["borrado"] and not [e for e in F.escrituras if e[0] == "DELETE"], "con --si, a la papelera (y ningún DELETE en toda la prueba)")
fuente = (Path(__file__).resolve().parent.parent / "trabajador/estudio_cli.py").read_text()
ok("borrar_filas" not in fuente and '"DELETE"' not in fuente, "la orden no tiene cómo borrar de verdad")
ok("estudio crear" in (tmp / "log").read_text() and "estudio papelera" in (tmp / "log").read_text(), "cada cambio queda en el registro del trabajador (y en el historial de la pieza, por el disparador)")

print("Cola del editor automático (0.10.0)")
F.t["piezas"] += [pz(60, titulo="Para mi editor", editar="pedido", asignado_claude=True, editor_auto_de="U1", bruto_ruta="x"),
                  pz(61, titulo="Para el editor de otra persona", editar="pedido", asignado_claude=True, editor_auto_de="U9", bruto_ruta="x"),
                  pz(62, titulo="De antes, sin dueño del editor", editar="corregir", asignado_claude=True, editor_auto_de=None, bruto_ruta="x"),
                  pz(63, titulo="Pasada a una persona", editar="pedido", asignado_claude=False, asignado_a="U1", editor_auto_de=None, bruto_ruta="x")]
cola = [p["titulo"] for p in T.cola(T.Supa("https://x", "k", F), "E1")]
ok("Para mi editor" in cola and "De antes, sin dueño del editor" in cola and "Para el editor de otra persona" not in cola,
   "el trabajador solo coge lo encargado a su editor (el del dueño fijado) y lo de antes; lo de otra persona, no")
ok("Pasada a una persona" not in cola, "lo que se pasó a una persona (aunque quedara «pedido») no lo coge el editor automático")
F.t["piezas"] = [p for p in F.t["piezas"] if not p["id"].startswith("0000006")]

print("Copia a Obsidian")
ok("apagada" in T.copia_obsidian(T.Supa("https://x", "k", F)), "apagada mientras no se encienda en el archivo fijado")
sb = T.Supa("https://x", "k", F)
r = T.copia_obsidian(sb, probar=True)
ok(r.startswith("PRUEBA") and not (pkm / "04 Proyectos/@mohadietista/Estudio (copia)").exists(), "--probar dice cuántas escribiría y no escribe nada")
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\ncopia_obsidian=si\n")
r = T.copia_obsidian(sb)
dest = pkm / "04 Proyectos/@mohadietista/Estudio (copia)"
notas = sorted(dest.rglob("*.md"))
vivas = [p for p in F.t["piezas"] if p["espacio_id"] == "E1" and not p.get("borrado")]
ok(len(notas) == len(vivas), f"una nota por pieza viva del espacio ({len(notas)}): «{r}»")
cre = next(x for x in notas if "Creatina" in x.name)
t = cre.read_text()
ok(cre.parent.name == "2026-12" and "tipo: contenido" in t and f"estudio_id: {F.t['piezas'][0]['id']}" in t and "canal: mohadietista" in t
   and "plataforma: instagram" in t and "fase: grabado" in t or "fase: idea" in t, "en «AAAA-MM/», con su frontmatter (tipo, estudio_id, canal, plataforma, fase…)")
ok("se edita en ConteniOS" in t and "## Gancho" in t and "https://estudio.mohadietista.com/app/#/pieza/" in t, "dice que se edita en el Estudio, con el enlace, y lleva el guion")
ok(not any("De otro espacio" in x.name or "papelera" in x.name.lower() for x in notas), "ni lo de otro espacio ni lo de la papelera")
mt = {x: x.stat().st_mtime_ns for x in notas}
ok("0 notas escritas" in T.copia_obsidian(sb) and all(x.stat().st_mtime_ns == mt[x] for x in notas), "si nada cambia, no se reescribe nada")
estudio("actualizar", "creatina", "--titulo", "Creatina: lo que nadie te cuenta")
r = T.copia_obsidian(sb)
nuevas = sorted(dest.rglob("*.md"))
ok("1 notas escritas" in r and not cre.exists() and any("Creatina lo que nadie" in x.name for x in nuevas), "cambia el título: se escribe la nueva y se quita la de antes")
estudio("papelera", "hidratos", "--si")
r = T.copia_obsidian(sb)
ok("1 quitadas" in r and not any("Hidratos" in x.name for x in dest.rglob("*.md")), "a la papelera: su copia se quita")
ok((otra / "Reel de la Panel.md").read_text().startswith("---\ntipo: contenido\nfase: idea"), "las fichas de la Panel no se tocan")
(dest / "2026-12" / "Mía.md").write_text("una nota mía\n")
T._quitar_copia(dest / "2026-12" / "Mía.md")
T._quitar_copia(otra / "Reel de la Panel.md")
ok((dest / "2026-12" / "Mía.md").exists() and (otra / "Reel de la Panel.md").exists(), "solo se quitan copias (con estudio_id) y solo dentro de su carpeta")
try:
    T.ruta_copia({"id": "x" * 36, "titulo": "../../../fuera", "fecha": "2026-12-01"})
    ok(str(T.ruta_copia({"id": "x" * 36, "titulo": "../../../fuera", "fecha": "2026-12-01"})).startswith(str(dest.resolve())), "un título raro no saca la nota de su carpeta")
except RuntimeError:
    ok(True, "un título raro no saca la nota de su carpeta")

print("0.14.1 · título y miniatura: «estudio paquete» y la copia a Obsidian")
cre_p = next(x for x in F.t["piezas"] if "Creatina" in x["titulo"])
cre_p.setdefault("titulos", []); cre_p.setdefault("miniaturas", [])
codigo_, txt_ = estudio("paquete", cre_p["id"], "--titulo", "Creatina: lo que nadie te cuenta", "--titulo", "¿Creatina antes de competir?", "--elegido", "2", "--miniatura", "Cara + bote, 3 palabras")
ok(codigo_ == 0 and len(cre_p["titulos"]) == 2 and cre_p["titulos"][1]["elegido"] and cre_p["miniaturas"][0]["nota"].startswith("Cara"), "«estudio paquete»: los títulos (con el elegido) y la idea de miniatura")
codigo_, txt_ = estudio("paquete", cre_p["id"], "--titulo", "a", "--titulo", "b", "--titulo", "c", "--titulo", "d")
ok(codigo_ == 1 and "como mucho 5" in txt_, "… como mucho 5 títulos (si no, --sustituir)")
nt = T.nota_de_pieza(cre_p, None)
ok("## Título y miniatura" in nt and "¿Creatina antes de competir? **(elegido)**" in nt and "Miniatura: Cara + bote" in nt, "la copia a Obsidian lleva los títulos y las miniaturas")

shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

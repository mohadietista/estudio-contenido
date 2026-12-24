#!/usr/bin/env python3
"""Prueba del trabajador del Mac sin red ni Supabase: una imitación en memoria de la API REST y de Storage.
Uso: python3 pruebas/trabajador_prueba.py   (no lee la clave de verdad: usa una de mentira en una carpeta temporal)"""
import json
import os
import sys
import tempfile
import urllib.parse
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="estudio-trabajador-prueba-"))
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U-MOHA\n")
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_RESPALDOS=str(tmp / "respaldos"), ESTUDIO_DRIVE_RESPALDOS=str(tmp / "drive" / "x" / "y"), ESTUDIO_ENTRADA=str(tmp / "no-existe"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SIN_LANZAR="1", ESTUDIO_SKILLS=str(tmp / "sin-skills"), ESTUDIO_PANEL_ESTADO=str(tmp / "panel.json"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
from datetime import datetime, timedelta, timezone  # noqa: E402
import estudio_trabajador as T  # noqa: E402

n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


class Falso:
    """PostgREST y Storage de juguete: filtros eq, upsert por clave, patch, subir y borrar objetos."""
    CLAVES = {"editor_estado": "espacio_id", "editor_latido": "espacio_id", "ediciones": "pieza_id"}

    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "email": "dueno@prueba.test", "rol": "dueno", "usuario_id": "U-MOHA"},
                               {"espacio_id": "E2", "email": "otra@x.test", "rol": "dueno"}],
                  "piezas": [{"id": "P1", "espacio_id": "E1"}, {"id": "P2", "espacio_id": "E1"}], "clips_peticiones": [], "carruseles_peticiones": [],
                  "espacios": [{"id": "E1", "nombre": "Moha"}], "editor_estado": [], "editor_latido": [], "ediciones": [], "mensajes": [], "estilos_peticiones": []}
        self.objetos, self.llamadas = {}, []

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        self.llamadas.append((metodo, ruta))
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path.startswith("/storage/v1/object/list/"):   # listar el cubo: lo que hay bajo el prefijo
            pre = cuerpo.get("prefix", "")
            hijos = {r_[len(pre):].split("/")[0]: "/" in r_[len(pre):] for r_ in self.objetos if r_.startswith(pre)}
            return [{"name": n, "id": None if carpeta else n} for n, carpeta in hijos.items()]
        if u.path.startswith("/storage/v1/object/previas"):
            if metodo == "POST":
                self.objetos[urllib.parse.unquote(u.path.split("/previas/", 1)[1])] = cuerpo
            elif metodo == "DELETE":
                for r in cuerpo["prefixes"]:
                    self.objetos.pop(r, None)
            return {}
        tabla = u.path.rsplit("/", 1)[1]
        filtro = {k: v[3:] for k, v in q.items() if v.startswith("eq.")}
        filas = [f for f in self.t[tabla] if all(str(f.get(k)) == v for k, v in filtro.items())]
        for k, v in q.items():   # in.(…) e is.null/true/false, como PostgREST
            if v.startswith("in."):
                filas = [f for f in filas if str(f.get(k)) in v[4:-1].split(",")]
            elif v.startswith("is."):
                filas = [f for f in filas if f.get(k) is {"null": None, "true": True, "false": False}[v[3:]]]
            elif v.startswith("lt."):
                filas = [f for f in filas if f.get(k) is not None and str(f.get(k)) < urllib.parse.unquote(v[3:])]
        if metodo == "GET":
            return [json.loads(json.dumps(f)) for f in filas]
        if metodo == "PATCH":
            for f in filas:
                f.update(cuerpo)
            return filas
        if metodo == "POST":
            k = q["on_conflict"]
            for fila in cuerpo:
                hay = next((f for f in self.t[tabla] if f.get(k) == fila[k]), None)
                hay.update(fila) if hay else self.t[tabla].append(dict(fila))
            return cuerpo
        if metodo == "DELETE":
            for f in filas:
                self.t[tabla].remove(f)
            return None
        raise AssertionError(metodo)


print("Sin clave: se para y avisa, sin tocar nada")
F = Falso()
ok(T.main(["vuelta"], F) == 2 and not F.llamadas and "Falta la clave" in (tmp / "log").read_text(), "sin archivo de clave: sale con 2 y lo apunta")
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o644)
ok(T.main(["vuelta"], F) == 2 and not F.llamadas, "clave legible por otros (644): no la usa")
os.chmod(tmp / "clave", 0o600)
ok("sb_secret_" not in (tmp / "log").read_text(), "la clave nunca sale en el registro")

print("Vuelta: latido solo en los espacios de Moha")
antes_log = (tmp / "log").read_text()
ok(T.main(["vuelta"], F) == 0 and (tmp / "log").read_text() == antes_log, "vuelta sin errores (nada nuevo en el registro)")
ok([e["espacio_id"] for e in F.t["editor_latido"]] == ["E1"] and F.t["editor_latido"][0]["latido"], "latido en E1 (en su tabla, fuera del tiempo real) y no en el espacio de otra persona")
antes = len(F.llamadas)
T.main(["vuelta"], F)
ok(not any(m != "GET" for m, _ in F.llamadas[antes:]), "segunda vuelta seguida: no vuelve a escribir el latido")

print("Estado del editor y actividad")
T.main(["editor", json.dumps({"que": "editando", "detalle": "Subtítulos", "pieza_id": "P1", "evento": "Empieza «Prueba»"})], F)
e = F.t["editor_estado"][0]
ok(e["que"] == "editando" and e["pieza_id"] == "P1" and e["desde"] and e["hecho"][0]["texto"] == "Empieza «Prueba»", "qué hace, desde cuándo y la actividad")
T.main(["editor", json.dumps({"que": "editando", "detalle": "Color"})], F)
ok(F.t["editor_estado"][0]["desde"] == e["desde"] and len(F.t["editor_estado"][0]["hecho"]) == 1, "mismo «que»: no cambia «desde» ni añade actividad")
ok(T.main(["editor", '{"que":"durmiendo"}'], F) == 0 and F.t["editor_estado"][0]["que"] == "editando", "un «que» desconocido no se guarda (y no rompe)")

print("Pasos y fin de una edición")
T.main(["inicio", "P1"], F)
T.main(["paso", "P1", "Corte", "hecho"], F)
T.main(["fin", "P1", "hecho"], F)
ed = F.t["ediciones"][0]
ok(ed["espacio_id"] == "E1" and [p["paso"] for p in ed["pasos"]] == ["Empieza la edición", "Corte hecho", "Listo para revisar"] and ed["terminado"], "inicio → paso → fin")
T.main(["paso", "P2", "Sin inicio"], F)
ok(any(x["pieza_id"] == "P2" and x["pasos"][0]["paso"] == "Sin inicio" for x in F.t["ediciones"]), "un paso sin inicio crea la edición")
for i in range(45):
    T.paso(T.cliente(F), "P1", f"paso {i}")
ok(len(F.t["ediciones"][0]["pasos"]) == 40, "como mucho 40 pasos")

print("Vista previa: sube la nueva y borra la anterior (solo la última por pieza)")
v = tmp / "v.mp4"
v.write_bytes(b"video")
sb = T.cliente(F)
falsa = lambda o, d, x=[0]: (x.__setitem__(0, x[0] + 1), d.write_bytes(b"ligera" + str(x[0]).encode()), 12.5)[2]  # noqa: E731
r1 = T.previa(sb, "P1", v, "corte", falsa)
r2 = T.previa(sb, "P1", v, "final", falsa)
ok(r1.startswith("E1/P1/") and list(F.objetos) == [r2] and F.t["ediciones"][0]["previa"] == r2 and F.t["ediciones"][0]["previa_tipo"] == "final", "en el cubo solo queda la última")
T.inicio(sb, "P1", "v2")
ok(F.t["ediciones"][0]["previa"] == r2 and F.t["ediciones"][0]["previa_tipo"] == "anterior", "al empezar la corrección se ve la versión anterior")

print("Limpieza de previas de más de 7 días")
F.t["ediciones"][0]["previa_hora"] = "2020-01-01T00:00:00+00:00"
ok(T.limpiar_previas(sb, "E1") == 1 and not F.objetos and F.t["ediciones"][0]["previa"] is None, "una previa a medias de más de 7 días se borra del cubo y de la edición")

print("Previas finales (0.10.1): se quedan hasta 30 días después de publicarse")
def final_de(pid, hora_):
    T.previa(sb, pid, v, "final", falsa)
    e = next(x for x in F.t["ediciones"] if x["pieza_id"] == pid)
    e["previa_hora"] = hora_
    return e
pz = {p["id"]: p for p in F.t["piezas"]}
e1 = final_de("P1", "2020-01-01T00:00:00+00:00"); pz["P1"].update(fase="listo", fecha=None)
ok(T.limpiar_previas(sb, "E1") == 0 and e1["previa"], "una previa final vieja de una pieza sin publicar se queda")
pz["P1"].update(fase="publicado", fecha=(datetime.now(timezone.utc) - timedelta(days=10)).strftime("%Y-%m-%d"))
ok(T.limpiar_previas(sb, "E1") == 0 and e1["previa"], "publicada hace 10 días: se queda")
pz["P1"].update(fecha=(datetime.now(timezone.utc) - timedelta(days=31)).strftime("%Y-%m-%d"))
ok(T.limpiar_previas(sb, "E1") == 1 and e1["previa"] is None, "publicada hace 31 días: se borra")
e1 = final_de("P1", "2026-01-01T00:00:00+00:00"); e1["previa_seg"] = 60
pz["P1"].update(fase="publicado", fecha=(datetime.now(timezone.utc) - timedelta(days=5)).strftime("%Y-%m-%d"), formato="reel")
e2 = final_de("P2", "2026-01-01T00:00:00+00:00"); e2["previa_seg"] = 60
pz["P2"].update(fase="listo", fecha=None, formato="reel")
viejo_tope = T.TOPE_PREVIAS
T.TOPE_PREVIAS = 10e6   # cabe una (7 MB) y no dos
ok(T.limpiar_previas(sb, "E1") == 1 and e1["previa"] is None and e2["previa"], "con el tope lleno, se va la publicada más antigua; la que no ha salido se queda")
T.TOPE_PREVIAS = 1e6
ok(T.limpiar_previas(sb, "E1") == 0 and e2["previa"], "aunque no quepa, lo que aún no ha salido nunca se borra")
T.TOPE_PREVIAS = viejo_tope
F.objetos.pop(e2["previa"], None); e2["previa"] = None   # deja el cubo como estaba para la prueba siguiente

print("Papelera y previas huérfanas (H4 y L10)")
from datetime import datetime as _dt, timedelta as _td, timezone as _tz
F.t["piezas"] += [{"id": "PVIEJA", "espacio_id": "E1", "borrado": (_dt.now(_tz.utc) - _td(days=31)).isoformat()},
                  {"id": "PRECIENTE", "espacio_id": "E1", "borrado": (_dt.now(_tz.utc) - _td(days=3)).isoformat()}]
F.t["ediciones"].append({"pieza_id": "PVIEJA", "espacio_id": "E1", "previa": "E1/PVIEJA/a.mp4"})
F.objetos.update({"E1/PVIEJA/a.mp4": b"x", "E1/PHUERFANA/b.mp4": b"x", "E1/P1/vieja.mp4": b"x"})
ok(T.purgar_papelera(sb, "E1") == 1 and not any(p["id"] == "PVIEJA" for p in F.t["piezas"]) and any(p["id"] == "PRECIENTE" for p in F.t["piezas"])
   and "E1/PVIEJA/a.mp4" not in F.objetos, "la papelera se purga a los 30 días (con su previa); lo reciente se queda")
F.t["ediciones"].append({"pieza_id": "P1", "espacio_id": "E1", "previa": "E1/P1/buena.mp4"})
F.objetos["E1/P1/buena.mp4"] = b"x"
ok(T.previas_huerfanas(sb, "E1") == 2 and set(F.objetos) == {"E1/P1/buena.mp4"} | {k for k in F.objetos if not k.startswith("E1/")}, "las previas huérfanas (pieza borrada o que ya no se usan) se borran; la buena se queda")

print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

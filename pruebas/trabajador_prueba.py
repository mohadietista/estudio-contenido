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
os.environ.update(ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_ENTRADA=str(tmp / "no-existe"), ESTUDIO_PANEL_ESTADO=str(tmp / "panel.json"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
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
    CLAVES = {"editor_estado": "espacio_id", "ediciones": "pieza_id"}

    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "email": "mohadietista@gmail.com", "rol": "dueno", "usuario_id": "U-MOHA"},
                               {"espacio_id": "E2", "email": "otra@x.test", "rol": "dueno"}],
                  "piezas": [{"id": "P1", "espacio_id": "E1"}, {"id": "P2", "espacio_id": "E1"}],
                  "espacios": [{"id": "E1", "nombre": "Moha"}], "editor_estado": [], "ediciones": [], "mensajes": []}
        self.objetos, self.llamadas = {}, []

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        self.llamadas.append((metodo, ruta))
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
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
ok([e["espacio_id"] for e in F.t["editor_estado"]] == ["E1"] and F.t["editor_estado"][0]["latido"], "latido en E1 y no en el espacio de otra persona")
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
ok(T.limpiar_previas(sb, "E1") == 1 and not F.objetos and F.t["ediciones"][0]["previa"] is None, "la previa vieja se borra del cubo y de la edición")

print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

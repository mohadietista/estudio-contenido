#!/usr/bin/env python3
"""Prueba de las copias de seguridad (H4, auditoría del 21-12-2026) sin red: Supabase de juguete con varias tablas (y más de
una página de piezas), copia → se lee idéntica → el SQL de restaurar lleva todo, idéntico → una pieza borrada vuelve con lo suyo
sin pisar nada → aviso si una tabla baja a la mitad → rotación (14/8/12) y copia en Drive (30) → una copia tocada se detecta.
Uso: python3 pruebas/respaldo_prueba.py"""
import gzip
import json
import os
import re
import stat
import sys
import tempfile
import urllib.parse
from datetime import date, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-respaldo-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
(tmp / "drive" / "Mi unidad" / "2. AREAS").mkdir(parents=True)
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_SKILLS=str(tmp / "sin-skills"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_RESPALDOS=str(tmp / "respaldos"),
                  ESTUDIO_DRIVE_RESPALDOS=str(tmp / "drive" / "Mi unidad" / "2. AREAS" / "COPIAS DE SEGURIDAD" / "Estudio de contenido"),
                  ESTUDIO_ENTRADA=str(tmp / "no-existe"))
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
    """PostgREST + Auth admin de juguete: order/limit/offset, eq., in. y POST con resolution=ignore-duplicates."""
    def __init__(self):
        P = [{"id": f"P{i:04d}", "espacio_id": "E1", "titulo": f"Pieza {i} «con comillas' y $j$ dólares»", "fase": "idea", "redes": ["instagram"],
              "borrado": None, "guion_desarrollo": "línea\ncon salto"} for i in range(2500)]
        self.t = {"espacios": [{"id": "E1", "nombre": "Moha", "reparto": {"1": {"tipo": "claude"}}}],
                  "perfiles": [{"id": "U1", "nombre": "Moha", "email": "moha@x.test"}],
                  "miembros": [{"id": "M1", "espacio_id": "E1", "usuario_id": "U1", "email": "moha@x.test", "rol": "dueno", "permisos": {}}],
                  "canales": [{"id": "C1", "espacio_id": "E1", "nombre": "@x", "plataforma": "instagram", "reparto": {}}],
                  "piezas": P, "versiones": [{"id": "V1", "pieza_id": "P0007", "espacio_id": "E1", "n": 1, "url": "https://d/x"}],
                  "correcciones": [{"id": "K1", "pieza_id": "P0007", "espacio_id": "E1", "version": 1, "minuto": 12, "texto": "Sube", "hecha": False}],
                  "mensajes": [{"id": f"G{i}", "espacio_id": "E1", "pieza_id": "P0007" if i % 2 else None, "autor_id": "U1", "texto": f"m{i}"} for i in range(10)],
                  "editor_estado": [{"espacio_id": "E1", "que": "esperando", "hecho": []}], "editor_latido": [],
                  "ediciones": [{"pieza_id": "P0007", "espacio_id": "E1", "pasos": [{"hora": "x", "paso": "Corte"}]}],
                  "piezas_historial": [{"id": 1, "pieza_id": "P0007", "espacio_id": "E1", "como": "app", "antes": {"titulo": "a"}}],
                  "altas_permitidas": [{"email": "moha@x.test", "puede_crear_espacio": True}],
                  "metricas_piezas": [{"espacio_id": "E1", "clave": "ig:ABC", "red": "instagram", "clase": "reel", "fecha": "2026-12-01", "ahora": {"vistas": 10}, "ventanas": {}, "extra": {}}],
                  "metricas_canal": [{"canal_id": "C1", "espacio_id": "E1", "red": "instagram", "dias": {"2026-12-01": {"vistas": 5}}}],
                  "metricas_cuenta": [{"espacio_id": "E1", "estadisticas": {"youtube": {"suscriptores": 187}}, "cuenta_ig": {}}],
                  "editores_auto": [{"usuario_id": "U1", "nombre": "Editor automático", "activo": True}],
                  "instrucciones_persona": [{"usuario_id": "U1", "texto": "De tú."}],
                  "clips_peticiones": [], "carruseles_peticiones": [], "propuestas_rechazos": [], "editor_tokens": [{"id": "T1", "usuario_id": "U1", "huella": "a" * 64, "nombre": "Portátil", "sistema": "windows"}],
                  "estilo_ejemplos": [{"id": "X1", "espacio_id": "E1", "estilo_clave": "natural", "video": "E1/natural/a.mp4"}],
                  "estilos": [{"id": "S1", "espacio_id": "E1", "clave": "natural", "formato": "vertical", "nombre": "Natural", "secciones": {}}],
                  "estilos_peticiones": [{"id": "Q1", "espacio_id": "E1", "accion": "renombrar", "clave": "natural", "estado": "hecha"}]}
        self.usuarios = [{"id": "U1", "email": "moha@x.test", "created_at": "2026-12-01T00:00:00Z", "app_metadata": {"secreto": "no se copia"}}]
        self.paginas = {}

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path == "/auth/v1/admin/users":
            return {"users": self.usuarios if q.get("page") == "1" else []}
        tabla = u.path.rsplit("/", 1)[1]
        filas = self.t[tabla]
        for k, v in q.items():
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
            elif v.startswith("in."):
                filas = [f for f in filas if str(f.get(k)) in v[4:-1].split(",")]
        if metodo == "GET":
            if q.get("order"):
                filas = sorted(filas, key=lambda f: str(f.get(q["order"])))
            if q.get("limit"):
                self.paginas[tabla] = self.paginas.get(tabla, 0) + 1
                o = int(q.get("offset", 0))
                filas = filas[o:o + int(q["limit"])]
            return json.loads(json.dumps(filas))
        if metodo == "POST":
            k = q.get("on_conflict", "id")
            for fila in cuerpo:
                hay = next((f for f in self.t[tabla] if f.get(k) == fila.get(k)), None)
                if hay is None:
                    self.t[tabla].append(dict(fila))
                elif "ignore-duplicates" not in str((cab or {}).get("Prefer")):
                    hay.update(fila)
            return None
        if metodo == "PATCH":
            for f in filas:
                f.update(cuerpo)
            return None
        raise AssertionError(metodo)


F = Falso()
sb = T.cliente(F)
original = json.loads(json.dumps(F.t))

print("Hacer la copia")
r = T.respaldo(sb, hoy="2026-12-21")
d = tmp / "respaldos" / "2026-12-21"
man = json.loads((d / "manifiesto.json").read_text())
ok(r.startswith("hecho") and all((d / f"{t}.json.gz").exists() for t in T.TABLAS_RESPALDO) and (d / "auth_users.json.gz").exists(), "una copia por tabla, y las cuentas")
ok(stat.S_IMODE(d.stat().st_mode) == 0o700 and all(stat.S_IMODE(f.stat().st_mode) == 0o600 for f in d.iterdir()), "carpeta 700 y archivos 600 (solo Moha)")
ok(man["tablas"]["piezas"]["filas"] == 2500 and F.paginas["piezas"] == 3 and man["version"] and man["sql"], "baja por páginas (2.500 piezas en 3) y apunta versión y huella del SQL")
ok("secreto" not in gzip.decompress((d / "auth_users.json.gz").read_bytes()).decode(), "de las cuentas solo se guarda id, correo y fecha")

print("Se lee idéntica")
_, datos = T.leer_respaldo("2026-12-21")
ok(all(sorted(datos[t], key=lambda x: str(x.get(T.TABLAS_RESPALDO[t]))) == sorted(original[t], key=lambda x: str(x.get(T.TABLAS_RESPALDO[t]))) for t in T.TABLAS_RESPALDO),
   "cada tabla, idéntica a la base de datos (comillas, saltos de línea, $ y acentos incluidos)")

print("El SQL de restaurar lleva todo, idéntico")
sql_ = T.sql_restaurar("2026-12-21").read_text()
tag = re.search(r"\$(j[0-9a-f]{10})\$", sql_).group(1)
bloques = re.findall(rf"insert into public\.(\w+)(?: overriding system value)? select \* from jsonb_populate_recordset\(null::public\.\w+, \${tag}\$(.*?)\${tag}\$::jsonb\)", sql_, re.S)
cargado = {t: json.loads(j) for t, j in bloques}
ok(set(cargado) == set(T.TABLAS_RESPALDO) and all(cargado[t] == datos[t] for t in cargado), "cada tabla del SQL es exactamente la de la copia")
ok("session_replication_role = replica" in sql_ and "on conflict do nothing" in sql_ and "auth.users" in sql_ and stat.S_IMODE((d / "restaurar.sql").stat().st_mode) == 0o600,
   "sin disparadores mientras carga, sin pisar nada, con las cuentas, y el archivo es privado")
ok(sql_.index("public.espacios") < sql_.index("public.miembros") < sql_.index("public.piezas") < sql_.index("public.mensajes"), "en orden de claves (espacios → miembros → piezas → mensajes)")

print("Una pieza borrada vuelve con todo lo suyo, sin pisar lo que haya")
F.t["piezas"] = [p for p in F.t["piezas"] if p["id"] != "P0007"]
for t in ("versiones", "correcciones", "ediciones"):
    F.t[t] = [x for x in F.t[t] if x["pieza_id"] != "P0007"]
F.t["mensajes"] = [m for m in F.t["mensajes"] if m.get("pieza_id") != "P0007"]
F.t["mensajes"].append({"id": "G1", "espacio_id": "E1", "pieza_id": "P0007", "autor_id": "U1", "texto": "cambiado después"})   # ya existe: no se pisa
nfilas = T.restaurar_pieza(sb, "2026-12-21", "P0007")
ok(any(p["id"] == "P0007" and p == next(x for x in original["piezas"] if x["id"] == "P0007") for p in F.t["piezas"]) and len(F.t["versiones"]) == 1
   and len(F.t["correcciones"]) == 1 and len(F.t["ediciones"]) == 1 and nfilas == 1 + 1 + 1 + 5 + 1, "la pieza, sus versiones, correcciones, chat y edición")
ok(next(m for m in F.t["mensajes"] if m["id"] == "G1")["texto"] == "cambiado después", "lo que ya existía no se pisa")

print("Aviso si una tabla baja a la mitad")
F.t["mensajes"] = F.t["mensajes"][:3]
T.respaldo(sb, hoy="2026-12-22")
ok("han bajado a menos de la mitad mensajes" in (tmp / "log").read_text() and any("mensajes" in h["texto"] for h in F.t["editor_estado"][0].get("hecho", [])),
   "se apunta en el registro y en la Actividad del editor")

print("Rotación: 14 diarias, 8 semanales y 12 mensuales; en Drive, las 30 últimas")
dias = [(date(2026, 12, 22) - timedelta(days=i)).isoformat() for i in range(400)]
quedan = T._que_guardar(dias, "2026-12-22")
ok(set(dias[:14]) <= quedan and len(quedan) <= 14 + 8 + 12 and any(x < dias[100] for x in quedan), "se quedan las 14 últimas, una por semana y una por mes")
for f in dias[2:40]:   # 38 copias viejas falsas
    (tmp / "respaldos" / f).mkdir(parents=True, exist_ok=True)
    (Path(os.environ["ESTUDIO_DRIVE_RESPALDOS"]) / f).mkdir(parents=True, exist_ok=True)
T.respaldo(sb, hoy="2026-12-23")
en_mac = sorted(x.name for x in (tmp / "respaldos").iterdir() if x.is_dir())
en_drive = sorted(x.name for x in Path(os.environ["ESTUDIO_DRIVE_RESPALDOS"]).iterdir() if x.is_dir())
ok("2026-12-23" in en_mac and "2026-12-21" in en_mac and len(en_mac) <= 14 + 8 + 12, f"en el Mac se rota ({len(en_mac)} copias)")
ok(len(en_drive) == 30 and "2026-12-23" in en_drive and (Path(os.environ["ESTUDIO_DRIVE_RESPALDOS"]) / "2026-12-23" / "manifiesto.json").exists(), "en Drive, las 30 últimas")

print("Una copia tocada se detecta")
crudo = gzip.decompress((d / "piezas.json.gz").read_bytes()).replace(b"Pieza 1 ", b"Pieza X ")
(d / "piezas.json.gz").write_bytes(gzip.compress(crudo))
try:
    T.leer_respaldo("2026-12-21")
    ok(False, "una copia cambiada no coincide con su manifiesto")
except RuntimeError:
    ok(True, "una copia cambiada no coincide con su manifiesto")

print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

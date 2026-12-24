#!/usr/bin/env python3
"""Prueba de la fase 2d (0.7.0) sin red: lo publicado se une a su pieza y las métricas de la Panel suben a Supabase.

Usa COPIAS de los JSON reales de la Panel (07 Sistema/Panel en la bóveda), hechas al empezar en una carpeta temporal: los
originales no se tocan y no entran en el repositorio (es público). Si no están (otro ordenador), usa unos de muestra.
Supabase de juguete (PostgREST): eq., in., is., PATCH, upsert con on_conflict y DELETE.
Uso: python3 pruebas/metricas_prueba.py"""
import copy
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-metricas-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
PANEL_REAL = Path(os.environ.get("ESTUDIO_PANEL_REAL", Path.home() / "Proyectos/PKM/07 Sistema/Panel"))
panel = tmp / "panel"
panel.mkdir()
NOMBRES = ("Publicaciones.json", "Metricas.json", "Estadisticas.json")
reales = all((PANEL_REAL / n).exists() for n in NOMBRES)
if reales:
    for n in NOMBRES:
        shutil.copy2(PANEL_REAL / n, panel / n)
else:   # muestra mínima con la misma forma
    (panel / "Publicaciones.json").write_text(json.dumps({
        "youtube": {"videos": [{"id": "AAAAAAAAAAA", "titulo": "Vídeo de muestra", "tipo": "largo", "estado": "publicado", "fecha": "2026-12-03", "hora": "20:00", "url": "https://youtu.be/AAAAAAAAAAA"},
                               {"id": "BBBBBBBBBBB", "titulo": "Otro vídeo largo", "tipo": "largo", "estado": "publicado", "fecha": "2026-12-10", "hora": "20:00", "url": "https://youtu.be/BBBBBBBBBBB"}]},
        "metricool": {"piezas": [{"fecha": "2026-12-18", "hora": "20:00", "clase": "reel", "estado": "publicado", "titulo": "Reel",
                                  "redes": {"instagram": {"url": "https://www.instagram.com/reel/CCCCCCCC/"}, "youtube": {"url": "https://www.youtube.com/shorts/DDDDDDDDDDD"}}}]},
        "emparejadas": {"04 Proyectos/x/Vídeo de muestra.md": {"estado": "publicado", "fecha": "2026-12-03", "hora": "20:00", "url": "https://youtu.be/AAAAAAAAAAA", "fuente": "YouTube", "id": "AAAAAAAAAAA"}}}))
    (panel / "Metricas.json").write_text(json.dumps({"generado": "2026-12-20T09:16+01:00", "youtube_hasta": "2026-12-17", "cuenta_ig": {"2026-12-01": {"seguidores": 2000}},
        "piezas": {"AAAAAAAAAAA": {"id": "AAAAAAAAAAA", "red": "youtube", "clase": "largo", "fecha": "2026-12-03", "hora": "20:00", "titulo": "Vídeo de muestra", "url": "https://youtu.be/AAAAAAAAAAA",
                                   "ahora": {"vistas": 90}, "ventanas": {"7": {"vistas": 80}}, "ficha": "04 Proyectos/x/Vídeo de muestra.md", "props": {"formato": "largo"}},
                   "BBBBBBBBBBB": {"id": "BBBBBBBBBBB", "red": "youtube", "clase": "largo", "fecha": "2026-12-10", "hora": "20:00", "titulo": "Otro vídeo largo", "url": "https://youtu.be/BBBBBBBBBBB",
                                   "ahora": {"vistas": 50}, "ventanas": {}, "props": {}},
                   "ig:CCCCCCCC": {"id": "ig:CCCCCCCC", "red": "instagram", "clase": "reel", "fecha": "2026-12-18", "hora": "20:00", "titulo": "Reel", "url": "https://www.instagram.com/reel/CCCCCCCC/",
                                   "ahora": {"vistas": 1000}, "ventanas": {}, "pareja": "DDDDDDDDDDD", "props": {}},
                   "DDDDDDDDDDD": {"id": "DDDDDDDDDDD", "red": "youtube", "clase": "short", "fecha": "2026-12-18", "hora": "20:00", "titulo": "Reel", "url": "https://www.youtube.com/shorts/DDDDDDDDDDD",
                                   "ahora": {"vistas": 400}, "ventanas": {}, "pareja": "ig:CCCCCCCC", "props": {}}}}))
    (panel / "Estadisticas.json").write_text(json.dumps({"generado": "2026-12-20T09:16+01:00", "nota_semana": "04 Proyectos/x/Semana.md", "nota_mes": "04 Proyectos/x/Mes.md",
        "youtube": {"suscriptores": 187}, "controles": [{"nota": "04 Proyectos/x/Control.md", "ficha": "Vídeo", "control": "7d", "resumen": "90 vistas"}], "diaria": [], "serie": []}))
huella = lambda: {n: hashlib.sha1((panel / n).read_bytes()).hexdigest() for n in NOMBRES}   # noqa: E731
antes = huella()
huella_reales = {n: hashlib.sha1((PANEL_REAL / n).read_bytes()).hexdigest() for n in NOMBRES} if reales else {}

os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_DOCS_BOVEDA=str(tmp / "docs-boveda"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_PANEL_DIR=str(panel),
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


PUBS = json.loads((panel / "Publicaciones.json").read_text())
METR = json.loads((panel / "Metricas.json").read_text())

# ---------- piezas del Estudio, sacadas de los datos (así la prueba vale con los reales y con la muestra)
emp = PUBS.get("emparejadas") or {}
largos = [v for v in PUBS["youtube"]["videos"] if v["tipo"] == "largo" and v["estado"] == "publicado"]
ruta_emp, r_emp = next((k, v) for k, v in emp.items() if v.get("fuente") == "YouTube")
vid_titulo = next(v for v in largos if v["id"] != r_emp["id"])
MC = PUBS["metricool"]["piezas"]
ya_emp = {T.ig_clave(v.get("url_instagram")) for v in emp.values()}
unico = lambda c: sum(1 for x in MC if x["clase"] == c["clase"] and x["fecha"] == c["fecha"]) == 1   # noqa: E731
reel_unico = next(c for c in MC if c["clase"] in ("reel", "clip") and c["estado"] == "publicado" and "instagram" in c["redes"] and unico(c)
                  and T.ig_clave(c["redes"]["instagram"].get("url")) not in ya_emp)
prog = next((c for c in MC if c["clase"] in ("reel", "clip") and c["estado"] == "programado" and unico(c)), None)
P = [
    {"id": "P1", "espacio_id": "E1", "titulo": "Importada de la bóveda", "formato": "largo", "fase": "listo", "fecha": None, "hora": None, "publicado_url": None, "origen": ruta_emp, "borrado": None},
    {"id": "P2", "espacio_id": "E1", "titulo": vid_titulo["titulo"].upper() + "!", "formato": "largo", "fase": "editando", "fecha": "2027-01-01", "hora": "10:00", "publicado_url": None, "origen": None, "borrado": None},
    {"id": "P3", "espacio_id": "E1", "titulo": "Un reel del Estudio", "formato": reel_unico["clase"], "fase": "para_revisar", "fecha": reel_unico["fecha"], "hora": None, "publicado_url": None, "origen": None, "borrado": None},
    {"id": "P4", "espacio_id": "E1", "titulo": "Ya publicada a mano", "formato": "largo", "fase": "publicado", "fecha": "2026-01-01", "hora": "09:00", "publicado_url": "https://youtu.be/ZZZZZZZZZZZ", "origen": None, "borrado": None},
    {"id": "P5", "espacio_id": "E1", "titulo": "Una idea sin nada", "formato": "carrusel", "fase": "idea", "fecha": None, "hora": None, "publicado_url": None, "origen": None, "borrado": None},
] + ([{"id": "P6", "espacio_id": "E1", "titulo": "Uno programado", "formato": prog["clase"], "fase": "listo", "fecha": prog["fecha"], "hora": None,
        "publicado_url": None, "origen": None, "borrado": None}] if prog else [])


class Falso:
    def __init__(self):
        self.t = {"miembros": [{"espacio_id": "E1", "usuario_id": "U1", "rol": "dueno"}],
                  "canales": [{"id": "CY", "espacio_id": "E1", "plataforma": "youtube", "activo": True}, {"id": "CI", "espacio_id": "E1", "plataforma": "instagram", "activo": True}],
                  "piezas": copy.deepcopy(P), "metricas_piezas": [], "metricas_cuenta": []}
        self.peticiones = []

    def _filtra(self, filas, q):
        for k, v in q.items():
            if k in ("select", "on_conflict", "order", "limit", "offset"):
                continue
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
            elif v.startswith("in."):
                vals = [x.strip('"') for x in v[4:-1].split(",")]
                filas = [f for f in filas if str(f.get(k)) in vals]
            elif v == "is.null":
                filas = [f for f in filas if f.get(k) is None]
        return filas

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        self.peticiones.append((metodo, ruta))
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path == "/rest/v1/rpc/metricas_limpiar":
            return 0
        tabla = u.path.rsplit("/", 1)[1]
        if metodo == "GET":
            return json.loads(json.dumps(self._filtra(self.t[tabla], q)))
        if metodo == "PATCH":
            for f in self._filtra(self.t[tabla], q):
                f.update(cuerpo)
            return None
        if metodo == "DELETE":
            quitar = {id(f) for f in self._filtra(self.t[tabla], q)}
            self.t[tabla] = [f for f in self.t[tabla] if id(f) not in quitar]
            return None
        if metodo == "POST" and not q.get("on_conflict"):   # insertar (return=representation): con su id
            fila = {"id": f"N{len(self.t[tabla]) + 1:03d}", "borrado": None, **cuerpo[0]}
            self.t[tabla].append(fila)
            return [json.loads(json.dumps(fila))]
        if metodo == "POST":
            claves = q.get("on_conflict", "").split(",")
            for fila in cuerpo:
                viejo = next((f for f in self.t[tabla] if claves != [""] and all(f.get(k) == fila.get(k) for k in claves)), None)
                if viejo:
                    viejo.update(fila)
                else:
                    self.t[tabla].append(json.loads(json.dumps(fila)))
            return None
        raise AssertionError(metodo + " " + ruta)


from datetime import date, datetime as _dt  # noqa: E402
ultima = max(x["fecha"] for x in METR["piezas"].values())
T.DIAS_PUBLICADAS = (date.today() - date.fromisoformat(ultima)).days + 30   # «los últimos 30 días» de los datos
T.MAX_NUEVAS = 1000
desde_pub = (date.fromisoformat(ultima) - __import__("datetime").timedelta(days=30)).isoformat()
sb_f = Falso()
sb = T.Supa("https://prueba.supabase.co", "x", sb_f)
print(f"Datos: {'copias de los JSON reales de la Panel' if reales else 'muestra'} · {len(METR['piezas'])} publicaciones medidas")

# ---------- 1. Emparejar (sin tocar nada)
e = T.emparejar_publicadas(P, PUBS)
ok(e.get("P1", {}).get("estado") == r_emp["estado"] and r_emp.get("id") in e["P1"]["claves"], "la importada de la bóveda se une a lo que la Panel ya emparejó a su ficha")
ok(e.get("P2", {}).get("claves") == [vid_titulo["id"]], "un largo del Estudio se une a su vídeo por el título (sin mayúsculas ni signos)")
ok(T.ig_clave(reel_unico["redes"]["instagram"]["url"]) in e.get("P3", {}).get("claves", []), "un reel o clip del Estudio se une al único de su clase publicado ese día")
ok("P5" not in e, "una idea sin fecha ni enlace no se une a nada")
claves = [k for r in e.values() for k in r["claves"]]
ok(len(claves) == len(set(claves)), "ninguna publicación se une a dos piezas")

# ---------- 2. Primero, la prueba: dice qué cambiaría y no escribe nada
pr = T.sincronizar_metricas(sb, probar=True)
ok(pr.startswith("PRUEBA") and "«Importada de la bóveda»: fase listo →" in pr and sb_f.t["piezas"] == P and not sb_f.t["metricas_piezas"]
   and not [m for m, _ in sb_f.peticiones if m != "GET"], "con --probar dice qué cambiaría en cada pieza y no escribe nada")
ok(not (Path(os.environ["ESTUDIO_CACHE"]) / "metricas.firma").exists(), "y tampoco se apunta como subido")

# ---------- 2. Primera subida
res = T.sincronizar_metricas(sb)
pz = {p["id"]: p for p in sb_f.t["piezas"]}
ok("publicaciones medidas" in res, f"sube: «{res}»")
ok(pz["P1"]["fase"] == r_emp["estado"] and pz["P1"]["publicado_url"] == (r_emp["url"] if r_emp["estado"] == "publicado" else None) and pz["P1"]["fecha"] == r_emp["fecha"],
   "la importada pasa a publicada, con su enlace y su fecha (estaban vacíos)")
ok(pz["P2"]["fase"] == "publicado" and pz["P2"]["fecha"] == "2027-01-01" and pz["P2"]["hora"] == "10:00" and pz["P2"]["publicado_url"] == vid_titulo["url"],
   "fecha y hora que ya tenía la pieza NO se pisan; el enlace vacío se rellena")
ok(pz["P3"]["fase"] == "publicado" and pz["P3"]["publicado_url"] == reel_unico["redes"]["instagram"]["url"], "el reel o clip pasa a publicado con el enlace de Instagram")
if prog:
    ok(pz["P6"]["fase"] == "programado" and pz["P6"]["publicado_url"] is None and pz["P6"]["hora"] == prog["hora"], "uno programado pasa a «Programado» con su hora (sin enlace: aún no ha salido)")
ok(pz["P4"] == P[3], "una pieza ya publicada a mano no cambia (la fase nunca va hacia atrás)")
nuevas = [p for p in sb_f.t["piezas"] if p["id"].startswith("N")]
mp0 = {f["clave"]: f for f in sb_f.t["metricas_piezas"]}
ok(nuevas and all(p["fase"] == "publicado" and p["publicado_url"] and p["origen"].startswith("publicada:") and p["fecha"] >= desde_pub and p["creado_por"] == "U1" for p in nuevas),
   f"lo publicado sin pieza de los últimos 30 días recibe la suya, ya publicada y con su enlace ({len(nuevas)})")
sueltas_viejas = [f for f in mp0.values() if not f["pieza_id"] and f["fecha"] < desde_pub]
ok(all(f["pieza_id"] for f in mp0.values() if f["fecha"] >= desde_pub and f["clase"] != "foto") and sueltas_viejas,
   "todo lo publicado de esos 30 días queda unido a una pieza; lo más antiguo, solo en Métricas")
pares = [(f, mp0[f["pareja"]]) for f in mp0.values() if f["pieza_id"] and str(f["pieza_id"]).startswith("N") and f.get("pareja") in mp0 and f["red"] == "instagram"]
ok(pares and all(a["pieza_id"] == b["pieza_id"] for a, b in pares), f"el reel y su Short son una sola pieza ({len(pares)} parejas)")
ok(len({p["origen"] for p in nuevas}) == len(nuevas), "ninguna publicación con dos piezas")
ok(pz["P5"] == P[4], "la idea sin nada no cambia")
validas = [k for k, x in METR["piezas"].items() if x.get("red") in ("youtube", "instagram")]
mp = {f["clave"]: f for f in sb_f.t["metricas_piezas"]}
ok(len(mp) == len(validas), f"una fila de métricas por publicación medida ({len(mp)})")
ok(all("ficha" not in f["extra"] and "ficha" not in f for f in mp.values()), "sin las rutas de la bóveda en las métricas")
ok(all(f["canal_id"] == ("CY" if f["red"] == "youtube" else "CI") for f in mp.values()), "cada métrica con la cuenta del Estudio de su red")
k_emp = r_emp.get("id")
if k_emp in mp:
    ok(mp[k_emp]["pieza_id"] == "P1", "la métrica del vídeo emparejado lleva su pieza")
if vid_titulo["id"] in mp:
    ok(mp[vid_titulo["id"]]["pieza_id"] == "P2", "y la del vídeo unido por título, también")
k_reel = T.ig_clave(reel_unico["redes"]["instagram"]["url"])
if k_reel in mp:
    ok(mp[k_reel]["pieza_id"] == "P3", "y la del reel")
    par = mp[k_reel].get("pareja")
    if par in mp:
        ok(mp[par]["pieza_id"] == "P3", "el Short que es pareja del reel va a la misma pieza")
cu = sb_f.t["metricas_cuenta"]
ok(len(cu) == 1 and "nota_semana" not in cu[0]["estadisticas"] and all("nota" not in c for c in cu[0]["estadisticas"].get("controles", [])),
   "resumen de la cuenta, sin las rutas de la bóveda")
ok(cu[0]["youtube_hasta"] == METR.get("youtube_hasta") and cu[0]["cuenta_ig"] == METR.get("cuenta_ig", {}), "con hasta cuándo va YouTube y la cuenta de Instagram por día")
posts = [r for m, r in sb_f.peticiones if m == "POST" and "metricas_piezas" in r]
ok(len(posts) == -(-len(validas) // T.LOTE), f"las métricas suben en lotes de {T.LOTE} ({len(posts)} peticiones)")

# ---------- 3. Sin cambios: no se sube nada
antes_n = len(sb_f.peticiones)
ok(T.sincronizar_metricas(sb) == "sin cambios" and len(sb_f.peticiones) == antes_n, "si los JSON no cambian, ninguna petición")

# ---------- 4. Una publicación desaparece de Metricas.json → fuera; las piezas no se tocan otra vez
M2 = json.loads((panel / "Metricas.json").read_text())
quitada = next(iter(M2["piezas"]))
del M2["piezas"][quitada]
(panel / "Metricas.json").write_text(json.dumps(M2))
os.utime(panel / "Metricas.json", (time.time() + 5, time.time() + 5))
pz_antes = copy.deepcopy(sb_f.t["piezas"])
T.sincronizar_metricas(sb)
ok(quitada not in {f["clave"] for f in sb_f.t["metricas_piezas"]} and len(sb_f.t["metricas_piezas"]) == len(validas) - 1, "lo que ya no está en Metricas.json se borra")
ok(sb_f.t["piezas"] == pz_antes, "la segunda vuelta no vuelve a cambiar las piezas ni crea otras (ya están al día)")

# ---------- 5. Varios espacios sin decir cuál: no sube; con «metricas=», sí
(tmp / "fijado").write_text("espacios=E1,E2\ndueno_id=U1\n")
sb_f.t["miembros"].append({"espacio_id": "E2", "usuario_id": "U1", "rol": "dueno"})
shutil.rmtree(tmp / "cache", ignore_errors=True)
ok(T.sincronizar_metricas(sb, forzar=True) == "sin espacio para las métricas", "con dos espacios y sin «metricas=», no sube nada")
(tmp / "fijado").write_text("espacios=E1,E2\ndueno_id=U1\nmetricas=E1\n")
ok("publicaciones medidas" in T.sincronizar_metricas(sb, forzar=True), "con «metricas=E1» en el archivo fijado, sí")
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\nmetricas=E9\n")
shutil.rmtree(tmp / "cache", ignore_errors=True)
ok(T.sincronizar_metricas(sb, forzar=True) == "sin espacio para las métricas", "«metricas=» de un espacio que no es del Mac: no sube")

# ---------- 6. Solo lee los JSON de la Panel
if reales:
    ok({n_: hashlib.sha1((PANEL_REAL / n_).read_bytes()).hexdigest() for n_ in NOMBRES} == huella_reales, "los JSON reales de la Panel no se han tocado")
fuente = (Path(__file__).resolve().parent.parent / "trabajador/estudio_trabajador.py").read_text()
bloque = fuente[fuente.index("# ================================================================== fase 2d"):fuente.index("# ================================================================== fase 2e")]
codigo = "\n".join(l.split("#")[0] for l in bloque.splitlines())   # sin los comentarios
ok("write_text" not in codigo.replace('marca.write_text(firma)', '') and "open(" not in codigo and "urlopen" not in codigo
   and not any(x in codigo.lower() for x in ("googleapis", "metricool.com", "vidiq")),
   "el código de métricas no escribe en la Panel ni llama a YouTube, Metricool ni vidIQ")
ok("metricas_piezas" in T.TABLAS_RESPALDO and "metricas_cuenta" in T.TABLAS_RESPALDO, "las tablas nuevas entran en la copia de seguridad")

shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

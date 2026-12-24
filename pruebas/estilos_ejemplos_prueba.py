#!/usr/bin/env python3
"""Prueba de los vídeos de ejemplo de los estilos (0.12.0, diseño «Galería») sin red, sin ffmpeg y sin node.

Supabase de juguete (tablas y cubos), un «cortar» de mentira y un diseño de mentira. Comprueba que cada estilo se queda con 1-3
clips de sus piezas editadas más recientes, que las semillas ceden el sitio, que nunca sale el nombre de un archivo como
título, que respeta el tope de tamaño, que la semilla no pisa lo que ya hay y que la vuelta lo lanza aparte.
Uso: python3 pruebas/estilos_ejemplos_prueba.py"""
import json
import os
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-ejemplos-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_SKILLS=str(tmp / "sin-skills"),
                  ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_ENTRADA=str(tmp / "no-existe"), ESTUDIO_SIN_LANZAR="1")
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
    def __init__(self):
        self.cubos = {"previas": {}, "estilos-ejemplos": {}}
        self.t = {"miembros": [{"espacio_id": "E1", "usuario_id": "U1", "rol": "dueno"}], "estilos": [], "canales": [], "piezas": [],
                  "ediciones": [], "estilo_ejemplos": [], "estilos_peticiones": []}
        self._id = 0

    def _filtrar(self, filas, q):
        for k, v in q.items():
            if k in ("select", "order", "limit"):
                continue
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
            elif v.startswith("neq."):
                filas = [f for f in filas if str(f.get(k)) != v[4:]]
            elif v.startswith("in.("):
                filas = [f for f in filas if str(f.get(k)) in v[4:-1].split(",")]
            elif v == "is.null":
                filas = [f for f in filas if f.get(k) is None]
            elif v == "not.is.null":
                filas = [f for f in filas if f.get(k) is not None]
        return filas

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        if u.path.startswith("/storage/v1/object/"):
            resto = urllib.parse.unquote(u.path[len("/storage/v1/object/"):])
            cubo, _, nombre = resto.partition("/")
            if metodo == "POST":
                self.cubos[cubo][nombre] = cuerpo
                return {"Key": nombre}
            if metodo == "GET":
                return self.cubos[cubo][nombre]
            if metodo == "DELETE":
                for x in cuerpo["prefixes"]:
                    self.cubos[cubo].pop(x, None)
                return []
        q = dict(urllib.parse.parse_qsl(u.query))
        tabla = u.path.rsplit("/", 1)[1]
        filas = self._filtrar(self.t.setdefault(tabla, []), q)
        if metodo == "GET":
            return json.loads(json.dumps(filas))
        if metodo == "PATCH":
            for f in filas:
                f.update(cuerpo)
            return None
        if metodo == "DELETE":
            for f in filas:
                self.t[tabla].remove(f)
            return None
        if metodo == "POST":
            for fila in cuerpo:
                self._id += 1
                self.t[tabla].append({"id": f"X{self._id}", **json.loads(json.dumps(fila))})
            return [self.t[tabla][-1]]
        raise AssertionError(metodo)


F = Falso()
sb = T.Supa("https://prueba.supabase.co", "x", F)
F.t["estilos"] = [{"espacio_id": "E1", "clave": "natural", "formato": "vertical", "estado": "activo", "ficha": {}},
                  {"espacio_id": "E1", "clave": "lista", "formato": "vertical", "estado": "activo", "ficha": {}},
                  {"espacio_id": "E1", "clave": "divulgativo", "formato": "largo", "estado": "activo", "ficha": {"linea": "Ya tenía"}},
                  {"espacio_id": "E1", "clave": "viejo", "formato": "vertical", "estado": "archivado", "ficha": {}},
                  {"espacio_id": "E1", "clave": "euge-oller-tutorial", "formato": "largo", "estado": "activo", "ficha": {}},
                  {"espacio_id": "E1", "clave": "cuaderno", "formato": "largo", "estado": "archivado", "ficha": {}}]
F.t["canales"] = [{"id": "C1", "espacio_id": "E1", "estilo_vertical": "natural", "estilo_largo": "divulgativo"}]
cortes = []


def cortar(video, destino, poster, formato):
    cortes.append((Path(video).read_bytes(), formato))
    destino.write_bytes(b"clip-" + Path(video).read_bytes())
    poster.write_bytes(b"jpg")


def pieza(i, titulo, estilo="", formato="reel", fase="publicado", fecha="2026-12-1", previa=True):
    F.t["piezas"].append({"id": f"P{i}", "espacio_id": "E1", "titulo": titulo, "formato": formato, "estilo": estilo, "canal_id": "C1",
                          "fase": fase, "fecha": f"{fecha}{i}", "borrado": None, "actualizado": f"{fecha}{i}"})
    if previa:
        F.t["ediciones"].append({"pieza_id": f"P{i}", "previa": f"E1/P{i}/a.mp4", "previa_tipo": "final", "previa_hora": f"2026-12-{10 + i}"})
        F.cubos["previas"][f"E1/P{i}/a.mp4"] = f"video{i}".encode()


ej = lambda clave: sorted([x for x in F.t["estilo_ejemplos"] if x["estilo_clave"] == clave], key=lambda x: x["orden"])  # noqa: E731

print("Semilla del diseño (fichas y clips iniciales)")
diseno = tmp / "diseno"
(diseno / "media").mkdir(parents=True)
for v in ("natural", "natural-2", "natural-3", "natural-4", "lista", "otro", "cuaderno", "cuaderno-2"):
    (diseno / "media" / f"{v}.mp4").write_bytes(f"mp4-{v}".encode())
    (diseno / "media" / f"{v}.jpg").write_bytes(b"jpg")
DISENO = [{"clave": "natural", "linea": "Habla a cámara.", "cuando": "Un consejo.", "rasgos": ["Plano fijo", "Subtítulos 64 px"],
           "ejemplos": [{"v": "natural", "t": "Copia de IMG_0894", "d": "18 dic · el modelo"}, {"v": "natural-2", "t": "Cierre «Comenta + YO»", "d": "18 dic"},
                        {"v": "natural-3", "t": "La mejor receta de roscón", "d": "20 dic"}, {"v": "natural-4", "t": "Cuarto", "d": ""}]},
          {"clave": "lista", "linea": "Top 5.", "rasgos": ["Título fijo"], "ejemplos": [{"v": "lista", "t": "3 señales v3", "d": "20 dic"}]},
          {"clave": "divulgativo", "linea": "Otra", "ejemplos": [{"v": "../../fuera", "t": "x"}]},
          {"clave": "no-existe", "linea": "x", "ejemplos": [{"v": "otro", "t": "x"}]},
          {"clave": "euge-oller", "linea": "Pantalla grande.", "ejemplos": []},
          {"clave": "cuaderno", "linea": "Otra línea", "rasgos": ["Papel oscuro", "Trazo a mano", "Tercero"], "ejemplos": [{"v": "cuaderno", "t": "Cómo ganar masa muscular v3", "d": "9:25"}, {"v": "cuaderno-2", "t": "Cómo ganar masa muscular v3", "d": "11:44"}]}]
leer = lambda c: json.loads(json.dumps(DISENO))  # noqa: E731
r = T.estilos_semilla(sb, diseno, probar=True, leer=leer)
ok(r.startswith("PRUEBA") and not F.t["estilo_ejemplos"] and not F.cubos["estilos-ejemplos"], f"--probar no sube nada («{r}»)")
r = T.estilos_semilla(sb, diseno, leer=leer)
nat = ej("natural")
ok(len(nat) == 3 and [x["detalle"] for x in nat] == ["18 dic · el modelo", "18 dic", "20 dic"], f"como mucho 3 clips por estilo, en orden («{r}»)")
ok(nat[0]["titulo"] == "" and nat[2]["titulo"] == "La mejor receta de roscón" and ej("lista")[0]["titulo"] == "3 señales", "el título nunca es el nombre de un archivo (ni la versión «v3»)")
ok(all(F.cubos["estilos-ejemplos"].get(x["video"]) and x["video"].startswith("E1/natural/") and x["poster"].endswith(".jpg") for x in nat), "clips y pósteres al cubo privado, en <espacio>/<estilo>/")
fi = {e["clave"]: e["ficha"] for e in F.t["estilos"]}
ok(fi["natural"] == {"linea": "Habla a cámara.", "cuando": "Un consejo.", "rasgos": ["Plano fijo", "Subtítulos 64 px"]} and fi["divulgativo"] == {"linea": "Ya tenía"},
   "las fichas, sin pisar una que ya había")
ok(len(ej("divulgativo")) == 2 and not any("no-existe" in k for k in F.cubos["estilos-ejemplos"]), "un nombre de vídeo raro («../..») o un estilo que no está, nada")
ok(fi["euge-oller-tutorial"] == {"linea": "Pantalla grande."}, "una clave acortada en el diseño («euge-oller») encuentra la suya")
ok([x["detalle"] for x in ej("divulgativo")] == ["9:25", "11:44"] and not ej("cuaderno") and fi["cuaderno"] == {}, "los clips de «cuaderno» van al «Cuaderno de dietista» (divulgativo); el archivado no recibe nada")
antes = dict(F.cubos["estilos-ejemplos"])
T.estilos_semilla(sb, diseno, leer=leer)
ok(F.cubos["estilos-ejemplos"] == antes and len(ej("natural")) == 3, "repetirla no duplica nada")

print("Clips de las piezas editadas")
pieza(1, "Receta de roscón v2", estilo="", fecha="2026-12-0")          # sin estilo: el del canal (natural)
pieza(2, "Tres errores", estilo="lista")
pieza(3, "En auto", estilo="auto")
pieza(4, "Sin previa", estilo="lista", previa=False)
pieza(5, "Todavía en guion", estilo="lista", fase="guion")
r = T.ejemplos_estilos(sb, cortar=cortar)
nat, lis = ej("natural"), ej("lista")
ok(any(x.get("pieza_id") == "P1" for x in nat) and len(nat) == 3 and sum(1 for x in nat if not x.get("pieza_id")) == 2, f"una pieza nueva entra y deja sitio a una semilla («{r}»)")
ok(sorted(str(x.get("pieza_id")) for x in lis) == ["None", "P2"], "mientras quepan (3), la semilla se queda junto a la pieza propia")
ok(not any(x.get("pieza_id") in ("P3", "P4", "P5") for x in F.t["estilo_ejemplos"]), "ni «auto», ni sin vista previa final, ni sin editar")
ok(next(x for x in nat if x.get("pieza_id") == "P1")["titulo"] == "Receta de roscón" and all(f == "vertical" for _, f in cortes), "con el título de la pieza y el ancho de vertical")
n_cortes = len(cortes)
T.ejemplos_estilos(sb, cortar=cortar)
ok(len(cortes) == n_cortes, "si no hay piezas nuevas, no corta nada")
for i in range(6, 10):
    pieza(i, f"Más {i}", estilo="lista")
T.ejemplos_estilos(sb, cortar=cortar)
lis = ej("lista")
ok(len(lis) == 3 and {x["pieza_id"] for x in lis} == {"P7", "P8", "P9"}, "como mucho 3: se quedan las 3 más recientes")
ok(not any(k.endswith(".mp4") and k not in {x["video"] for x in F.t["estilo_ejemplos"]} for k in F.cubos["estilos-ejemplos"]), "lo que sale se borra también del cubo")
pieza(10, "Un largo", estilo="cuaderno", formato="largo")   # una pieza que aún dice «cuaderno» cuenta para «divulgativo»
T.ejemplos_estilos(sb, cortar=cortar)
ok(any(x.get("pieza_id") == "P10" for x in ej("divulgativo")) and cortes[-1][1] == "largo", "los largos, con el ancho de largo (y «cuaderno» cuenta como «divulgativo»)")
F.t["estilo_ejemplos"].append({"id": "Y1", "espacio_id": "E1", "estilo_clave": "viejo", "video": "E1/viejo/x.mp4", "poster": "", "orden": 0, "bytes": 0})
F.cubos["estilos-ejemplos"]["E1/viejo/x.mp4"] = b"x"
T.ejemplos_estilos(sb, cortar=cortar)
ok(not ej("viejo") and "E1/viejo/x.mp4" not in F.cubos["estilos-ejemplos"], "los de un estilo archivado se quitan")
T.EJEMPLOS_TOPE = 1
pieza(11, "Otra más", estilo="lista", fecha="2026-12-3")
r = T.ejemplos_estilos(sb, cortar=cortar)
ok(not any(x.get("pieza_id") == "P11" for x in F.t["estilo_ejemplos"]), "con el tope de tamaño lleno, no sube más")
ok(T.ejemplos_estilos(sb, probar=True, cortar=cortar).startswith("PRUEBA"), "--probar no hace nada")

print("La vuelta lo lanza aparte (y las peticiones también, sin que nadie lo pase a mano)")
lanzados = []
T._lanzar = lambda orden: lanzados.append(orden)
(tmp / "cache" / "ejemplos.mira").unlink(missing_ok=True)
F.t["estilos_peticiones"] = [{"id": "Q1", "espacio_id": "E1", "estado": "pendiente"}]
T.vuelta(sb, lanzar_trabajo=lambda: None, lanzar_chat=lambda: None, lanzar_respaldo=lambda: None)
ok("estilos-ejemplos" in lanzados, "cada hora, «estilos-ejemplos» en su propio proceso")
ok("estilos-peticiones" in lanzados, "las peticiones de estilos se lanzan con la vuelta de siempre (antes se quedaban sin lanzar)")

import shutil  # noqa: E402
shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

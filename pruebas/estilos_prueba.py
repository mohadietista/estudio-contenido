#!/usr/bin/env python3
"""Prueba de los estilos de edición (0.11.0, paso E1) sin red: leer los archivos de estilo y subirlos al Estudio cuando cambian.

Usa COPIAS de los archivos de estilo reales de la bóveda (skills editar-reel y editar-video-youtube), hechas al empezar en
una carpeta temporal: los originales no se tocan y sus textos NO entran en el repositorio (es público). Si no están (otro
ordenador), usa unos de muestra con la misma forma. Supabase de juguete: GET con eq., upsert con on_conflict y PATCH.
Uso: python3 pruebas/estilos_prueba.py"""
import hashlib
import json
import os
import shutil
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True
tmp = Path(tempfile.mkdtemp(prefix="estudio-estilos-prueba-"))
(tmp / "clave").write_text("sb_secret_" + "x" * 30)
os.chmod(tmp / "clave", 0o600)
(tmp / "fijado").write_text("espacios=E1\ndueno_id=U1\n")
REALES = Path(os.environ.get("ESTUDIO_SKILLS_REALES", Path.home() / "Proyectos/PKM/.claude/skills"))
skills = tmp / "skills"
CARPETAS = ("editar-reel/estilos", "editar-video-youtube/estilos")
reales = all((REALES / c).is_dir() for c in CARPETAS)
if reales:
    for c in CARPETAS:
        shutil.copytree(REALES / c, skills / c)
else:   # muestra con la misma forma
    (skills / CARPETAS[0]).mkdir(parents=True)
    (skills / CARPETAS[1]).mkdir(parents=True)
    (skills / CARPETAS[0] / "natural.md").write_text("# Estilo de reel: «Natural» (el de siempre)\n\n**Qué es:** a cámara.\n\n## Montaje\n- Subtítulos.\n\n"
        "## Reglas de gusto aprendidas (de este estilo)\n- (IMG_1, 18-12-2026) Subtítulos más grandes — Moha: «se ven demasiado pequeños»\n")
    (skills / CARPETAS[0] / "caso-real.md").write_text("# Estilo de reel: «Testimonio» (caso real)\n\n**Qué es:** un caso.\n\n## Montaje\n- Selfie.\n\n## Reglas de gusto aprendidas (de este estilo)\n")
    (skills / CARPETAS[1] / "divulgativo.md").write_text("# Estilo de edición: Divulgativo (el oficial)\n\n**Qué es:** enseñar.\n\n**Cuándo elegirlo:** vídeos que explican.\n\n## Montaje\n- Cortes.\n\n"
        "## Reglas de gusto aprendidas (de este estilo)\n- (V03) Un solo texto en la intro — quedó sobrecargada.\n")
    (skills / CARPETAS[1] / "_plantilla.md").write_text("# Estilo de edición: <nombre>\n")
huella_reales = {str(f): hashlib.sha1(f.read_bytes()).hexdigest() for c in CARPETAS for f in (REALES / c).glob("*.md")} if reales else {}

os.environ.update(ESTUDIO_EDITADOS=str(tmp / "drive-editados"), ESTUDIO_CLAVE_ARCHIVO=str(tmp / "clave"), ESTUDIO_URL="https://prueba.supabase.co", ESTUDIO_LOG=str(tmp / "log"),
                  ESTUDIO_CACHE=str(tmp / "cache"), ESTUDIO_FIJADO=str(tmp / "fijado"), ESTUDIO_SKILLS=str(skills),
                  ESTUDIO_PANEL_DIR=str(tmp / "sin-panel"), ESTUDIO_ENTRADA=str(tmp / "no-existe"))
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
        self.t = {"miembros": [{"espacio_id": "E1", "usuario_id": "U1", "rol": "dueno"}], "estilos": []}
        self.escrituras = []

    def __call__(self, metodo, ruta, cuerpo=None, cab=None):
        u = urllib.parse.urlparse(ruta)
        q = dict(urllib.parse.parse_qsl(u.query))
        tabla = u.path.rsplit("/", 1)[1]
        filas = self.t[tabla]
        for k, v in q.items():
            if v.startswith("eq."):
                filas = [f for f in filas if str(f.get(k)) == v[3:]]
        if metodo == "GET":
            return json.loads(json.dumps(filas))
        self.escrituras.append((metodo, tabla))
        if metodo == "PATCH":
            for f in filas:
                f.update(cuerpo)
            return None
        if metodo == "POST":
            for fila in cuerpo:
                viejo = next((f for f in self.t[tabla] if f["espacio_id"] == fila["espacio_id"] and f["clave"] == fila["clave"]), None)
                (viejo.update(fila) if viejo else self.t[tabla].append(json.loads(json.dumps(fila))))
            return None
        raise AssertionError(metodo)


F = Falso()
sb = T.Supa("https://prueba.supabase.co", "x", F)
archivos = T.archivos_estilo()
print(f"Datos: {'copias de los estilos reales' if reales else 'muestra'} · {len(archivos)} archivos de estilo")

print("Leer cada archivo")
ok(archivos and not any(f.name.startswith("_") for _, f, _ in archivos), "los archivos de estilo, sin la plantilla")
est = {e["clave"]: e for e in (T.parsear_estilo(f.read_text(), f.name, fmt) for fmt, f, _ in archivos)}
ok("testimonio" in est and "caso-real" not in est and est["testimonio"]["formato"] == "vertical", "«caso-real.md» se queda con la clave de siempre, «testimonio»")
ok(all(e["nombre"] and len(e["nombre"]) < 60 and "«" not in e["nombre"] for e in est.values()), "cada uno con su nombre, sacado del título")
ok(all(e["descripcion"] for e in est.values()), "cada uno con su descripción («Qué es» o la primera línea)")
ok(all(e["secciones"]["montaje"].strip() for e in est.values()), "cada uno con cómo se edita (el «Montaje» o, si no lo tiene, sus apartados)")
ok(est["divulgativo"]["cuando"] and est["divulgativo"]["formato"] == "largo", "«Cuándo elegirlo» cuando el archivo lo trae (divulgativo, largo)")
nat = est["natural"]
ok(nat["n_reglas"] >= 1 and nat["n_reglas"] == len(nat["secciones"]["reglas"]) and all(r["texto"] for r in nat["secciones"]["reglas"]), f"las reglas aprendidas, una por una (natural: {nat['n_reglas']})")
r1 = nat["secciones"]["reglas"][0]
ok(r1["fecha"] == "2026-12-18" and r1["origen"] and r1["cita"], "cada regla con su fecha, su origen y la frase de Moha si la hay")
ok(not any(r["texto"].startswith("Formato:") for e in est.values() for r in e["secciones"]["reglas"]), "la línea «Formato: …» de la sección no cuenta como regla")
ok(all(e["hash"] and len(e["hash"]) == 64 for e in est.values()), "cada uno con su huella")
if reales:
    ok(any(r["fecha"] is None for r in est["divulgativo"]["secciones"]["reglas"]), "las reglas sin fecha (V03…) se quedan sin fecha, no con una inventada")

print("Subirlos al Estudio")
ok(T.sincronizar_estilos(sb, probar=True).startswith("PRUEBA") and not F.escrituras, "--probar no escribe nada")
r = T.sincronizar_estilos(sb)
ok(len(F.t["estilos"]) == len(archivos) and all(x["espacio_id"] == "E1" and x["estado"] == "activo" for x in F.t["estilos"]), f"todos al espacio de Moha: «{r}»")
ok(all(x["origen_ruta"].startswith(("editar-reel/estilos/", "editar-video-youtube/estilos/")) for x in F.t["estilos"]), "con la ruta de su archivo dentro de las skills")
F.escrituras.clear()
ok(T.sincronizar_estilos(sb) == f"estilos: 0 subidos, 0 archivados ({len(archivos)} archivos)" and not F.escrituras, "si nada cambia, no se sube nada")
f_nat = next(f for _, f, _ in archivos if f.stem == "natural")
f_nat.write_text(f_nat.read_text() + "\n- (IMG_9, 21-12-2026) Regla de prueba — Moha: «esto es una prueba de regla»\n")
F.escrituras.clear()
T.sincronizar_estilos(sb)
nat2 = next(x for x in F.t["estilos"] if x["clave"] == "natural")
ok(len([e for e in F.escrituras if e[0] == "POST"]) == 1 and nat2["n_reglas"] == nat["n_reglas"] + 1, "al cambiar un archivo, solo sube ese (con su regla nueva)")
f_piz = next((f for _, f, _ in archivos if f.stem == "pizarra"), None) or next(f for _, f, _ in archivos if f.stem == "divulgativo")
clave_quitada = T.ALIAS_ESTILO.get(f_piz.stem, f_piz.stem)
f_piz.unlink()
T.sincronizar_estilos(sb)
ok(next(x for x in F.t["estilos"] if x["clave"] == clave_quitada)["estado"] == "archivado", "si un archivo desaparece, su estilo se archiva (no se borra)")

print("Campos seguidos, sin línea en blanco entre ellos")
t_ = "# Estilo de edición: X\n\n**Qué es:** algo.\n**Cuándo elegirlo:** vídeos que explican.\n**Plantillas propias:** `cortinilla`, `loom`.\n\n## Montaje\n- y\n"
p_ = T.parsear_estilo(t_, "x.md", "largo")
ok(p_["cuando"] == "vídeos que explican." and p_["descripcion"] == "algo.", "«Cuándo elegirlo» se para en el siguiente «**Campo:**» (no se traga «Plantillas propias»)")
if reales:
    d_ = est["divulgativo"]
    ok(d_["cuando"] and "Plantillas" not in d_["cuando"] and "cortinilla_bloque" not in d_["cuando"], f"en el archivo real (divulgativo, ahora «{d_['nombre']}»), el «cuándo» sin la lista de plantillas")

print("Con qué estilo se edita (revisión de la 0.11.0)")
F.t["canales"] = [{"id": "C1", "estilo_vertical": "natural", "estilo_largo": "divulgativo"}, {"id": "C2", "estilo_vertical": None, "estilo_largo": None}]
ee = T.estilo_para_editar
ok(ee(sb, {"estilo": "", "formato": "reel", "canal_id": "C1"}) == "natural" and ee(sb, {"estilo": "", "formato": "clip", "canal_id": "C1"}) == "natural",
   "sin estilo guardado: el vertical del canal (reel y clip)")
ok(ee(sb, {"estilo": "", "formato": "largo", "canal_id": "C1"}) == "divulgativo", "y en un largo, el largo del canal")
ok(ee(sb, {"estilo": "", "formato": "reel", "canal_id": "C2"}) == "" and ee(sb, {"estilo": "", "formato": "reel"}) == "", "si el canal no tiene, lo deduce el editor")
ok(ee(sb, {"estilo": "auto", "formato": "reel", "canal_id": "C1"}) == "", "«auto» (que lo decida el editor): lo deduce, aunque el canal tenga uno")
ok(ee(sb, {"estilo": "lista", "formato": "reel", "canal_id": "C1"}) == "lista", "un estilo elegido, tal cual")
ok("auto" in T.ESTILOS, "el chat acepta «auto» al mandar a editar")
ok(ee(sb, {"estilo": "cuaderno", "formato": "largo", "canal_id": "C2"}) == "divulgativo", "«cuaderno» (ya no es un estilo: es la piel del «Cuaderno de dietista») se edita con «divulgativo»")
fuente_ed = (Path(__file__).resolve().parent.parent / "trabajador/estudio_trabajador.py").read_text()
ok("estilo = estilo_seguro(estilo_para_editar(sb, p)) or R_.estilo_de(" in fuente_ed, "la edición usa ese estilo, si es una clave (y solo si sale vacío, lo deduce del bruto)")

print("Solo lee la bóveda")
if reales:
    ok({str(f): hashlib.sha1(f.read_bytes()).hexdigest() for c in CARPETAS for f in (REALES / c).glob("*.md")} == huella_reales, "los archivos de estilo reales no se han tocado")
fuente = (Path(__file__).resolve().parent.parent / "trabajador/estudio_trabajador.py").read_text()
bloque = fuente[fuente.index("# ================================================================== estilos de edición"):fuente.index("def claves_estilos")]
codigo = "\n".join(l.split("#")[0] for l in bloque.splitlines())
ok("write_text" not in codigo and "open(" not in codigo and ".unlink" not in codigo, "el código de estilos no escribe en la bóveda")
ok("estilos" in T.TABLAS_RESPALDO, "los estilos entran en la copia de seguridad")
repo = Path(__file__).resolve().parent.parent
ok(not any("Reglas de gusto aprendidas" in p.read_text(errors="ignore") for p in repo.rglob("*") if p.is_file() and p.suffix in (".md", ".js", ".json", ".py") and ".git" not in p.parts
           and p.name not in ("estilos_prueba.py", "estilos_gestion_prueba.py", "estudio_trabajador.py")), "ningún texto de estilo real en el repositorio (solo la muestra de esta prueba)")

shutil.rmtree(tmp, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

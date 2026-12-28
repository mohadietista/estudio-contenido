#!/usr/bin/env python3
"""Los avisos del Claude que edita caen siempre en `<carpeta de la pieza>/.directo`, dé como dé la ruta de la ficha y esté
en la carpeta que esté (28-12-2026: una petición en `trabajo/.directo` dejó la edición esperando). Sin GPU ni red; unos
segundos. Uso: python3 pruebas/buzon_carpeta_prueba.py"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

BUZON = Path(__file__).resolve().parent.parent / "trabajador/directo_buzon.py"
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


with tempfile.TemporaryDirectory(prefix="estudio-buzon-") as td:
    raiz = Path(td).resolve()
    t = raiz / "Estudio - IMG_0001"
    (t / "trabajo/tramos").mkdir(parents=True)
    (t / "bruto").mkdir()
    (t / "ficha.md").write_text("---\npieza_id: x\n---\n")
    b = t / ".directo/buzon.jsonl"
    casos = [(t, str(t / "ficha.md"), "ruta entera"), (t, "ficha.md", "relativa, desde la carpeta"),
             (t / "trabajo", str(t / "ficha.md"), "ruta entera, desde trabajo/"), (t / "trabajo", "ficha.md", "relativa, desde trabajo/"),
             (t / "trabajo", "../ficha.md", "con ../"), (t / "trabajo", t.name, "solo el nombre de la carpeta (el fallo del 28-12)"),
             (t / "trabajo/tramos", f"{t.name}/ficha.md", "carpeta y ficha, desde más adentro"), (raiz, str(t), "la carpeta en vez de la ficha")]
    for i, (cwd, ficha, que) in enumerate(casos, 1):
        subprocess.run([sys.executable, str(BUZON), "paso", ficha, f"Paso {i}"], cwd=cwd, check=True)
        lineas = b.read_text().splitlines() if b.exists() else []
        ok(len(lineas) == i and json.loads(lineas[-1])["args"] == [f"Paso {i}"], que)
    (t / ".directo/gpu-abc123.log").write_text("hecho")
    (t / ".directo/gpu-abc123.fin").write_text("0")
    r = subprocess.run([sys.executable, str(BUZON), "esperar", t.name, "abc123"], cwd=t / "trabajo", capture_output=True, text=True, timeout=20)
    ok(r.returncode == 0 and "hecho" in r.stdout, "esperar encuentra la respuesta desde trabajo/")
    ok([x for x in raiz.rglob(".directo")] == [t / ".directo"], "no queda ningún otro .directo")
    suelta = raiz / "suelta"
    suelta.mkdir()
    subprocess.run([sys.executable, str(BUZON), "paso", str(suelta / "otra.md"), "Paso"], cwd=raiz, check=True)
    ok((suelta / ".directo/buzon.jsonl").exists(), "sin ficha ni bruto, junto a la ruta, como siempre")
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

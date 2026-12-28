#!/usr/bin/env python3
"""El encargo a Claude y su permiso de escribir dicen la misma carpeta, también si la temporal es un atajo (28-12-2026).
Sin red ni Claude: se mira la orden que se lanzaría. Uso: python3 pruebas/ruta_temporal_prueba.py"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
base = Path(tempfile.mkdtemp(prefix="estudio-ruta-")).resolve()
os.environ.update(ESTUDIO_CACHE=str(base / "cache"), ESTUDIO_LOG=str(base / "log"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_trabajador as T  # noqa: E402

(base / "real").mkdir()
(base / "atajo").symlink_to(base / "real")
visto = {}


class R:
    returncode, stdout, stderr = 0, "hecho", ""


def falso(orden, **k):
    visto["orden"] = orden
    return R


subprocess.run = falso
n = mal = 0
for nombre, td in (("con un atajo", base / "atajo"), ("con la ruta de verdad", base / "real")):
    T.lanzar_chat(f"Escribe en {td}/salida/estilo.md y lee {base / 'real'}/hojas", td, base)
    encargo = visto["orden"][2]
    for c, t in ((encargo == f"Escribe en {base}/real/salida/estilo.md y lee {base}/real/hojas", "el encargo dice la ruta de verdad"),
                 (f"Write(/{base}/real/**)" in visto["orden"], "y el permiso de escribir es para esa misma")):
        n += 1
        mal += not c
        print(("ok    " if c else "FALLA ") + f"{nombre}: {t}")
print(f"\n{n - mal}/{n} comprobaciones bien" + (f", {mal} FALLAN" if mal else ""))
sys.exit(1 if mal else 0)

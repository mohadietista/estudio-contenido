#!/usr/bin/env python3
"""El banco de recursos: de la carpeta de Drive a la biblioteca del editor (todo en una carpeta temporal)."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import banco  # noqa: E402
from PIL import Image  # noqa: E402

t = Path(tempfile.mkdtemp())
d, b = t / "drive", t / "banco"
(d / "Fotos").mkdir(parents=True)
Image.new("RGBA", (300, 200), (255, 0, 0, 90)).save(d / "Fotos" / "Plátano pelado (1).PNG")
Image.new("RGB", (300, 200), "blue").save(d / "suelto en la raíz.jpg")
(d / "Fotos" / "nota.txt").write_text("no")
(d / "Fotos" / "rota.jpg").write_text("no es una foto")
os.symlink("/etc/hosts", d / "Fotos" / "enlace.jpg")
subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=d=2:s=320x240", str(d / "Báscula vestuario.mp4")], check=True)
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    fallos += not c
    print("  ok  " if c else "  FALLA", m)


ok(banco.sincronizar(d, b, log=lambda x: None) == 4, "copia fotos y vídeos, estén en la subcarpeta que estén")
ok({f.name for f in b.rglob("*") if f.is_file()} == {"platano_pelado_1.png", "suelto_en_la_raiz.jpg", "rota.jpg", "bascula_vestuario.mp4", "Fotos_1.jpg", "Sin ordenar_1.jpg"}
   and (b / "Fotos/platano_pelado_1.png").exists() and (b / "Sin ordenar/bascula_vestuario.mp4").exists(), "nombres limpios y las mismas carpetas; ni textos ni enlaces")
ok(Image.open(b / "hojas/Fotos_1.jpg").size == (1560, 1250), "con su hoja de miniaturas (una foto rota no la para)")
ok(banco.sincronizar(d, b, log=lambda x: None) == 0, "a la segunda no copia nada")
(d / "suelto en la raíz.jpg").unlink()
banco.sincronizar(d, b, log=lambda x: None)
ok((b / "Sin ordenar/suelto_en_la_raiz.jpg").exists(), "si se quita de Drive, el banco la conserva")
print(f"\n{n - fallos}/{n} comprobaciones bien")
sys.exit(1 if fallos else 0)

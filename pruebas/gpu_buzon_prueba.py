#!/usr/bin/env python3
"""Lo que necesita la GPU, por el buzón y DE VERDAD (0.18.0), sin Claude: el Claude que edita trabaja en el sandbox, donde
macOS no le da la tarjeta gráfica (ni mlx-whisper, ni Vision, ni VideoToolbox). Lo pide con `directo_buzon.py gpu …` y el
trabajador lo ejecuta fuera, solo con los scripts fijos del editor y archivos de la carpeta de esa pieza. Aquí, con vídeos
de prueba cortos (sin personas: barras de color y un tono) en una carpeta temporal:
  · transcribir_por_palabra, clon preparar, clon montar, cortar_clips (short, con VideoToolbox dentro) y exportar_videotoolbox
    salen bien POR EL BUZÓN (la orden espera y devuelve 0), y dejan sus archivos en la carpeta;
  · y se rechazan: un script que no es de la lista, rutas fuera de la carpeta, un clon.json con un recurso fuera de
    `recursos/`, un clips.json con el export fuera o un filtro que lee archivos, y una carpeta con un enlace hacia fuera.
Necesita el editor de siempre (~/Proyectos/Herramientas/editor), la biblioteca común y el Python de transcribir; si no están,
se salta. Tarda unos 3 minutos. Uso: python3 pruebas/gpu_buzon_prueba.py"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "trabajador"))
import estudio_trabajador as T  # noqa: E402

R = T.editor_de_siempre()
falta = [str(p) for p in [R.FFMPEG, R.PY_TRANSCRIBIR, *[s for _, s in T.scripts_gpu().values() if s]] if not Path(p).exists()]
if falta:
    print("Falta en este ordenador: " + ", ".join(falta) + " · la prueba se salta.")
    sys.exit(0)
n = fallos = 0


def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)


raiz = Path(tempfile.mkdtemp(prefix="estudio-gpu-")).resolve()
t = raiz / "Estudio - prueba gpu"
(t / "bruto").mkdir(parents=True)
(t / "export").mkdir()
ficha = t / "ficha.md"
ficha.write_text("---\npieza_id: 00000000-0000-0000-0000-000000000000\n---\n")
FF = str(R.FFMPEG)
for i in (1, 2):
    subprocess.run([FF, "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=4", "-f", "lavfi", "-i", f"sine=frequency={300 * i}:duration=4",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(t / "bruto" / f"toma{i}.mov")], check=True)
subprocess.run([FF, "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=8", "-f", "lavfi", "-i", "sine=frequency=440:duration=8",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(t / "export/largo.mp4")], check=True)


def por_el_buzon(*orden):
    """Como lo haría el Claude que edita: `directo_buzon.py gpu …` espera mientras el trabajador atiende el buzón."""
    pr = subprocess.Popen([sys.executable, str(T.BUZON), "gpu", str(ficha), *orden], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    b = t / ".directo" / "buzon.jsonl"
    leido = b.stat().st_size if b.exists() else 0
    while pr.poll() is None:
        leido = T.atender_buzon(None, None, t, leido)
        time.sleep(1)
    return pr.returncode, pr.stdout.read()


print("Por el buzón, de verdad")
c, s = por_el_buzon("transcribir_por_palabra", "export/largo.mp4", "palabras.txt")
ok(c == 0 and (t / "palabras.txt").exists(), f"transcribir_por_palabra (mlx-whisper, fuera del sandbox) · {c}")
c, s = por_el_buzon("clon", "preparar", str(t))
ok(c == 0 and (t / "clon/preparar.json").exists() and (t / "clon/sil1.mkv").exists(), f"clon preparar (siluetas con Vision y voz con Whisper) · {c}")
cfg = json.loads((t / "clon/clon.json").read_text())
cfg["turnos"] = [{"habla": "base", "tramo": [0.2, 2.0], "quitar": [], "escucha": [[0.2, None]]},
                 {"habla": "encima", "tramo": [2.0, 3.8], "quitar": [], "escucha": [[2.0, None]]}]
cfg.pop("cta", None)
(t / "clon/clon.json").write_text(json.dumps(cfg))
c, s = por_el_buzon("clon", "montar", ".")
ok(c == 0 and (t / f"export/{t.name}.mp4").exists(), f"clon montar (el reel clon entero) · {c}")
(t / "clips.json").write_text(json.dumps({"fps": 30, "export": "export/largo.mp4", "transcripcion": "palabras.txt", "salida": "clips", "color": "eq=gamma=1.02",
                                          "color_export": "", "vertical": {"centro_x": 0.5, "foco_y_zoom": 0.4, "fuente": "export"},
                                          "clips": [{"id": "C1_prueba", "tramos": [[1.0, 5.0]], "ajustar": False}]}))
c, s = por_el_buzon("cortar_clips", "clips.json", "--formato", "short")
ok(c == 0 and (t / "clips/C1_prueba_short_9x16.mp4").exists(), f"cortar_clips (con VideoToolbox, que dentro no va) · {c}")
c, s = por_el_buzon("exportar_videotoolbox", "export/largo.mp4", "export/final.mp4", "--bitrate", "14", "--filtro", "colorlevels=rimin=0.05,eq=gamma_r=0.97")
cod = subprocess.run([str(R.FFMPEG.parent / "ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0",
                      str(t / "export/final.mp4")], capture_output=True, text=True).stdout.strip() if (t / "export/final.mp4").exists() else ""
ok(c == 0 and cod == "h264", f"exportar_videotoolbox (la exportación final, si la pide) · {c} {cod}")

c, s = por_el_buzon("silueta", "export/largo.mp4", "1", "2", "export/mascara.mp4")
ok(c == 0 and (t / "export/mascara.mp4").exists() and "30 fotogramas" in s, f"silueta (Vision; la máscara de un tramo) · {c}")

print("Lo que se rechaza (y no se ejecuta)")
for orden, que in ((["bash", "-c", "id"], "un script que no es de la lista"),
                   (["transcribir_bruto", "/etc/hosts", "x.json"], "transcribir algo de fuera de la carpeta"),
                   (["clon", "preparar", str(raiz)], "clon con una carpeta que no es la de trabajo"),
                   (["cortar_clips", "../fuera.json"], "cortar_clips con un JSON de fuera"),
                   (["exportar_videotoolbox", "export/largo.mp4", "/tmp/sale.mp4"], "exportar a fuera de la carpeta"),
                   (["exportar_videotoolbox", "export/largo.mp4", "export/x.mp4", "--filtro", "movie=/etc/hosts"], "un filtro de ffmpeg que lee archivos")):
    c, s = por_el_buzon(*orden)
    ok(c == 2 and "No se ha hecho" in s, f"{que}: rechazado")
cfg["cta"] = {"palabra": "comenta", "recurso": "../../../../etc/hosts", "whoosh": "sfx.wav"}
(t / "clon/clon.json").write_text(json.dumps(cfg))
c, s = por_el_buzon("clon", "montar", ".")
ok(c == 2 and "cta.recurso" in s, "un clon.json con un recurso fuera de recursos/: rechazado")
spec = json.loads((t / "clips.json").read_text())
(t / "mal1.json").write_text(json.dumps({**spec, "export": str(Path.home() / ".ssh/id_rsa")}))
(t / "mal2.json").write_text(json.dumps({**spec, "color": "drawtext=textfile=/etc/hosts"}))
(t / "mal3.json").write_text(json.dumps({**spec, "clips": [{"id": "../../x", "tramos": [[1, 2]]}]}))
for f, que in (("mal1.json", "el export fuera de la carpeta"), ("mal2.json", "un color que lee un archivo"), ("mal3.json", "un id de clip con ruta")):
    c, s = por_el_buzon("cortar_clips", f)
    ok(c == 2 and "No se ha hecho" in s, f"cortar_clips con {que}: rechazado")
os.symlink(Path.home() / ".ssh", t / "bruto" / "enlace")
c, s = por_el_buzon("transcribir_bruto", "export/largo.mp4", "tr.json")
ok(c == 2 and "enlaces" in s and not (t / "tr.json").exists(), "con un enlace hacia fuera en la carpeta, no se ejecuta nada")
(t / "bruto" / "enlace").unlink()

shutil.rmtree(raiz, ignore_errors=True)
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)

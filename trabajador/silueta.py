#!/usr/bin/env python3
"""Silueta de la persona en un tramo de vídeo (Vision, con `clon/siluetas` del editor), para poner algo DETRÁS de ella.
Lo ejecuta el trabajador fuera del sandbox (dentro no hay GPU), por el buzón y con los argumentos ya comprobados:

  silueta.py <siluetas> <vídeo> <inicio> <fin> <salida> [--capa <texto.png|.mov con transparencia>]

Con --capa: fondo → capa → la persona, del MISMO fotograma (sin borde doble). La capa va del tamaño del vídeo y, si es un vídeo,
empieza a contar en <inicio>. Sin --capa: la máscara en gris (blanco = persona). La salida no lleva sonido."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path


def sondear(v):
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                                   "stream=width,height,r_frame_rate,nb_read_packets", "-of", "json", str(v)],
                                  capture_output=True, text=True, check=True).stdout)["streams"][0]
    return int(s["width"]), int(s["height"]), s["r_frame_rate"], int(s["nb_read_packets"])


def main(a):
    capa = None
    if "--capa" in a:
        i = a.index("--capa")
        capa, a = a[i + 1], a[:i] + a[i + 2:]
    siluetas, video, ini, fin, salida = a
    dur = float(fin) - float(ini)
    with tempfile.TemporaryDirectory(prefix="silueta-") as td:
        # El tramo aparte, ya derecho (los vídeos del móvil llevan el giro en los datos y Vision no lo mira) y con fotogramas fijos
        fps = sondear(video)[2]
        tramo, masc = Path(td) / "tramo.mp4", Path(td) / "mascara.mkv"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", ini, "-t", f"{dur:.3f}", "-i", video, "-an", "-r", fps, "-c:v", "libx264", "-crf", "8",
                        "-preset", "fast", "-pix_fmt", "yuv420p", str(tramo)], check=True)
        w, h, fps, n = sondear(tramo)
        p = subprocess.Popen([siluetas, str(tramo), str(w), str(h)], stdout=subprocess.PIPE)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{w}x{h}", "-framerate", fps, "-i", "-",
                        "-c:v", "ffv1", str(masc)], stdin=p.stdout, check=True)
        p.stdout.close()
        if p.wait() != 0:
            sys.exit("Vision no ha podido sacar la silueta")
        m = sondear(masc)[3]
        if m != n:
            sys.exit(f"la silueta no cuadra con el vídeo ({m} fotogramas de {n})")
        medida = subprocess.run(["ffmpeg", "-v", "error", "-i", str(masc), "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                                capture_output=True, check=True).stdout
        vacios = sum(1 for x in medida if x < 3)
        if not capa:
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(masc), "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", salida], check=True)
        else:
            entrada = ["-loop", "1", "-framerate", fps, "-i", capa] if capa.lower().endswith(".png") else ["-i", capa]
            g = (f"[2:v]format=gray,erosion,gblur=sigma=1.1[m];[0:v]split[a][b];[b]format=yuva444p[c];[c][m]alphamerge[persona];"
                 f"[1:v]scale={w}:{h},format=yuva444p[capa];[a][capa]overlay=eof_action=pass[t];[t][persona]overlay,format=yuv420p[o]")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tramo), *entrada, "-i", str(masc), "-filter_complex", g, "-map", "[o]",
                            "-frames:v", str(n), "-r", fps, "-c:v", "libx264", "-crf", "12", "-preset", "medium", salida], check=True)
        print(f"listo: {salida} · {n} fotogramas a {fps}, {w}x{h}" + (f" · OJO: sin persona en {vacios}" if vacios else ""))


if __name__ == "__main__":
    main(sys.argv[1:])

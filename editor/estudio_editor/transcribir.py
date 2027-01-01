"""Lo que se dice en el bruto, palabra a palabra con su tiempo. Con el Python que diga la configuración
(«python_transcribir»), que tenga `mlx_whisper` (Mac con Apple Silicon) o `faster_whisper` (Windows, Mac Intel, Linux):
el instalador (fase C) lo deja listo. Se guarda en la carpeta de la pieza para no repetirlo."""
import json
import sys
from pathlib import Path

from .sistema import correr

GUION = r'''
import json, sys
audio, salida, modelo = sys.argv[1], sys.argv[2], sys.argv[3]
palabras = []
try:
    import mlx_whisper
    r = mlx_whisper.transcribe(audio, path_or_hf_repo=modelo or "mlx-community/whisper-large-v3-turbo", word_timestamps=True, language="es")
    for s in r.get("segments", []):
        for w in s.get("words", []):
            palabras.append({"t0": w["start"], "t1": w["end"], "w": w["word"].strip()})
except ImportError:
    from faster_whisper import WhisperModel
    m = WhisperModel(modelo or "small", device="auto", compute_type="auto")
    segs, _ = m.transcribe(audio, word_timestamps=True, language="es")
    for s in segs:
        for w in (s.words or []):
            palabras.append({"t0": w.start, "t1": w.end, "w": w.word.strip()})
json.dump(palabras, open(salida, "w", encoding="utf-8"), ensure_ascii=False)
'''


class SinTranscriptor(RuntimeError):
    pass


def transcribir(video, carpeta, cfg, ffmpeg="ffmpeg"):
    carpeta = Path(carpeta)
    salida = carpeta / "transcripcion.json"
    if salida.exists():
        return json.loads(salida.read_text(encoding="utf-8"))
    py = cfg.get("python_transcribir") or sys.executable
    audio = carpeta / "audio.wav"
    r = correr([ffmpeg, "-v", "error", "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", audio], timeout=1800)
    if r.returncode:
        raise RuntimeError("No he podido sacar el audio del bruto.")
    guion = carpeta / "_transcribir.py"
    guion.write_text(GUION, encoding="utf-8")
    r = correr([py, guion, audio, salida, cfg.get("modelo_whisper") or ""], timeout=4 * 3600)
    guion.unlink(missing_ok=True)
    if r.returncode or not salida.exists():
        raise SinTranscriptor("No he podido transcribir el bruto: falta el transcriptor (mlx-whisper o faster-whisper). Lo pone el instalador.")
    audio.unlink(missing_ok=True)
    return json.loads(salida.read_text(encoding="utf-8"))


def como_texto(palabras, cada=6.0):
    """La transcripción en líneas con su minuto («[12.4] texto…»), para que Claude decida los cortes."""
    lineas, actual, t0 = [], [], None
    for w in palabras:
        if t0 is None:
            t0 = w["t0"]
        actual.append(w["w"])
        if w["t1"] - t0 >= cada or w["w"].endswith((".", "?", "!")):
            lineas.append(f"[{t0:.1f}–{w['t1']:.1f}] {' '.join(actual)}")
            actual, t0 = [], None
    if actual:
        lineas.append(f"[{t0:.1f}–{palabras[-1]['t1']:.1f}] {' '.join(actual)}")
    return "\n".join(lineas)


def por_palabras(palabras, silencios=(), por_linea=12):
    """Cada palabra con su principio y su final, y los silencios en su sitio: con esto el montador corta en la pausa exacta y no a ojo."""
    cosas = [(w["t0"], f"{w['w']} {w['t0']:.2f}-{w['t1']:.2f}") for w in palabras] + [(a, f"[SILENCIO {a:.2f}-{b:.2f}]") for a, b in silencios]
    cosas.sort(key=lambda x: x[0])
    return "\n".join(" · ".join(x[1] for x in cosas[i:i + por_linea]) for i in range(0, len(cosas), por_linea))

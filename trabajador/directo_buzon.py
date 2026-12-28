#!/usr/bin/env python3
"""El «en directo» del Claude que edita lo de ConteniOS (0.18.0, revisión de seguridad del 22-12-2026).

Mismas órdenes y misma forma que directo_estudio.py (y que en_directo.py, la de los PROMPT del editor de siempre), pero NO
habla con Supabase ni lee ninguna clave: deja cada orden, una por línea, en `<carpeta de la ficha>/.directo/buzon.jsonl`. El
trabajador que lanzó a ese Claude las lee mientras edita, las comprueba (un paso es un texto corto; una vista previa, solo un
vídeo de la carpeta de trabajo de esa pieza) y las pasa a ConteniOS. Así el Claude que edita, encerrado en su carpeta, sin
red y sin claves, sigue avisando de cada paso y mandando la vista previa del corte. Nunca falla hacia fuera.

«gpu»: lo que necesita la tarjeta gráfica (mlx-whisper) no funciona dentro del sandbox. Con esta orden, el trabajador ejecuta
FUERA uno de los scripts de la lista (transcribir_bruto, transcribir_por_palabra, repeticiones) con archivos de la carpeta de
trabajo, y esta orden espera a que acabe (hasta 9 min; si tarda más, `esperar` sigue esperando).

  python3 directo_buzon.py paso    "<ficha .md>" "Subtítulos"
  python3 directo_buzon.py previa  "<ficha .md>" <video.mp4> [corte|montaje|final]
  python3 directo_buzon.py gpu     "<ficha .md>" transcribir_bruto <vídeo> <salida.json>
  python3 directo_buzon.py gpu     "<ficha .md>" transcribir_por_palabra <vídeo> <salida.txt>
  python3 directo_buzon.py gpu     "<ficha .md>" repeticiones <audio.wav> [INICIO FIN …] [--json <salida.json>]
  python3 directo_buzon.py esperar "<ficha .md>" <id>
  python3 directo_buzon.py inicio  "<ficha .md>" [vN]          (no hace nada: lo hace el trabajador)
  python3 directo_buzon.py fin     "<ficha .md>" <hecho|…>    (no hace nada: lo hace el trabajador)
"""
import json
import secrets
import sys
import time
from pathlib import Path

ESPERA = 540   # segundos (la terminal de Claude corta a los 10 min)


def carpeta(ficha):
    """La carpeta de trabajo de la pieza, que es donde mira el trabajador. Si la ruta llega relativa (el 28-12-2026, tras un
    `cd trabajo`, la petición cayó en `trabajo/.directo` y la edición esperó media hora a nadie), se sube desde la ruta y desde
    donde se está hasta la carpeta que tiene la ficha o el bruto. Si no hay ninguna, la de la ruta, como siempre."""
    p = Path(ficha).expanduser().absolute()
    aqui = Path.cwd()
    for c in (p, *p.parents, aqui, *aqui.parents):
        if (c / "ficha.md").is_file() or (c / "bruto").is_dir():
            return c
    return p.parent


def esperar(d, ident, hasta=ESPERA):
    fin = d / f"gpu-{ident}.fin"
    t0 = time.time()
    while time.time() - t0 < hasta:
        if fin.exists():
            log = d / f"gpu-{ident}.log"
            print(log.read_text(encoding="utf-8", errors="replace")[-3000:] if log.exists() else "")
            try:
                return int(fin.read_text().strip() or 1)
            except ValueError:
                return 1
        time.sleep(2)
    print(f"Sigue en marcha (id {ident}). Para seguir esperando: python3 {Path(__file__).resolve()} esperar <ficha> {ident}")
    return 75


def main(a):
    if len(a) < 2 or a[0] not in ("paso", "previa", "inicio", "fin", "gpu", "esperar"):
        print(__doc__)
        return 0
    if a[0] in ("inicio", "fin"):
        return 0
    try:
        d = carpeta(a[1]) / ".directo"
        d.mkdir(exist_ok=True)
        if a[0] == "esperar":
            return esperar(d, "".join(c for c in (a[2] if len(a) > 2 else "") if c.isalnum())[:16])
        ident = secrets.token_hex(4)
        args = [" ".join(a[2:])] if a[0] == "paso" else a[2:4] if a[0] == "previa" else a[2:14]
        linea = json.dumps({"orden": a[0], "id": ident, "t": round(time.time(), 1), "args": [str(x)[:500] for x in args]}, ensure_ascii=False)
        with open(d / "buzon.jsonl", "a", encoding="utf-8") as f:
            f.write(linea + "\n")
        if a[0] == "gpu":
            return esperar(d, ident)
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

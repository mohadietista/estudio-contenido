#!/usr/bin/env python3
"""Las mismas órdenes que en_directo.py (las que usa el Claude que edita), pero hacia el Estudio de contenido.

El trabajador le pasa al director y al montador `python3 directo_estudio.py paso "<ficha.md>" "Corte"` en vez de
en_directo.py, con la misma forma: así los PROMPT del editor de siempre sirven sin cambiarlos. La ficha es la de la carpeta
de trabajo (ficha.md, con `pieza_id:` en sus propiedades); el progreso va a la pieza del Estudio, nunca a la rama `editor`
de la app Panel. Como en_directo.py, nunca falla hacia fuera.

  python3 directo_estudio.py paso   "<ficha .md>" "Subtítulos"
  python3 directo_estudio.py previa "<ficha .md>" <video.mp4> [corte|montaje|final]
  python3 directo_estudio.py inicio "<ficha .md>" [vN]
  python3 directo_estudio.py fin    "<ficha .md>" <hecho|dudas|error|espera>
"""
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import estudio_trabajador as T  # noqa: E402


def pieza_de(ficha):
    try:
        m = re.search(r"^pieza_id:\s*([0-9a-fA-F-]{8,})\s*$", Path(ficha).expanduser().read_text()[:2000], re.M)
        return m.group(1) if m else None
    except OSError:
        return None


def main(a, transporte=None):
    if len(a) < 2 or a[0] not in ("paso", "previa", "inicio", "fin"):
        print(__doc__)
        return 0
    pid = pieza_de(a[1])
    if not pid:
        T.log(f"directo_estudio: la ficha {a[1]} no dice de qué pieza es")
        return 0
    resto = [" ".join(a[2:])] if a[0] == "paso" else a[2:]
    T.main([a[0], pid, *resto], transporte)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

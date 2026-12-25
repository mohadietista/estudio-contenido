#!/usr/bin/env python3
"""ConteniOS 0.19.0 · Monta un carrusel (1080×1350) con una plantilla FIJA: «frase» (pantalla dividida: dos fotogramas y
frase) o «guardar» (texto en negro: fondo negro y texto blanco, una idea por diapositiva). Lo ejecuta el trabajador, fuera de Claude, con una especificación que él mismo
escribe y que aquí se comprueba entera. El texto es un dato: va a la plantilla como JSON en el #hash y la plantilla lo pone con
textContent (nunca HTML, nunca por una shell).

Uso:  python3 montar_carrusel.py ESPEC.json SALIDA
ESPEC.json:
  {"tipo": "frase|guardar", "cuenta": "@tucuenta",
   "diapos": [...],                       # frase: {"arriba", "abajo", "xa", "ya", "xb", "yb"}; guardar: {"titulo", "texto"}
   "fotos": ["/ruta/01a.jpg", ...],       # frase: dos por diapositiva (arriba y abajo); guardar: ninguna
   "perfil": {"nombre": "Moha", "foto": "/ruta/cara.jpg"},   # guardar: la cabecera (opcional; sin foto, la inicial)
   "fuentes": "/ruta/a/las/letras"}       # carpeta con las letras de LETRAS (opcional)
Deja SALIDA/01.jpg, 02.jpg… (1080×1350, ligeros, para verlos en la app) y SALIDA/alta/01.jpg… (2160×2700, para publicar: van a
Drive), y escribe las rutas de los ligeros, una por línea.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

AQUI = Path(__file__).resolve().parent
CHROME = os.environ.get("ESTUDIO_CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
FFMPEG = os.environ.get("ESTUDIO_FFMPEG") or shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
LETRAS = ("NunitoSans-Black.ttf", "NunitoSans-ExtraBold.ttf", "inter-latin.woff2")
MAX = {"arriba": 220, "abajo": 220, "titulo": 160, "texto": 600, "etiqueta": 48}


class Mal(ValueError):
    pass


def comprobar(espec):
    """La especificación, entera: tipos, tamaños y que cada foto sea un JPEG que existe. Devuelve la limpia."""
    if not isinstance(espec, dict):
        raise Mal("la especificación no es un objeto")
    tipo = espec.get("tipo")
    if tipo not in ("frase", "guardar"):
        raise Mal("tipo: frase o guardar")
    diapos = espec.get("diapos")
    if not isinstance(diapos, list) or not 2 <= len(diapos) <= 10:
        raise Mal("de 2 a 10 diapositivas")
    limpias = []
    for n, d in enumerate(diapos, 1):
        if not isinstance(d, dict):
            raise Mal(f"la diapositiva {n} no es un objeto")
        c = {}
        for k, m in MAX.items():
            v = d.get(k, "")
            if not isinstance(v, str):
                raise Mal(f"diapositiva {n}: «{k}» tiene que ser texto")
            if len(v) > m:
                raise Mal(f"diapositiva {n}: «{k}» es demasiado largo")
            c[k] = v
        if tipo == "frase" and not (c["arriba"].strip() or c["abajo"].strip()):
            raise Mal(f"diapositiva {n}: sin frase")
        if tipo == "guardar" and not (c["titulo"].strip() or c["texto"].strip()):
            raise Mal(f"diapositiva {n}: sin texto")
        for k in ("xa", "xb"):
            if k in d and not (isinstance(d[k], str) and d[k].endswith("%") and d[k][:-1].isdigit() and int(d[k][:-1]) <= 100):
                raise Mal(f"diapositiva {n}: «{k}» no vale")
        for k in ("ya", "yb"):   # dónde está la cara, en vertical (0-1 del fotograma): la frase va debajo, sin taparla
            if k in d and not (isinstance(d[k], (int, float)) and 0 <= d[k] <= 1):
                raise Mal(f"diapositiva {n}: «{k}» no vale")
            c[k] = d.get(k, 0.4)
        for k in ("za", "zb"):
            if k in d and not (isinstance(d[k], (int, float)) and 1 <= d[k] <= 2.5):
                raise Mal(f"diapositiva {n}: «{k}» no vale")
            c[k] = d.get(k, 1.4)
        c["xa"], c["xb"] = d.get("xa", "50%"), d.get("xb", "50%")
        limpias.append(c)
    fotos = espec.get("fotos") or []
    if not isinstance(fotos, list) or not all(isinstance(f, str) for f in fotos):
        raise Mal("fotos: una lista de rutas")
    if tipo == "frase" and len(fotos) != 2 * len(limpias):
        raise Mal("frase: dos fotos por diapositiva")
    if tipo == "guardar" and fotos:
        raise Mal("texto en negro: sin fotos")
    for f in fotos:
        p = Path(f)
        if not p.is_absolute() or p.suffix.lower() not in (".jpg", ".jpeg") or not p.is_file():
            raise Mal(f"la foto {p.name} no existe o no es un JPEG")
    cuenta = espec.get("cuenta", "")
    if not isinstance(cuenta, str) or len(cuenta) > 40:
        raise Mal("cuenta: texto corto")
    perfil = espec.get("perfil") or {}
    if not isinstance(perfil, dict) or not isinstance(perfil.get("nombre", ""), str) or len(perfil.get("nombre", "")) > 40:
        raise Mal("perfil: un nombre corto")
    cara = perfil.get("foto") or ""
    if cara and not (isinstance(cara, str) and Path(cara).is_absolute() and Path(cara).suffix.lower() in (".jpg", ".jpeg") and Path(cara).is_file()):
        raise Mal("la foto del perfil no existe o no es un JPEG")
    return {"tipo": tipo, "diapos": limpias, "fotos": fotos, "cuenta": cuenta, "fuentes": espec.get("fuentes") or "",
            "nombre": perfil.get("nombre", ""), "cara": cara}


def datos_de(e, n, d, fotos):
    """El JSON de la diapositiva n (desde 1) que lee la plantilla."""
    total = len(e["diapos"])
    if e["tipo"] == "frase":
        return {"a": f"{n:02d}a.jpg", "b": f"{n:02d}b.jpg", "ta": d["arriba"], "tb": d["abajo"],
                "xa": d["xa"], "xb": d["xb"], "ya": d["ya"], "yb": d["yb"], "za": d["za"], "zb": d["zb"]}
    return {"n": n, "total": total, "titulo": d["titulo"], "texto": d["texto"], "cuenta": e["cuenta"], "nombre": e["nombre"],
            "cara": "cara.jpg" if e["cara"] else ""}


def _una_captura(url, png, n):
    """Una captura de Chrome al doble (2160×2700), recortada (la ventana, más alta: abajo es donde a veces queda sin pintar)."""
    alta = png.with_name(png.stem + "-alta.png")
    alta.unlink(missing_ok=True)
    r = subprocess.run([CHROME, "--headless", "--hide-scrollbars", "--allow-file-access-from-files", "--disable-gpu",
                        "--force-device-scale-factor=2", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=6000",
                        "--window-size=1080,1650", f"--screenshot={alta}", url], capture_output=True, text=True, timeout=120)
    if r.returncode != 0 or not alta.exists():
        raise RuntimeError(f"Chrome no ha sacado la diapositiva {n}: {(r.stderr or '')[-200:]}")
    r = subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(alta), "-vf", "crop=2160:2700:0:0", str(png)], capture_output=True, text=True, timeout=120)
    if r.returncode != 0 or not png.exists():
        raise RuntimeError(f"no se ha podido recortar la diapositiva {n}")
    return hashlib.sha256(png.read_bytes()).hexdigest()


def capturar(url, png, n, intentos=6):
    """Chrome deja alguna vez un trozo sin pintar (una franja negra encima de la frase: 1 de 25 el 22-12-2026). Solo vale la
    captura cuando dos seguidas salen idénticas."""
    antes = _una_captura(url, png, n)
    for _ in range(intentos - 1):
        ahora = _una_captura(url, png, n)
        if ahora == antes:
            return
        antes = ahora
    raise RuntimeError(f"la diapositiva {n} no sale igual dos veces seguidas")


def montar(espec, salida):
    e = comprobar(espec)
    salida = Path(salida)
    salida.mkdir(parents=True, exist_ok=True)
    (salida / "alta").mkdir(exist_ok=True)
    for viejo in [*salida.glob("[0-9][0-9].jpg"), *salida.glob("alta/[0-9][0-9].jpg")]:   # las de un montaje anterior de esta carpeta
        viejo.unlink()
    hechas = []
    with tempfile.TemporaryDirectory(prefix="carrusel-") as td:
        td = Path(td)
        plantilla = td / f"{e['tipo']}.html"
        shutil.copyfile(AQUI / f"{e['tipo']}.html", plantilla)
        (td / "fuentes").mkdir()
        for nombre in LETRAS:   # sin letras, la plantilla cae a una del sistema (se ve, pero no es la de la marca)
            src = Path(e["fuentes"]) / nombre if e["fuentes"] else None
            if src and src.is_file():
                shutil.copyfile(src, td / "fuentes" / nombre)
        if e["tipo"] == "frase":
            for n in range(1, len(e["diapos"]) + 1):
                shutil.copyfile(e["fotos"][2 * n - 2], td / f"{n:02d}a.jpg")
                shutil.copyfile(e["fotos"][2 * n - 1], td / f"{n:02d}b.jpg")
        if e["tipo"] == "guardar" and e["cara"]:
            shutil.copyfile(e["cara"], td / "cara.jpg")
        for n, d in enumerate(e["diapos"], 1):
            png = td / f"{n:02d}.png"
            url = plantilla.as_uri() + "#" + quote(json.dumps(datos_de(e, n, d, e["fotos"]), ensure_ascii=False))
            capturar(url, png, n)
            jpg = salida / f"{n:02d}.jpg"
            alta = salida / "alta" / jpg.name   # 4:2:0 y con cabecera JFIF: en 4:4:4 Instagram no reconocía las fotos (25-12-2026)
            r = subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(png), "-vf", "setsar=1", "-pix_fmt", "yuvj420p", "-q:v", "1", "-qmin", "1", str(alta),
                                "-vf", "scale=1080:1350:flags=lanczos,setsar=1", "-pix_fmt", "yuvj420p", "-q:v", "2", str(jpg)], capture_output=True, text=True, timeout=120)
            if r.returncode != 0 or not jpg.exists() or not alta.exists():
                raise RuntimeError(f"no se ha podido pasar a JPEG la diapositiva {n}")
            hechas.append(jpg)
    return hechas


def main(argv):
    if len(argv) != 2:
        sys.exit(__doc__)
    try:
        espec = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
        for jpg in montar(espec, argv[1]):
            print(jpg)
    except (Mal, ValueError) as ex:
        sys.exit(f"Especificación no válida: {ex}")


if __name__ == "__main__":
    main(sys.argv[1:])

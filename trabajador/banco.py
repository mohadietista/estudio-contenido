#!/usr/bin/env python3
"""El banco de recursos de Moha (29-12-2026): «tener fotos guardadas en un banco de imágenes y de vídeos […] reutilizando en vez de
buscarlas cada vez». Él (o Ayman) suelta fotos y vídeos en Drive, en «Banco de recursos», desde el móvil; aquí se copian a
`_Biblioteca común/Banco`, que es lo que lee el editor, con las mismas carpetas (lo suelto, a «Sin ordenar») y una hoja de
miniaturas por carpeta (`hojas/<carpeta>_1.jpg`…) para elegir de un vistazo.
Nunca borra nada de Drive ni del banco. Se elige por el NOMBRE: «platano pelado.jpg», «bascula de vestuario.mp4»."""
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
from pathlib import Path

FOTO, VIDEO = {".jpg", ".jpeg", ".png", ".webp", ".heic"}, {".mp4", ".mov", ".m4v"}


def nombre_limpio(n):
    p = Path(n)
    t = unicodedata.normalize("NFKD", p.stem).encode("ascii", "ignore").decode().lower()
    return (re.sub(r"[^a-z0-9]+", "_", t).strip("_")[:70] or "recurso") + (".jpg" if p.suffix.lower() in (".heic", ".webp") else p.suffix.lower())


def sincronizar(drive, banco, ffmpeg="ffmpeg", log=print):
    """Copia lo nuevo de Drive al banco. Devuelve cuántos."""
    drive, banco, n = Path(drive), Path(banco), 0
    if not drive.is_dir():
        return 0
    for f in sorted(drive.rglob("*")):
        ext = f.suffix.lower()
        if f.name.startswith(".") or f.is_symlink() or not f.is_file() or ext not in FOTO | VIDEO:
            continue
        s = f.stat()
        if s.st_size == 0 or s.st_size > 3e9:
            continue
        rel = f.relative_to(drive).parts
        d = banco / (rel[0] if len(rel) > 1 else "Sin ordenar") / nombre_limpio(f.name)
        if d.exists() and d.stat().st_mtime >= s.st_mtime - 2:
            continue
        d.parent.mkdir(parents=True, exist_ok=True)
        tmp = d.with_name("." + d.name + ".parcial" + d.suffix)
        try:
            if ext in (".heic", ".webp"):
                subprocess.run(["/usr/bin/sips", "-s", "format", "jpeg", str(f), "--out", str(tmp)], check=True, capture_output=True, timeout=60)
            else:
                shutil.copyfile(f, tmp)
            os.replace(tmp, d)
            os.utime(d, (s.st_mtime, s.st_mtime))
            n += 1
            log(f"banco: {d.parent.name}/{d.name}")
        except (OSError, subprocess.SubprocessError) as e:
            tmp.unlink(missing_ok=True)
            log(f"banco: {f.name} no se ha podido copiar ({e!r})")
    if n or not (banco / "hojas").is_dir():
        hojas(banco, ffmpeg)
    return n


def hojas(banco, ffmpeg="ffmpeg", por_hoja=30):
    from PIL import Image, ImageDraw, ImageFont, ImageOps   # noqa: PLC0415
    try:
        letra = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 17)
    except OSError:
        letra = ImageFont.load_default()
    sale = Path(banco) / "hojas"
    sale.mkdir(parents=True, exist_ok=True)
    grupos = {c.name: [f for f in sorted(c.iterdir()) if not f.name.startswith(".") and f.suffix.lower() in FOTO | VIDEO]
              for c in sorted(Path(banco).iterdir()) if c.is_dir() and c.name != "hojas" and not c.name.startswith("_")}
    for nombre, fs, h in [(c, x, h) for c, x in grupos.items() for h in range(0, len(x), por_hoja)]:
        im = Image.new("RGB", (6 * 260, 5 * 250), "white")
        for k, f in enumerate(fs[h:h + por_hoja]):
            try:
                if f.suffix.lower() in VIDEO:
                    with tempfile.TemporaryDirectory() as td:
                        subprocess.run([str(ffmpeg), "-v", "error", "-y", "-ss", "1", "-i", str(f), "-frames:v", "1", "-vf", "scale=480:-2", f"{td}/a.jpg"], capture_output=True, timeout=60)
                        m = Image.open(f"{td}/a.jpg").convert("RGB")
                else:
                    m = Image.open(f)
                    m = ImageOps.exif_transpose(m).convert("RGBA")
                    fondo = Image.new("RGBA", m.size, (225, 230, 235, 255))
                    m = Image.alpha_composite(fondo, m).convert("RGB")
            except Exception:   # noqa: BLE001  una que no se abre no para la hoja
                continue
            m.thumbnail((248, 205))
            x, y = k % 6 * 260 + 6, k // 6 * 250 + 6
            im.paste(m, (x, y))
            t = ("▶ " if f.suffix.lower() in VIDEO else "") + f.stem
            ImageDraw.Draw(im).text((x, y + 210), t if len(t) < 30 else t[:28] + "…", fill=(20, 20, 20), font=letra)
        im.save(sale / f"{nombre}_{h // por_hoja + 1}.jpg", quality=85)

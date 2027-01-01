"""Gráficos con Hyperframes (0.18.0): los mismos que usa el editor de Moha. Claude (el ANIMADOR) escribe el gráfico; este programa lo
comprueba, lo renderiza con fondo transparente y lo pone encima del vídeo.

Lo que escribe Claude es código de una página, así que no se ejecuta sin más: sin enlaces a internet (solo las letras de Google), sin
peticiones, sin marcos ni acceso al navegador, y con una política (CSP) que lo impide aunque algo se escape."""
import base64
import html
import re
import shutil
import zlib
from pathlib import Path

from .gsap_js import DATOS
from .sistema import correr

HYPERFRAMES = "hyperframes@0.10.85"
LETRAS = "https://fonts.googleapis.com/css2"
CSP = ("default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' data: blob: https://fonts.googleapis.com https://fonts.gstatic.com; frame-src 'none'; object-src 'none'; form-action 'none'")
PROHIBIDO = re.compile(r"(https?:|//[a-z0-9-]+\.[a-z]|<\s*(iframe|object|embed|base|meta|link|form|video|audio|frame)\b|\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|eval|Function|Worker|"
                       r"SharedWorker|RTCPeerConnection|localStorage|sessionStorage|indexedDB|setInterval|requestAnimationFrame)\b|\bimport\s*[({'\"]|\b(document\.cookie|window\.open|navigator|location|top|parent|opener)\s*[.\[=(])", re.I)
PAGINA = """<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="{csp}">
<meta name="viewport" content="width={w}, height={h}">
<link href="{letras}" rel="stylesheet"><script src="assets/gsap.min.js"></script>
<style>*{{margin:0;padding:0;box-sizing:border-box}}html,body{{width:{w}px;height:{h}px;overflow:hidden;background:transparent}}#root{{position:relative;width:{w}px;height:{h}px}}</style>
</head><body><div id="root" data-composition-id="main" data-start="0" data-duration="{d}" data-width="{w}" data-height="{h}" data-fps="30">
<div class="clip" data-start="0" data-duration="{d}" data-track-index="0" style="position:absolute;inset:0">
{marcado}
</div></div><script>
window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{guion}
window.__timelines["main"]=tl;tl.seek(0);
</script></body></html>"""


class NoVale(ValueError):
    pass


def npx():
    return shutil.which("npx")


def pagina(texto, d, tam, letras=("Poppins",)):
    """La página entera a partir de lo que escribe Claude: <style>, HTML y un único <script> que anima `tl`."""
    if len(texto) > 60000:
        raise NoVale("El gráfico es demasiado largo.")
    mal = PROHIBIDO.search(html.unescape(texto))
    if mal:
        raise NoVale(f"No se puede usar «{mal.group(0)[:40]}» en un gráfico.")
    guiones = re.findall(r"<script[^>]*>([\s\S]*?)</script>", texto, re.I)
    if len(guiones) != 1 or "tl" not in guiones[0]:
        raise NoVale("Tiene que haber un solo <script>, que anime `tl`.")
    marcado = re.sub(r"<script[\s\S]*?</script>", "", texto, flags=re.I)
    fam = [re.sub(r"[^A-Za-z0-9 ]", "", x).strip().replace(" ", "+") for x in letras][:3]
    url = LETRAS + "?" + "&amp;".join(f"family={f}:wght@400;600;800" for f in fam if f) + "&amp;display=block"
    return PAGINA.format(csp=CSP, w=tam[0], h=tam[1], letras=url, d=f"{d:.3f}", marcado=marcado, guion=guiones[0])


def renderizar(archivo, nombre, d, tam, letras, carpeta, imagenes=()):
    """Devuelve el .mov transparente de ese gráfico."""
    p = Path(carpeta) / f"hf_{nombre}"
    shutil.rmtree(p, ignore_errors=True)
    (p / "assets").mkdir(parents=True)
    (p / "assets" / "gsap.min.js").write_bytes(zlib.decompress(base64.b64decode(DATOS)))
    for x in imagenes:
        shutil.copy2(x, p / "assets" / Path(x).name)
    (p / "index.html").write_text(pagina(Path(archivo).read_text(encoding="utf-8"), d, tam, letras), encoding="utf-8")
    (p / "hyperframes.json").write_text('{"paths": {"blocks": "compositions", "components": "compositions/components", "assets": "assets"}}', encoding="utf-8")
    salida = Path(carpeta) / f"{nombre}.mov"
    salida.unlink(missing_ok=True)
    r = correr([npx(), "-y", HYPERFRAMES, "render", "--format", "mov", "--fps", "30", "--output", salida.resolve()], cwd=str(p), timeout=1200, encoding="utf-8", errors="replace")
    if r.returncode or not salida.exists():
        raise NoVale("Hyperframes no ha podido renderizarlo: " + re.sub(r"\x1b\[[0-9;]*m", "", (r.stderr or "") + (r.stdout or "")).strip()[-400:])
    return salida

#!/usr/bin/env python3
"""Internet para el editor de ConteniOS, por el buzón (29-12-2026). Moha: «dale internet para que busque estudios científicos y fotos».
La terminal del Claude que edita sigue sin red: esto lo ejecuta el trabajador, fuera, y solo hace tres cosas:

  fotos   "<tema, mejor en inglés>" <carpeta de salida> [cuántas, 1-8]   fotos de Wikimedia Commons (y Openverse) sin derechos (CC0 o dominio público)
  estudios "<DOI, PMID o búsqueda en inglés>" <salida.json> [cuántos, 1-10]   título, autores, revista, año y resumen (Europe PMC)
  captura <https://…> <salida.png> [--buscar "frase corta"]             una página pública (un estudio), con la frase subrayada

Nada de sesiones ni cookies: el navegador arranca vacío cada vez. Ni direcciones de este ordenador o de la red de casa. Lo que baja
se comprueba que es una imagen y se vuelve a guardar. Las rutas ya llegan comprobadas (args_web, en estudio_trabajador.py)."""
import io
import ipaddress
import json
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
API = "https://api.openverse.org/v1/images/"
AGENTE = "Mozilla/5.0 (compatible; editor-video/1.0)"
TOPE = 25_000_000


def publica(url):
    """La dirección, si es https y de internet de verdad (no este ordenador ni la red de casa)."""
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.username or u.port not in (None, 443):
        raise ValueError("solo direcciones https normales")
    for *_, sa in socket.getaddrinfo(u.hostname, 443, proto=socket.IPPROTO_TCP):
        if not ipaddress.ip_address(sa[0].split("%")[0]).is_global:
            raise ValueError("esa dirección no es de internet")
    return url


class _SoloPublicas(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        publica(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def pedir(url, tope=TOPE):
    with urllib.request.build_opener(_SoloPublicas).open(urllib.request.Request(publica(url), headers={"User-Agent": AGENTE}), timeout=25) as r:
        datos = r.read(tope + 1)
    if len(datos) > tope:
        raise ValueError("demasiado grande")
    return datos


def con_calma(url):
    """El banco de fotos deja unas pocas búsquedas por minuto: si dice que esperemos (429), se espera y se repite."""
    for vez in range(4):
        try:
            return pedir(url, 3_000_000)
        except urllib.error.HTTPError as e:
            espera = str(e.headers.get("Retry-After") or "")
            espera = int(espera) if espera.isdigit() else 20
            if e.code != 429 or vez == 3 or espera > 150:
                raise
            time.sleep(espera + 1)


def commons(tema):
    """Wikimedia Commons: solo dominio público y CC0 (haslicense:unrestricted), fotos JPG."""
    q = urllib.parse.urlencode({"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": 30, "prop": "imageinfo",
                                "gsrsearch": f"{tema} filetype:bitmap filemime:image/jpeg haslicense:unrestricted fileres:>900", "iiprop": "url|size|extmetadata", "iiurlwidth": 1600,
                                "iiextmetadatafilter": "LicenseShortName"})
    for vez in range(4):
        d = json.loads(con_calma("https://commons.wikimedia.org/w/api.php?" + q))
        if "error" not in d:
            break
        if vez == 3:
            raise OSError("Wikimedia está saturado")
        time.sleep(12)
    ps = ((d.get("query") or {}).get("pages") or {}).values()
    out = []
    for p in sorted(ps, key=lambda x: x.get("index", 99)):
        ii = (p.get("imageinfo") or [{}])[0]
        lic = ((ii.get("extmetadata") or {}).get("LicenseShortName") or {}).get("value", "")
        if ii.get("url") and re.search(r"cc0|public domain|^pd", lic, re.I):
            out.append({"url": ii.get("thumburl") or ii["url"], "width": ii.get("width"), "height": ii.get("height"), "title": p["title"][5:], "license": lic, "foreign_landing_url": ii.get("descriptionurl")})
    return out


def openverse(tema):
    q = urllib.parse.urlencode({"q": tema, "license": "cc0,pdm", "mature": "false", "page_size": 20})
    return json.loads(con_calma(f"{API}?{q}")).get("results") or []


def fotos(tema, carpeta, cuantas=4):
    from PIL import Image, ImageOps   # noqa: PLC0415
    Image.MAX_IMAGE_PIXELS = 80_000_000
    lista, fallo = [], None
    for banco in (commons, openverse):   # Openverse solo deja 10 búsquedas al día sin cuenta: de reserva
        try:
            lista += banco(tema)
        except (OSError, ValueError) as e:
            fallo = e
        if len(lista) >= cuantas:
            break
    carpeta.mkdir(parents=True, exist_ok=True)
    base = re.sub(r"[^a-z0-9]+", "_", tema.lower()).strip("_")[:40] or "foto"
    hechas, creditos = [], carpeta / "creditos.json"
    for x in lista:
        if len(hechas) >= cuantas:
            break
        if min(int(x.get("width") or 0), int(x.get("height") or 0)) < 500:
            continue
        try:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(pedir(x["url"])))).convert("RGB")
            im.thumbnail((2000, 2000))
            f = carpeta / f"{base}_{len(hechas) + 1}.jpg"
            im.save(f, quality=92)
        except Exception:   # noqa: BLE001  una que falla no para las demás
            continue
        hechas.append({"archivo": f.name, "titulo": str(x.get("title") or "")[:120], "licencia": x.get("license"), "origen": x.get("foreign_landing_url")})
        print(f"{f.name} · {im.width}×{im.height} · {hechas[-1]['titulo'][:60]}")
    if not hechas and fallo is not None:   # no es lo mismo «no hay» que «no contesta» (29-12-2026: se confundían)
        print(f"El banco de fotos no contesta ahora ({fallo}). No es que no haya: vuelve a pedirla en unos minutos y, si sigue igual, usa el emoji.")
        return 1
    if not hechas:
        print("No hay fotos libres de ese tema: prueba otra palabra, en inglés y más general.")
        return 1
    antes = json.loads(creditos.read_text(encoding="utf-8")) if creditos.is_file() else []
    nuevos = {h["archivo"] for h in hechas}
    creditos.write_text(json.dumps([c for c in antes if c.get("archivo") not in nuevos] + hechas, ensure_ascii=False, indent=1), encoding="utf-8")
    print("Míralas antes de usarlas: que sean de lo que se dice, sin marcas ni caras reconocibles.")
    return 0


def estudios(consulta, salida, cuantos=5):
    c = consulta.strip()
    q = f"EXT_ID:{c} AND SRC:MED" if re.fullmatch(r"\d{5,9}", c) else f'DOI:"{c}"' if re.fullmatch(r"10\.\d{4,9}/\S+", c) else c
    url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + urllib.parse.urlencode({"query": q, "format": "json", "resultType": "core", "pageSize": cuantos})
    limpio = lambda x: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", str(x or ""))).strip()   # noqa: E731
    out = []
    for x in (json.loads(pedir(url)).get("resultList") or {}).get("result") or []:
        out.append({"titulo": limpio(x.get("title")), "autores": limpio(x.get("authorString")), "revista": limpio(((x.get("journalInfo") or {}).get("journal") or {}).get("title")),
                    "año": x.get("pubYear"), "doi": x.get("doi"), "pmid": x.get("pmid"), "tipo": (x.get("pubTypeList") or {}).get("pubType"),
                    "citas": x.get("citedByCount"), "retractado": "retract" in json.dumps(x.get("pubTypeList") or {}).lower(), "resumen": limpio(x.get("abstractText"))})
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    for x in out:
        print(f"{x['año']} · {x['revista']} · {x['titulo'][:110]} · PMID {x['pmid']} · DOI {x['doi']}")
    if not out:
        print("Sin resultados: prueba con menos palabras.")
    return 0 if out else 1


def captura(url, salida, frase=""):
    publica(url)
    if frase:   # el navegador va a la frase y la resalta (fragmento de texto, estándar de Chrome)
        url = url.split("#")[0] + "#:~:text=" + urllib.parse.quote(frase, safe="").replace("-", "%2D")
    with tempfile.TemporaryDirectory(prefix="captura-") as td:
        tmp = Path(td) / "c.png"
        orden = [CHROME, "--headless=new", f"--user-data-dir={td}/perfil", "--no-first-run", "--disable-extensions", "--disable-sync", "--mute-audio",
                 "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1280,720", "--lang=en-US", "--timeout=15000", "--virtual-time-budget=9000",
                 "--host-resolver-rules=MAP localhost ~NOTFOUND, MAP *.local ~NOTFOUND, MAP 127.* ~NOTFOUND, MAP 10.* ~NOTFOUND, MAP 192.168.* ~NOTFOUND, MAP [::1] ~NOTFOUND",
                 f"--screenshot={tmp}", url]
        pr = subprocess.Popen(orden, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            pr.wait(timeout=45)
        except subprocess.TimeoutExpired:
            pr.kill()
            pr.wait()
        if not tmp.exists():
            print("La página no se ha podido capturar: usa la ficha del estudio (título, autores, revista y año).")
            return 1
        salida.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(tmp), str(salida))
    print(f"{salida.name} · 2560×1440. Mírala: si sale un aviso de cookies, un «no soy un robot» o un error, no vale como prueba.")
    return 0


if __name__ == "__main__":
    a = sys.argv[1:]
    try:
        if a[0] == "fotos":
            sys.exit(fotos(a[1], Path(a[2]), int(a[3]) if len(a) > 3 else 4))
        if a[0] == "estudios":
            sys.exit(estudios(a[1], Path(a[2]), int(a[3]) if len(a) > 3 else 5))
        sys.exit(captura(a[1], Path(a[2]), a[4] if len(a) > 4 else ""))
    except (ValueError, OSError, KeyError) as e:
        print(f"No se ha hecho: {e}")
        sys.exit(1)

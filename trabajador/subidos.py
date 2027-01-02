"""Lo ya subido, a su sitio en Drive (0.25.0): «5 · Subidos/<cuenta>/<Reels y clips | Carruseles | Vídeos largos>/<fecha> · <título>/».

Moha (01-01-2027): «en vez de para revisar que se muevan a subidos, una vez que se marquen como subidos, y tenerlo clasificado por
cuentas». Cuando una pieza está en «Publicado» y en todas sus redes, lo suyo de «4 · Para subir» y de «2 · Editados para revisar» pasa
a la cuenta de su canal. Si deja de estarlo, vuelve a donde estaba. Solo mueve dentro de Drive (los enlaces siguen valiendo) y nunca
pisa nada. Lo único que quita es una copia idéntica, byte a byte, que va a la papelera de Drive.
"""
import filecmp
import re
import time
import unicodedata

TIPOS = {"reel": "Reels y clips", "clip": "Reels y clips", "carrusel": "Carruseles", "largo": "Vídeos largos"}
VIDEOS = (".mp4", ".mov", ".m4v")
MAX_COMPARAR = 300e6   # las copias más grandes no se comparan: pararía la vuelta
REPOSO = 60            # segundos sin tocarse: que haya terminado de llegar


def nfc(x):
    return unicodedata.normalize("NFC", str(x or ""))


def limpio(x, largo=90):
    x = re.sub(r"\s+", " ", re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", nfc(x))).strip()
    return x[:largo].strip(" .") or "Sin nombre"


def clave(x):
    """El título sin tildes, signos ni lo que se añade al nombrar la carpeta."""
    x = re.sub(r"^\s*(trial\s*·|clip al perfil\s*[-·])\s*", "", nfc(x), flags=re.I)
    x = re.sub(r"\((ayman|arranque nuevo|trial)\)", " ", x, flags=re.I)
    x = "".join(c for c in unicodedata.normalize("NFD", x.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", x).strip()


def pendientes(p):
    """Las redes en las que aún no está. Publicada sin ninguna apuntada es de antes de las casillas, o marcada entera: no falta nada."""
    subido = p.get("subido") or []
    return [r for r in p.get("redes") or [] if r not in subido] if subido else []


def esta_subida(p):
    return p.get("fase") == "publicado" and not pendientes(p)


def id_de(url):
    m = re.search(r"/(?:d|folders)/([\w-]{10,})", str(url or "")) or re.search(r"[?&]id=([\w-]{10,})", str(url or ""))
    return m.group(1) if m else ""


def _hijos(d):
    try:
        return sorted((x for x in d.iterdir() if not x.name.startswith(".")), key=lambda x: nfc(x.name))
    except OSError:
        return []


def carpeta_4(base):
    return next((x for x in _hijos(base) if x.is_dir() and nfc(x.name).startswith("4 ·")), None)


def leer_nombre(nombre):
    """«2026-12-28 lun · 12.00 · Clip · Título» → (fecha, hora, título)."""
    partes = [x.strip() for x in nfc(nombre).split("·")]
    f = re.match(r"\d{4}-\d{2}-\d{2}", partes[0])
    if not f:
        return None, None, " · ".join(partes)
    partes, hora = partes[1:], None
    while partes and (re.fullmatch(r"\d{1,2}[.:]\d{2}|HOY", partes[0]) or clave(partes[0]) in ("reel", "clip", "carrusel", "trial", "video", "video largo", "short")):
        m = re.fullmatch(r"(\d{1,2})[.:](\d{2})", partes.pop(0))
        hora = f"{int(m.group(1)):02d}:{m.group(2)}" if m else hora
    return f.group(0), hora, " · ".join(partes)


def _en_reposo(x):
    xs = [x] if x.is_file() else [y for y in x.rglob("*") if y.is_file() and not y.name.startswith(".")]
    return all(time.time() - max(y.stat().st_mtime, y.stat().st_ctime) > REPOSO for y in xs)


class Carpetas:
    def __init__(self, base, editados, id_drive, log):
        self.base, self.dos, self.cuatro, self.cinco = base, editados, carpeta_4(base), base / "5 · Subidos"
        self.id_drive, self.log, self._ids = id_drive, log, None

    def ids(self):
        """{id de Drive: lo que se mueve entero}: el archivo suelto de la 2, o la carpeta de la 2 o de la 4 que lo contiene."""
        if self._ids is None:
            self._ids = {}
            for raiz in (self.dos, self.cuatro):
                for x in _hijos(raiz) if raiz else []:
                    dentro = [x, *(_hijos(x) if x.is_dir() else [])]
                    for y in dentro:
                        i = self.id_drive(y)
                        if i:
                            self._ids.setdefault(i, x)
        return self._ids

    def de_la_4(self, p, otras):
        """La carpeta de «4 · Para subir» de esa pieza: por el título; si se retocó, por el día, la hora y tres palabras iguales."""
        mia, hay = clave(p.get("titulo")), []
        for d in _hijos(self.cuatro) if self.cuatro else []:
            if d.is_dir():
                f, h, t = leer_nombre(d.name)
                hay.append((d, f, h, clave(t)))
        def mismo(a, b):
            return bool(a and b) and (a == b or (min(len(a), len(b)) >= 25 and (a.startswith(b) or b.startswith(a))))
        xs = [x for x in hay if mismo(x[3], mia)]
        if len(xs) > 1:
            xs = [x for x in xs if x[1] == p.get("fecha")]
        if len(xs) == 1:
            return xs[0][0]
        if xs or not p.get("fecha"):
            return None
        xs = [x for x in hay if x[1] == p["fecha"] and x[2] and x[2] == p.get("hora") and len({w for w in x[3].split() if len(w) > 3} & set(mia.split())) >= 3]
        misma_hora = [q for q in otras if q["id"] != p["id"] and q.get("fecha") == p["fecha"] and q.get("hora") == p.get("hora")]
        return xs[0][0] if len(xs) == 1 and not misma_hora else None

    def destino(self, p, cuenta):
        return self.cinco / limpio(cuenta or "Sin cuenta", 60) / TIPOS.get(p.get("formato"), "Reels y clips") / f"{p.get('fecha') or 'Sin fecha'} · {limpio(p.get('titulo'))}"

    def rel(self, x):
        return nfc(x.relative_to(self.base))

    def _real(self, rel):
        """La ruta de verdad de lo apuntado (Drive puede guardar las tildes de otra forma)."""
        d = self.base
        for parte in rel.split("/"):
            d = next((x for x in _hijos(d) if nfc(x.name) == parte), d / parte)
        return d

    def subir(self, p, cuenta, otras, apunte):
        """Mueve lo de la pieza a la 5. Devuelve (apunte nuevo o None, ¿hay que volver a mirarlo?)."""
        ident, cosas = id_de(p.get("editado_url")), []
        for x in (self.de_la_4(p, otras), self.ids().get(ident) if ident else None):
            if x is not None and x not in cosas and x.exists():
                cosas.append(x)
        for x in [x for x in cosas if x.is_file()]:   # la otra despedida (02-01-2027): «… (YT).mp4» va con su vídeo
            y = next((h for h in _hijos(x.parent) if nfc(h.name) == nfc(f"{x.stem} (YT){x.suffix}")), None)
            if y:
                cosas.append(y)
        if not cosas:
            return None, False
        if not all(_en_reposo(x) for x in cosas):
            return None, True
        cosas.sort(key=lambda x: not x.is_dir())   # primero la carpeta; los sueltos, dentro
        d = self._real(apunte["a"]) if apunte else self.destino(p, cuenta)
        pasos = list(apunte["pasos"]) if apunte else []
        if d.exists() and not apunte:
            self.log(f"subidos: ya hay algo en «{self.rel(d)}»: no se mueve «{p.get('titulo')}»")
            return None, False
        for x in cosas:
            n = d if x.is_dir() and not d.exists() else d / x.name
            if n.exists():
                self.log(f"subidos: «{nfc(x.name)}» ya está en «{self.rel(d)}»: se queda donde estaba")
                continue
            n.parent.mkdir(parents=True, exist_ok=True)
            pasos.append([self.rel(x), self.rel(n)])
            x.rename(n)
        self._quitar_copias(d, ident)
        self.log(f"subidos: «{p.get('titulo')}» → {self.rel(d)}")
        return {"a": self.rel(d), "pasos": pasos}, False

    def _quitar_copias(self, d, ident):
        xs = [x for x in _hijos(d) if x.is_file() and x.suffix.lower() in VIDEOS]
        xs.sort(key=lambda x: self.id_drive(x) != ident)   # se queda la que enlaza la ficha
        for i, a in enumerate(xs):
            for b in xs[i + 1:]:
                if a.exists() and b.exists() and a.stat().st_size == b.stat().st_size <= MAX_COMPARAR and a.stat().st_blocks and b.stat().st_blocks and filecmp.cmp(a, b, shallow=False):
                    b.unlink()
                    self.log(f"subidos: copia idéntica a la papelera de Drive: {nfc(b.name)}")

    def devolver(self, p, apunte):
        """Deshace los movimientos, del último al primero. Lo que ya no esté o tenga el sitio ocupado se queda."""
        for de, a in reversed(apunte["pasos"]):
            x, o = self._real(a), self._real(de)
            if x.exists() and not o.exists() and o.parent.is_dir():
                x.rename(o)
        d = self._real(apunte["a"])
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()
        if d.exists():
            self.log(f"subidos: «{p.get('titulo')}» ya no está subida, pero queda algo en «{self.rel(d)}»: míralo a mano")
        else:
            self.log(f"subidos: «{p.get('titulo')}» ya no está subida: vuelve a donde estaba")


def ordenar(piezas, canales, base, editados, apuntes, apuntar, id_drive, log):
    """Una pasada. `apuntes` es {id: {a, pasos}} y `apuntar(id, x)` lo guarda. Devuelve (movidas, ¿queda algo por repetir?)."""
    if not base.is_dir() or not editados.is_dir():
        return 0, True
    c, cuentas, n, repetir = Carpetas(base, editados, id_drive, log), {x["id"]: x.get("nombre") for x in canales}, 0, False
    for p in piezas:
        apunte = apuntes.get(p["id"])
        try:
            if esta_subida(p):
                if p.get("editar") in ("pedido", "corregir", "editando"):
                    continue
                nuevo, otra = c.subir(p, cuentas.get(p.get("canal_id")), piezas, apunte)
                repetir = repetir or otra
                if nuevo:
                    apuntar(p["id"], nuevo)
                    n += 1
                    c._ids = None
            elif apunte:
                c.devolver(p, apunte)
                apuntar(p["id"], None)
                n += 1
                c._ids = None
        except OSError as e:   # Drive ocupado: a la próxima
            log(f"subidos: «{p.get('titulo')}»: {e}")
            repetir = True
    return n, repetir


def video_subido(p, base, apuntes, id_drive):
    """El editado de un vídeo ya guardado en la 5: para sacarle clips después de publicarlo."""
    a, ident = apuntes.get(p.get("id")), id_de(p.get("editado_url"))
    dirs = [base / a["a"]] if a else [d for c in _hijos(base / "5 · Subidos") for t in _hijos(c) if nfc(t.name) == TIPOS.get(p.get("formato")) for d in _hijos(t)]
    for d in dirs:
        vs = [x for x in _hijos(d) if x.is_file() and x.suffix.lower() in VIDEOS]
        suyo = next((x for x in vs if ident and id_drive(x) == ident), None)
        if suyo or (a and len(vs) == 1):
            return suyo or vs[0]
    return None

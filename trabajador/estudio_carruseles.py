"""ConteniOS 0.19.0 · «Sacar carruseles» de un vídeo largo (parte 24). Lo usa el trabajador (`estudio_trabajador.py`), que se
pasa a sí mismo como `T` para reutilizar sus piezas (Supabase, el editado, el Claude limitado, los registros).

1. `procesar(sb, T)`: una petición «pedida» → el método de `estudio_metodo.py` propone carruseles de dos diseños: «pantalla
   dividida» (tipo interno `frase`: dos fotogramas y frase) y «texto en negro» (tipo interno `guardar`). Cada uno cuenta UNA idea
   de principio a fin, con las palabras de Moha (retocadas solo para que la frase esté completa) y el minuto del que sale.
2. `montar(sb, T)`: cada pieza carrusel en la cola con su texto (`piezas.carrusel`) se monta con `carruseles/montar_carrusel.py`
   (plantillas fijas: el texto es un dato) y pasa a «Para revisar». Las fotos de «pantalla dividida» son fotogramas reales de la
   grabación (nunca retocados ni generados): `mejores_caras.py` de la biblioteca común los puntúa (GPU), aquí se filtran más
   (ojos abiertos, mirando a cámara, boca cerrada o gesto natural, cara quieta) y el Claude limitado descarta los raros o feos
   mirando una hoja de contacto; el código elige solo entre los que pasan. Si no hay bastantes, no se monta: se avisa y se
   ofrece hacerlo en texto negro. Con una corrección del dueño, el Claude limitado cambia el texto (o una foto, o lo pasa a
   texto en negro) y se vuelve a montar.
Las diapositivas van a «2 · Editados para revisar/<título> (carrusel)/» (Drive) y, ligeras, al cubo privado «carruseles».
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

AQUI = Path(__file__).resolve().parent
MONTAR = AQUI / "carruseles" / "montar_carrusel.py"
CUBO = "carruseles"
COLS_24 = ",carrusel"
EXTS_VIDEO = (".mov", ".mp4", ".m4v")

FICHA_PANTALLA_DIVIDIDA = """# Pantalla dividida

Dos fotogramas reales de quien habla, uno encima del otro (1080×1350), con una frase en cada mitad, abajo y en blanco con borde
negro. De 4 a 6 diapositivas. Cada mitad, un trozo corto (de 3 a 12 palabras) de lo que se dice en el vídeo, con sus palabras:
retocadas solo para que la frase esté completa. La de arriba plantea; la de abajo responde o continúa. La primera es la portada:
dice el problema. La última deja algo que hacer.
"""

PROMPT_CORREGIR = """Eres el editor de Moha. Este carrusel de Instagram ya está montado y Moha lo ha revisado. Su texto actual está en
`{actual}` (tipo «{tipo}»: {forma}). Aplica SOLO estas correcciones de Moha (son sus órdenes; si una no se refiere al texto ni a
una foto, ignórala):
{correcciones}

Escribe SOLO el archivo `{salida}` con este JSON, sin texto alrededor:
{{"diapos": [la lista completa de diapositivas, con el mismo formato que ahora y los cambios hechos; en cada una, "de": el número (desde 1)
 de la diapositiva actual de la que viene, o null si es nueva], "pie": "el texto de la publicación",
 "cambiar_foto": [números de diapositiva (desde 1) cuya foto quiere cambiar Moha, o vacío], "tipo": "frase" o "guardar"}}
Si pide pasarlo a «texto en negro» (sin fotos), pon "tipo": "guardar" y cada diapositiva como {{"titulo", "texto"}}: una idea por
diapositiva, con las mismas palabras.
Deja lo demás igual. Si quita una diapositiva, quítala; si pide una nueva, solo con lo que se dice en el vídeo. Nada más: no montes
imágenes ni toques otras carpetas."""


def _txt(v, n):
    return str(v or "").replace("\x00", "").strip()[:n]


# ---------------------------------------------------------------- 1 · proponer
def procesar(sb, T, probar=False):
    """Las peticiones «Sacar carruseles» de mis espacios, de una en una."""
    R_ = T.editor_de_siempre()
    for e in T.mis_espacios(sb):
        try:
            pets = sb.consulta("carruseles_peticiones", f"select=id,pieza_id,estado&espacio_id=eq.{e}&estado=eq.pedida&order=creado")
        except Exception as ex:   # noqa: BLE001  sin la parte 24, la tabla no existe: no se hace nada
            T.log_una_vez("sin-carruseles_peticiones", f"peticiones de carruseles: {str(ex)[:120]} (¿falta la parte 24?)")
            return None
        if not probar:
            T.rescatar_colgadas(sb, "carruseles_peticiones")
        for pet in pets:
            try:
                return _procesar_peticion(sb, T, R_, pet, probar)
            except Exception as ex:   # noqa: BLE001  nunca se queda en «trabajando»
                T.log(f"carruseles de {pet['id']}: {ex!r}")
                sb.cambiar("carruseles_peticiones", {"estado": "error", "error": f"No ha salido: {str(ex)[:300]}. Pulsa «Reintentar».", "actualizado": T.ahora()}, id=pet["id"])
                return 0
    return None


def _procesar_peticion(sb, T, R_, pet, probar=False):
    p = next(iter(T._piezas(sb, "select={COLS}" + f"&id=eq.{pet['pieza_id']}")), None)
    video = T.editado_local(sb, p) if p else None
    if not video:
        sb.cambiar("carruseles_peticiones", {"estado": "error", "error": "No encuentro el editado en este ordenador (ni en su carpeta de trabajo ni en «2 · Editados para revisar»).", "actualizado": T.ahora()}, id=pet["id"])
        return 0
    if probar:
        T.log(f"[prueba] sacaría carruseles de {video.name}")
        return "prueba"
    sb.cambiar("carruseles_peticiones", {"estado": "trabajando", "actualizado": T.ahora()}, id=pet["id"])
    carpeta = T.CACHE / "carruseles" / pet["id"]
    carpeta.mkdir(parents=True, exist_ok=True)
    M = T._metodo()
    segs = T.transcripcion_metodo(video, carpeta)   # 0.19.0: por segmentos y por palabra
    refs, _ = M.preparar_carpeta(T, sb, carpeta, p, segs, "carrusel")
    dur = T._duracion(video)
    ficha = carpeta / "FICHA-pantalla-dividida.md"
    ficha.write_text(FICHA_PANTALLA_DIVIDIDA, encoding="utf-8")
    # 0.19.0: el método (problemas → carruseles con la portada como gancho → el juez, aparte)
    props, susp, probs = M.metodo(T, "carrusel", carpeta, p.get("titulo") or "", dur, segs, refs, ficha)
    (carpeta / "informe.json").write_text(json.dumps({"aprobadas": props, "suspendidas": susp, "problemas": probs}, ensure_ascii=False, indent=1), encoding="utf-8")
    if not props and R_.en_limite():
        sb.cambiar("carruseles_peticiones", {"estado": "error", "error": "Límite de uso de Claude: se vuelve a pedir más tarde.", "actualizado": T.ahora()}, id=pet["id"])
        return 0
    sb.cambiar("carruseles_peticiones", {"estado": "lista" if props else "error", "propuestas": props,
                                         "error": "" if props else M.por_que_ninguna(susp)[:500], "actualizado": T.ahora()}, id=pet["id"])
    T.log(f"carruseles de «{p.get('titulo')}»: {len(props)} aprobados por el juez, {len(susp)} suspendidos")
    return len(props)


# ---------------------------------------------------------------- 2 · montar
def video_largo(T, sb, madre):
    """El vídeo del que salen las fotos: el bruto de su carpeta de trabajo (sin gráficos encima) o, si no está, el editado."""
    tr = T.ruta_de_trabajo(madre.get("bruto_ruta")) if madre else None
    if tr:
        for d in (tr, tr / "bruto"):
            vs = sorted((x for x in d.iterdir() if x.is_file() and x.suffix.lower() in EXTS_VIDEO and x.stat().st_size > 0), key=lambda x: -x.stat().st_size) if d.is_dir() else []
            if vs:
                return vs[0]
    return T.editado_local(sb, madre) if madre else None


def caras(T, madre_id, video):
    """Los mejores fotogramas de Moha en toda la grabación (mejores_caras.py, una vez por vídeo): [(número, cx, cy)], los
    serios y los de sonrisa intercalados, mejor primero. Si no se puede (sin GPU, sin la herramienta), vacío."""
    d = T.CACHE / "caras" / str(madre_id)
    if not (d / "elegidos.txt").exists():
        herr = T.BIBLIOTECA / "Herramientas/mejores_caras/mejores_caras.py"
        py = Path.home() / "Proyectos/Herramientas/transcribir/.venv/bin/python"
        if not herr.exists() or not py.exists():
            return []
        d.mkdir(parents=True, exist_ok=True)
        try:
            subprocess.run([str(py), str(herr), str(video), str(d)], capture_output=True, text=True, timeout=3600, check=True)
        except (subprocess.SubprocessError, OSError) as ex:
            T.log(f"mejores caras de {Path(video).name}: {ex!r}")
            return []
    centros = {}
    try:
        for fila in (d / "q.csv").read_text().splitlines():
            c = fila.split(",")
            centros[int(c[0][:5])] = (float(c[8]), 1 - float(c[9]))
    except (OSError, ValueError, IndexError):
        pass
    listas = {}
    for linea in (d / "elegidos.txt").read_text().splitlines():
        if ":" in linea:
            k, v = linea.split(":", 1)
            listas[k.strip()] = [int(x) for x in v.split() if x.isdigit()]
    serio, risa, out = listas.get("serio", []), listas.get("sonrisa", []), []
    for i in range(max(len(serio), len(risa))):
        for lst in (serio, risa):
            if i < len(lst) and (d / "f" / f"{lst[i]:05d}.jpg").exists():
                n = lst[i]
                out.append((n, *centros.get(n, (0.5, 0.4))))
    return out


REVISAR_CARAS = """Mira {hojas}: fotogramas reales de la cara de Moha, cada uno con su número arriba a la izquierda. Van a salir
grandes en un carrusel de Instagram, así que tiene que salir bien en ellos. Moha: «que coja los mejores frames de mi cara, que no
salga raro, ni feo ni con los ojos cerrados o haciendo gestos raros».
Cada casilla es EXACTAMENTE lo que se verá en el carrusel (el mismo encuadre).
Pon a CADA una una nota del 1 al 5: 5 = perfecta; 4 = buena, se publicaría; 3 = pasable; 2 o 1 = no vale. Una nota de 2 o menos
si tiene cualquiera de estas cosas: ojos cerrados, entrecerrados o a medio parpadeo; mirada fuera de cámara; la boca abierta,
enseñando los dientes o a medio hablar, muecas o un gesto raro; cara borrosa, movida o cortada (también la cabeza cortada por
arriba); una mano o un brazo a la vista (delante de la cara, movido o asomando por un borde); algo que la tape.
Escribe SOLO `{salida}` con este JSON, sin texto alrededor (todas las casillas, con su número):
{{"notas": {{"número": nota, …}}, "motivos": {{"número": "por qué no vale (solo las de 2 o menos)", …}}}}.
Nada más: no toques otras carpetas."""
POR_HOJA = 30   # 5 × 6
ZOOM_FOTO = 1.0   # «pantalla dividida»: el plano entero, sin acercar la cara (Moha, 25-12-2026: «No coger tomas de mi cara tan cerca»). También es el encuadre de la hoja que mira Claude


def encuadre(r, z=ZOOM_FOTO):
    """El trozo del fotograma (1920×1080) que se ve en una mitad de la diapositiva (1080×675), con la cara centrada en horizontal y
    hacia el 38 % en vertical: (x, y, ancho, alto). La plantilla hace lo mismo."""
    w, h = 1728 / z, 1080 / z
    x = min(max(0, r["cx"] * 1920 - w / 2), 1920 - w)
    y = min(max(0, r["cy"] * 1080 - .38 * h), 1080 - h)
    return round(x), round(y), round(w), round(h)


def filas_caras(d):
    """q.csv de mejores_caras.py: {n: {cal, ojos, boca, giro, incl, son, cx, cy}} (cy, desde arriba)."""
    out = {}
    try:
        for fila in (d / "q.csv").read_text().splitlines():
            c = fila.split(",")
            out[int(c[0][:5])] = {"cal": float(c[1]), "ojos": float(c[2]), "boca": float(c[3]), "giro": float(c[4]), "incl": float(c[6]),
                                  "son": float(c[7]), "cx": float(c[8]), "cy": 1 - float(c[9])}
    except (OSError, ValueError, IndexError):
        return {}
    return out


def candidatas(R, cuantas=4 * POR_HOJA):
    """Más exigente que mejores_caras.py: ojos bien abiertos (sin pasarse), sin parpadeo, mirando a cámara, boca cerrada (de las más
    cerradas de ese vídeo: Claude descarta después las que están a media palabra), buena calidad y la cara QUIETA (el fotograma de antes y el de después también están bien: así no sale a media palabra
    ni movida). Las mejores, separadas al menos 1 s entre sí (hasta 4 hojas para que las mire Claude)."""
    if not R:
        return []
    q = lambda clave, p: sorted(r[clave] for r in R.values())[int(p * (len(R) - 1))]   # noqa: E731
    o55, o97, o40, c25 = q("ojos", .55), q("ojos", .97), q("ojos", .40), q("cal", .25)
    b30, b60 = q("boca", .30), q("boca", .60)   # la boca, comparada con la del propio vídeo: cerrada = de las más cerradas

    def bien(r, suave=False):
        if r is None or r["son"] <= -1 or abs(r["giro"]) > (.3 if suave else .2) or abs(r["incl"]) > (.2 if suave else .12):
            return False
        if not (o40 if suave else o55) <= r["ojos"] <= o97:
            return False
        return r["boca"] <= (b60 if suave else b30)

    buenas = [(n, r) for n, r in R.items() if r["cal"] >= c25 and bien(r) and bien(R.get(n - 1), True) and bien(R.get(n + 1), True)]
    buenas.sort(key=lambda x: -(x[1]["cal"] - x[1]["boca"] * 1.2 + (.03 if x[1]["son"] >= 1 else 0)))
    out = []
    for n, r in buenas:
        if all(abs(n - m) >= 4 for m, _ in out):
            out.append((n, r))
        if len(out) >= cuantas:
            break
    return out


def hojas_caras(T, d, cands, carpeta, numeros=None):
    """Las hojas de contacto numeradas (5 × 6, cada casilla con el encuadre que tendrá en el carrusel) para que las mire Claude.
    `numeros`: el número que lleva cada candidata (por defecto 1, 2, 3…). Devuelve las rutas."""
    numeros = numeros or list(range(1, len(cands) + 1))
    letra = next((f for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc") if Path(f).exists()), None)
    carpeta.mkdir(parents=True, exist_ok=True)
    hojas = []
    for h in range(0, len(cands), POR_HOJA):
        tmp = carpeta / f"t{h // POR_HOJA}"
        shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir()
        grupo = cands[h:h + POR_HOJA]
        for k in range(POR_HOJA):
            dst = tmp / f"{k:02d}.jpg"
            if k < len(grupo):
                n, r = grupo[k]
                x, y, ancho, alto = encuadre(r)
                vf = f"crop={ancho}:{alto}:{x}:{y},scale=320:200"
                if letra:
                    vf += f",drawbox=x=0:y=0:w=58:h=38:color=black@0.75:t=fill,drawtext=fontfile='{letra}':text='{numeros[h + k]}':x=7:y=5:fontsize=28:fontcolor=white"
                src = d / "f" / f"{n:05d}.jpg"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", vf, "-q:v", "3", str(dst)], capture_output=True, timeout=60)
            if not dst.exists():
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x200", "-frames:v", "1", str(dst)], capture_output=True, timeout=60)
        hoja = carpeta / f"hoja_{h // POR_HOJA + 1}.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp / "%02d.jpg"), "-vf", "tile=5x6:padding=6:color=white", "-frames:v", "1", "-q:v", "3", str(hoja)],
                       capture_output=True, timeout=120)
        shutil.rmtree(tmp, ignore_errors=True)
        if hoja.exists():
            hojas.append(hoja)
    return hojas


def caras_revisadas(T, madre_id, video):
    """Los fotogramas buenos para «pantalla dividida»: [{n, cx, cy, son}], mejor primero; [] si no hay ninguno y None si no se ha
    podido mirar (sin GPU, sin la herramienta o sin la revisión de Claude). Una vez por vídeo (se guarda en la caché)."""
    d = T.CACHE / "caras" / str(madre_id)
    hecho = d / "revisadas.json"
    if hecho.exists():
        try:
            return json.loads(hecho.read_text())["buenas"]
        except (OSError, ValueError, KeyError):
            pass
    if not caras(T, madre_id, video) and not (d / "q.csv").exists():
        return None
    R = filas_caras(d)
    cands = candidatas(R)
    if not cands:
        hecho.write_text(json.dumps({"buenas": [], "malas": [], "candidatas": 0}))
        return []
    rev = d / "revision"
    shutil.rmtree(rev, ignore_errors=True)
    rev.mkdir(parents=True)
    notas, malas = {}, []
    orden_b = list(range(len(cands)))[::-1]   # la segunda pasada, al revés y con otros números: así no se copia de la primera
    for pasada, orden in ((1, list(range(len(cands)))), (2, orden_b)):
        carpeta = rev / str(pasada)
        hojas = hojas_caras(T, d, [cands[k] for k in orden], carpeta, numeros=[100 * pasada + j + 1 for j in range(len(orden))])
        salida = carpeta / "revision.json"
        T.lanzar_chat(REVISAR_CARAS.format(hojas=", ".join(f"`{h}`" for h in hojas), salida=salida), carpeta, T.PKM, 0.3)
        try:
            r = json.loads(salida.read_text())
            motivos = r.get("motivos") if isinstance(r.get("motivos"), dict) else {}
            for num, nota in (r.get("notas") or {}).items():
                j_ = int(num) - 100 * pasada - 1 if str(num).isdigit() else -1
                if 0 <= j_ < len(orden) and isinstance(nota, (int, float)):
                    k = orden[j_]
                    notas.setdefault(k, []).append(max(1, min(5, float(nota))))
                    if nota <= 2:
                        malas.append({"n": cands[k][0], "nota": nota, "motivo": str(motivos.get(str(num), ""))[:200], "pasada": pasada})
        except (OSError, ValueError, TypeError, AttributeError):
            T.log(f"caras de {madre_id}: la revisión {pasada} no ha contestado")
            return None
    # vale si ninguna pasada le ve un defecto (2 o menos) y la media es de 3,5 o más; las mejores, primero
    buenas = [{"n": n, "cx": r["cx"], "cy": r["cy"], "son": r["son"], "nota": round(sum(notas[k]) / 2, 2)}
              for k, (n, r) in enumerate(cands) if len(notas.get(k, [])) == 2 and min(notas[k]) > 2 and sum(notas[k]) / 2 >= 3.5]
    buenas.sort(key=lambda b: -b["nota"])
    hecho.write_text(json.dumps({"buenas": buenas, "malas": malas, "candidatas": len(cands)}, ensure_ascii=False))
    return buenas


def distintas(a, b):
    """Dos fotos de la misma diapositiva no pueden ser casi iguales: separadas al menos 30 s, y otra postura o gesto."""
    return abs(a["n"] - b["n"]) >= 120 and (abs(a["cx"] - b["cx"]) > .025 or abs(a["cy"] - b["cy"]) > .025 or (a["son"] >= 1) != (b["son"] >= 1))


def elegir_caras(T, madre_id, pieza_id, buenas, cuantas, ya=None, cambiar=()):
    """Las fotos de un carrusel de pantalla dividida, solo entre las buenas: sin repetir ninguna en el carrusel, sin las de otro
    carrusel del mismo vídeo (si llegan) y con las dos mitades de cada diapositiva distintas. [n] o None si no llegan."""
    usados_f = T.CACHE / "caras" / str(madre_id) / "usados.json"
    try:
        usados = json.loads(usados_f.read_text())
    except (OSError, ValueError):
        usados = {}
    por_n = {b["n"]: b for b in buenas}
    otros = {n for pid, ns in usados.items() if pid != pieza_id for n in ns}
    ya = [n if n in por_n else None for n in list(ya or [])[:cuantas]] + [None] * cuantas
    quitadas = set()
    for i in cambiar:   # las que pide cambiar Moha no vuelven
        if 0 <= i < cuantas:
            quitadas.add(ya[i])
            ya[i] = None
    cerca = lambda x, ns: any(m is not None and abs(x - m) < 8 for m in ns)   # noqa: E731  (2 s: que no se vean repetidas)

    def buscar(out, libres, i, pasos):
        """Las diapositivas que faltan, de una en una, con vuelta atrás (son pocas fotos: es rápido)."""
        if pasos[0] > 20000:
            return None
        pasos[0] += 1
        if i >= cuantas:
            return out
        a, b = out[i], out[i + 1] if i + 1 < cuantas else -1
        if a is not None and b is not None:
            return buscar(out, libres, i + 2, pasos)
        if a is None and b is None:
            opciones = [(x, y) for x in libres for y in libres if x["n"] < y["n"] and distintas(x, y) and not cerca(x["n"], out) and not cerca(y["n"], out)]
            opciones.sort(key=lambda par: libres.index(par[0]) + libres.index(par[1]))   # las mejores antes
        else:
            fija = por_n[a if a is not None else b]
            opciones = [(x,) for x in libres if distintas(x, fija) and not cerca(x["n"], out)]
        for op in opciones[:40]:
            nuevo = list(out)
            if len(op) == 2:
                nuevo[i], nuevo[i + 1] = (op[0]["n"], op[1]["n"]) if i % 4 == 0 else (op[1]["n"], op[0]["n"])   # que no vaya siempre la antigua arriba
            else:
                nuevo[i if a is None else i + 1] = op[0]["n"]
            r = buscar(nuevo, [x for x in libres if x not in op], i + 2, pasos)
            if r:
                return r
        return None

    # primero las que no usa otro carrusel del mismo vídeo; detrás, por si no llegan, las suyas (en otro orden)
    nuevas = [b for b in buenas if b["n"] not in otros and b["n"] not in quitadas and b["n"] not in ya]
    de_otros = [b for b in buenas if b["n"] in otros and b["n"] not in quitadas and b["n"] not in ya][::-1]
    r = buscar(list(ya[:cuantas]), nuevas + de_otros, 0, [0])
    if r and all(n is not None for n in r) and len(set(r)) == cuantas:
        usados[pieza_id] = r
        usados_f.write_text(json.dumps(usados))
        return r
    return None


def _foto(T, madre_id, n):
    return T.CACHE / "caras" / str(madre_id) / "f" / f"{n:05d}.jpg"


def cuenta_de(sb, canal_id):
    """La cuenta del canal (abajo, pequeña, en cada diapositiva)."""
    c = (sb.uno("canales", "nombre,cuenta", id=canal_id) or {}) if canal_id else {}
    return str(c.get("cuenta") or c.get("nombre") or "").strip()[:40]


def perfil_de(T, cuenta):
    """0.22.0 · la cabecera del carrusel de texto: el nombre y la cara de esa cuenta, de `Marca/perfiles_carrusel.json` de la
    biblioteca común ({"@cuenta": {"nombre", "foto"}}; la foto, un archivo de esa misma carpeta). Sin ella: la cuenta y su inicial."""
    marca = T.BIBLIOTECA / "Marca"
    try:
        x = json.loads((marca / "perfiles_carrusel.json").read_text(encoding="utf-8")).get(cuenta) or {}
    except (OSError, ValueError, AttributeError):
        x = {}
    if not isinstance(x, dict):
        x = {}
    foto = marca / Path(str(x.get("foto") or "")).name if x.get("foto") else None
    return {"nombre": str(x.get("nombre") or "")[:40], "foto": str(foto) if foto and foto.is_file() else ""}


def enlace_carpeta(carpeta, espera=60):
    """El enlace de Drive de una carpeta de «2 · Editados para revisar» (Google Drive para ordenador le pone su id)."""
    import time   # noqa: PLC0415
    for _ in range(max(1, espera // 10)):
        r = subprocess.run(["xattr", "-p", "com.google.drivefs.item-id#S", str(carpeta)], capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            return f"https://drive.google.com/drive/folders/{r.stdout.strip()}"
        time.sleep(10)
    return None


def corregir_texto(sb, T, p, car, carpeta):
    """Las correcciones abiertas del dueño → el Claude limitado reescribe el texto. Devuelve (carrusel nuevo, fotos a cambiar)
    o (None, mensaje) si no ha salido."""
    corrs = sb.consulta("correcciones", f"select=id,texto,autor_id&pieza_id=eq.{p['id']}&hecha=is.false&order=creado")
    dueno = T.dueno_id()
    textos = [c["texto"] for c in corrs if c.get("texto") and (not dueno or c.get("autor_id") == dueno)]
    if not textos:
        return car, []
    actual = carpeta / "carrusel_actual.json"
    actual.write_text(json.dumps({"diapos": car["diapos"], "pie": car.get("pie", "")}, ensure_ascii=False, indent=1), encoding="utf-8")
    salida = carpeta / "carrusel_nuevo.json"
    salida.unlink(missing_ok=True)
    forma = ('{"arriba", "abajo"} por diapositiva (pantalla dividida)' if car["tipo"] == "frase"
             else '{"titulo", "texto"} por diapositiva (texto en negro): la primera es la portada y la última el cierre')
    T.lanzar_chat(PROMPT_CORREGIR.format(actual=actual, tipo=car["tipo"], forma=forma, salida=salida,
                                         correcciones="\n".join(f"- {t[:600]}" for t in textos)), carpeta, T.PKM, 0.5)
    try:
        nuevo = json.loads(salida.read_text())
        diapos = nuevo["diapos"]
        assert isinstance(diapos, list) and 2 <= len(diapos) <= 10
    except (OSError, ValueError, KeyError, AssertionError):
        return None, "No he podido aplicar las correcciones al texto del carrusel."
    tipo = nuevo.get("tipo") if nuevo.get("tipo") in ("frase", "guardar") else car["tipo"]
    if car["tipo"] == "guardar":
        tipo = "guardar"   # de texto en negro no se pasa a fotos con una corrección
    limpias, fuentes = [], []
    for d in diapos:
        if not isinstance(d, dict):
            continue
        if tipo == "frase":
            x = {"arriba": _txt(d.get("arriba"), 200), "abajo": _txt(d.get("abajo"), 200)}
            if x["arriba"] or x["abajo"]:
                limpias.append(x)
                fuentes.append(d)
        else:
            x = {"titulo": _txt(d.get("titulo"), 150), "texto": _txt(d.get("texto"), 580)}
            if x["titulo"] or x["texto"]:
                limpias.append(x)
                fuentes.append(d)
    if not 2 <= len(limpias) <= 10:
        return None, "Con las correcciones, el carrusel se quedaba sin diapositivas: dime qué dejar."
    cambiar = [int(i) - 1 for i in (nuevo.get("cambiar_foto") or []) if str(i).isdigit()]
    # de qué diapositiva de antes viene cada una (para que se quede con sus fotos): lo que dice Claude o, si no, la del mismo texto
    viejas = [json.dumps(d, sort_keys=True, ensure_ascii=False) for d in car["diapos"]]
    de = []
    for d, lim in zip(fuentes, limpias):
        k = d.get("de")
        k = int(k) - 1 if str(k).isdigit() and 0 < int(k) <= len(car["diapos"]) else None
        if k is None:
            igual = json.dumps(lim, sort_keys=True, ensure_ascii=False)
            k = viejas.index(igual) if igual in viejas else None
        de.append(k)
    out = {**car, "tipo": tipo, "diapos": limpias, "pie": _txt(nuevo.get("pie", car.get("pie", "")), 2200)}
    if tipo != car["tipo"]:
        out.pop("fotos", None)
    elif tipo == "frase" and isinstance(car.get("fotos"), list) and len(limpias) == len(de):
        viejas_f = car["fotos"]
        out["fotos"] = [f for k in de for f in ((viejas_f[2 * k], viejas_f[2 * k + 1]) if k is not None and 2 * k + 1 < len(viejas_f) else (None, None))]
        # «cambiar_foto» habla de los números NUEVOS; las nuevas (sin foto) ya se eligen solas
    return out, cambiar


def montar(sb, T, probar=False):
    """Las piezas carrusel de la cola con su texto: se montan (o se vuelven a montar con las correcciones). De una en una."""
    R_ = T.editor_de_siempre()
    for e in T.mis_espacios(sb):
        for p in T.cola(sb, e):
            if p.get("formato") != "carrusel" or not isinstance(p.get("carrusel"), dict) or not (p["carrusel"].get("diapos")):
                continue
            if probar:
                T.log(f"[prueba] montaría el carrusel «{p.get('titulo')}»")
                return "prueba"
            try:
                return montar_uno(sb, T, R_, p)
            except Exception as ex:   # noqa: BLE001  (también si Chrome o ffmpeg se pasan de tiempo)
                T.log(f"carrusel «{p.get('titulo')}»: {ex!r}")
                sb.cambiar("piezas", {"editar": "error", "editor_dudas": f"El montaje del carrusel no ha terminado ({'se pasó de tiempo' if 'Timeout' in type(ex).__name__ else str(ex)[:200]}): vuelve a mandarlo."}, id=p["id"])
                T.editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"Carrusel «{p.get('titulo')}»: no ha terminado"})
                return "error"
    return None


PALABRA = re.compile(r"[Cc]omenta\s+[«\"]?([A-ZÁÉÍÓÚÜÑ0-9]{3,20})[»\"]?\s+y\s+te\s+mando\s+el\s+v[ií]deo")


def con_palabra(car, *ctas, titulo=""):
    """La última diapositiva: «Comenta PALABRA y te mando el vídeo completo por privado» (Moha, 25-12-2026). La palabra sale de la
    llamada a la acción de la pieza o, si no la lleva, de la del vídeo largo; sin palabra (no hay automatización), nada."""
    m = next((m for m in (PALABRA.search(str(x or "")) for x in ctas) if m), None)
    if not m or len(car["diapos"]) >= 10 or any(f"Comenta {m.group(1)}" in " ".join(str(v) for v in d.values()) for d in car["diapos"]):
        return car
    fin = ({"arriba": f"Comenta {m.group(1)}", "abajo": "y te mando el vídeo completo por privado."} if car["tipo"] == "frase"
           else {"titulo": f"Comenta {m.group(1)} y te mando el vídeo completo por privado.", "texto": f"Se llama «{titulo[:200]}»." if titulo else ""})
    return {**car, "diapos": [*car["diapos"], fin]}


def montar_uno(sb, T, R_, p):
    car, pid, titulo = dict(p["carrusel"]), p["id"], p.get("titulo") or "Carrusel"
    corregir = p.get("editar") == "corregir"
    vn = (p.get("version_actual") or 0) + 1
    sb.cambiar("piezas", {"editar": "editando", "fase": "editando", "editor_dudas": ""}, id=pid)
    T.editor(sb, {"que": "editando", "detalle": f"{'Corrigiendo' if corregir else 'Montando'} el carrusel «{titulo}»", "pieza_id": pid,
                  "evento": f"{'Corrige' if corregir else 'Monta'} el carrusel «{titulo}» (v{vn})"})

    def mal(texto, estado="error"):
        sb.cambiar("piezas", {"editar": estado, "editor_dudas": texto[:4000]}, id=pid)
        T.editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"Carrusel «{titulo}»: {texto[:120]}"})
        T.log(f"carrusel «{titulo}»: {texto}")
        return estado

    carpeta = T.CACHE / "carruseles-piezas" / pid
    carpeta.mkdir(parents=True, exist_ok=True)
    cambiar = []
    if corregir:
        nuevo, cambiar = corregir_texto(sb, T, p, car, carpeta)
        if nuevo is None:
            return mal(cambiar, "dudas")
        car = nuevo
    madre = next(iter(T._piezas(sb, "select={COLS}" + f"&id=eq.{p['pieza_madre']}")), None) if p.get("pieza_madre") else None
    video = video_largo(T, sb, madre) if madre else None
    sin_palabra = car
    if not corregir:   # al corregir manda el texto que ya hay: si Moha la quita, no vuelve
        car = con_palabra(car, p.get("guion_cta"), (madre or {}).get("guion_cta"), titulo=(madre or {}).get("titulo") or "")
    if car["tipo"] == "frase" and not video:
        return mal("No encuentro el vídeo largo en este ordenador (ni el bruto en su carpeta de trabajo ni el editado en «2 · Editados para revisar»): sin él no hay fotos para el carrusel.")
    fotos, pos = [], []
    if car["tipo"] == "frase":   # pantalla dividida: solo fotogramas reales que hayan pasado los dos filtros
        T.paso(sb, pid, "Eligiendo los mejores fotogramas de tu cara (la primera vez, unos minutos)")
        buenas = caras_revisadas(T, madre["id"], video)
        cuantas = 2 * len(car["diapos"])
        cambiar_mitades = [m for i in cambiar for m in (2 * i, 2 * i + 1)]
        nums = elegir_caras(T, madre["id"], pid, buenas, cuantas, car.get("fotos"), cambiar_mitades) if buenas else None
        if not nums and buenas and car is not sin_palabra:   # no llegan las fotos para la última: sin ella, antes que sin carrusel
            car, cuantas = sin_palabra, 2 * len(sin_palabra["diapos"])
            nums = elegir_caras(T, madre["id"], pid, buenas, cuantas, car.get("fotos"), cambiar_mitades)
        if not nums:
            hay = len(buenas or [])
            motivo = ("no he podido mirar los fotogramas del vídeo" if buenas is None
                      else f"hacen falta {cuantas} fotogramas buenos y distintos y en el vídeo solo hay {hay} en los que salgas bien")
            return mal(f"No lo monto en pantalla dividida: {motivo}. Si quieres, pulsa «Hacerlo en texto negro».", "dudas")
        por_n = {b["n"]: b for b in buenas}
        fotos = [str(_foto(T, madre["id"], n)) for n in nums]
        pos = [(f"{max(15, min(85, round(por_n[n]['cx'] * 100)))}%", round(min(.9, max(.1, por_n[n]["cy"])), 3)) for n in nums]
        car["fotos"] = nums
    else:
        car.pop("fotos", None)
    cuenta = cuenta_de(sb, p.get("canal_id"))
    diapos = [{k: v for k, v in d.items() if k in (("arriba", "abajo") if car["tipo"] == "frase" else ("titulo", "texto"))} for d in car["diapos"]]
    if car["tipo"] == "frase":
        for i, d in enumerate(diapos):
            (d["xa"], d["ya"]), (d["xb"], d["yb"]) = pos[2 * i], pos[2 * i + 1]
            d["za"] = d["zb"] = ZOOM_FOTO
    espec = {"tipo": car["tipo"], "cuenta": cuenta, "diapos": diapos, "fotos": fotos}
    letras = carpeta / "letras"   # las letras, de donde estén en la biblioteca común (sin internet)
    letras.mkdir(exist_ok=True)
    for src, nombre in ((T.BIBLIOTECA / "Plantillas/clips_cortos/fonts/NunitoSans-Black.ttf", "NunitoSans-Black.ttf"),
                        (T.BIBLIOTECA / "Plantillas/clips_cortos/fonts/NunitoSans-ExtraBold.ttf", "NunitoSans-ExtraBold.ttf"),
                        (Path(__file__).resolve().parent.parent / "app/vendor/fuentes/inter-latin.woff2", "inter-latin.woff2")):
        if src.is_file():
            shutil.copyfile(src, letras / nombre)
    espec["fuentes"] = str(letras)
    if car["tipo"] == "guardar":
        espec["perfil"] = perfil_de(T, cuenta)
    (carpeta / "espec.json").write_text(json.dumps(espec, ensure_ascii=False, indent=1), encoding="utf-8")
    T.paso(sb, pid, "Montando las diapositivas")
    salida = carpeta / f"v{vn}"
    shutil.rmtree(salida, ignore_errors=True)
    r = subprocess.run([str(T.PY_SISTEMA if Path(str(T.PY_SISTEMA)).exists() else "python3"), str(MONTAR), str(carpeta / "espec.json"), str(salida)],
                       capture_output=True, text=True, timeout=900)
    jpgs = sorted(salida.glob("[0-9][0-9].jpg")) if salida.is_dir() else []
    if r.returncode != 0 or len(jpgs) != len(diapos):
        return mal(f"El montaje del carrusel no ha salido: {(r.stderr or r.stdout or '').strip()[-300:]}")
    # Drive: «2 · Editados para revisar/<título> (carrusel)/», solo con la versión de ahora (regla de Moha: nada de versiones viejas)
    drive = None
    try:
        dest = Path(R_.EDITADOS) / f"{T.nombre_limpio(titulo)} (carrusel)"
        dest.mkdir(parents=True, exist_ok=True)
        for viejo in dest.glob("*.jpg"):
            viejo.unlink()
        for j in jpgs:   # a Drive, la de alta calidad: es la que se publica (Moha, 25-12-2026: «se ve como borroso»)
            shutil.copyfile(j.parent / "alta" / j.name, dest / j.name)
        drive = enlace_carpeta(dest)
    except OSError as ex:
        T.log(f"carrusel «{titulo}»: no he podido copiarlo a Drive: {ex!r}")
    # el cubo «carruseles», ligeras: <espacio>/<pieza>/v<N>-<NN>.jpg; las de la versión anterior se borran
    rutas = []
    try:
        for j in jpgs:
            ruta = f"{p['espacio_id']}/{pid}/v{vn}-{j.stem}.jpg"
            sb.subir_a(CUBO, ruta, j.read_bytes(), "image/jpeg")
            rutas.append(ruta)
        viejas = [x for x in (car.get("imagenes") or []) if isinstance(x, str) and x.startswith(f"{p['espacio_id']}/{pid}/") and x not in rutas]
        if viejas:
            sb.borrar_de(CUBO, viejas)
    except Exception as ex:   # noqa: BLE001
        return mal(f"No he podido subir las diapositivas a ConteniOS: {str(ex)[:200]}")
    car.update({"imagenes": rutas, "drive": drive or car.get("drive") or "", "version": vn})
    cambios = {"carrusel": car, "editar": "hecho", "fase": "para_revisar", "version_actual": vn,
               "editor_dudas": "" if drive else "Las diapositivas están en ConteniOS; Drive aún no me ha dado el enlace de su carpeta."}
    if drive:
        cambios["editado_url"] = drive
        sb.insertar("versiones", {"pieza_id": pid, "n": vn, "url": drive, "nota": f"Carrusel montado (v{vn})"})
    sb.cambiar("piezas", cambios, id=pid)
    if corregir:
        sb.cambiar_q("correcciones", {"hecha": True, "hecha_en": T.ahora()}, f"pieza_id=eq.{pid}&hecha=is.false")
    T.editor(sb, {"que": "esperando", "detalle": "", "pieza_id": None, "evento": f"{'Corregido' if corregir else 'Montado'} el carrusel «{titulo}» (v{vn})"})
    T.log(f"carrusel «{titulo}»: v{vn}, {len(jpgs)} diapositivas")
    return "hecho"

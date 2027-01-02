#!/usr/bin/env python3
"""`estudio`: trabajar con las piezas del Estudio desde Claude (fase 2e, 0.8.0 · «una sola fuente»).

Desde el 21-12-2026 las piezas viven en el Estudio (Moha: «Sí, haz el traspaso y empiezo a usar el Estudio»). Las skills
que antes escribían fichas en la bóveda las crean y cambian aquí. Usa la clave del trabajador del Mac y trabaja SOLO en el
espacio de Moha (el del archivo fijado: `metricas=` o, si el Mac trabaja para uno solo, ese).

Todo pasa por las mismas comprobaciones que lo que pide el chat con Claude (`aplicar_acciones` del trabajador) y queda en el
historial de cada pieza (`piezas_historial`, «trabajador»). Nunca borra: como mucho manda a la papelera (30 días para
recuperarla, en Ajustes → Papelera).

Uso:
  estudio piezas [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD] [--fase F] [--canal NOMBRE] [--json]
  estudio pieza <id|parte del título> [--json]
  estudio crear --titulo T [--canal NOMBRE] [--formato reel|largo|carrusel|clip] [--fase idea|guion|por_grabar]
                [--fecha F] [--hora HH:MM] [--idea …] [--gancho …] [--desarrollo …] [--cta …] [--indicaciones …]
  estudio crear --json '{"titulo": "…", …}'          (o --json - para leerlo de la entrada)
  estudio actualizar <id> [--titulo …] [--formato …] [--idea …] [--gancho …] [--desarrollo …] [--cta …]
                [--indicaciones …] [--añadir-indicaciones …] [--fase idea|guion|por_grabar|grabado] [--fecha F] [--hora H]
  estudio mover <id> [--fecha F|--sin-fecha] [--hora H]
  estudio mandar-editar <id> [--estilo natural|lista|clon|testimonio|pizarra]
  estudio paquete <id> [--titulo T]… [--elegido N] [--miniatura IDEA]… [--miniatura-elegida N] [--sustituir]
                                                     títulos (hasta 5) e ideas de miniatura (hasta 10) de un vídeo
  estudio papelera <id> --si                         (a la papelera; se recupera 30 días)
  estudio copia [--probar]                           copia a Obsidian ahora (si está activada)
Sale con 1 si algo no se pudo hacer (y dice por qué), con 2 si falta la clave o el espacio."""
import argparse
import json
import os
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import estudio_trabajador as T  # noqa: E402

CAMPOS = {"titulo": "titulo", "formato": "formato", "idea": "idea", "gancho": "guion_gancho", "desarrollo": "guion_desarrollo", "cta": "guion_cta"}
FASES_ANTES = ("idea", "guion", "por_grabar", "grabado")   # lo que se puede cambiar a mano: lo de antes de editar
SELECT = "id,titulo,formato,fase,fecha,hora,canal_id,asignado_a,asignado_claude,editar,publicado_url,idea,guion_gancho,guion_desarrollo,guion_cta,indicaciones,borrado,creado,actualizado"

# 02-01-2027 · lo justo para buscar y para listar. Con SELECT, cada orden bajaba los guiones de TODAS las piezas (~250 KB): otra
# conversación esperando a que acabara una edición la lanzó 800 veces en un día, y eso fue casi todo el tráfico de la base.
LIGERO = "id,titulo,formato,fase,fecha,hora,canal_id,asignado_a,asignado_claude"


class Fallo(Exception):
    pass


def contexto(sb):
    esp = T.metricas_espacio(sb)
    if not esp:
        raise Fallo("no sé cuál es el espacio de Moha: falta el archivo fijado (o «metricas=» si hay varios espacios)")
    return esp, T.dueno_id()


def canales(sb, esp):
    return sb.consulta("canales", f"select=id,nombre,cuenta,plataforma,activo&espacio_id=eq.{esp}")


def canal_de(sb, esp, texto):
    """Un canal por su id, su nombre o su cuenta (sin @, sin mayúsculas). Solo los activos."""
    if not texto:
        return None
    t = str(texto).strip().lstrip("@").lower()
    act = [c for c in canales(sb, esp) if c.get("activo", True)]
    hits = [c for c in act if t in (str(c["id"]).lower(), str(c.get("nombre") or "").lstrip("@").lower(), str(c.get("cuenta") or "").lstrip("@").lower())]
    if not hits:   # «youtube», «instagram»: si solo hay uno de esa plataforma
        hits = [c for c in act if c.get("plataforma") == t]
    if len(hits) != 1:
        nombres = ", ".join(f"{c.get('nombre')} ({c.get('plataforma')})" for c in act)
        raise Fallo(f"no encuentro un solo canal «{texto}»; los activos son: {nombres}")
    return hits[0]


def buscar(sb, esp, clave):
    """Una pieza por su id (o el principio del id) o por una parte de su título. Si hay varias, falla y las enseña."""
    clave = str(clave).strip()
    una = lambda i: sb.consulta("piezas", f"select={SELECT}&espacio_id=eq.{esp}&borrado=is.null&id=eq.{i}")   # noqa: E731
    if re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", clave.lower()):   # con el id entero, solo esa
        ps = una(clave.lower())
        if ps:
            return ps[0]
        raise Fallo(f"no hay ninguna pieza «{clave}»")
    vivas = sb.consulta("piezas", f"select=id,titulo,fecha&espacio_id=eq.{esp}&borrado=is.null&limit=5000")
    hits = [p for p in vivas if p["id"] == clave] or [p for p in vivas if len(clave) >= 6 and p["id"].startswith(clave)]
    if not hits:
        n = T._norm(clave)
        hits = [p for p in vivas if n and n in T._norm(p.get("titulo"))]
    if len(hits) != 1:
        if not hits:
            raise Fallo(f"no hay ninguna pieza «{clave}»")
        raise Fallo("hay varias piezas así; usa el id:\n" + "\n".join(f"  {p['id'][:8]}  {p.get('fecha') or 'sin fecha'}  {p['titulo']}" for p in hits[:15]))
    ps = una(hits[0]["id"])
    if not ps:
        raise Fallo(f"no hay ninguna pieza «{clave}»")
    return ps[0]


def linea(p, cmap):
    c = cmap.get(p.get("canal_id")) or {}
    quien = "editor automático" if p.get("asignado_claude") else ("persona" if p.get("asignado_a") else "")
    return (f"{p['id'][:8]}  {p.get('fecha') or 'sin fecha':10} {p.get('hora') or '':5}  {p['fase']:12} {p.get('formato') or '':8} "
            f"{(c.get('nombre') or '')[:18]:18} {p['titulo']}" + (f"  · {quien}" if quien else ""))


def aplicar(sb, esp, autor, acciones):
    lineas = T.aplicar_acciones(sb, esp, autor, acciones)
    return lineas, any(x.startswith("✗") for x in lineas)


# ------------------------------------------------------------------ órdenes
def o_piezas(sb, a):
    esp, _ = contexto(sb)
    q = f"select={SELECT if a.json else LIGERO}&espacio_id=eq.{esp}&borrado=is.null&order=fecha.asc.nullslast,hora.asc.nullslast&limit=5000"
    if a.desde:
        q += f"&fecha=gte.{T._fecha_ok(a.desde)}"
    if a.hasta:
        q += f"&fecha=lte.{T._fecha_ok(a.hasta)}"
    if a.fase:
        q += f"&fase=eq.{a.fase}"
    ps = sb.consulta("piezas", q)
    cs = canales(sb, esp)
    if a.canal:
        c = canal_de(sb, esp, a.canal)
        ps = [p for p in ps if p.get("canal_id") == c["id"]]
    if a.json:
        return json.dumps(ps, ensure_ascii=False, indent=1), False
    cmap = {c["id"]: c for c in cs}
    return ("\n".join(linea(p, cmap) for p in ps) or "(ninguna pieza)") + f"\n{len(ps)} piezas", False


def o_pieza(sb, a):
    esp, _ = contexto(sb)
    p = buscar(sb, esp, a.clave)
    if a.json:
        return json.dumps(p, ensure_ascii=False, indent=1), False
    cmap = {c["id"]: c for c in canales(sb, esp)}
    t = [linea(p, cmap), f"id: {p['id']}"]
    if p.get("publicado_url"):
        t.append(f"publicada: {p['publicado_url']}")
    for k, n in (("idea", "Idea"), ("guion_gancho", "Gancho"), ("guion_desarrollo", "Desarrollo"), ("guion_cta", "Llamada a la acción"), ("indicaciones", "Indicaciones")):
        if (p.get(k) or "").strip():
            t.append(f"\n## {n}\n{p[k].strip()}")
    return "\n".join(t), False


def _datos_crear(a):
    if a.json:
        crudo = sys.stdin.read() if a.json == "-" else a.json
        try:
            d = json.loads(crudo)
        except ValueError as e:
            raise Fallo(f"el JSON no se entiende: {e}") from None
        if not isinstance(d, dict):
            raise Fallo("el JSON tiene que ser un objeto con los campos de la pieza")
        alias = {"gancho": "guion_gancho", "desarrollo": "guion_desarrollo", "cta": "guion_cta"}
        return {alias.get(k, k): v for k, v in d.items()}
    d = {"titulo": a.titulo, "formato": a.formato, "fase": a.fase, "fecha": a.fecha, "hora": a.hora, "canal": a.canal, "idea": a.idea,
         "guion_gancho": a.gancho, "guion_desarrollo": a.desarrollo, "guion_cta": a.cta, "indicaciones": a.indicaciones}
    return {k: v for k, v in d.items() if v is not None}


def o_crear(sb, a):
    esp, autor = contexto(sb)
    d = _datos_crear(a)
    permitidos = {"titulo", "formato", "fase", "fecha", "hora", "canal", "canal_id", "idea", "guion_gancho", "guion_desarrollo", "guion_cta", "indicaciones"}
    raros = sorted(set(d) - permitidos)
    if raros:
        raise Fallo(f"esos campos no se ponen al crear: {', '.join(raros)}")
    canal = canal_de(sb, esp, d.pop("canal")) if d.get("canal") else None
    if canal:
        d["canal_id"] = canal["id"]
    antes = {p["id"] for p in sb.consulta("piezas", f"select=id&espacio_id=eq.{esp}&limit=5000")}
    lineas, mal = aplicar(sb, esp, autor, [{"tipo": "crear_pieza", **d}])
    if mal and any("canales activos" in x for x in lineas):
        lineas.append("  Usa --canal con uno de estos: " + ", ".join(f"{c.get('nombre')} ({c.get('plataforma')})" for c in canales(sb, esp) if c.get("activo", True)))
    nueva = None
    if not mal:
        nuevas = [p for p in sb.consulta("piezas", f"select=id,titulo&espacio_id=eq.{esp}&limit=5000") if p["id"] not in antes]
        nueva = nuevas[0] if len(nuevas) == 1 else None
        if nueva:
            lineas.append(f"id: {nueva['id']}")
    return "\n".join(lineas), mal


def o_actualizar(sb, a):
    esp, autor = contexto(sb)
    p = buscar(sb, esp, a.id)
    acciones = [{"tipo": "campo", "pieza_id": p["id"], "campo": campo, "valor": getattr(a, opt)} for opt, campo in CAMPOS.items() if getattr(a, opt) is not None]
    if a.indicaciones is not None:
        acciones.append({"tipo": "indicaciones", "pieza_id": p["id"], "texto": a.indicaciones, "modo": "sustituir"})
    if a.anadir_indicaciones is not None:
        acciones.append({"tipo": "indicaciones", "pieza_id": p["id"], "texto": a.anadir_indicaciones})
    if a.fecha is not None or a.hora is not None:
        acciones.append({"tipo": "mover", "pieza_id": p["id"], **({"fecha": a.fecha} if a.fecha is not None else {}), **({"hora": a.hora} if a.hora is not None else {})})
    if not acciones and not a.fase:
        raise Fallo("no dice qué cambiar")
    lineas, mal = aplicar(sb, esp, autor, acciones) if acciones else ([], False)
    if a.fase:
        try:
            lineas.append(cambiar_fase(sb, p, a.fase))
        except ValueError as e:
            lineas.append(f"✗ No he podido: {e} (fase)")
            mal = True
    return "\n".join(lineas), mal


def o_paquete(sb, a):
    """0.14.1 (parte 20): los títulos y las ideas de miniatura de un vídeo (lo que deja la skill paquetizar-video-youtube).
    Solo texto: las imágenes se suben desde la app. Por defecto se añaden detrás de las que hay; con --sustituir, en su lugar."""
    import random   # noqa: PLC0415
    import string   # noqa: PLC0415
    esp, _ = contexto(sb)
    p = buscar(sb, esp, a.id)
    actual = (sb.consulta("piezas", f"select=titulos,miniaturas&id=eq.{p['id']}") or [{}])[0]
    nuevos_t = [t.strip()[:150] for t in a.titulo if t.strip()]
    nuevas_m = [m.strip()[:300] for m in a.miniatura if m.strip()]
    if not (nuevos_t or nuevas_m or a.elegido or a.miniatura_elegida):
        raise Fallo("no dice qué poner (--titulo, --miniatura, --elegido o --miniatura-elegida)")
    ts = ([] if a.sustituir and nuevos_t else list(actual.get("titulos") or [])) + [{"texto": t, "elegido": False} for t in nuevos_t]
    ms = ([] if a.sustituir and nuevas_m else list(actual.get("miniaturas") or [])) + [
        {"id": "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(8)), "nota": m, "elegida": False} for m in nuevas_m]
    if len(ts) > 5 or len(ms) > 10:
        raise Fallo("como mucho 5 títulos y 10 miniaturas (usa --sustituir)")
    if a.elegido:
        if not 1 <= a.elegido <= len(ts):
            raise Fallo("no hay ese título")
        ts = [{**t, "elegido": i == a.elegido - 1} for i, t in enumerate(ts)]
    if a.miniatura_elegida:
        if not 1 <= a.miniatura_elegida <= len(ms):
            raise Fallo("no hay esa miniatura")
        ms = [{**m, "elegida": i == a.miniatura_elegida - 1} for i, m in enumerate(ms)]
    sb.cambiar("piezas", {"titulos": ts, "miniaturas": ms}, id=p["id"])
    return f"✓ «{p['titulo']}»: {len(ts)} {'título' if len(ts) == 1 else 'títulos'} y {len(ms)} {'miniatura' if len(ms) == 1 else 'miniaturas'}", False


def cambiar_fase(sb, p, fase):
    """A mano solo se mueve lo de antes de editar (idea, guion, por grabar, grabado), hacia delante o hacia atrás entre esas.
    Editar, revisar, aprobar y publicar van por sus botones (o los pone el trabajador)."""
    if fase not in FASES_ANTES:
        raise ValueError(f"a mano solo se pone {', '.join(FASES_ANTES)}; lo demás va con sus botones")
    if p["fase"] not in FASES_ANTES:
        raise ValueError(f"ya está en «{p['fase']}»: no se cambia a mano")
    if p.get("editar") in ("pedido", "corregir", "editando"):
        raise ValueError("está en la cola del editor automático")
    sb.cambiar("piezas", {"fase": fase}, id=p["id"])
    return f"✓ «{p['titulo']}»: {p['fase']} → {fase}"


def o_mover(sb, a):
    esp, autor = contexto(sb)
    p = buscar(sb, esp, a.id)
    acc = {"tipo": "mover", "pieza_id": p["id"]}
    if a.sin_fecha:
        acc["fecha"] = None
    elif a.fecha is not None:
        acc["fecha"] = a.fecha
    if a.hora is not None:
        acc["hora"] = a.hora
    lineas, mal = aplicar(sb, esp, autor, [acc])
    return "\n".join(lineas), mal


def o_mandar(sb, a):
    esp, autor = contexto(sb)
    p = buscar(sb, esp, a.id)
    lineas, mal = aplicar(sb, esp, autor, [{"tipo": "mandar_a_editar", "pieza_id": p["id"], "estilo": a.estilo or ""}])
    return "\n".join(lineas), mal


def o_papelera(sb, a):
    esp, _ = contexto(sb)
    p = buscar(sb, esp, a.id)
    if not a.si:
        raise Fallo(f"«{p['titulo']}» iría a la papelera (30 días para recuperarla). Para hacerlo, repite con --si")
    if p.get("editar") == "editando":
        raise Fallo("se está editando ahora mismo: espera a que termine")
    sb.cambiar("piezas", {"borrado": T.ahora()}, id=p["id"])
    return f"✓ «{p['titulo']}» a la papelera (se recupera en Ajustes → Papelera durante 30 días)", False


def o_copia(sb, a):
    return T.copia_obsidian(sb, forzar=True, probar=a.probar), False


def parser():
    ap = argparse.ArgumentParser(prog="estudio", description="Las piezas de ConteniOS, desde la terminal.", epilog=__doc__.split("Uso:")[0])
    s = ap.add_subparsers(dest="orden", required=True)
    x = s.add_parser("piezas"); x.add_argument("--desde"); x.add_argument("--hasta"); x.add_argument("--fase"); x.add_argument("--canal"); x.add_argument("--json", action="store_true")
    x = s.add_parser("pieza"); x.add_argument("clave"); x.add_argument("--json", action="store_true")
    x = s.add_parser("crear")
    for k in ("titulo", "canal", "formato", "fase", "fecha", "hora", "idea", "gancho", "desarrollo", "cta", "indicaciones", "json"):
        x.add_argument("--" + k)
    x = s.add_parser("actualizar"); x.add_argument("id")
    for k in ("titulo", "formato", "idea", "gancho", "desarrollo", "cta", "indicaciones", "fase", "fecha", "hora"):
        x.add_argument("--" + k)
    x.add_argument("--añadir-indicaciones", "--anadir-indicaciones", dest="anadir_indicaciones")
    x = s.add_parser("mover"); x.add_argument("id"); x.add_argument("--fecha"); x.add_argument("--hora"); x.add_argument("--sin-fecha", action="store_true")
    x = s.add_parser("mandar-editar"); x.add_argument("id"); x.add_argument("--estilo")
    x = s.add_parser("paquete"); x.add_argument("id"); x.add_argument("--titulo", action="append", default=[]); x.add_argument("--elegido", type=int)
    x.add_argument("--miniatura", action="append", default=[]); x.add_argument("--miniatura-elegida", dest="miniatura_elegida", type=int); x.add_argument("--sustituir", action="store_true")
    x = s.add_parser("papelera"); x.add_argument("id"); x.add_argument("--si", action="store_true")
    x = s.add_parser("copia"); x.add_argument("--probar", action="store_true")
    return ap


ORDENES = {"piezas": o_piezas, "pieza": o_pieza, "crear": o_crear, "actualizar": o_actualizar, "mover": o_mover, "mandar-editar": o_mandar,
           "papelera": o_papelera, "copia": o_copia, "paquete": o_paquete}


def main(argv=None, transporte=None, salida=sys.stdout):
    a = parser().parse_args(argv)
    try:
        sb = T.cliente(transporte)
        texto, mal = ORDENES[a.orden](sb, a)
    except T.SinClave as e:
        print(f"Sin clave: {e}", file=sys.stderr)
        return 2
    except Fallo as e:
        print(f"✗ {e}", file=salida)
        return 2 if "espacio" in str(e) else 1
    except ValueError as e:
        print(f"✗ {e}", file=salida)
        return 1
    print(texto, file=salida)
    if a.orden in ("crear", "actualizar", "mover", "mandar-editar", "papelera"):
        T.log(f"estudio {a.orden}: " + re.sub(r"\s+", " ", texto)[:200])
    return 1 if mal else 0


if __name__ == "__main__":
    sys.exit(main())

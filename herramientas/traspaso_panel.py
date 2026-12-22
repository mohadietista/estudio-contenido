#!/usr/bin/env python3
"""Traspaso de la app Panel al Estudio (fase 1.2, 20-12-2026).

Lee las fichas `tipo: contenido` de la bóveda (04 Proyectos y 01 Entrada, sin plantillas: el mismo criterio que
notas_contenido() del editor del Mac y que la app Panel) y genera `supabase/traspaso_generado.sql`, que se pega en el
editor de SQL de Supabase (rol postgres) DESPUÉS de las partes 1 a 6. No se conecta a Supabase ni usa claves.

El SQL es repetible: piezas.origen = ruta de la ficha. Desde la 0.6.0, al volver a pasarlo SOLO rellena lo que en el Estudio
está vacío (no pisa nada escrito allí; la fase solo avanza si la Panel dice que ya está programada o publicada), no toca lo
que está en la papelera ni las piezas creadas en el Estudio (origen vacío). El archivo generado lleva textos de Moha: NO va al
repositorio.

Uso:  python3 herramientas/traspaso_panel.py [--boveda RUTA] [--salida RUTA]
"""
import argparse
import datetime as dt
import os
import re
import sys
from collections import Counter
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover
    sys.exit("Falta PyYAML (pip install pyyaml): la bóveda usa YAML en las propiedades.")

AQUI = Path(__file__).resolve().parent.parent
BOVEDA = Path("/Users/moha/Proyectos/PKM")
# 0.18.0 (revisión de seguridad): el repositorio es público; el correo del dueño sale de ESTUDIO_CORREO_DUENO o de la primera
# línea del archivo local ~/.config/mohadietista/estudio-correo-dueno (fuera del repositorio)


def _correo_dueno():
    if os.environ.get("ESTUDIO_CORREO_DUENO"):
        return os.environ["ESTUDIO_CORREO_DUENO"].strip().lower()
    try:
        return next((x.strip() for x in (Path.home() / ".config/mohadietista/estudio-correo-dueno").read_text().splitlines() if x.strip()), "").lower()
    except OSError:
        return ""


CORREO_DUENO = _correo_dueno()
NOMBRE_ESPACIO = "Moha"
DRIVE_BRUTOS = "https://drive.google.com/drive/folders/1ncIfHI3IbTcl4aVnhtPvwO8W7VNCmVYY"     # «1 · Brutos para Ayman (el Mac no los toca)»
DRIVE_EDITADOS = "https://drive.google.com/drive/folders/1FzqZ7MHzTy4Y3DPHxsdYXtu7CbOztTAz"   # «2 · Editados para revisar»

# Fase de la Panel → fase del Estudio. «aparcado» no existe en el Estudio: esas fichas no se pasan.
FASES = {
    "idea": "idea", "validacion": "idea", "investigacion": "idea", "borrador": "idea", "por_revisar": "idea",
    "guion": "guion", "por_grabar": "por_grabar",
    "por_editar": "grabado", "indicaciones": "grabado",
    "montaje": "editando", "para_revisar": "para_revisar",
    "programar": "listo", "programado": "programado",
    "publicado": "publicado", "analizado": "publicado",
}
FORMATOS = {"reel": "reel", "vertical": "reel", "largo": "largo", "carrusel": "carrusel", "clip": "clip", "short": "clip"}
PREFIJO = re.compile(r"^(?:(?:Reel|Short|Clip|Carrusel|Carrusel fijado)\s+-\s+|\d{4}-\d{2}-\d{2}\s+-\s+)", re.I)
FM = re.compile(r"^---\n(.*?)\n---\n?", re.S)
FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
AYMAN = re.compile(r"(lo\s+edita|edita(?:rá)?|editarlo|para)\s+Ayman|Ayman\s+(lo\s+)?edita", re.I)


def leer_fm(t):
    m = FM.match(t)
    if not m:
        return {}, t
    try:
        return (yaml.safe_load(m.group(1)) or {}), t[m.end():]
    except Exception:
        return None, t


def red_de_nota(fm):
    """Como redDeNota() de la Panel, más el canal Moha Zouri (la Panel no lo enseña; el Estudio sí lo tiene)."""
    canal, pl, fo = fm.get("canal"), str(fm.get("plataforma") or ""), fm.get("formato")
    if canal == "mohazouri":
        return "zouri"
    if canal and canal != "mohadietista":
        return None
    if pl == "youtube" and fo == "largo":
        return "youtube"
    if fo == "clip" or (pl == "youtube" and fo == "short"):
        return "clips"
    if "instagram" in pl and fo in ("reel", "vertical"):
        return "reels"
    if "instagram" in pl and fo == "carrusel":
        return "carruseles"
    return None


def canal_de(red, fm):
    """Clave del canal del Estudio: yt = @mohadietista YouTube, zouri = Moha Zouri YouTube, ig = @mohadietista Instagram."""
    if red == "zouri":
        return "zouri"
    if red == "youtube" or "youtube" in str(fm.get("plataforma") or ""):
        return "yt"          # largos y Shorts/clips publicados en YouTube
    return "ig"              # reels, carruseles y clips de Instagram


def fecha(v):
    if isinstance(v, (dt.date, dt.datetime)):
        return v.strftime("%Y-%m-%d")
    v = str(v or "").strip()[:10]
    return v if FECHA.match(v) else None


def hora(v):
    if v is None or v == "":
        return None
    if isinstance(v, int):           # YAML 1.1 lee 20:00 sin comillas como 1200 (minutos)
        h, m = divmod(v, 60)
        v = f"{h:02d}:{m:02d}"
    m = re.match(r"^(\d{1,2}):(\d{2})", str(v).strip())
    return f"{int(m.group(1)):02d}:{m.group(2)}" if m and int(m.group(1)) < 24 else None


def https(v):
    v = str(v or "").strip()
    return v if v.lower().startswith("https://") else None


def seccion(cuerpo, titulo_re, nivel=2):
    """Texto de la sección cuyo encabezado (## o ###) casa con titulo_re, hasta el siguiente del mismo nivel o superior."""
    marca = "#" * nivel
    m = re.search(rf"^{marca}\s+{titulo_re}[^\n]*\n", cuerpo, re.M | re.I)
    if not m:
        return ""
    resto = cuerpo[m.end():]
    fin = re.search(rf"^#{{1,{nivel}}}\s", resto, re.M)
    return (resto[:fin.start()] if fin else resto).strip()


def negrita(cuerpo, etiqueta):
    """«**Etiqueta:** texto» (en la misma línea) o «**Etiqueta (…):**» seguido de un bloque hasta el siguiente «**…:**»."""
    m = re.search(rf"^\*\*{etiqueta}[^*]*:\*\*[ \t]*(.*)$", cuerpo, re.M | re.I)
    if not m:
        return ""
    texto = m.group(1).strip()
    if texto:
        return texto
    resto = cuerpo[m.end():]
    fin = re.search(r"^\*\*[^*\n]{2,40}:\*\*|^#{1,3}\s", resto, re.M)
    return (resto[:fin.start()] if fin else resto).strip()


def textos(cuerpo, fm):
    idea = negrita(cuerpo, "Idea")
    guion = seccion(cuerpo, r"(?:🎬\s*)?Guion\b")
    gancho = cta = ""
    if guion:
        gancho = seccion(guion, r"Gancho", 3) or negrita(guion, "Gancho")
        cta = seccion(guion, r"CTA\b", 3) or negrita(guion, "CTA") or negrita(guion, "Cierre")
        # El desarrollo es el resto de la sección «🎬 Guion»: sin las subsecciones ### Gancho y ### CTA ya separadas
        guion = re.sub(r"^###\s+(?:Gancho|CTA)\b[^\n]*\n.*?(?=^#{1,3}\s|\Z)", "", guion, flags=re.M | re.S | re.I).strip()
    ind = seccion(cuerpo, r"Indicaciones para el editor", 3) or seccion(cuerpo, r"Indicaciones", 2)
    if fm.get("estilo"):
        ind = (f"Estilo: {fm['estilo']}.\n\n" + ind).strip()
    return idea, gancho, guion, cta, ind


def redes(red, fm):
    pl = str(fm.get("plataforma") or "")
    out = []
    if red in ("youtube", "zouri") or (pl == "youtube" and fm.get("formato") == "largo"):
        out.append("youtube")
    if "instagram" in pl and fm.get("instagram") is not False:
        out.append("instagram")
    if fm.get("youtube_shorts") is True or (pl == "youtube" and fm.get("formato") in ("short", "clip")):
        out.append("shorts")
    if fm.get("tiktok") is True:
        out.append("tiktok")
    return list(dict.fromkeys(out))


def q(v):
    """Literal SQL: NULL o texto entre comillas simples (standard_conforming_strings: solo se doblan las comillas)."""
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    return "'" + str(v).replace("\x00", "").replace("'", "''") + "'"


def recoger(boveda):
    fichas, fuera = [], Counter()
    for raiz in (boveda / "04 Proyectos", boveda / "01 Entrada"):
        for p in sorted(raiz.rglob("*.md")):
            rel = str(p.relative_to(boveda))
            if "/Plantillas/" in rel:
                continue
            try:
                t = p.read_text()
            except Exception:
                continue
            if "tipo: contenido" not in t[:600]:
                continue
            fm, cuerpo = leer_fm(t)
            if fm is None:
                fuera["propiedades ilegibles"] += 1
                continue
            if fm.get("tipo") != "contenido" or fm.get("plantilla") is True:
                continue
            red = red_de_nota(fm)
            if not red:
                fuera[f"no sale en la Panel ({fm.get('plataforma')}/{fm.get('formato')})"] += 1
                continue
            fase_panel = fm.get("fase") or "por_revisar"
            if "/Publicados/" in rel and fase_panel not in ("programado", "publicado", "analizado"):
                fuera["derivado en Publicados sin publicar (la Panel tampoco lo enseña)"] += 1
                continue
            if fase_panel == "aparcado":
                fuera["aparcado (el Estudio no tiene esa fase)"] += 1
                continue
            fase = FASES.get(fase_panel)
            if not fase:
                fuera[f"fase desconocida «{fase_panel}»"] += 1
                continue
            titulo = str(fm.get("titulo_publicado") or "").strip() or PREFIJO.sub("", p.stem).strip() or p.stem
            idea, gancho, guion, cta, ind = textos(cuerpo, fm)
            formato = FORMATOS.get(fm.get("formato"), "reel")
            ayman = bool(AYMAN.search(cuerpo))
            fichas.append({
                "origen": rel, "canal": canal_de(red, fm), "titulo": titulo[:200], "formato": formato, "fase": fase,
                "fase_panel": fase_panel,
                "fecha": fecha(fm.get("fecha_publicacion")) or fecha(fm.get("fecha_objetivo")),
                "hora": hora(fm.get("hora_publicacion")) or hora(fm.get("hora_objetivo")),
                "redes": redes(red, fm), "idea": idea, "guion_gancho": gancho, "guion_desarrollo": guion, "guion_cta": cta,
                "indicaciones": ind, "bruto_url": https(fm.get("bruto")), "editado_url": https(fm.get("editado_url")),
                "publicado_url": https(fm.get("url")) or https(fm.get("url_youtube")) or https(fm.get("url_instagram")),
                # quién edita: Ayman donde la ficha lo dice; si no, Claude en reels y largos; clips y carruseles sin asignar
                "quien": "ayman" if ayman else ("claude" if formato in ("reel", "largo") else "nadie"),
            })
    return fichas, fuera


def generar(fichas):
    hoy = dt.datetime.now().strftime("%d-%m-%Y %H:%M")
    filas = ",\n".join(
        "  (" + ", ".join([q(f["origen"]), q(f["canal"]), q(f["titulo"]), q(f["formato"]), q(f["fase"]), q(f["fecha"]), q(f["hora"]),
                           "array[" + ", ".join(q(r) for r in f["redes"]) + "]::text[]", q(f["idea"]), q(f["guion_gancho"]),
                           q(f["guion_desarrollo"]), q(f["guion_cta"]), q(f["indicaciones"]), q(f["bruto_url"]), q(f["editado_url"]),
                           q(f["publicado_url"]), q(f["quien"])]) + ")"
        for f in fichas)
    return f"""-- Estudio de contenido · traspaso de la app Panel (GENERADO por herramientas/traspaso_panel.py el {hoy}).
-- NO va al repositorio: lleva títulos y textos de Moha. Pegar en Supabase → SQL Editor → Run, DESPUÉS de las partes 1 a 6.
-- Repetible: crea lo que falte (espacio «{NOMBRE_ESPACIO}», dueño invitado {CORREO_DUENO}, canales, carpetas) y actualiza
-- las piezas que vienen de la bóveda (piezas.origen) sin pisar el trabajo hecho en el Estudio. {len(fichas)} fichas.
begin;

-- 1. Espacio de Moha con su dueño invitado por correo (se une solo al entrar: disparador o aceptar_invitaciones())
do $$
declare e uuid;
begin
  select m.espacio_id into e from miembros m join espacios s on s.id = m.espacio_id
   where m.email = {q(CORREO_DUENO)} and m.rol = 'dueno' and s.nombre = {q(NOMBRE_ESPACIO)} order by s.creado limit 1;
  if e is null then
    insert into espacios (nombre, drive_brutos, drive_editados) values ({q(NOMBRE_ESPACIO)}, {q(DRIVE_BRUTOS)}, {q(DRIVE_EDITADOS)}) returning id into e;
    insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
    values (e, (select id from auth.users where lower(email) = {q(CORREO_DUENO)}), {q(CORREO_DUENO)}, 'Moha', 'dueno', permisos_defecto('dueno'));
  end if;
  update espacios set drive_brutos = coalesce(drive_brutos, {q(DRIVE_BRUTOS)}), drive_editados = coalesce(drive_editados, {q(DRIVE_EDITADOS)}) where id = e;
  perform set_config('traspaso.espacio', e::text, true);
end $$;

-- 2. Canales (si no están). Instagram: L/X/V Ayman si ya es miembro (si no, «nadie» hasta que entre) y el resto Claude.
do $$
declare e uuid := current_setting('traspaso.espacio')::uuid; ay uuid; dia jsonb; rep jsonb;
begin
  select usuario_id into ay from miembros where espacio_id = e and usuario_id is not null and rol <> 'colaborador'
     and (lower(nombre) like 'ayman%' or lower(email) like 'ayman%') limit 1;
  dia := case when ay is null then '{{"tipo":"nadie"}}'::jsonb else jsonb_build_object('tipo', 'persona', 'usuario_id', ay) end;
  rep := jsonb_build_object('1', dia, '3', dia, '5', dia, 'defecto', '{{"tipo":"claude"}}'::jsonb);
  if not exists (select 1 from canales where espacio_id = e and plataforma = 'youtube' and cuenta = '@mohadietista') then
    insert into canales (espacio_id, plataforma, nombre, cuenta, color, orden) values (e, 'youtube', '@mohadietista', '@mohadietista', '#FF0000', 0); end if;
  if not exists (select 1 from canales where espacio_id = e and plataforma = 'youtube' and cuenta = '@mohazouri') then
    insert into canales (espacio_id, plataforma, nombre, cuenta, color, orden) values (e, 'youtube', 'Moha Zouri', '@mohazouri', '#7C3AED', 1); end if;
  if not exists (select 1 from canales where espacio_id = e and plataforma = 'instagram' and cuenta = '@mohadietista') then
    insert into canales (espacio_id, plataforma, nombre, cuenta, color, orden, reparto) values (e, 'instagram', '@mohadietista', '@mohadietista', '#E1306C', 2, rep);
  elsif ay is not null then   -- Ayman ya ha entrado: los días que quedaron «nadie» pasan a él
    update canales set reparto = reparto
      || case when reparto -> '1' ->> 'tipo' = 'nadie' then jsonb_build_object('1', dia) else '{{}}'::jsonb end
      || case when reparto -> '3' ->> 'tipo' = 'nadie' then jsonb_build_object('3', dia) else '{{}}'::jsonb end
      || case when reparto -> '5' ->> 'tipo' = 'nadie' then jsonb_build_object('5', dia) else '{{}}'::jsonb end
    where espacio_id = e and plataforma = 'instagram' and cuenta = '@mohadietista';
  end if;
end $$;

-- 3. Las fichas de la bóveda
create temp table traspaso (origen text primary key, canal text, titulo text, formato text, fase text, fecha date, hora text, redes text[],
  idea text, guion_gancho text, guion_desarrollo text, guion_cta text, indicaciones text, bruto_url text, editado_url text, publicado_url text, quien text) on commit drop;
insert into traspaso values
{filas};

-- 4. Alta o actualización (upsert por origen)
with base as (
  select t.*, current_setting('traspaso.espacio')::uuid as espacio_id,
    (select c.id from canales c where c.espacio_id = current_setting('traspaso.espacio')::uuid and c.cuenta = case t.canal when 'zouri' then '@mohazouri' else '@mohadietista' end
       and c.plataforma = case t.canal when 'ig' then 'instagram' else 'youtube' end limit 1) as canal_id,
    (select m.usuario_id from miembros m where m.espacio_id = current_setting('traspaso.espacio')::uuid and m.usuario_id is not null and m.rol <> 'colaborador'
       and (lower(m.nombre) like 'ayman%' or lower(m.email) like 'ayman%') limit 1) as ayman
  from traspaso t
)
insert into piezas as p (espacio_id, canal_id, origen, titulo, formato, fase, fecha, hora, redes, idea, guion_gancho, guion_desarrollo, guion_cta,
  indicaciones, bruto_url, editado_url, publicado_url, asignado_a, asignado_claude)
select espacio_id, canal_id, origen, titulo, formato, fase, fecha, hora, redes, idea, guion_gancho, guion_desarrollo, guion_cta,
  indicaciones, bruto_url, editado_url, publicado_url,
  case when quien = 'ayman' then ayman end, quien = 'claude'
from base
on conflict (origen) do update set
  -- 0.6.0 (H4): al repetir el traspaso SOLO se rellena lo que en el Estudio está vacío; lo escrito en el Estudio no se pisa.
  canal_id = coalesce(p.canal_id, excluded.canal_id), fecha = coalesce(p.fecha, excluded.fecha), hora = coalesce(p.hora, excluded.hora),
  redes = case when cardinality(p.redes) = 0 then excluded.redes else p.redes end,
  idea = case when coalesce(p.idea, '') = '' then excluded.idea else p.idea end,
  guion_gancho = case when coalesce(p.guion_gancho, '') = '' then excluded.guion_gancho else p.guion_gancho end,
  guion_desarrollo = case when coalesce(p.guion_desarrollo, '') = '' then excluded.guion_desarrollo else p.guion_desarrollo end,
  guion_cta = case when coalesce(p.guion_cta, '') = '' then excluded.guion_cta else p.guion_cta end,
  indicaciones = case when coalesce(p.indicaciones, '') = '' then excluded.indicaciones else p.indicaciones end,
  bruto_url = coalesce(p.bruto_url, excluded.bruto_url), publicado_url = coalesce(p.publicado_url, excluded.publicado_url),
  editado_url = case when p.version_actual > 0 then p.editado_url else coalesce(p.editado_url, excluded.editado_url) end,
  -- la fase solo avanza si la Panel dice que ya está programada o publicada (y el Estudio va por detrás)
  fase = case when excluded.fase in ('programado', 'publicado') and fase_orden(p.fase) < fase_orden(excluded.fase) then excluded.fase else p.fase end,
  asignado_a = coalesce(p.asignado_a, excluded.asignado_a),
  asignado_claude = case when p.asignado_a is not null or p.asignado_claude then p.asignado_claude when excluded.asignado_a is not null then false else excluded.asignado_claude end
where p.borrado is null;   -- lo que está en la papelera no se toca

-- 5. Resumen: piezas que vienen de la bóveda, por canal y fase
select c.nombre || ' · ' || c.plataforma as canal, p.fase, count(*) as piezas
from piezas p left join canales c on c.id = p.canal_id
where p.espacio_id = current_setting('traspaso.espacio')::uuid and p.origen is not null
group by 1, p.fase, fase_orden(p.fase) order by 1, fase_orden(p.fase);

commit;
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--boveda", type=Path, default=BOVEDA)
    ap.add_argument("--salida", type=Path, default=AQUI / "supabase" / "traspaso_generado.sql")
    a = ap.parse_args()
    if not re.fullmatch(r"[^@\s']+@[^@\s']+\.[a-z]{2,}", CORREO_DUENO):
        sys.exit("Falta el correo del dueño: ESTUDIO_CORREO_DUENO o ~/.config/mohadietista/estudio-correo-dueno (fuera del repositorio).")
    fichas, fuera = recoger(a.boveda)
    a.salida.write_text(generar(fichas))
    nombres = {"yt": "@mohadietista YouTube", "zouri": "Moha Zouri YouTube", "ig": "@mohadietista Instagram"}
    print(f"{len(fichas)} piezas → {a.salida}")
    por = Counter((nombres[f["canal"]], f["fase"]) for f in fichas)
    for (c, fa), n in sorted(por.items()):
        print(f"  {n:4d}  {c} · {fa}")
    print("Quién edita:", dict(Counter(f["quien"] for f in fichas)))
    print("Sin fecha:", sum(1 for f in fichas if not f["fecha"]), "· con guion:", sum(1 for f in fichas if f["guion_desarrollo"]),
          "· con idea:", sum(1 for f in fichas if f["idea"]), "· con enlace publicado:", sum(1 for f in fichas if f["publicado_url"]))
    for f in fichas:
        if f["quien"] == "ayman":
            print("  Ayman:", f["origen"])
    if fuera:
        print("No se pasan:")
        for k, n in fuera.most_common():
            print(f"  {n:4d}  {k}")


if __name__ == "__main__":
    main()

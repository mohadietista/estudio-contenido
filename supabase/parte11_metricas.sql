-- Estudio de contenido · parte 11 · Métricas y lo publicado (fase 2d, 0.7.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 10. Es repetible (se puede volver a pasar).
--
-- Qué hace:
--   1. metricas_piezas: una fila por cosa publicada (un vídeo de YouTube o un reel de Instagram), con sus cifras al momento,
--      a 7 y a 28 días, unida (si se sabe) a su pieza del Estudio. La escribe SOLO el trabajador del Mac (clave secreta),
--      a partir de los JSON que ya genera la Panel (Metricas.json). Nadie la escribe desde la app.
--   2. metricas_cuenta: una fila por espacio con el resumen de la cuenta (Estadisticas.json: semana, mes, serie, diario).
--   3. Las ven el dueño y el editor con «Ver todas las piezas» (como la pestaña Editor). El colaborador, no.
--   4. Retención: el trabajador borra lo que ya no está en Metricas.json; y aquí, por si acaso, nada de más de 3 años.
--   5. Tamaños máximos (que un JSON raro no llene la base).

-- ================================================================== 1. tablas
create table if not exists metricas_piezas (
  espacio_id  uuid not null references espacios(id) on delete cascade,
  clave       text not null,                      -- id de YouTube o «ig:» + código del reel (la misma clave que Metricas.json)
  red         text not null check (red in ('youtube', 'instagram')),
  clase       text not null check (clase in ('largo', 'short', 'reel', 'clip_ig', 'carrusel', 'foto')),
  canal_id    uuid references canales(id) on delete set null,   -- la cuenta del Estudio (por su plataforma)
  pieza_id    uuid references piezas(id) on delete set null,    -- su pieza en el Estudio, si se ha podido unir
  fecha       date not null,
  hora        text check (hora is null or hora ~ '^\d{2}:\d{2}$'),
  titulo      text check (titulo is null or length(titulo) <= 300),
  url         text check (url is null or length(url) <= 500),
  pareja      text check (pareja is null or length(pareja) <= 80),   -- el mismo vídeo en la otra red (reel ↔ Short)
  seg         integer check (seg is null or seg between 0 and 86400),
  ahora       jsonb not null default '{}'::jsonb,                  -- cifras al momento (vistas, likes…)
  ventanas    jsonb not null default '{}'::jsonb,                  -- {"7": {...}, "28": {...}}
  extra       jsonb not null default '{}'::jsonb,                  -- tráfico, alcance (impresiones, CTR)… lo que traiga
  actualizado timestamptz not null default now(),
  primary key (espacio_id, clave)
);
create index if not exists metricas_piezas_pieza on metricas_piezas(pieza_id) where pieza_id is not null;
create index if not exists metricas_piezas_fecha on metricas_piezas(espacio_id, fecha desc);
do $$ begin
  alter table metricas_piezas add constraint metricas_piezas_tamano
    check (pg_column_size(ahora) + pg_column_size(ventanas) + pg_column_size(extra) < 64000) not valid;
exception when duplicate_object then null; end $$;

create table if not exists metricas_cuenta (
  espacio_id     uuid primary key references espacios(id) on delete cascade,
  estadisticas   jsonb not null default '{}'::jsonb,   -- Estadisticas.json sin las rutas de la bóveda
  cuenta_ig      jsonb not null default '{}'::jsonb,   -- seguidores, vistas y alcance de Instagram por día (Metricas.json)
  generado       timestamptz,                          -- cuándo lo generó la tarea de los domingos
  youtube_hasta  date,                                 -- YouTube va 2-3 días por detrás
  actualizado    timestamptz not null default now()
);
do $$ begin
  alter table metricas_cuenta add constraint metricas_cuenta_tamano
    check (pg_column_size(estadisticas) + pg_column_size(cuenta_ig) < 2000000) not valid;
exception when duplicate_object then null; end $$;

-- ================================================================== 2. quién las ve (RLS) · nadie las escribe desde la app
create or replace function puede_ver_metricas(e uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(mi_rol(e) = 'dueno' or (mi_rol(e) = 'editor' and tiene_permiso(e, 'ver_todas_las_piezas')), false);
$$;
alter table metricas_piezas enable row level security;
alter table metricas_cuenta enable row level security;
drop policy if exists metricas_piezas_ver on metricas_piezas;
create policy metricas_piezas_ver on metricas_piezas for select using (coalesce(puede_ver_metricas(espacio_id), false));
drop policy if exists metricas_cuenta_ver on metricas_cuenta;
create policy metricas_cuenta_ver on metricas_cuenta for select using (coalesce(puede_ver_metricas(espacio_id), false));
revoke all on metricas_piezas, metricas_cuenta from anon;
revoke insert, update, delete, truncate on metricas_piezas, metricas_cuenta from authenticated;
grant select on metricas_piezas, metricas_cuenta to authenticated;
revoke execute on function puede_ver_metricas(uuid) from public, anon;
grant execute on function puede_ver_metricas(uuid) to authenticated;

-- ================================================================== 3. retención (además de la del trabajador)
create or replace function metricas_limpiar() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from metricas_piezas where fecha < current_date - interval '3 years';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function metricas_limpiar() from public, anon, authenticated;   -- solo el trabajador (clave secreta)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.metricas_limpiar() to service_role';
  end if;
end $$;

-- Sin tiempo real: cambian una vez por semana (los domingos) y la app las lee al abrir la pestaña.

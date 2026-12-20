-- Estudio de contenido · parte 7: el editor del Mac en el Estudio (fase 2a, 20-12-2026).
-- Migración sobre las partes 1 a 6. Se puede ejecutar dos veces sin romper nada.
-- Lo que hoy es la rama `editor` de la app Panel (en_directo.py: latido, qué hace, cola, actividad; y por cada edición,
-- sus pasos y la vista previa) pasa a tablas del Estudio. Las escribe SOLO el trabajador del Mac
-- (trabajador/estudio_trabajador.py, con la clave secreta, que se salta RLS); los miembros del espacio solo las leen.

-- ------------------------------------------------------------------ estado del editor por espacio (una fila por espacio)
create table if not exists editor_estado (
  espacio_id  uuid primary key references espacios(id) on delete cascade,
  que         text not null default 'esperando' check (que in ('esperando', 'recogiendo', 'identificando', 'editando', 'revisando')),
  detalle     text not null default '',
  pieza_id    uuid references piezas(id) on delete set null,          -- la que está editando ahora
  desde       timestamptz,                                             -- desde cuándo hace lo que hace
  latido      timestamptz,                                             -- última señal del Mac (la app avisa si pasa de 10 min)
  en_drive    jsonb not null default '[]'::jsonb,                      -- [{nombre, archivos, motivo, tipo}]
  en_cola     jsonb not null default '[]'::jsonb,                      -- brutos recogidos sin saber de qué pieza son
  pedidos     jsonb not null default '[]'::jsonb,                      -- [{pieza_id, titulo, tipo: edición|corrección}] en el orden en que va a editar
  hecho       jsonb not null default '[]'::jsonb,                      -- actividad: [{hora, texto, pieza_id}] (las 30 últimas, la más nueva primero)
  actualizado timestamptz not null default now()
);

-- ------------------------------------------------------------------ la edición de cada pieza (la última; una fila por pieza)
create table if not exists ediciones (
  pieza_id     uuid primary key references piezas(id) on delete cascade,
  espacio_id   uuid not null references espacios(id) on delete cascade,
  inicio       timestamptz not null default now(),
  version      text,                                                   -- v1, v2… (corrección)
  pasos        jsonb not null default '[]'::jsonb,                     -- [{hora, paso}] (los 40 últimos)
  terminado    boolean not null default false,
  resultado    text check (resultado is null or resultado in ('hecho', 'dudas', 'error', 'espera')),
  previa       text,                                                   -- ruta en el cubo «previas»: <espacio>/<pieza>/<id>.mp4 (solo la última)
  previa_tipo  text check (previa_tipo is null or previa_tipo in ('corte', 'montaje', 'final', 'anterior')),
  previa_hora  timestamptz,
  previa_seg   numeric,
  actualizado  timestamptz not null default now()
);
create index if not exists ediciones_espacio on ediciones(espacio_id, actualizado desc);

-- La pieza de una edición tiene que ser del mismo espacio
create or replace function ediciones_del_espacio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from piezas where id = new.pieza_id and espacio_id = new.espacio_id) then
    raise exception 'La pieza no es de este espacio.'; end if;
  return new;
end $$;
drop trigger if exists ediciones_espacio_ok on ediciones;
create trigger ediciones_espacio_ok before insert or update of pieza_id, espacio_id on ediciones for each row execute function ediciones_del_espacio();

-- ------------------------------------------------------------------ RLS: leen los miembros del espacio; nadie escribe desde la app
alter table editor_estado enable row level security;
alter table ediciones enable row level security;
drop policy if exists editor_estado_ver on editor_estado;
create policy editor_estado_ver on editor_estado for select using (coalesce(mi_rol(espacio_id) is not null, false));
drop policy if exists ediciones_ver on ediciones;
create policy ediciones_ver on ediciones for select using (coalesce(mi_rol(espacio_id) is not null, false));
revoke all on editor_estado, ediciones from anon;
revoke insert, update, delete on editor_estado, ediciones from authenticated;

-- ------------------------------------------------------------------ vistas previas: cubo privado «previas»
-- Ruta de cada archivo: <espacio_id>/<pieza_id>/<id>.mp4. Las lee quien sea miembro de ese espacio (con un enlace
-- firmado que pide la app); las sube y borra solo el trabajador del Mac. Una sola previa por pieza (el trabajador
-- borra la anterior) para no gastar la cuota gratuita (1 GB, compartida con Nutri OS). Máximo 50 MB por archivo
-- (el límite del plan gratuito): un vídeo largo cuya previa pase de ahí se queda sin previa.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('previas', 'previas', false, 52428800, array['video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ¿Soy miembro del espacio cuyo id es este texto? (la primera carpeta de la ruta). Sin cast: un nombre raro da «no».
create or replace function soy_miembro_de(p_espacio text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(exists (select 1 from miembros where espacio_id::text = p_espacio and usuario_id = auth.uid()), false);
$$;
revoke execute on function soy_miembro_de(text) from anon;

drop policy if exists previas_ver on storage.objects;
create policy previas_ver on storage.objects for select to authenticated
  using (bucket_id = 'previas' and soy_miembro_de((storage.foldername(name))[1]));

-- ------------------------------------------------------------------ tiempo real: la pestaña Editor y los pasos de la ficha se mueven solos
do $$ declare t text; begin
  foreach t in array array['editor_estado', 'ediciones'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

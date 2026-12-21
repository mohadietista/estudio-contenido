-- Estudio de contenido · parte 15b · Vídeos de ejemplo y ficha de cada estilo (0.12.0, diseño «Galería»)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 15. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «me lo esperaba más bonito y mejor organizado, incluso algún video de ejemplo… que la información de dentro esté mejor
-- estructurada e incluso oculta y que sea como desplegable». Cada estilo enseña 1-3 clips de 5 s, sin sonido, sacados de piezas
-- suyas ya editadas. Los clips son de Moha: van a un cubo PRIVADO (nunca al repositorio, que es público), con enlaces firmados
-- que pide la app, y solo los ven los miembros de ese espacio. Los sube y los borra solo el editor automático.

-- ================================================================== 1. la ficha corta de cada estilo
-- Una línea, «cuándo» (si el archivo no lo trae) y sus rasgos («Plano fijo», «Subtítulos 64 px»…). La pone el editor
-- automático (al crear un estilo, o la primera vez con `estilos-semilla`); la sincronización de los archivos no la toca.
alter table estilos add column if not exists ficha jsonb not null default '{}'::jsonb check (jsonb_typeof(ficha) = 'object' and pg_column_size(ficha) < 20000);

-- ================================================================== 2. los vídeos de ejemplo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('estilos-ejemplos', 'estilos-ejemplos', false, 5242880, array['video/mp4', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists estilo_ejemplos (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  estilo_clave text not null check (estilo_clave ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  video       text not null check (length(video) <= 300),          -- ruta en el cubo: <espacio>/<clave>/<id>.mp4
  poster      text not null default '' check (length(poster) <= 300),
  titulo      text not null default '' check (length(titulo) <= 200),   -- el título de la pieza de la que sale (nunca el nombre del archivo)
  detalle     text not null default '' check (length(detalle) <= 200),
  pieza_id    uuid references piezas(id) on delete set null,
  bytes       integer not null default 0 check (bytes >= 0),
  orden       integer not null default 0,
  creado      timestamptz not null default now()
);
create index if not exists estilo_ejemplos_estilo on estilo_ejemplos(espacio_id, estilo_clave, orden);

alter table estilo_ejemplos enable row level security;
drop policy if exists estilo_ejemplos_ver on estilo_ejemplos;
create policy estilo_ejemplos_ver on estilo_ejemplos for select using (coalesce(mi_rol(espacio_id) is not null, false));
revoke all on estilo_ejemplos from anon;
revoke insert, update, delete, truncate on estilo_ejemplos from authenticated;
grant select on estilo_ejemplos to authenticated;
grant all on estilo_ejemplos to service_role;

-- Los archivos: los lee quien es miembro del espacio de la primera carpeta (con un enlace firmado de la app)
drop policy if exists estilos_ejemplos_ver on storage.objects;
create policy estilos_ejemplos_ver on storage.objects for select to authenticated
  using (bucket_id = 'estilos-ejemplos' and soy_miembro_de(split_part(name, '/', 1)));

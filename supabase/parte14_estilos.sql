-- Estudio de contenido · parte 14 · Estilos de edición, paso E1 (0.11.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 13b. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «Sí, empieza con los estilos». Propuesta en la bóveda: «Propuesta - Estilos de edición».
-- La FUENTE de cada estilo sigue siendo su archivo de la bóveda (skills editar-reel y editar-video-youtube, carpeta
-- `estilos/`). El editor automático del dueño los sube aquí cuando cambian; el Estudio solo los enseña y deja elegirlos.
-- En E1 nada vuelve a los archivos. Lo de E2 (vídeos de ejemplo y «afinado») irá en tablas aparte: `estilo_ejemplos` y
-- `estilo_afinado`, colgadas de `estilos.id`.

-- ================================================================== 1. los estilos de cada espacio
create table if not exists estilos (
  id            uuid primary key default gen_random_uuid(),
  espacio_id    uuid not null references espacios(id) on delete cascade,
  clave         text not null check (clave ~ '^[a-z0-9][a-z0-9-]{0,39}$'),   -- la que lleva `piezas.estilo` (p. ej. natural, testimonio)
  formato       text not null check (formato in ('vertical', 'largo')),
  nombre        text not null check (length(nombre) between 1 and 80),
  descripcion   text not null default '' check (length(descripcion) <= 2000),
  cuando        text not null default '' check (length(cuando) <= 2000),     -- «Cuándo elegirlo», si el archivo lo trae
  contenido_md  text not null default '' check (length(contenido_md) <= 200000),
  secciones     jsonb not null default '{}'::jsonb check (pg_column_size(secciones) < 300000),   -- {"montaje": "…", "reglas": [{texto, fecha, origen, cita}]}
  n_reglas      integer not null default 0 check (n_reglas >= 0),
  hash          text not null default '',
  origen_ruta   text not null default '' check (length(origen_ruta) <= 300),  -- ruta del archivo dentro de las skills (informativa)
  estado        text not null default 'activo' check (estado in ('activo', 'borrador', 'archivado')),
  actualizado   timestamptz not null default now(),
  unique (espacio_id, clave)
);
create index if not exists estilos_espacio on estilos(espacio_id, formato) where estado = 'activo';

alter table estilos enable row level security;
drop policy if exists estilos_ver on estilos;
create policy estilos_ver on estilos for select using (coalesce(mi_rol(espacio_id) is not null, false));
revoke all on estilos from anon;
revoke insert, update, delete, truncate on estilos from authenticated;
grant select on estilos to authenticated;
grant all on estilos to service_role;   -- el editor automático (clave secreta)

-- ================================================================== 2. el estilo por defecto de cada canal (uno vertical y uno largo)
alter table canales add column if not exists estilo_vertical text check (estilo_vertical is null or estilo_vertical ~ '^[a-z0-9][a-z0-9-]{0,39}$');
alter table canales add column if not exists estilo_largo text check (estilo_largo is null or estilo_largo ~ '^[a-z0-9][a-z0-9-]{0,39}$');

-- Solo el dueño, y solo con un estilo activo del espacio de ese formato (o ninguno)
create or replace function estilo_por_defecto(p_canal uuid, p_formato text, p_clave text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c canales;
begin
  select * into c from canales where id = p_canal;
  if not found then raise exception 'No existe ese canal.'; end if;
  if not coalesce(mi_rol(c.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño elige el estilo por defecto de un canal'); end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501'; end if;
  if p_formato not in ('vertical', 'largo') then raise exception 'Formato: vertical o largo.'; end if;
  if nullif(p_clave, '') is not null and not exists (select 1 from estilos where espacio_id = c.espacio_id and clave = p_clave and formato = p_formato and estado = 'activo') then
    raise exception 'Ese estilo no existe en el espacio (o no es de ese formato).'; end if;
  if p_formato = 'vertical' then update canales set estilo_vertical = nullif(p_clave, '') where id = p_canal;
  else update canales set estilo_largo = nullif(p_clave, '') where id = p_canal; end if;
end $$;
revoke execute on function estilo_por_defecto(uuid, text, text) from public, anon;
grant execute on function estilo_por_defecto(uuid, text, text) to authenticated;

-- El conector (parte 12) puede leerlos; escribirlos, solo el editor automático (clave del trabajador).

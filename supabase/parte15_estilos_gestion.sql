-- Estudio de contenido · parte 15 · Gestionar los estilos desde el Estudio, paso E-G (0.12.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 14. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «habría que tener un apartado de "Crear estilo" donde se le pasa uno o varios vídeos de referencia para que haga el
-- análisis y se cree un nuevo estilo de edición. Además que se pueda modificar los nombres o eliminar los estilos actuales o
-- mejorarlos o modificarlos con nuevos vídeos».
-- Cada acción es una PETICIÓN: la crea el dueño desde la app y la hace el editor automático de su ordenador, que cambia el
-- archivo del estilo en la bóveda (la única fuente) y vuelve a subir los estilos. Nada se borra: archivar mueve el archivo.

create table if not exists estilos_peticiones (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  accion      text not null check (accion in ('crear', 'mejorar', 'renombrar', 'editar', 'archivar', 'recuperar', 'duplicar', 'aprobar', 'aceptar', 'descartar')),
  clave       text check (clave is null or clave ~ '^[a-z0-9][a-z0-9-]{0,39}$'),   -- el estilo (todas menos «crear»)
  datos       jsonb not null default '{}'::jsonb check (pg_column_size(datos) < 60000),
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'en_marcha', 'hecha', 'error')),
  pasos       jsonb not null default '[]'::jsonb check (jsonb_typeof(pasos) = 'array' and pg_column_size(pasos) < 60000),
  resultado   jsonb not null default '{}'::jsonb check (pg_column_size(resultado) < 400000),   -- p. ej. la propuesta de «mejorar» (antes y después)
  error       text not null default '' check (length(error) <= 2000),
  creado_por  uuid references auth.users(id) on delete set null,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists estilos_peticiones_abiertas on estilos_peticiones(espacio_id, estado) where estado in ('pendiente', 'en_marcha');
create index if not exists estilos_peticiones_espacio on estilos_peticiones(espacio_id, creado desc);

alter table estilos_peticiones enable row level security;
drop policy if exists estilos_peticiones_ver on estilos_peticiones;
create policy estilos_peticiones_ver on estilos_peticiones for select using (coalesce(mi_rol(espacio_id) = 'dueno', false));
revoke all on estilos_peticiones from anon;
revoke insert, update, delete, truncate on estilos_peticiones from authenticated;
grant select on estilos_peticiones to authenticated;
grant all on estilos_peticiones to service_role;   -- el editor automático (clave secreta)

-- Vídeos de referencia: enlaces https de YouTube, Instagram o TikTok (de 0 a 5) y, si se quiere, una carpeta de Drive
create or replace function _videos_ok(d jsonb) returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_typeof(d -> 'videos'), 'array') = 'array'
     and jsonb_array_length(coalesce(d -> 'videos', '[]')) <= 5
     and not exists (select 1 from jsonb_array_elements(coalesce(d -> 'videos', '[]')) v
                     where jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 500
                        or (v #>> '{}') !~ '^https://([a-z0-9-]+\.)*(youtube\.com|youtu\.be|instagram\.com|tiktok\.com)/\S*$')
     and (d ->> 'carpeta' is null or (d ->> 'carpeta') ~ '^[^/\\.][^/\\]{0,79}$')
     and (jsonb_array_length(coalesce(d -> 'videos', '[]')) > 0 or nullif(d ->> 'carpeta', '') is not null)
     and length(coalesce(d ->> 'nota', '')) <= 2000
$$;

create or replace function pedir_estilo(p_espacio uuid, p_accion text, p_clave text, p_datos jsonb) returns estilos_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare e estilos; pr estilos_peticiones; d jsonb := coalesce(p_datos, '{}'::jsonb); n text := trim(coalesce(p_datos ->> 'nombre', '')); orig estilos_peticiones;
begin
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then perform _sin_permiso('solo el dueño gestiona los estilos'); end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501'; end if;
  if p_accion is null or p_accion not in ('crear', 'mejorar', 'renombrar', 'editar', 'archivar', 'recuperar', 'duplicar', 'aprobar', 'aceptar', 'descartar') then
    raise exception 'No conozco esa acción.'; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'Datos no válidos.'; end if;
  if p_accion = 'crear' then
    if d ->> 'formato' not in ('vertical', 'largo') or d ->> 'formato' is null then raise exception 'Elige el tipo: vertical o largo.'; end if;
    if length(n) not between 2 and 60 then raise exception 'Ponle un nombre (de 2 a 60 letras).'; end if;
    if not _videos_ok(d) then raise exception 'Pon de 1 a 5 enlaces de YouTube, Instagram o TikTok, o la carpeta de Drive.'; end if;
    if (select count(*) from estilos_peticiones where espacio_id = p_espacio and accion = 'crear' and estado in ('pendiente', 'en_marcha')) >= 3 then
      raise exception 'Ya hay 3 estilos creándose: espera a que acabe alguno.'; end if;
    p_clave := null;
  else
    select * into e from estilos where espacio_id = p_espacio and clave = p_clave;
    if not found then raise exception 'Ese estilo no existe.'; end if;
    if p_accion in ('mejorar', 'renombrar', 'editar', 'archivar', 'duplicar') and e.estado = 'archivado' then raise exception 'Ese estilo está archivado: recupéralo antes.'; end if;
    if p_accion = 'recuperar' and e.estado <> 'archivado' then raise exception 'Ese estilo no está archivado.'; end if;
    if p_accion = 'aprobar' and e.estado <> 'borrador' then raise exception 'Ese estilo no es un borrador.'; end if;
    if p_accion = 'mejorar' and not _videos_ok(d) then raise exception 'Pon de 1 a 5 enlaces de YouTube, Instagram o TikTok, o la carpeta de Drive.'; end if;
    if p_accion in ('renombrar', 'duplicar') and length(n) not between 2 and 60 then raise exception 'Ponle un nombre (de 2 a 60 letras).'; end if;
    if p_accion = 'editar' and (length(coalesce(d ->> 'descripcion', '')) not between 1 and 2000 or length(coalesce(d ->> 'montaje', '')) not between 1 and 30000) then
      raise exception 'La descripción y «Cómo se edita» no pueden quedar vacíos.'; end if;
    if p_accion in ('aceptar', 'descartar') then
      begin select * into orig from estilos_peticiones where id = (d ->> 'peticion')::uuid and espacio_id = p_espacio;
      exception when invalid_text_representation then raise exception 'Propuesta no válida.'; end;
      if orig.id is null or orig.accion <> 'mejorar' or orig.clave is distinct from p_clave or orig.estado <> 'hecha' or orig.resultado ->> 'propuesta' is null then
        raise exception 'No hay propuesta que aceptar o descartar.'; end if;
      if orig.resultado ->> 'decision' is not null then raise exception 'Esa propuesta ya está decidida.'; end if;
      d := jsonb_build_object('peticion', orig.id);
    end if;
    if exists (select 1 from estilos_peticiones where espacio_id = p_espacio and clave = p_clave and estado in ('pendiente', 'en_marcha')) then
      raise exception 'Ya hay un cambio en marcha en este estilo: espera a que acabe.'; end if;
  end if;
  -- Solo lo que vale de cada acción (nada más entra en el archivo ni en el análisis)
  d := case p_accion
         when 'crear' then jsonb_strip_nulls(jsonb_build_object('formato', d ->> 'formato', 'nombre', n, 'videos', coalesce(d -> 'videos', '[]'), 'carpeta', nullif(d ->> 'carpeta', ''), 'nota', nullif(d ->> 'nota', '')))
         when 'mejorar' then jsonb_strip_nulls(jsonb_build_object('videos', coalesce(d -> 'videos', '[]'), 'carpeta', nullif(d ->> 'carpeta', ''), 'nota', nullif(d ->> 'nota', '')))
         when 'renombrar' then jsonb_build_object('nombre', n)
         when 'duplicar' then jsonb_build_object('nombre', n)
         when 'editar' then jsonb_build_object('descripcion', d ->> 'descripcion', 'montaje', d ->> 'montaje')
         when 'aceptar' then d when 'descartar' then d
         else '{}'::jsonb end;
  insert into estilos_peticiones (espacio_id, accion, clave, datos, creado_por) values (p_espacio, p_accion, p_clave, d, auth.uid()) returning * into pr;
  return pr;
end $$;
revoke execute on function pedir_estilo(uuid, text, text, jsonb) from public, anon;
grant execute on function pedir_estilo(uuid, text, text, jsonb) to authenticated;
revoke execute on function _videos_ok(jsonb) from public, anon;
grant execute on function _videos_ok(jsonb) to authenticated;

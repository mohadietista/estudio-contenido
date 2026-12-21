-- Estudio de contenido · parte 12 · Conector por persona (fase 3, 0.9.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 11, y SOLO cuando se active el conector (paso 0 de
-- docs/CONECTOR.md): el día de las claves de firma y del servidor OAuth. Es repetible. Luego, pruebas_rls.sql.
--
-- Por qué: el token que da el servidor OAuth de Supabase a la IA de una persona es un token normal de esa persona (con un
-- `client_id` de más). No se puede atar solo al conector ni limitarlo con ámbitos. Así que, cuando el token es de un
-- conector, aquí se cierra lo que una IA nunca debe hacer, aunque la persona sí pueda en la app:
--   · equipo y permisos, espacios, canales y reparto, invitaciones (aceptarlas también: eso lo hace la persona en la app);
--   · sacar de la papelera, aprobar, rellenar la semana, ordenar la cola, reintentar a Claude;
--   · escribir mensajes «a Claude» (el Claude del editor automático lo usa solo el dueño desde la app);
--   · escribir directamente en las tablas de equipo y configuración.
-- Y se apunta cada uso del conector en `conector_uso` (quién, qué herramienta, cuándo), que cada persona ve de sí misma.

-- ================================================================== 1. ¿este token es de un conector?
create or replace function es_conector() returns boolean language sql stable set search_path = public, pg_temp as $$
  select coalesce(nullif(auth.jwt() ->> 'client_id', ''), '') <> '';
$$;

-- ================================================================== 2. el filtro de antes de cada petición (PostgREST)
-- PostgREST lo llama antes de cada petición a la API (db_pre_request). Solo actúa si el token es de un conector: para la
-- app y el trabajador no hace nada. Tiene que ser rápido y no fallar nunca por otra cosa.
create or replace function conector_filtro() returns void language plpgsql stable set search_path = public, pg_temp as $$
declare
  ruta text := coalesce(current_setting('request.path', true), '');
  metodo text := upper(coalesce(current_setting('request.method', true), 'GET'));
begin
  if not es_conector() then return; end if;
  if ruta ~ '^/rpc/(invitar|cambiar_rol|cambiar_permisos|quitar_miembro|crear_espacio|guardar_espacio|crear_canal|guardar_canal|archivar_canal|sacar_de_papelera|reintentar_claude|aceptar_invitacion|rechazar_invitacion|aceptar_invitaciones|aprobar|rellenar_semana|ordenar_cola|metricas_limpiar)$'
  then
    raise exception 'El conector no puede hacer eso: hazlo desde la app del Estudio' using errcode = '42501';
  end if;
  if metodo <> 'GET' and metodo <> 'HEAD' and ruta ~ '^/(espacios|miembros|perfiles|canales|altas_permitidas|piezas_historial|editor_estado|editor_latido|ediciones|metricas_piezas|metricas_cuenta|conector_uso)(/|$)'
  then
    raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501';
  end if;
end $$;
-- PostgREST lo ejecuta con el rol de la petición: por eso lo pueden ejecutar anon y authenticated (solo lee el token).
revoke execute on function conector_filtro() from public;
grant execute on function conector_filtro() to anon, authenticated, service_role;   -- también la clave del trabajador (21-12-2026)
grant execute on function es_conector() to anon, authenticated, service_role;
-- Activarlo para la API (si ya hubiera otro db_pre_request, juntarlos en una sola función antes de pasar esto)
alter role authenticator set pgrst.db_pre_request = 'public.conector_filtro';
notify pgrst, 'reload config';

-- ================================================================== 3. mensajes: el conector no escribe «a Claude»
drop policy if exists mensajes_conector_sin_claude on mensajes;
create policy mensajes_conector_sin_claude on mensajes as restrictive for insert
  with check (not (coalesce(es_conector(), false) and coalesce(a_claude, false)));

-- ================================================================== 4. registro de uso del conector
create table if not exists conector_uso (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id   text check (client_id is null or length(client_id) <= 200),
  herramienta text not null check (length(herramienta) between 1 and 60),
  ok          boolean not null default true,
  creado      timestamptz not null default now()
);
create index if not exists conector_uso_usuario on conector_uso(usuario_id, creado desc);
alter table conector_uso enable row level security;
drop policy if exists conector_uso_ver on conector_uso;
create policy conector_uso_ver on conector_uso for select using (usuario_id = auth.uid());
revoke all on conector_uso from anon;
revoke insert, update, delete, truncate on conector_uso from authenticated;
grant select on conector_uso to authenticated;

-- Lo llama la función «mcp» tras cada herramienta. Solo apunta si el token es de un conector, y de esa persona.
-- Retención: 90 días (lo viejo de esa persona se borra al apuntar).
create or replace function conector_apuntar(p_herramienta text, p_ok boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not es_conector() then return; end if;
  insert into conector_uso (usuario_id, client_id, herramienta, ok)
    values (auth.uid(), left(auth.jwt() ->> 'client_id', 200), left(coalesce(p_herramienta, '?'), 60), coalesce(p_ok, true));
  delete from conector_uso where usuario_id = auth.uid() and creado < now() - interval '90 days';
end $$;
revoke execute on function conector_apuntar(text, boolean) from public, anon;
grant execute on function conector_apuntar(text, boolean) to authenticated;

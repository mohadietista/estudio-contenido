-- Estudio de contenido · parte 10: seguridad y datos que se pueden recuperar (0.6.0, 21-12-2026).
-- Migración sobre las partes 1 a 9. Se puede ejecutar dos veces sin romper nada.
-- Moha (21-12-2026): «que no sea hackeable que no tenga riesgo a caerse.. incluso en caso de falla que los datos se puedan
-- recuperar bien». Sale de la auditoría de seguridad del 21-12 (hallazgos C1 a L10; la nota está en la bóveda, no aquí).
-- Después de ejecutarla hay que activar el hook de altas en el panel de Supabase (Authentication → Hooks): ver el informe.

-- ================================================================== C1 · registro cerrado
-- Solo se puede crear una cuenta con una invitación pendiente en `miembros` o con un correo de esta lista cerrada.
-- La lista también dice quién puede crear espacios nuevos (además de quien ya es dueño de alguno).
create table if not exists altas_permitidas (
  email                text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  puede_crear_espacio  boolean not null default false,
  creado               timestamptz not null default now()
);
alter table altas_permitidas enable row level security;   -- sin políticas: nadie la lee ni la cambia desde la app
revoke all on altas_permitidas from anon, authenticated;

-- Hook «Before User Created» de Supabase Auth (se activa en el panel). Devuelve {} para dejar crear la cuenta o un error 403.
create or replace function hook_antes_de_crear_usuario(event jsonb) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare correo text := lower(trim(coalesce(event #>> '{user,email}', '')));
begin
  if correo <> '' and (exists (select 1 from miembros where email = correo and usuario_id is null)
                       or exists (select 1 from altas_permitidas where email = correo)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'Este Estudio es solo por invitación. Pide a quien te invita que te añada con este correo.'));
end $$;
revoke execute on function hook_antes_de_crear_usuario(jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.hook_antes_de_crear_usuario(jsonb) to supabase_auth_admin';
    execute 'grant select on public.miembros, public.altas_permitidas to supabase_auth_admin';
  end if;
end $$;

-- Crear espacios: solo quien ya es dueño de alguno o está en la lista con «puede_crear_espacio»
create or replace function crear_espacio(p_nombre text) returns espacios language plpgsql security definer set search_path = public, pg_temp as $$
declare e espacios; u record;
begin
  if auth.uid() is null then perform _sin_permiso('entra primero'); end if;
  select email, coalesce((select nombre from perfiles where id = auth.uid()), split_part(email, '@', 1)) as nombre into u from auth.users where id = auth.uid();
  if not coalesce(exists (select 1 from miembros where usuario_id = auth.uid() and rol = 'dueno')
                  or exists (select 1 from altas_permitidas where email = lower(u.email) and puede_crear_espacio), false) then
    perform _sin_permiso('crear espacios está cerrado: pide que te inviten');
  end if;
  insert into espacios (nombre) values (left(coalesce(nullif(trim(p_nombre), ''), 'Mi espacio'), 80)) returning * into e;
  insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos) values (e.id, auth.uid(), lower(u.email), left(u.nombre, 80), 'dueno', permisos_defecto('dueno'));
  return e;
end $$;

-- ================================================================== M1 · unirse a un espacio, siempre aceptando
-- Antes, invitar a un correo con cuenta lo unía al momento (y al entrar se unía solo). Ahora la invitación queda pendiente
-- hasta que esa persona la acepta en la app.
create or replace function invitar(p_espacio uuid, p_email text, p_rol text, p_nombre text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare correo text := lower(trim(p_email));
begin
  if mi_rol(p_espacio) is distinct from 'dueno' then perform _sin_permiso('solo el dueño invita'); end if;
  if correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(correo) > 254 then raise exception 'Ese correo no parece válido.'; end if;
  if p_rol not in ('dueno', 'editor', 'colaborador') then raise exception 'Rol desconocido.'; end if;
  insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values (p_espacio, null, correo, left(coalesce(nullif(trim(p_nombre), ''), split_part(correo, '@', 1)), 80), p_rol, permisos_defecto(p_rol));
exception when unique_violation then raise exception 'Esa persona ya está en el espacio.';
end $$;

create or replace function al_crear_usuario() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin   -- solo el perfil: unirse a un espacio es aceptando la invitación en la app (M1)
  insert into perfiles (id, nombre, email) values (new.id, left(split_part(new.email, '@', 1), 80), lower(new.email)) on conflict (id) do nothing;
  return new;
end $$;

-- La versión 0.5 de la app la llama al entrar: ya no une a nadie
create or replace function aceptar_invitaciones() returns void language sql security definer set search_path = public, pg_temp as $$ select; $$;

create or replace function invitaciones_pendientes() returns table (miembro_id uuid, espacio_id uuid, espacio text, rol text, invita text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.espacio_id, e.nombre, m.rol,
    (select string_agg(d.nombre, ', ') from miembros d where d.espacio_id = m.espacio_id and d.rol = 'dueno' and d.usuario_id is not null)
  from miembros m join espacios e on e.id = m.espacio_id
  where m.usuario_id is null and auth.uid() is not null
    and m.email = lower((select email from auth.users where id = auth.uid()))
    and not exists (select 1 from miembros x where x.espacio_id = m.espacio_id and x.usuario_id = auth.uid());
$$;

create or replace function aceptar_invitacion(p_miembro uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update miembros set usuario_id = auth.uid()
  where id = p_miembro and usuario_id is null and auth.uid() is not null
    and email = lower((select email from auth.users where id = auth.uid()))
    and not exists (select 1 from miembros x where x.espacio_id = miembros.espacio_id and x.usuario_id = auth.uid());
  if not found then raise exception 'Esa invitación no es tuya o ya no está.'; end if;
end $$;

create or replace function rechazar_invitacion(p_miembro uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from miembros where id = p_miembro and usuario_id is null and auth.uid() is not null
    and email = lower((select email from auth.users where id = auth.uid()));
  if not found then raise exception 'Esa invitación no es tuya o ya no está.'; end if;
end $$;

-- ================================================================== H4 · papelera, historial y nada que se borre en cascada
alter table piezas add column if not exists borrado timestamptz;          -- en la papelera desde…; el trabajador la purga a los 30 días
create index if not exists piezas_papelera on piezas(espacio_id, borrado) where borrado is not null;

-- Lo que está en la papelera no lo ve nadie salvo el dueño (que lo ve en «Papelera», en Ajustes)
drop policy if exists pieza_ver on piezas;
create policy pieza_ver on piezas for select using (
  case when borrado is not null then coalesce(mi_rol(espacio_id) = 'dueno', false)
       else coalesce(mi_rol(espacio_id) is not null and (asignado_a = auth.uid() or creado_por = auth.uid() or tiene_permiso(espacio_id, 'ver_todas_las_piezas')), false) end);
drop policy if exists pieza_borrar on piezas;   -- ya no se borra a mano: a la papelera (y la purga la hace el trabajador)
revoke delete on piezas from authenticated;
create or replace function puede_ver_pieza(pid uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(exists (select 1 from piezas p where p.id = pid and p.borrado is null and mi_rol(p.espacio_id) is not null
                 and (p.asignado_a = auth.uid() or p.creado_por = auth.uid() or tiene_permiso(p.espacio_id, 'ver_todas_las_piezas'))), false);
$$;
-- Las acciones no tocan lo que está en la papelera
create or replace function _pieza(pid uuid) returns piezas language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas;
begin
  select * into p from piezas where id = pid for update; if not found then raise exception 'Esa pieza ya no existe.'; end if;
  if p.borrado is not null then raise exception 'Esa pieza está en la papelera: sácala primero.'; end if;
  return p;
end $$;

create or replace function a_la_papelera(p_pieza uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza);
begin
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño borra'); end if;
  perform _accion(); update piezas set borrado = now() where id = p_pieza;
end $$;
create or replace function sacar_de_papelera(p_pieza uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas;
begin
  select * into p from piezas where id = p_pieza; if not found then raise exception 'Esa pieza ya no existe.'; end if;
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño recupera piezas'); end if;
  perform _accion(); update piezas set borrado = null where id = p_pieza;
end $$;

-- El calendario no enseña lo que está en la papelera
drop function if exists calendario(uuid, date, date);
create function calendario(p_espacio uuid, p_desde date, p_hasta date)
returns table (id uuid, titulo text, formato text, fase text, fecha date, hora text, redes text[], asignado_a uuid, asignado_claude boolean, canal_id uuid, puede_abrir boolean, puede_mover boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if mi_rol(p_espacio) is null then perform _sin_permiso('no eres de este espacio'); end if;
  return query select p.id, p.titulo, p.formato, p.fase, p.fecha, p.hora, p.redes, p.asignado_a, p.asignado_claude, p.canal_id,
    coalesce(p.asignado_a = auth.uid() or p.creado_por = auth.uid() or tiene_permiso(p_espacio, 'ver_todas_las_piezas'), false),
    tiene_permiso(p_espacio, 'editar_calendario')
  from piezas p where p.espacio_id = p_espacio and p.borrado is null and p.fecha between p_desde and p_hasta order by p.fecha, p.hora;
end $$;

-- Rellenar la semana no cuenta lo que está en la papelera
create or replace function rellenar_semana(p_espacio uuid, p_lunes date, p_canal uuid default null) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare i int; f date; regla jsonb; n int := 0; quien uuid; c record;
  dias text[] := array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
begin
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then perform _sin_permiso('solo el dueño rellena la semana'); end if;
  if p_canal is not null and not exists (select 1 from canales where id = p_canal and espacio_id = p_espacio and activo) then
    raise exception 'Ese canal no es de este espacio o está archivado.'; end if;
  for c in
    select k.id, k.nombre, k.plataforma, k.reparto from canales k where k.espacio_id = p_espacio and k.activo and (p_canal is null or k.id = p_canal)
    union all
    select null, null, null, e.reparto from espacios e where e.id = p_espacio and p_canal is null and not exists (select 1 from canales where espacio_id = p_espacio and activo)
  loop
    for i in 0..6 loop
      f := p_lunes + i;
      regla := coalesce(c.reparto -> (i + 1)::text, c.reparto -> 'defecto');
      continue when regla is null;
      continue when exists (select 1 from piezas where espacio_id = p_espacio and fecha = f and canal_id is not distinct from c.id and borrado is null);
      quien := case when regla ->> 'tipo' = 'persona' then (select usuario_id from miembros where espacio_id = p_espacio and usuario_id::text = regla ->> 'usuario_id') end;
      insert into piezas (espacio_id, canal_id, titulo, formato, fase, fecha, hora, redes, asignado_a, asignado_claude, creado_por)
      values (p_espacio, c.id, 'Pieza principal del ' || dias[i + 1] || coalesce(' · ' || c.nombre, ''),
        case when c.plataforma = 'youtube' then 'largo' else 'reel' end, 'idea', f, '20:00',
        case c.plataforma when 'youtube' then '{youtube}' when 'instagram' then '{instagram}' when 'tiktok' then '{tiktok}' when 'otra' then '{}' else '{instagram,shorts}' end::text[],
        quien, regla ->> 'tipo' = 'claude', auth.uid());
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- Borrar una cuenta ya no se lleva sus mensajes (antes, «on delete cascade»): quedan sin autor
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.mensajes'::regclass and contype = 'f'
    and conkey = array[(select attnum from pg_attribute where attrelid = 'public.mensajes'::regclass and attname = 'autor_id')];
  if c is not null and (select confdeltype from pg_constraint where conname = c and conrelid = 'public.mensajes'::regclass) <> 'n' then
    execute format('alter table mensajes drop constraint %I', c);
    alter table mensajes add constraint mensajes_autor_id_fkey foreign key (autor_id) references auth.users(id) on delete set null;
  end if;
end $$;
alter table mensajes drop constraint if exists mensajes_autor_o_claude;   -- la regla «sin autor, solo Claude» ya la pone la política al escribir

-- Historial de cada cambio de una pieza (quién, cuándo, desde dónde y qué valía antes)
create table if not exists piezas_historial (
  id          bigint generated always as identity primary key,
  pieza_id    uuid not null,
  espacio_id  uuid not null references espacios(id) on delete cascade,
  cuando      timestamptz not null default now(),
  quien       uuid,                       -- auth.uid(); vacío = el trabajador o el editor de SQL
  como        text not null,              -- app · accion · trabajador · borrado
  antes       jsonb not null,             -- los campos que cambiaron, con su valor anterior (en un borrado, la fila entera)
  despues     jsonb not null default '{}'::jsonb
);
create index if not exists piezas_historial_pieza on piezas_historial(pieza_id, cuando desc);
alter table piezas_historial enable row level security;
drop policy if exists historial_ver on piezas_historial;
create policy historial_ver on piezas_historial for select using (coalesce(mi_rol(espacio_id) = 'dueno', false));
revoke insert, update, delete on piezas_historial from anon, authenticated;

create or replace function piezas_apuntar() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a jsonb; d jsonb; antes jsonb := '{}'::jsonb; despues jsonb := '{}'::jsonb; k text;
  como text := case when auth.uid() is null then 'trabajador' when coalesce(current_setting('estudio.accion', true), '') = '1' then 'accion' else 'app' end;
begin
  if tg_op = 'DELETE' then
    insert into piezas_historial (pieza_id, espacio_id, quien, como, antes) values (old.id, old.espacio_id, auth.uid(), 'borrado', to_jsonb(old));
    return old;
  end if;
  a := to_jsonb(old); d := to_jsonb(new);
  for k in select jsonb_object_keys(d) loop
    continue when k in ('actualizado');
    if a -> k is distinct from d -> k then antes := antes || jsonb_build_object(k, a -> k); despues := despues || jsonb_build_object(k, d -> k); end if;
  end loop;
  if antes <> '{}'::jsonb then
    insert into piezas_historial (pieza_id, espacio_id, quien, como, antes, despues) values (new.id, new.espacio_id, auth.uid(), como, antes, despues);
  end if;
  return new;
end $$;
drop trigger if exists piezas_historial on piezas;
create trigger piezas_historial after update or delete on piezas for each row execute function piezas_apuntar();

-- versiones y correcciones llevan su espacio (para el tiempo real filtrado por espacio, H3/L3); sale de la pieza
alter table versiones add column if not exists espacio_id uuid references espacios(id) on delete cascade;
alter table correcciones add column if not exists espacio_id uuid references espacios(id) on delete cascade;
update versiones v set espacio_id = p.espacio_id from piezas p where p.id = v.pieza_id and v.espacio_id is null;
update correcciones c set espacio_id = p.espacio_id from piezas p where p.id = c.pieza_id and c.espacio_id is null;
create or replace function espacio_de_la_pieza() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin new.espacio_id := (select espacio_id from piezas where id = new.pieza_id); return new; end $$;
drop trigger if exists versiones_espacio on versiones;
create trigger versiones_espacio before insert or update of pieza_id on versiones for each row execute function espacio_de_la_pieza();
drop trigger if exists correcciones_espacio on correcciones;
create trigger correcciones_espacio before insert or update of pieza_id on correcciones for each row execute function espacio_de_la_pieza();

-- ================================================================== H1 · las columnas del trabajador, solo para el trabajador
-- (también contra el dueño: el trabajador monta desde bruto_ruta y borra versiones viejas por nombre)
create or replace function guardar_pieza() returns trigger language plpgsql as $$
declare accion boolean := coalesce(current_setting('estudio.accion', true), '') = '1';
begin
  if auth.uid() is null then return new; end if;   -- el trabajador (clave secreta) y el editor de SQL
  -- Lo que pone el trabajador (y la papelera), nunca directamente en la tabla, tampoco el dueño
  if not accion and (new.bruto_ruta, new.editor_dudas, new.origen, new.borrado) is distinct from (old.bruto_ruta, old.editor_dudas, old.origen, old.borrado) then
    raise exception 'Sin permiso: esos datos los pone el editor automático' using errcode = '42501';
  end if;
  if accion then return new; end if;   -- las acciones (parte 3 y siguientes) ya hacen sus comprobaciones
  if mi_rol(old.espacio_id) = 'dueno' then
    -- el dueño, en la tabla, tampoco cambia lo que llevan los botones (versión, editado, estado de la edición, cola)
    if (new.version_actual, new.editado_url, new.editar, new.editar_pedido, new.orden_edicion)
       is distinct from (old.version_actual, old.editado_url, old.editar, old.editar_pedido, old.orden_edicion) then
      raise exception 'Sin permiso: eso se cambia con los botones de la ficha' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.espacio_id, new.fase, new.fecha, new.hora, new.indicaciones, new.asignado_a, new.asignado_claude, new.bruto_url, new.editado_url, new.version_actual,
      new.creado_por, new.pieza_madre, new.publicado_url, new.editar, new.estilo, new.editar_pedido, new.orden_edicion)
     is distinct from (old.espacio_id, old.fase, old.fecha, old.hora, old.indicaciones, old.asignado_a, old.asignado_claude, old.bruto_url, old.editado_url, old.version_actual,
      old.creado_por, old.pieza_madre, old.publicado_url, old.editar, old.estilo, old.editar_pedido, old.orden_edicion)
  then raise exception 'Sin permiso: solo puedes cambiar el título, el formato, el canal, las redes, la idea y el guion de tus ideas' using errcode = '42501'; end if;
  return new;
end $$;

-- ================================================================== M2 · lo del editor, a quien ve la pieza
drop policy if exists ediciones_ver on ediciones;
create policy ediciones_ver on ediciones for select using (coalesce(puede_ver_pieza(pieza_id), false));
drop policy if exists editor_estado_ver on editor_estado;
create policy editor_estado_ver on editor_estado for select using (coalesce(tiene_permiso(espacio_id, 'ver_todas_las_piezas'), false));
-- Previas: <espacio>/<pieza>/<id>.mp4 → quien puede ver esa pieza
create or replace function puede_ver_previa(p_nombre text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(exists (select 1 from piezas p where p.id::text = split_part(p_nombre, '/', 2) and p.espacio_id::text = split_part(p_nombre, '/', 1)
                          and puede_ver_pieza(p.id)), false);
$$;
drop policy if exists previas_ver on storage.objects;
create policy previas_ver on storage.objects for select to authenticated using (bucket_id = 'previas' and puede_ver_previa(name));

-- El latido del ordenador, aparte y fuera del tiempo real (antes, cada latido recargaba todas las pestañas abiertas: H3)
create table if not exists editor_latido (
  espacio_id  uuid primary key references espacios(id) on delete cascade,
  latido      timestamptz not null default now()
);
alter table editor_latido enable row level security;
drop policy if exists latido_ver on editor_latido;
create policy latido_ver on editor_latido for select using (coalesce(mi_rol(espacio_id) is not null, false));
revoke insert, update, delete on editor_latido from anon, authenticated;

-- ================================================================== M4 · tamaños máximos (no valid: lo que ya hay se queda; vale para lo nuevo)
do $$
declare r record;
begin
  for r in select * from (values
    ('piezas', 'piezas_idea_max', 'length(idea) <= 8000'), ('piezas', 'piezas_gancho_max', 'length(guion_gancho) <= 8000'),
    ('piezas', 'piezas_desarrollo_max', 'length(guion_desarrollo) <= 60000'), ('piezas', 'piezas_cta_max', 'length(guion_cta) <= 8000'),
    ('piezas', 'piezas_indicaciones_max', 'length(indicaciones) <= 8000'), ('piezas', 'piezas_estilo_max', 'length(estilo) <= 40'),
    ('piezas', 'piezas_redes_max', 'cardinality(redes) <= 6'), ('piezas', 'piezas_dudas_max', 'length(editor_dudas) <= 8000'),
    ('versiones', 'versiones_nota_max', 'length(nota) <= 2000'), ('perfiles', 'perfiles_nombre_max', 'length(nombre) between 1 and 80'),
    ('miembros', 'miembros_nombre_max', 'length(nombre) between 1 and 80'), ('espacios', 'espacios_reparto_max', 'length(reparto::text) <= 4000'),
    ('canales', 'canales_reparto_max', 'length(reparto::text) <= 4000')) as t(tabla, nombre, regla)
  loop
    if not exists (select 1 from pg_constraint where conname = r.nombre) then
      execute format('alter table %I add constraint %I check (%s) not valid', r.tabla, r.nombre, r.regla);
    end if;
  end loop;
end $$;

-- ================================================================== M6 · el correo del perfil no se cambia desde la app
create or replace function perfiles_guardar() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then new.email := old.email; new.id := old.id; end if;
  new.nombre := left(trim(new.nombre), 80);
  return new;
end $$;
drop trigger if exists perfiles_guardar on perfiles;
create trigger perfiles_guardar before update on perfiles for each row execute function perfiles_guardar();

-- ================================================================== M7 · el bruto de un colaborador, solo antes de la revisión y en lo suyo
create or replace function subir_bruto(p_pieza uuid, p_url text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); r text := mi_rol(p.espacio_id);
begin
  if not coalesce(r = 'dueno'
      or (r = 'colaborador' and fase_orden(p.fase) < fase_orden('para_revisar') and (p.creado_por = auth.uid() or p.asignado_a = auth.uid()))
      or (r = 'editor' and p.asignado_a = auth.uid()), false) then
    perform _sin_permiso('no puedes subir el bruto de esta pieza'); end if;
  if nullif(p_url, '') is not null and (p_url !~* '^https://' or length(p_url) > 2000) then raise exception 'El enlace tiene que empezar por https://'; end if;
  perform _accion();
  update piezas set bruto_url = nullif(p_url, ''),
    fase = case when nullif(p_url, '') is not null and fase_orden(fase) < fase_orden('grabado') then 'grabado' else fase end where id = p_pieza;
end $$;

-- ================================================================== L1 y L2 · nada para anónimos y search_path fijo
-- L2: todas las funciones security definer de public, con search_path = public, pg_temp
do $$ declare f record; begin
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef loop
    execute format('alter function %s set search_path = public, pg_temp', f.firma);
  end loop;
end $$;
-- L1: EXECUTE de PUBLIC y anon fuera; a authenticated, las que la app llama; las internas, a nadie
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
revoke execute on function _sin_permiso(text), _accion(), _pieza(uuid), _dueno_del_miembro(uuid), _reparto_limpio(uuid, jsonb),
  hook_antes_de_crear_usuario(jsonb) from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.hook_antes_de_crear_usuario(jsonb) to supabase_auth_admin';
  end if;
end $$;
revoke all on all tables in schema public from anon;

-- ================================================================== tiempo real: versiones y correcciones ya llevan espacio (filtro por espacio)
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'editor_latido') then
    alter publication supabase_realtime drop table public.editor_latido;
  end if;
end $$;

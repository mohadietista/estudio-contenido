-- Estudio de contenido · parte 3: acciones con reglas. La app las llama con supabase.rpc('nombre', {...}).
-- Cada función comprueba quién eres (auth.uid()), tu rol y tus permisos ANTES de cambiar nada.
-- Son «security definer»: escriben sin RLS, por eso cada una lleva sus comprobaciones. Marcan «estudio.accion»
-- para que el guardián de piezas (parte 2) las deje pasar.

create or replace function _sin_permiso(m text) returns void language plpgsql as $$
begin raise exception 'Sin permiso: %', m using errcode = '42501'; end $$;
create or replace function _accion() returns void language sql as $$ select set_config('estudio.accion', '1', true); $$;
create or replace function _pieza(pid uuid) returns piezas language plpgsql security definer set search_path = public as $$
declare p piezas;
begin select * into p from piezas where id = pid for update; if not found then raise exception 'Esa pieza ya no existe.'; end if; return p; end $$;

-- ------------------------------------------------------------------ cuentas y espacios
create or replace function aceptar_invitaciones() returns void language sql security definer set search_path = public as $$
  update miembros set usuario_id = auth.uid()
  where usuario_id is null and email = lower((select email from auth.users where id = auth.uid()))
    and not exists (select 1 from miembros x where x.espacio_id = miembros.espacio_id and x.usuario_id = auth.uid());
$$;

create or replace function crear_espacio(p_nombre text) returns espacios language plpgsql security definer set search_path = public as $$
declare e espacios; u record;
begin
  if auth.uid() is null then perform _sin_permiso('entra primero'); end if;
  select email, coalesce((select nombre from perfiles where id = auth.uid()), split_part(email, '@', 1)) as nombre into u from auth.users where id = auth.uid();
  insert into espacios (nombre) values (coalesce(nullif(trim(p_nombre), ''), 'Mi espacio')) returning * into e;
  insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos) values (e.id, auth.uid(), lower(u.email), u.nombre, 'dueno', permisos_defecto('dueno'));
  return e;
end $$;

create or replace function invitar(p_espacio uuid, p_email text, p_rol text, p_nombre text default null) returns void language plpgsql security definer set search_path = public as $$
declare correo text := lower(trim(p_email)); uid uuid;
begin
  if mi_rol(p_espacio) is distinct from 'dueno' then perform _sin_permiso('solo el dueño invita'); end if;
  if correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Ese correo no parece válido.'; end if;
  if p_rol not in ('dueno', 'editor', 'colaborador') then raise exception 'Rol desconocido.'; end if;
  select id into uid from auth.users where lower(email) = correo;
  insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values (p_espacio, uid, correo, coalesce(nullif(trim(p_nombre), ''), split_part(correo, '@', 1)), p_rol, permisos_defecto(p_rol));
exception when unique_violation then raise exception 'Esa persona ya está en el espacio.';
end $$;

create or replace function _dueno_del_miembro(p_miembro uuid) returns miembros language plpgsql security definer set search_path = public as $$
declare m miembros;
begin
  select * into m from miembros where id = p_miembro; if not found then raise exception 'No existe.'; end if;
  if mi_rol(m.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño cambia el equipo'); end if;
  return m;
end $$;

create or replace function cambiar_rol(p_miembro uuid, p_rol text) returns void language plpgsql security definer set search_path = public as $$
declare m miembros := _dueno_del_miembro(p_miembro);
begin
  if p_rol not in ('dueno', 'editor', 'colaborador') then raise exception 'Rol desconocido.'; end if;
  if m.rol = 'dueno' and p_rol <> 'dueno' and (select count(*) from miembros where espacio_id = m.espacio_id and rol = 'dueno') < 2 then
    raise exception 'El espacio tiene que tener al menos un dueño.'; end if;
  update miembros set rol = p_rol, permisos = permisos_defecto(p_rol) where id = p_miembro;  -- vuelven los permisos del rol
end $$;

create or replace function cambiar_permisos(p_miembro uuid, p_permisos jsonb) returns void language plpgsql security definer set search_path = public as $$
declare m miembros := _dueno_del_miembro(p_miembro); limpio jsonb := '{}'::jsonb; k text;
begin
  for k in select jsonb_object_keys(permisos_defecto('dueno')) loop        -- solo interruptores conocidos, y siempre sí/no
    if p_permisos ? k then limpio := limpio || jsonb_build_object(k, coalesce((p_permisos ->> k)::boolean, false)); end if;
  end loop;
  update miembros set permisos = permisos_defecto(m.rol) || permisos || limpio where id = p_miembro;
end $$;

create or replace function quitar_miembro(p_miembro uuid) returns void language plpgsql security definer set search_path = public as $$
declare m miembros := _dueno_del_miembro(p_miembro);
begin
  if m.rol = 'dueno' and (select count(*) from miembros where espacio_id = m.espacio_id and rol = 'dueno') < 2 then
    raise exception 'El espacio tiene que tener al menos un dueño.'; end if;
  perform _accion();
  update piezas set asignado_a = null where espacio_id = m.espacio_id and asignado_a = m.usuario_id;  -- sus piezas se quedan sin asignar
  delete from miembros where id = p_miembro;
end $$;

-- ------------------------------------------------------------------ calendario: todos los miembros lo ven entero, con lo justo
create or replace function calendario(p_espacio uuid, p_desde date, p_hasta date)
returns table (id uuid, titulo text, formato text, fase text, fecha date, hora text, redes text[], asignado_a uuid, asignado_claude boolean, puede_abrir boolean, puede_mover boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if mi_rol(p_espacio) is null then perform _sin_permiso('no eres de este espacio'); end if;
  return query select p.id, p.titulo, p.formato, p.fase, p.fecha, p.hora, p.redes, p.asignado_a, p.asignado_claude,
    (p.asignado_a = auth.uid() or p.creado_por = auth.uid() or tiene_permiso(p_espacio, 'ver_todas_las_piezas')),
    tiene_permiso(p_espacio, 'editar_calendario')
  from piezas p where p.espacio_id = p_espacio and p.fecha between p_desde and p_hasta order by p.fecha, p.hora;
end $$;

-- ------------------------------------------------------------------ piezas
create or replace function crear_pieza(p_espacio uuid, p_datos jsonb) returns piezas language plpgsql security definer set search_path = public as $$
declare r text := mi_rol(p_espacio); p piezas; asig uuid := nullif(p_datos ->> 'asignado_a', '')::uuid;
begin
  if r is null or r = 'editor' then perform _sin_permiso('los editores no crean piezas'); end if;
  if r = 'dueno' and asig is not null and not exists (select 1 from miembros where espacio_id = p_espacio and usuario_id = asig) then
    raise exception 'Solo se asigna a miembros del espacio.'; end if;
  insert into piezas (espacio_id, titulo, formato, redes, idea, creado_por, fase, fecha, hora, indicaciones, bruto_url, asignado_a, asignado_claude, guion_gancho, guion_desarrollo, guion_cta)
  values (p_espacio, coalesce(nullif(trim(p_datos ->> 'titulo'), ''), 'Sin título'), coalesce(p_datos ->> 'formato', 'reel'),
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_datos -> 'redes', '[]')) x), '{}'), coalesce(p_datos ->> 'idea', ''), auth.uid(),
    -- el colaborador solo crea ideas, sin fecha ni asignar
    case when r = 'dueno' then coalesce(p_datos ->> 'fase', 'idea') else 'idea' end,
    case when r = 'dueno' then nullif(p_datos ->> 'fecha', '')::date end,
    case when r = 'dueno' then nullif(p_datos ->> 'hora', '') end,
    case when r = 'dueno' then coalesce(p_datos ->> 'indicaciones', '') else '' end,
    case when r = 'dueno' then nullif(p_datos ->> 'bruto_url', '') end,
    case when r = 'dueno' and not coalesce((p_datos ->> 'asignado_claude')::boolean, false) then asig end,
    r = 'dueno' and coalesce((p_datos ->> 'asignado_claude')::boolean, false),
    coalesce(p_datos ->> 'guion_gancho', ''), coalesce(p_datos ->> 'guion_desarrollo', ''), coalesce(p_datos ->> 'guion_cta', ''))
  returning * into p;
  return p;
end $$;

create or replace function mover_pieza(p_pieza uuid, p_fecha date, p_hora text, p_cambiar_fecha boolean default true, p_cambiar_hora boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if not tiene_permiso(p.espacio_id, 'editar_calendario') then perform _sin_permiso('no puedes cambiar el calendario'); end if;
  perform _accion();
  update piezas set fecha = case when p_cambiar_fecha then p_fecha else fecha end, hora = case when p_cambiar_hora then nullif(p_hora, '') else hora end where id = p_pieza;
end $$;

create or replace function asignar(p_pieza uuid, p_usuario uuid, p_claude boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if not tiene_permiso(p.espacio_id, 'asignar_piezas') then perform _sin_permiso('no puedes asignar piezas'); end if;
  if p_usuario is not null and not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol <> 'colaborador') then
    raise exception 'Solo se asigna a un editor o al dueño.'; end if;
  perform _accion();
  update piezas set asignado_a = case when p_claude then null else p_usuario end, asignado_claude = coalesce(p_claude, false) where id = p_pieza;
end $$;

-- 20-12-2026: las comprobaciones van con coalesce(…, false): si la pieza no tiene persona asignada (la edita Claude) o
-- quien llama no es del espacio, la comparación da NULL y `if not (NULL)` NO saltaba (lo cazó pruebas_rls.sql).
create or replace function subir_bruto(p_pieza uuid, p_url text) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza); r text := mi_rol(p.espacio_id);
begin
  if not coalesce((r = 'dueno' or (r = 'colaborador' and puede_ver_pieza(p_pieza)) or (r = 'editor' and p.asignado_a = auth.uid())), false) then
    perform _sin_permiso('no puedes subir el bruto de esta pieza'); end if;
  perform _accion();
  update piezas set bruto_url = nullif(p_url, ''),
    fase = case when nullif(p_url, '') is not null and fase_orden(fase) < fase_orden('grabado') then 'grabado' else fase end where id = p_pieza;
end $$;

create or replace function subir_editado(p_pieza uuid, p_url text, p_nota text default '') returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza); r text := mi_rol(p.espacio_id);
begin
  if not coalesce((r = 'dueno' or (r = 'editor' and p.asignado_a = auth.uid())), false) then perform _sin_permiso('solo quien edita la pieza sube el editado'); end if;
  if r <> 'dueno' and fase_orden(p.fase) >= fase_orden('para_revisar') then perform _sin_permiso('está en revisión'); end if;
  if r <> 'dueno' and fase_orden(p.fase) < fase_orden('grabado') and p.bruto_url is null then raise exception 'Todavía no hay bruto.'; end if;
  if nullif(p_url, '') is null then raise exception 'Pega el enlace del editado.'; end if;
  perform _accion();
  insert into versiones (pieza_id, n, url, nota, subida_por) values (p_pieza, p.version_actual + 1, p_url, coalesce(p_nota, ''), auth.uid());
  update piezas set version_actual = p.version_actual + 1, editado_url = p_url,
    fase = case when fase_orden(fase) < fase_orden('editando') then 'editando' else fase end where id = p_pieza;
end $$;

create or replace function listo_para_revisar(p_pieza uuid) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza); r text := mi_rol(p.espacio_id);
begin
  if not coalesce((r = 'dueno' or (r = 'editor' and p.asignado_a = auth.uid())), false) then perform _sin_permiso('solo quien edita la pieza la marca lista'); end if;
  if p.editado_url is null then raise exception 'Sube primero el editado.'; end if;
  if p.fase not in ('grabado', 'editando') then raise exception 'Esta pieza no está en edición.'; end if;
  perform _accion(); update piezas set fase = 'para_revisar' where id = p_pieza;
end $$;

-- Aprobar y pedir correcciones: SOLO el dueño (no hay interruptor para esto)
create or replace function corregir(p_pieza uuid, p_lista jsonb) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza); c jsonb; n int := 0;
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño manda correcciones'); end if;
  if p.fase <> 'para_revisar' then raise exception 'Solo se corrige lo que está «Para revisar».'; end if;
  for c in select * from jsonb_array_elements(coalesce(p_lista, '[]')) loop
    if nullif(trim(c ->> 'texto'), '') is not null then
      insert into correcciones (pieza_id, version, minuto, texto, autor_id)
      values (p_pieza, p.version_actual, case when nullif(c ->> 'minuto', '') is null then null else greatest(0, round((c ->> 'minuto')::numeric))::int end, trim(c ->> 'texto'), auth.uid()); n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'Escribe al menos una corrección.'; end if;
  perform _accion(); update piezas set fase = 'editando' where id = p_pieza;
end $$;

create or replace function marcar_correccion(p_correccion uuid, p_hecha boolean) returns void language plpgsql security definer set search_path = public as $$
declare c correcciones; p piezas; r text;
begin
  select * into c from correcciones where id = p_correccion; if not found then raise exception 'No existe.'; end if;
  p := _pieza(c.pieza_id); r := mi_rol(p.espacio_id);
  if not coalesce((r = 'dueno' or (r = 'editor' and p.asignado_a = auth.uid())), false) then perform _sin_permiso('solo quien edita la pieza cierra correcciones'); end if;
  update correcciones set hecha = p_hecha, hecha_por = case when p_hecha then auth.uid() end, hecha_en = case when p_hecha then now() end where id = p_correccion;
end $$;

create or replace function aprobar(p_pieza uuid) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño aprueba'); end if;
  if p.fase <> 'para_revisar' then raise exception 'Solo se aprueba lo que está «Para revisar».'; end if;
  perform _accion(); update piezas set fase = 'listo' where id = p_pieza;
end $$;

-- Plantilla del reparto: crea la pieza principal (20:00) de cada día sin pieza, asignada según espacios.reparto
create or replace function rellenar_semana(p_espacio uuid, p_lunes date) returns int language plpgsql security definer set search_path = public as $$
declare i int; f date; regla jsonb; rep jsonb; n int := 0; quien uuid;
  dias text[] := array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
begin
  if mi_rol(p_espacio) is distinct from 'dueno' then perform _sin_permiso('solo el dueño rellena la semana'); end if;
  select reparto into rep from espacios where id = p_espacio;
  for i in 0..6 loop
    f := p_lunes + i;
    continue when exists (select 1 from piezas where espacio_id = p_espacio and fecha = f);
    regla := coalesce(rep -> (i + 1)::text, rep -> 'defecto', '{"tipo":"nadie"}');
    quien := case when regla ->> 'tipo' = 'persona' then (select usuario_id from miembros where espacio_id = p_espacio and usuario_id = (regla ->> 'usuario_id')::uuid) end;
    insert into piezas (espacio_id, titulo, formato, fase, fecha, hora, redes, asignado_a, asignado_claude, creado_por)
    values (p_espacio, 'Pieza principal del ' || dias[i + 1], 'reel', 'idea', f, '20:00', '{instagram,shorts}', quien, regla ->> 'tipo' = 'claude', auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- Las funciones internas no se llaman desde la app
revoke execute on function _sin_permiso(text), _accion(), _pieza(uuid), _dueno_del_miembro(uuid) from public, anon, authenticated;
-- Ninguna acción para visitantes sin cuenta
revoke execute on function aceptar_invitaciones(), crear_espacio(text), invitar(uuid, text, text, text), cambiar_rol(uuid, text), cambiar_permisos(uuid, jsonb),
  quitar_miembro(uuid), calendario(uuid, date, date), crear_pieza(uuid, jsonb), mover_pieza(uuid, date, text, boolean, boolean), asignar(uuid, uuid, boolean),
  subir_bruto(uuid, text), subir_editado(uuid, text, text), listo_para_revisar(uuid), corregir(uuid, jsonb), marcar_correccion(uuid, boolean),
  aprobar(uuid), rellenar_semana(uuid, date), mis_permisos(uuid) from anon;

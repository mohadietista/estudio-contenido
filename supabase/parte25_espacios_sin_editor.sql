-- ConteniOS · parte 25 · Espacios sin editor automático, guardar un texto sin pisar a otra persona y nombres (0.20.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 24. Es repetible. Luego, pruebas_rls.sql.
-- La app funciona también sin esta parte (como hasta ahora); con ella:
--   1. El reparto por defecto de un espacio es «Sin asignar» (antes, un editor automático que podía no existir).
--   2. Nada se asigna ni se manda a un editor automático que no hay: se dice cómo ponerlo.
--   3. «Rellenar con el reparto» nunca crea piezas en días pasados.
--   4. Lo que hace el ordenador principal (preguntar a Claude, sacar clips y carruseles, crear estilos) no se queda esperando para
--      siempre en un espacio que ese ordenador no atiende: se dice.
--   5. `guardar_campo`: comprueba y guarda un texto en la misma orden; si ha cambiado, no lo pisa y devuelve lo que hay.
--   6. Cambiar el nombre propio, y saber si se pueden crear espacios (para no enseñar un botón que no va a funcionar).

-- ================================================================== 1. reparto por defecto
alter table espacios alter column reparto set default '{"defecto":{"tipo":"nadie"}}'::jsonb;
update espacios set reparto = '{"defecto":{"tipo":"nadie"}}'::jsonb
  where reparto = '{"defecto":{"tipo":"claude"}}'::jsonb and editor_auto_por_defecto(id) is null;

-- ================================================================== 2. sin editor automático, no se asigna a uno
-- El disparador de la parte 13, y además: al crear, queda sin asignar; al asignar o mandar a editar, se dice qué falta.
create or replace function piezas_editor_auto() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(new.asignado_claude, false) then
    new.editor_auto_de := null;
  elsif new.editor_auto_de is null then
    new.editor_auto_de := editor_auto_por_defecto(new.espacio_id);
    if new.editor_auto_de is null then
      if tg_op = 'INSERT' then new.asignado_claude := false;
      elsif auth.uid() is not null then
        raise exception 'En este espacio no hay editor automático: instálalo en Ajustes → «Mi editor automático», o elige a una persona.';
      end if;
    end if;
  end if;
  -- A mano (sin pasar por una acción), solo el dueño cambia de quién es el editor; el trabajador (sin sesión), también
  if tg_op = 'UPDATE' and new.editor_auto_de is distinct from old.editor_auto_de and auth.uid() is not null
     and coalesce(current_setting('estudio.accion', true), '') <> '1' and coalesce(mi_rol(old.espacio_id), '') <> 'dueno'
     and coalesce(new.asignado_claude, false) then
    raise exception 'Sin permiso: el editor de la pieza se elige con «Quién edita»' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function piezas_editor_auto() from public, anon, authenticated;
-- Las que ya estaban encargadas a un editor que no existe (y sin publicar): sin asignar y fuera de la cola
update piezas set asignado_claude = false, editar = case when editar in ('pedido', 'corregir', 'espera') then null else editar end
  where asignado_claude and editor_auto_de is null and editor_auto_por_defecto(espacio_id) is null and fase <> 'publicado';

-- ================================================================== 3. rellenar la semana, nunca hacia atrás
-- La de la parte 10, con los días pasados fuera (en hora de Madrid) y sin encargar nada a un editor que no hay (lo mira el disparador)
create or replace function rellenar_semana(p_espacio uuid, p_lunes date, p_canal uuid default null) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare i int; f date; regla jsonb; n int := 0; quien uuid; c record; hoy date := (now() at time zone 'Europe/Madrid')::date;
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
      continue when f < hoy;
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
revoke execute on function rellenar_semana(uuid, date, uuid) from public, anon;
grant execute on function rellenar_semana(uuid, date, uuid) to authenticated;

-- ================================================================== 4. qué puede funcionar en cada espacio
-- «Atendido»: lo lleva el ordenador principal (el editor de siempre de un dueño, que escribe el estado de ese espacio)
create or replace function _atendido(p_espacio uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from editor_estado where espacio_id = p_espacio)
     and exists (select 1 from miembros m join editores_auto e on e.usuario_id = m.usuario_id and e.de_siempre and e.activo where m.espacio_id = p_espacio and m.rol = 'dueno');
$$;
revoke execute on function _atendido(uuid) from public, anon, authenticated;

create or replace function que_funciona(p_espacio uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if mi_rol(p_espacio) is null then perform _sin_permiso('no eres de este espacio'); end if;
  return jsonb_build_object(
    'editor', exists (select 1 from miembros m join editores_auto e on e.usuario_id = m.usuario_id and e.activo where m.espacio_id = p_espacio and m.rol <> 'colaborador'),
    'claude', _atendido(p_espacio),
    'metricas', exists (select 1 from metricas_cuenta where espacio_id = p_espacio) or exists (select 1 from metricas_piezas where espacio_id = p_espacio));
end $$;
revoke execute on function que_funciona(uuid) from public, anon;
grant execute on function que_funciona(uuid) to authenticated;

-- Lo que nadie iba a hacer no se queda «pendiente»: se dice al pedirlo (el trabajador, sin sesión, no pasa por aquí)
create or replace function _solo_si_atendido() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare e uuid := new.espacio_id;
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'mensajes' then
    if not coalesce(new.a_claude, false) then return new; end if;
    e := coalesce(e, (select espacio_id from piezas where id = new.pieza_id));
  end if;
  if not _atendido(e) then raise exception 'Eso lo hace el ordenador principal, y este espacio no tiene uno conectado.'; end if;
  return new;
end $$;
revoke execute on function _solo_si_atendido() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['mensajes', 'clips_peticiones', 'carruseles_peticiones', 'estilos_peticiones'] loop
    execute format('drop trigger if exists zz_solo_si_atendido on %I', t);
    execute format('create trigger zz_solo_si_atendido before insert on %I for each row execute function _solo_si_atendido()', t);
  end loop;
end $$;

-- ================================================================== 5. guardar un texto sin pisar a otra persona
-- p_bases: los textos de los que partía quien escribe (el que veía, y los suyos que no se sabe si llegaron). Si lo que hay no es
-- ninguno de esos ni el nuevo, no se toca y se devuelve {"choque": lo que hay}. Con los permisos de quien llama (RLS y guardián).
create or replace function _vacio(j jsonb) returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select case when j is null or j in ('null'::jsonb, '""'::jsonb, '[]'::jsonb) then null else j end;
$$;
create or replace function guardar_campo(p_pieza uuid, p_campo text, p_bases jsonb, p_valor jsonb) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare hay jsonb; n int;
begin
  if p_campo not in ('titulo', 'idea', 'guion_gancho', 'guion_desarrollo', 'guion_cta', 'indicaciones', 'titulos', 'miniaturas') then raise exception 'Ese campo no se guarda así.'; end if;
  execute format('select to_jsonb(%I) from piezas where id = $1 for update', p_campo) into hay using p_pieza;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Sin permiso: esta pieza ya no está o no la puedes cambiar' using errcode = '42501'; end if;
  if _vacio(hay) is not distinct from _vacio(p_valor) then return '{"ok":true}'::jsonb; end if;
  if not exists (select 1 from jsonb_array_elements(p_bases) b where _vacio(b) is not distinct from _vacio(hay)) then return jsonb_build_object('choque', hay); end if;
  execute format('update piezas set %I = %s where id = $1', p_campo, case when p_campo in ('titulos', 'miniaturas') then 'coalesce($2, ''[]''::jsonb)' else 'coalesce($2 #>> ''{}'', '''')' end) using p_pieza, p_valor;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Sin permiso: no puedes cambiar esta ficha' using errcode = '42501'; end if;
  return '{"ok":true}'::jsonb;
end $$;
revoke execute on function guardar_campo(uuid, text, jsonb, jsonb), _vacio(jsonb) from public, anon;
grant execute on function guardar_campo(uuid, text, jsonb, jsonb), _vacio(jsonb) to authenticated;

-- ================================================================== 6. nombres y crear espacios
create or replace function cambiar_mi_nombre(p_nombre text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := left(trim(coalesce(p_nombre, '')), 80);
begin
  if auth.uid() is null then perform _sin_permiso('entra primero'); end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app de ConteniOS' using errcode = '42501'; end if;
  if n = '' then raise exception 'Escribe tu nombre.'; end if;
  update perfiles set nombre = n where id = auth.uid();
  update miembros set nombre = n where usuario_id = auth.uid();
  return n;
end $$;
revoke execute on function cambiar_mi_nombre(text) from public, anon;
grant execute on function cambiar_mi_nombre(text) to authenticated;

create or replace function puedo_crear_espacio() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(exists (select 1 from miembros where usuario_id = auth.uid() and rol = 'dueno')
    or exists (select 1 from altas_permitidas a join auth.users u on u.id = auth.uid() and a.email = lower(u.email) where a.puede_crear_espacio), false);
$$;
revoke execute on function puedo_crear_espacio() from public, anon;
grant execute on function puedo_crear_espacio() to authenticated;

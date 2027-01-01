-- ConteniOS · parte 30 · El editor de cada persona crea los estilos de SU espacio y aprende de sus correcciones (editor 0.17.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 29. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha, sobre Amal: «ella tendrá sus propios estilos pero el funcionamiento es igual». Hasta ahora las peticiones de estilo solo las
-- hacía el ordenador de Moha, en su espacio. Estas funciones dejan que las haga el editor instalado del DUEÑO de cada espacio, y solo
-- en los espacios donde los estilos viven en ConteniOS: si alguno viene de la bóveda (origen distinto de «estudio»), ese espacio es
-- del ordenador de Moha y aquí no se toca.

create or replace function _espacio_de_estilos(p_usuario uuid, p_espacio uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from miembros where espacio_id = p_espacio and usuario_id = p_usuario and rol = 'dueno')
     and not exists (select 1 from estilos where espacio_id = p_espacio and origen <> 'estudio');
$$;

-- ¿Hay un editor instalado que haga los estilos de ese espacio? El de un dueño, con un ordenador vinculado.
create or replace function _estilos_con_instalado(p_espacio uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from miembros m join editores_auto e on e.usuario_id = m.usuario_id and e.activo join editor_tokens k on k.usuario_id = m.usuario_id and k.revocado is null
                 where m.espacio_id = p_espacio and m.rol = 'dueno' and _espacio_de_estilos(m.usuario_id, p_espacio));
$$;

-- De la parte 25: lo que nadie iba a hacer se dice al pedirlo. Los estilos ya no necesitan el ordenador principal.
create or replace function _solo_si_atendido() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare e uuid := new.espacio_id;
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'mensajes' then
    if not coalesce(new.a_claude, false) then return new; end if;
    e := coalesce(e, (select espacio_id from piezas where id = new.pieza_id));
  end if;
  if tg_table_name = 'estilos_peticiones' and _estilos_con_instalado(e) then return new; end if;
  if not _atendido(e) then raise exception 'Eso lo hace el ordenador principal, y este espacio no tiene uno conectado.'; end if;
  return new;
end $$;
create or replace function que_funciona(p_espacio uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if mi_rol(p_espacio) is null then perform _sin_permiso('no eres de este espacio'); end if;
  return jsonb_build_object(
    'editor', exists (select 1 from miembros m join editores_auto e on e.usuario_id = m.usuario_id and e.activo where m.espacio_id = p_espacio and m.rol <> 'colaborador'),
    'claude', _atendido(p_espacio),
    'estilos', _atendido(p_espacio) or _estilos_con_instalado(p_espacio),
    'metricas', exists (select 1 from metricas_cuenta where espacio_id = p_espacio) or exists (select 1 from metricas_piezas where espacio_id = p_espacio));
end $$;
revoke execute on function _solo_si_atendido(), _estilos_con_instalado(uuid) from public, anon, authenticated;

-- La siguiente petición (se queda «en_marcha»). Una que lleva 3 horas en marcha es de un ordenador que se apagó: vuelve a empezar.
create or replace function editor_estilo_pedido(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); pr estilos_peticiones;
begin
  update estilos_peticiones set estado = 'error', error = 'Mejorar un estilo con vídeos todavía no se puede: crea uno nuevo o edita su texto.', actualizado = now()
    where accion in ('mejorar', 'aceptar') and estado = 'pendiente' and _espacio_de_estilos(t.usuario_id, espacio_id);
  select * into pr from estilos_peticiones
    where accion = 'crear' and (estado = 'pendiente' or (estado = 'en_marcha' and actualizado < now() - interval '3 hours')) and _espacio_de_estilos(t.usuario_id, espacio_id)
    order by creado limit 1 for update skip locked;
  if not found then return null; end if;
  update estilos_peticiones set estado = 'en_marcha', actualizado = now(), pasos = jsonb_build_array(jsonb_build_object('t', now(), 'texto', 'Empezando')) where id = pr.id;
  return jsonb_build_object('id', pr.id, 'accion', pr.accion, 'datos', pr.datos);
end $$;

create or replace function _estilo_en_marcha(p_usuario uuid, p_peticion uuid) returns estilos_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr estilos_peticiones;
begin
  select * into pr from estilos_peticiones where id = p_peticion for update;
  if not found or pr.accion <> 'crear' or not _espacio_de_estilos(p_usuario, pr.espacio_id) then perform _sin_permiso('esa petición no es de un espacio tuyo'); end if;
  if pr.estado <> 'en_marcha' then raise exception 'Esa petición no está en marcha.'; end if;
  return pr;
end $$;

create or replace function editor_estilo_paso(p_token text, p_peticion uuid, p_texto text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); pr estilos_peticiones;
begin
  pr := _estilo_en_marcha(t.usuario_id, p_peticion);
  update estilos_peticiones set actualizado = now(), pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('t', now(), 'texto', left(coalesce(p_texto, ''), 300))), 40) where id = pr.id;
end $$;

-- Acaba: con el estilo, queda como BORRADOR (lo aprueba la persona en la app); sin él, la petición dice por qué no ha salido.
create or replace function editor_estilo_fin(p_token text, p_peticion uuid, p_estilo jsonb default null, p_error text default '') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); pr estilos_peticiones; e estilos; k text;
begin
  pr := _estilo_en_marcha(t.usuario_id, p_peticion);
  if p_estilo is null or jsonb_typeof(p_estilo) <> 'object' then
    update estilos_peticiones set estado = 'error', error = left(coalesce(nullif(p_error, ''), 'No ha salido.'), 2000), actualizado = now() where id = pr.id;
    return null;
  end if;
  if length(coalesce(p_estilo ->> 'descripcion', '')) not between 1 and 2000 or length(coalesce(p_estilo ->> 'montaje', '')) not between 1 and 30000 then raise exception 'El estilo no está completo.'; end if;
  k := _clave_estilo(pr.espacio_id, pr.datos ->> 'nombre');
  insert into estilos (espacio_id, clave, formato, nombre, descripcion, cuando, contenido_md, secciones, n_reglas, hash, origen_ruta, estado, origen, ficha)
    values (pr.espacio_id, k, pr.datos ->> 'formato', pr.datos ->> 'nombre', p_estilo ->> 'descripcion', left(coalesce(p_estilo ->> 'cuando', ''), 2000), '',
            jsonb_build_object('montaje', p_estilo ->> 'montaje', 'reglas', '[]'::jsonb), 0, '', '', 'borrador', 'estudio',
            case when jsonb_typeof(p_estilo -> 'ficha') = 'object' and pg_column_size(p_estilo -> 'ficha') < 15000 then p_estilo -> 'ficha' else '{}'::jsonb end) returning * into e;
  update estilos set contenido_md = _estilo_md(e) where id = e.id;
  update estilos_peticiones set estado = 'hecha', error = '', resultado = jsonb_build_object('clave', k), actualizado = now(),
    pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('t', now(), 'texto', 'Borrador creado: ' || (pr.datos ->> 'nombre'))), 40) where id = pr.id;
  return k;
end $$;

-- Un estilo ya escrito (un archivo), como BORRADOR en su propio espacio: lo aprueba la persona. Si ya hay uno con ese nombre, no se toca.
create or replace function editor_estilo_importar(p_token text, p_estilo jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); esp uuid; e estilos; n text := trim(coalesce(p_estilo ->> 'nombre', ''));
begin
  select m.espacio_id into esp from miembros m join espacios s on s.id = m.espacio_id where m.usuario_id = t.usuario_id and m.rol = 'dueno' and _espacio_de_estilos(t.usuario_id, m.espacio_id)
    order by s.creado, s.id limit 1;
  if esp is null then perform _sin_permiso('no tienes un espacio propio donde guardar estilos'); end if;
  if length(n) not between 2 and 60 or coalesce(p_estilo ->> 'formato', '') not in ('vertical', 'largo') or length(coalesce(p_estilo ->> 'descripcion', '')) not between 1 and 2000
     or length(coalesce(p_estilo ->> 'montaje', '')) not between 1 and 30000 then raise exception 'El estilo no está completo.'; end if;
  if exists (select 1 from estilos where espacio_id = esp and lower(nombre) = lower(n)) then return null; end if;
  if (select count(*) from estilos where espacio_id = esp) >= 60 then raise exception 'Ya hay demasiados estilos.'; end if;
  insert into estilos (espacio_id, clave, formato, nombre, descripcion, cuando, contenido_md, secciones, n_reglas, hash, origen_ruta, estado, origen)
    values (esp, _clave_estilo(esp, n), p_estilo ->> 'formato', n, p_estilo ->> 'descripcion', left(coalesce(p_estilo ->> 'cuando', ''), 2000), '',
            jsonb_build_object('montaje', p_estilo ->> 'montaje', 'reglas', '[]'::jsonb), 0, '', '', 'borrador', 'estudio') returning * into e;
  update estilos set contenido_md = _estilo_md(e) where id = e.id;
  return e.clave;
end $$;
revoke execute on function editor_estilo_importar(text, jsonb) from public, anon, authenticated;
grant execute on function editor_estilo_importar(text, jsonb) to service_role;

-- Lo general que hay detrás de sus correcciones, al estilo con el que se editó la pieza (o el del canal). Como mucho 40: caen las más viejas.
create or replace function editor_aprender(p_token text, p_pieza uuid, p_reglas jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; v text; e estilos; r jsonb; rs jsonb; n int := 0;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if not _espacio_de_estilos(t.usuario_id, p.espacio_id) or jsonb_typeof(p_reglas) is distinct from 'array' or coalesce(p.estilo, '') = 'auto' then return 0; end if;
  v := nullif(p.estilo, '');
  if v is null then select case when p.formato = 'largo' then c.estilo_largo else c.estilo_vertical end into v from canales c where c.id = p.canal_id; end if;
  select * into e from estilos where espacio_id = p.espacio_id and clave = v and estado = 'activo' for update;
  if not found then return 0; end if;
  rs := coalesce(e.secciones -> 'reglas', '[]'::jsonb);
  for r in select x from jsonb_array_elements(p_reglas) x limit 2 loop
    continue when length(coalesce(r ->> 'texto', '')) not between 8 and 300 or exists (select 1 from jsonb_array_elements(rs) y where lower(y ->> 'texto') = lower(r ->> 'texto'));
    rs := rs || jsonb_build_array(jsonb_build_object('texto', r ->> 'texto', 'fecha', to_char(now(), 'YYYY-MM-DD'), 'origen', left(p.titulo, 80), 'cita', left(coalesce(r ->> 'cita', ''), 300)));
    n := n + 1;
  end loop;
  if n > 0 then
    rs := _ultimos(rs, 40);
    update estilos set secciones = jsonb_set(secciones, '{reglas}', rs), n_reglas = jsonb_array_length(rs), actualizado = now() where id = e.id returning * into e;
    update estilos set contenido_md = _estilo_md(e) where id = e.id;
  end if;
  return n;
end $$;

revoke execute on function _espacio_de_estilos(uuid, uuid), _estilo_en_marcha(uuid, uuid), editor_estilo_pedido(text), editor_estilo_paso(text, uuid, text), editor_estilo_fin(text, uuid, jsonb, text),
  editor_aprender(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function editor_estilo_pedido(text), editor_estilo_paso(text, uuid, text), editor_estilo_fin(text, uuid, jsonb, text), editor_aprender(text, uuid, jsonb) to service_role;

-- ConteniOS · parte 34 · Cancelar una edición que ya ha empezado, y mejorar un estilo con vídeos en el editor instalado (app 0.29.0, editor 0.23.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 33. Es repetible. Luego, pruebas_rls.sql.
--
-- Amal: «no hay forma de cancelar una edición que ya ha empezado» y «"Mejorar un estilo" con vídeos da este error».

-- ================================================================== 1. cancelar
alter table ediciones drop constraint if exists ediciones_resultado_check;
alter table ediciones add constraint ediciones_resultado_check check (resultado is null or resultado in ('hecho', 'dudas', 'error', 'espera', 'cancelada'));

-- Como antes, quita lo que está en cola; y lo que se está editando lo para: el ordenador que la edita lo ve en unos segundos.
-- Vuelve a donde estaba: «Para revisar» si ya tenía una versión, o «Grabado». Las correcciones se quedan abiertas.
create or replace function cancelar_edicion(p_pieza uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza);
begin
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño quita de la cola'); end if;
  if not coalesce(p.editar in ('pedido', 'corregir', 'espera', 'dudas', 'error', 'editando'), false) then raise exception 'No hay ninguna edición en cola.'; end if;
  perform _accion();
  if p.editar <> 'editando' then update piezas set editar = null where id = p_pieza; return; end if;
  update piezas set editar = null, editor_dudas = '', fase = case when coalesce(version_actual, 0) > 0 then 'para_revisar' else 'grabado' end where id = p_pieza;
  update ediciones set terminado = true, resultado = 'cancelada', actualizado = now(),
    pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('hora', now(), 'paso', 'Cancelada')), 40) where pieza_id = p_pieza;
  if p.editor_auto_de is not null then perform _editor_estado(p.editor_auto_de, p.espacio_id, 'esperando', '', null, 'Cancelada «' || p.titulo || '»'); end if;
  update editor_estado set que = 'esperando', detalle = '', pieza_id = null, actualizado = now() where espacio_id = p.espacio_id and pieza_id = p_pieza;
end $$;
revoke execute on function cancelar_edicion(uuid) from public, anon;
grant execute on function cancelar_edicion(uuid) to authenticated;

-- ¿Se sigue editando? Lo pregunta el editor instalado mientras trabaja. Por la edición y no por la pieza: si se cancela y se vuelve a
-- mandar enseguida, la de antes también se para.
create or replace function editor_sigue(p_token text, p_pieza uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  select * into p from piezas where id = p_pieza;
  if not found or not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = t.usuario_id and rol in ('dueno', 'editor')) then return false; end if;
  return p.borrado is null and coalesce(p.editar, '') = 'editando' and p.editor_auto_de is not distinct from t.usuario_id
    and not exists (select 1 from ediciones where pieza_id = p.id and terminado);
end $$;
revoke execute on function editor_sigue(text, uuid) from public, anon, authenticated;
grant execute on function editor_sigue(text, uuid) to service_role;

-- ================================================================== 2. mejorar un estilo con vídeos
create or replace function editor_estilo_pedido(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); pr estilos_peticiones; e estilos;
begin
  select * into pr from estilos_peticiones
    where accion in ('crear', 'mejorar') and (estado = 'pendiente' or (estado = 'en_marcha' and actualizado < now() - interval '3 hours')) and _espacio_de_estilos(t.usuario_id, espacio_id)
    order by creado limit 1 for update skip locked;
  if not found then return null; end if;
  update estilos_peticiones set estado = 'en_marcha', actualizado = now(), pasos = jsonb_build_array(jsonb_build_object('t', now(), 'texto', 'Empezando')) where id = pr.id;
  if pr.accion = 'mejorar' then   -- con el estilo de ahora, que es lo que hay que mejorar
    select * into e from estilos where espacio_id = pr.espacio_id and clave = pr.clave;
    return jsonb_build_object('id', pr.id, 'accion', pr.accion, 'datos', pr.datos || jsonb_build_object('nombre', e.nombre, 'formato', e.formato,
      'actual', jsonb_build_object('descripcion', e.descripcion, 'cuando', e.cuando, 'montaje', e.secciones ->> 'montaje', 'reglas', coalesce(e.secciones -> 'reglas', '[]'::jsonb))));
  end if;
  return jsonb_build_object('id', pr.id, 'accion', pr.accion, 'datos', pr.datos);
end $$;

create or replace function _estilo_en_marcha(p_usuario uuid, p_peticion uuid) returns estilos_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr estilos_peticiones;
begin
  select * into pr from estilos_peticiones where id = p_peticion for update;
  if not found or pr.accion not in ('crear', 'mejorar') or not _espacio_de_estilos(p_usuario, pr.espacio_id) then perform _sin_permiso('esa petición no es de un espacio tuyo'); end if;
  if pr.estado <> 'en_marcha' then raise exception 'Esa petición no está en marcha.'; end if;
  return pr;
end $$;

create or replace function editor_estilo_fin(p_token text, p_peticion uuid, p_estilo jsonb default null, p_error text default '') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); pr estilos_peticiones; e estilos; viejo estilos; k text;
begin
  pr := _estilo_en_marcha(t.usuario_id, p_peticion);
  if p_estilo is null or jsonb_typeof(p_estilo) <> 'object' then
    update estilos_peticiones set estado = 'error', error = left(coalesce(nullif(p_error, ''), 'No ha salido.'), 2000), actualizado = now() where id = pr.id;
    return null;
  end if;
  if length(coalesce(p_estilo ->> 'descripcion', '')) not between 1 and 2000 or length(coalesce(p_estilo ->> 'montaje', '')) not between 1 and 30000 then raise exception 'El estilo no está completo.'; end if;
  if pr.accion = 'mejorar' then   -- una propuesta: el estilo no cambia hasta que la persona la acepta en la app
    select * into e from estilos where espacio_id = pr.espacio_id and clave = pr.clave;
    if not found then raise exception 'Ese estilo ya no existe.'; end if;
    viejo := e;
    e.descripcion := p_estilo ->> 'descripcion'; e.cuando := left(coalesce(nullif(p_estilo ->> 'cuando', ''), e.cuando), 2000); e.secciones := jsonb_set(e.secciones, '{montaje}', p_estilo -> 'montaje');
    update estilos_peticiones set estado = 'hecha', error = '', actualizado = now(),
      resultado = jsonb_build_object('antes', _estilo_md(viejo), 'propuesta', _estilo_md(e), 'resumen', left(coalesce(p_estilo ->> 'resumen', ''), 3000), 'montaje_antes', viejo.secciones ->> 'montaje',
        'estilo', jsonb_build_object('descripcion', e.descripcion, 'cuando', e.cuando, 'montaje', p_estilo ->> 'montaje')),
      pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('t', now(), 'texto', 'Propuesta lista')), 40) where id = pr.id;
    return pr.clave;
  end if;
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
revoke execute on function editor_estilo_pedido(text), _estilo_en_marcha(uuid, uuid), editor_estilo_fin(text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function editor_estilo_pedido(text), editor_estilo_fin(text, uuid, jsonb, text) to service_role;

-- La de la parte 23, y «aceptar» ya funciona con los estilos que viven en ConteniOS
create or replace function pedir_estilo(p_espacio uuid, p_accion text, p_clave text, p_datos jsonb) returns estilos_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare e estilos; pr estilos_peticiones; c record; d jsonb := coalesce(p_datos, '{}'::jsonb); n text := trim(coalesce(p_datos ->> 'nombre', '')); orig estilos_peticiones;
begin
  -- 0.16.0 (parte 22): el dueño, todo; un EDITOR con el interruptor «crear_estilos», solo crear y mejorar (quedan como borrador
  -- o como propuesta: aprobar, aceptar, descartar, renombrar, editar, archivar, recuperar y duplicar siguen siendo del dueño).
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then
    if not (coalesce(mi_rol(p_espacio) = 'editor', false) and tiene_permiso(p_espacio, 'crear_estilos')) then
      perform _sin_permiso('solo el dueño, o un editor con el permiso «Crear y mejorar estilos», gestiona los estilos'); end if;
    if coalesce(p_accion, '') not in ('crear', 'mejorar') then
      perform _sin_permiso('un editor solo pide estilos nuevos o mejoras; lo demás lo hace el dueño'); end if;
    if nullif(d ->> 'carpeta', '') is not null then
      raise exception 'Pon enlaces de YouTube, Instagram, TikTok o de Google Drive compartidos (la carpeta de referencias es del dueño).'; end if;
    -- 0.18.0 (parte 23): solo se mejora un estilo que se puede ver: uno activo o el borrador que pidió él (nunca el borrador de
    -- otro, que la RLS de estilos no le enseña: la propuesta le habría devuelto su texto)
    if p_accion = 'mejorar' and not exists (select 1 from estilos x where x.espacio_id = p_espacio and x.clave = p_clave
                                                and (x.estado = 'activo' or (x.estado = 'borrador' and _lo_pedi_yo(p_espacio, p_clave)))) then
      raise exception 'Ese estilo no existe.'; end if;
  end if;
  -- 0.18.0 (parte 23): cupo de las peticiones que usan el ordenador y la cuenta de Claude del dueño (crear y mejorar con vídeos):
  -- como mucho 5 al día por persona (también el dueño y el conector) y 3 a la vez en el espacio. Con un cerrojo por espacio,
  -- para que dos peticiones a la vez no lo salten.
  if p_accion in ('crear', 'mejorar') then
    perform pg_advisory_xact_lock(hashtext('pedir_estilo:' || p_espacio::text));
    if (select count(*) from estilos_peticiones where creado_por = auth.uid() and accion in ('crear', 'mejorar') and creado > now() - interval '24 hours') >= 5 then
      raise exception 'Ya has pedido 5 estilos o mejoras en las últimas 24 horas: vuelve a pedirlo mañana.'; end if;
    if (select count(*) from estilos_peticiones where espacio_id = p_espacio and accion in ('crear', 'mejorar') and estado in ('pendiente', 'en_marcha')) >= 3 then
      raise exception 'Ya hay 3 estilos o mejoras en marcha en este espacio: espera a que acabe alguno.'; end if;
  end if;
  -- Revisión 0.16.0: otra mejora, no, mientras la propuesta anterior esté por decidir
  if p_accion = 'mejorar' and exists (select 1 from estilos_peticiones where espacio_id = p_espacio and clave = p_clave and accion = 'mejorar'
                                       and estado = 'hecha' and resultado ->> 'propuesta' is not null and resultado ->> 'decision' is null) then
    raise exception 'Hay una propuesta por decidir en este estilo: el dueño la acepta o la descarta antes de pedir otra.'; end if;
  -- 0.12.2: desde el conector, solo PEDIR un estilo nuevo o una mejora con vídeos (quedan como borrador o como propuesta que
  -- se acepta o descarta en la app); cambiar nombre, editar, archivar, aprobar o aceptar, solo desde la app.
  if coalesce(es_conector(), false) and coalesce(p_accion, '') not in ('crear', 'mejorar') then raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501'; end if;
  if p_accion is null or p_accion not in ('crear', 'mejorar', 'renombrar', 'editar', 'archivar', 'recuperar', 'duplicar', 'aprobar', 'aceptar', 'descartar') then
    raise exception 'No conozco esa acción.'; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'Datos no válidos.'; end if;
  if p_accion = 'crear' then
    if d ->> 'formato' not in ('vertical', 'largo') or d ->> 'formato' is null then raise exception 'Elige el tipo: vertical o largo.'; end if;
    if length(n) not between 2 and 60 then raise exception 'Ponle un nombre (de 2 a 60 letras).'; end if;
    if not _videos_ok(d) then raise exception 'Pon de 1 a 5 enlaces de YouTube, Instagram, TikTok o Google Drive (compartido), o la carpeta de Drive.'; end if;
    if (select count(*) from estilos_peticiones where espacio_id = p_espacio and accion = 'crear' and estado in ('pendiente', 'en_marcha')) >= 3 then
      raise exception 'Ya hay 3 estilos creándose: espera a que acabe alguno.'; end if;
    p_clave := null;
  else
    select * into e from estilos where espacio_id = p_espacio and clave = p_clave;
    if not found then raise exception 'Ese estilo no existe.'; end if;
    if p_accion in ('mejorar', 'renombrar', 'editar', 'archivar', 'duplicar') and e.estado = 'archivado' then raise exception 'Ese estilo está archivado: recupéralo antes.'; end if;
    if p_accion = 'recuperar' and e.estado <> 'archivado' then raise exception 'Ese estilo no está archivado.'; end if;
    if p_accion = 'aprobar' and e.estado <> 'borrador' then raise exception 'Ese estilo no es un borrador.'; end if;
    if p_accion = 'mejorar' and not _videos_ok(d) then raise exception 'Pon de 1 a 5 enlaces de YouTube, Instagram, TikTok o Google Drive (compartido), o la carpeta de Drive.'; end if;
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
  -- Un estilo del Estudio (origen «estudio»): lo que no necesita vídeos se hace aquí mismo, sobre la fila, y la petición queda hecha.
  -- Crear y mejorar con vídeos los hará el editor de esa persona (fase 3); de momento, solo el ordenador de Moha, en su espacio.
  if p_accion <> 'crear' and e.origen = 'estudio' and p_accion <> 'mejorar' then
    pr.resultado := '{}'::jsonb;
    if p_accion = 'renombrar' then
      update estilos set nombre = n, actualizado = now() where id = e.id returning * into e;
      update estilos set contenido_md = _estilo_md(e) where id = e.id;
    elsif p_accion = 'editar' then
      update estilos set descripcion = left(d ->> 'descripcion', 2000), secciones = jsonb_set(secciones, '{montaje}', to_jsonb(d ->> 'montaje')), actualizado = now() where id = e.id returning * into e;
      update estilos set contenido_md = _estilo_md(e) where id = e.id;
    elsif p_accion = 'archivar' then
      -- se apuntan los canales que lo tenían por defecto, para devolvérselo al recuperarlo (revisión de la 0.12.0)
      pr.resultado := jsonb_build_object('canales', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'campo', x.campo)) from (
        select id, 'estilo_vertical' as campo from canales where espacio_id = p_espacio and estilo_vertical = e.clave
        union all select id, 'estilo_largo' from canales where espacio_id = p_espacio and estilo_largo = e.clave) x), '[]'::jsonb));
      update estilos set estado = 'archivado', actualizado = now() where id = e.id;
      update canales set estilo_vertical = null where espacio_id = p_espacio and estilo_vertical = e.clave;
      update canales set estilo_largo = null where espacio_id = p_espacio and estilo_largo = e.clave;
    elsif p_accion in ('recuperar', 'aprobar') then
      update estilos set estado = 'activo', actualizado = now() where id = e.id;
      if p_accion = 'recuperar' then   -- vuelve a ser el de por defecto donde lo era, si ese canal no tiene otro
        for c in select x from estilos_peticiones ep, jsonb_array_elements(coalesce(ep.resultado -> 'canales', '[]'::jsonb)) x
                 where ep.id = (select id from estilos_peticiones where espacio_id = p_espacio and clave = e.clave and accion = 'archivar' and estado = 'hecha' order by actualizado desc limit 1) loop
          if c.x ->> 'campo' = 'estilo_vertical' then
            update canales set estilo_vertical = e.clave where id::text = c.x ->> 'id' and espacio_id = p_espacio and estilo_vertical is null;
          elsif c.x ->> 'campo' = 'estilo_largo' then
            update canales set estilo_largo = e.clave where id::text = c.x ->> 'id' and espacio_id = p_espacio and estilo_largo is null;
          end if;
        end loop;
      end if;
    elsif p_accion = 'duplicar' then
      pr.resultado := jsonb_build_object('clave', _clave_estilo(p_espacio, n));
      insert into estilos (espacio_id, clave, formato, nombre, descripcion, cuando, contenido_md, secciones, n_reglas, hash, origen_ruta, estado, origen)
        values (p_espacio, pr.resultado ->> 'clave', e.formato, n, e.descripcion, e.cuando, '', e.secciones, e.n_reglas, '', '', 'activo', 'estudio') returning * into e;
      update estilos set contenido_md = _estilo_md(e) where id = e.id;
    elsif p_accion = 'aceptar' then   -- parte 34: lo que propuso el editor instalado de esa persona
      if orig.resultado ->> 'montaje_antes' is distinct from e.secciones ->> 'montaje' or jsonb_typeof(orig.resultado -> 'estilo') is distinct from 'object' then
        raise exception 'El estilo ha cambiado desde que se hizo la propuesta: descártala y pídela otra vez.'; end if;
      update estilos set descripcion = left(orig.resultado -> 'estilo' ->> 'descripcion', 2000), cuando = left(coalesce(nullif(orig.resultado -> 'estilo' ->> 'cuando', ''), cuando), 2000),
        secciones = jsonb_set(secciones, '{montaje}', orig.resultado -> 'estilo' -> 'montaje'), actualizado = now() where id = e.id returning * into e;
      update estilos set contenido_md = _estilo_md(e) where id = e.id;
      update estilos_peticiones set resultado = resultado || '{"decision": "aceptada"}'::jsonb, actualizado = now() where id = orig.id;
    elsif p_accion = 'descartar' then
      update estilos_peticiones set resultado = resultado || '{"decision": "descartada"}'::jsonb, actualizado = now() where id = (d ->> 'peticion')::uuid;
    end if;
    insert into estilos_peticiones (espacio_id, accion, clave, datos, estado, pasos, resultado, creado_por)
      values (p_espacio, p_accion, p_clave, d, 'hecha', jsonb_build_array(jsonb_build_object('t', now(), 'texto', 'Hecho en el Estudio')), pr.resultado, auth.uid()) returning * into pr;
    return pr;
  end if;
  insert into estilos_peticiones (espacio_id, accion, clave, datos, creado_por) values (p_espacio, p_accion, p_clave, d, auth.uid()) returning * into pr;
  return pr;
end $$;
revoke execute on function pedir_estilo(uuid, text, text, jsonb) from public, anon;
grant execute on function pedir_estilo(uuid, text, text, jsonb) to authenticated;
select 'parte 34 pasada' as resultado, count(*) as funciones from pg_proc where proname in ('cancelar_edicion', 'editor_sigue', 'editor_estilo_pedido', 'editor_estilo_fin', 'pedir_estilo');

-- ConteniOS · parte 22 · Un editor puede crear y mejorar estilos, si el dueño se lo deja (0.16.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 21 (necesita la 15). Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (21-12-2026), sobre Ayman: «al menos déjame elegir los permisos que darle».
-- · Interruptor nuevo en miembros.permisos: «crear_estilos». Por defecto: dueño sí, editor no, colaborador no. El dueño lo
--   enciende o lo apaga en Equipo (cambiar_permisos ya acepta todas las claves de permisos_defecto('dueno')).
-- · Con él encendido, un EDITOR puede pedir «crear» y «mejorar» (pedir_estilo) en ese espacio. Lo que pide queda en BORRADOR
--   (crear) o como PROPUESTA (mejorar): solo el dueño aprueba, acepta o descarta; renombrar, editar, archivar, recuperar y
--   duplicar siguen siendo solo del dueño. Un colaborador, nunca (aunque tuviera el interruptor).
-- · El editor ve SUS peticiones (para seguir cómo van); el dueño, todas.
-- permisos_defecto conserva «hablar_con_claude» (parte 9, preparado y sin efecto) y añade «crear_estilos».
-- Revisión (0.16.0):
-- · Los BORRADORES los ven solo el dueño y el editor que los pidió (si sigue teniendo el interruptor); el resto, los activos y
--   los archivados, como siempre.
-- · No se pide otra mejora de un estilo mientras haya una propuesta sin decidir.
-- · Vídeos de referencia: también enlaces de Google Drive compartidos. La carpeta «Estilos · referencias» es del Drive del
--   dueño: un editor no la usa (solo enlaces).
-- · editores_auto_del_espacio dice si cada editor es instalado (con un ordenador vinculado) o el de siempre, para que la
--   app nombre bien la carpeta de brutos.
-- Los miembros que ya existen no cambian: sin la clave en sus permisos, manda la de su rol (tiene_permiso).

create or replace function permisos_defecto(p_rol text) returns jsonb language sql immutable as $$
  select case p_rol
    when 'dueno'       then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":true,"hablar_con_claude":true,"crear_estilos":true}'::jsonb
    when 'editor'      then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":false,"hablar_con_claude":false,"crear_estilos":false}'::jsonb
    else                    '{"ver_todas_las_piezas":false,"editar_calendario":false,"asignar_piezas":false,"hablar_con_claude":false,"crear_estilos":false}'::jsonb end;
$$;

create or replace function _videos_ok(d jsonb) returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_typeof(d -> 'videos'), 'array') = 'array'
     and jsonb_array_length(coalesce(d -> 'videos', '[]')) <= 5
     and not exists (select 1 from jsonb_array_elements(coalesce(d -> 'videos', '[]')) v
                     where jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 500
                        or (v #>> '{}') !~ '^https://([a-z0-9-]+\.)*(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|drive\.google\.com)/\S*$')
     and (d ->> 'carpeta' is null or (d ->> 'carpeta') ~ '^[^/\\.][^/\\]{0,79}$')
     and (jsonb_array_length(coalesce(d -> 'videos', '[]')) > 0 or nullif(d ->> 'carpeta', '') is not null)
     and length(coalesce(d ->> 'nota', '')) <= 2000
$$;

-- ¿Lo pedí yo? (el «crear» hecho que dejó ese estilo en borrador). Solo dice sí o no, de quien pregunta.
create or replace function _lo_pedi_yo(p_espacio uuid, p_clave text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select creado_por = auth.uid() from estilos_peticiones where espacio_id = p_espacio and accion = 'crear' and estado = 'hecha'
                   and resultado ->> 'clave' = p_clave order by actualizado desc limit 1), false);
$$;
revoke execute on function _lo_pedi_yo(uuid, text) from public, anon;
grant execute on function _lo_pedi_yo(uuid, text) to authenticated;   -- lo usa la RLS de estilos

drop policy if exists estilos_ver on estilos;
create policy estilos_ver on estilos for select using (
  coalesce(mi_rol(espacio_id) is not null, false)
  and (estado <> 'borrador' or coalesce(mi_rol(espacio_id) = 'dueno', false)
       or (coalesce(mi_rol(espacio_id) = 'editor', false) and tiene_permiso(espacio_id, 'crear_estilos') and _lo_pedi_yo(espacio_id, clave))));

drop function if exists editores_auto_del_espacio(uuid);
create function editores_auto_del_espacio(p_espacio uuid) returns table (usuario_id uuid, nombre text, persona text, latido timestamptz, activo boolean, instalado boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.usuario_id, e.nombre, m.nombre, e.latido, e.activo,
         exists (select 1 from editor_tokens t where t.usuario_id = e.usuario_id and t.revocado is null) from editores_auto e
    join miembros m on m.usuario_id = e.usuario_id and m.espacio_id = p_espacio and m.rol <> 'colaborador'
  where mi_rol(p_espacio) is not null and (e.activo or exists (select 1 from editor_tokens t where t.usuario_id = e.usuario_id))
  order by m.creado;
$$;
revoke execute on function editores_auto_del_espacio(uuid) from public, anon;
grant execute on function editores_auto_del_espacio(uuid) to authenticated;

drop policy if exists estilos_peticiones_ver on estilos_peticiones;
create policy estilos_peticiones_ver on estilos_peticiones for select using (
  coalesce(mi_rol(espacio_id) = 'dueno', false)
  or (creado_por = auth.uid() and coalesce(mi_rol(espacio_id) = 'editor', false) and tiene_permiso(espacio_id, 'crear_estilos')));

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
    if p_accion = 'aceptar' then raise exception 'Las propuestas de los estilos del Estudio todavía no se pueden aplicar.'; end if;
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

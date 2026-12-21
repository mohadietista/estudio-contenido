-- ConteniOS · parte 18 · «Corregir aquí» hasta que se publica (0.13.4)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 16 (y de la 17 si ya está). Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «prefiero que salga debajo del vídeo, pero ya una vez editado y yo le haya dado el visto bueno o haya aprobado la
-- edición tiene que quitarse, pero tiene que volver a tener posibilidad de darle a "editar" y entonces darle indicaciones y
-- ponerse en modo editando». Y: «si ya están publicados no se puedan editar, pero por lo demás si».
--   · corregir: también antes de «Para revisar», si ya hay una versión editada (deja la pieza «Editando», como siempre).
--   · mandar_a_editar: en cualquier fase menos las aprobadas y «Publicado»; si ya estaba «Para revisar», vuelve a «Editando».
--     Lo aprobado («Listo» o «Programado») solo se vuelve a abrir con «Editar» (volver_a_editar).
--   · volver_a_editar (nueva, el botón «Editar» de una pieza aprobada): de «Listo» o «Programado» a «Para revisar», para
--     marcar minutos otra vez con «Corregir aquí».
--   · Nada de esto con una pieza publicada ni mientras el editor automático la está editando.

create or replace function corregir(p_pieza uuid, p_lista jsonb) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza); c jsonb; n int := 0;
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño manda correcciones'); end if;
  if p.fase = 'publicado' then raise exception 'Ya está publicada: no se corrige.'; end if;
  if p.fase in ('listo', 'programado') then raise exception 'Está aprobada: pulsa «Editar» en la app para volver a revisión.'; end if;
  if coalesce(p.editar = 'editando', false) then raise exception 'Se está editando ahora mismo: espera a que termine.'; end if;
  if coalesce(p.version_actual, 0) < 1 and p.editado_url is null then raise exception 'Todavía no hay ninguna versión editada: escribe las indicaciones y mándala a editar.'; end if;
  if fase_orden(p.fase) < fase_orden('grabado') then raise exception 'Todavía no está grabada.'; end if;
  for c in select * from jsonb_array_elements(coalesce(p_lista, '[]')) loop
    if nullif(trim(c ->> 'texto'), '') is not null then
      insert into correcciones (pieza_id, version, minuto, texto, autor_id)
      values (p_pieza, p.version_actual, case when nullif(c ->> 'minuto', '') is null then null else greatest(0, round((c ->> 'minuto')::numeric))::int end, trim(c ->> 'texto'), auth.uid()); n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'Escribe al menos una corrección.'; end if;
  perform _accion();
  update piezas set fase = 'editando',
    editar = case when asignado_claude and editar is not null then 'corregir' else editar end,
    editar_pedido = case when asignado_claude and editar is not null then now() else editar_pedido end
  where id = p_pieza;
end $$;

create or replace function mandar_a_editar(p_pieza uuid, p_estilo text default null, p_indicaciones text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño manda a editar'); end if;
  if coalesce(p.editar = 'editando', false) then raise exception 'Ya se está editando.'; end if;
  if p.fase = 'publicado' then raise exception 'Ya está publicada: no se vuelve a editar.'; end if;
  if p.fase in ('listo', 'programado') then raise exception 'Está aprobada: pulsa «Editar» en la app para volver a revisión.'; end if;
  perform _accion();
  update piezas set editar = case when editar = 'corregir' then 'corregir' else 'pedido' end, editar_pedido = now(), editor_dudas = '', asignado_claude = true, asignado_a = null,
    estilo = coalesce(nullif(trim(p_estilo), ''), estilo), indicaciones = coalesce(p_indicaciones, indicaciones),
    fase = case when fase_orden(fase) >= fase_orden('para_revisar') then 'editando'   -- ya editada: vuelve a edición
                when (bruto_ruta is not null or bruto_url is not null) and fase_orden(fase) < fase_orden('grabado') then 'grabado' else fase end
  where id = p_pieza;
end $$;

-- «Editar» en una pieza aprobada: vuelve a «Para revisar» (se ve otra vez «Corregir aquí» debajo del vídeo)
create or replace function volver_a_editar(p_pieza uuid) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño vuelve a editar una pieza aprobada'); end if;
  if p.fase = 'publicado' then raise exception 'Ya está publicada: no se vuelve a editar.'; end if;
  if p.fase not in ('listo', 'programado') then raise exception 'Solo se vuelve a editar lo que ya está aprobado («Listo» o «Programado»).'; end if;
  perform _accion();
  update piezas set fase = 'para_revisar', editar = case when editar = 'aprobado' then 'hecho' else editar end where id = p_pieza;
end $$;
revoke execute on function volver_a_editar(uuid) from public, anon;
grant execute on function volver_a_editar(uuid) to authenticated;

-- El conector no vuelve a abrir una pieza aprobada (como no la aprueba): la de la parte 12, con «volver_a_editar» en la lista
create or replace function conector_filtro() returns void language plpgsql stable set search_path = public, pg_temp as $$
declare
  ruta text := coalesce(current_setting('request.path', true), '');
  metodo text := upper(coalesce(current_setting('request.method', true), 'GET'));
begin
  if not es_conector() then return; end if;
  if ruta ~ '^/rpc/(invitar|cambiar_rol|cambiar_permisos|quitar_miembro|crear_espacio|guardar_espacio|crear_canal|guardar_canal|archivar_canal|sacar_de_papelera|reintentar_claude|aceptar_invitacion|rechazar_invitacion|aceptar_invitaciones|aprobar|rellenar_semana|ordenar_cola|metricas_limpiar|volver_a_editar)$'
  then
    raise exception 'El conector no puede hacer eso: hazlo desde la app del Estudio' using errcode = '42501';
  end if;
  if metodo <> 'GET' and metodo <> 'HEAD' and ruta ~ '^/(espacios|miembros|perfiles|canales|altas_permitidas|piezas_historial|editor_estado|editor_latido|ediciones|metricas_piezas|metricas_cuenta|conector_uso)(/|$)'
  then
    raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501';
  end if;
end $$;

-- ConteniOS · parte 19 · Elegir el orden de la cola de edición (0.13.5)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 16 y la 18 (y de la 17 si ya está). Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «poder subir y bajar los vídeos en cola de edición para que se editen antes o después».
-- El orden ya existía (parte 8: `piezas.orden_edicion` y `ordenar_cola`, las flechas de la pestaña Editor). Esto añade:
--   · `mover_en_cola(pieza, a)`: adelantar ('antes'), atrasar ('despues') o ponerla la siguiente ('primera'), pieza a pieza,
--     desde la ficha, desde la pestaña Editor y desde el conector. Se mueve entre las de su grupo: las que ya tienen el bruto
--     (las que se editan en ese orden) o las que lo esperan. La que se está editando no está en la cola y no se mueve.
--   · Quién: el dueño, quien puede asignar piezas o quien puede editar el calendario (antes, solo esto último).
-- El orden de la cola es siempre el mismo en la app, el trabajador y el editor instalable: primero el que se ha elegido
-- (`orden_edicion`), y después por fecha de publicación y por cuándo se pidió.

-- La cola del espacio en su orden (sin la que se está editando)
create or replace function _cola_ordenada(p_espacio uuid) returns uuid[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(id order by orden_edicion nulls last, fecha nulls last, editar_pedido nulls last, id), '{}')
  from piezas where espacio_id = p_espacio and borrado is null and editar in ('pedido', 'corregir');
$$;
revoke execute on function _cola_ordenada(uuid) from public, anon, authenticated;

create or replace function _puede_ordenar_cola(p_espacio uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(tiene_permiso(p_espacio, 'asignar_piezas'), false) or coalesce(tiene_permiso(p_espacio, 'editar_calendario'), false);
$$;
revoke execute on function _puede_ordenar_cola(uuid) from public, anon, authenticated;

-- Mover una pieza en la cola. Devuelve { posicion, total } dentro de su grupo (con bruto o esperándolo).
create or replace function mover_en_cola(p_pieza uuid, p_a text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); todo uuid[]; grupo uuid[]; nuevo uuid[] := '{}'; i int; j int; x uuid; k int := 0; con_bruto boolean;
begin
  if p.borrado is not null then raise exception 'Esa pieza está en la papelera.'; end if;
  if not _puede_ordenar_cola(p.espacio_id) then perform _sin_permiso('no puedes ordenar la cola'); end if;
  if coalesce(p.editar, '') = 'editando' then raise exception 'Se está editando ahora mismo: ya no está en la cola.'; end if;
  if coalesce(p.editar, '') not in ('pedido', 'corregir') then raise exception 'Esa pieza no está en la cola de edición.'; end if;
  if p_a not in ('antes', 'despues', 'primera') then raise exception 'Dónde: antes, despues o primera.'; end if;
  todo := _cola_ordenada(p.espacio_id);
  con_bruto := p.bruto_ruta is not null;
  select coalesce(array_agg(u order by o), '{}') into grupo
    from unnest(todo) with ordinality as t(u, o) join piezas q on q.id = t.u where (q.bruto_ruta is not null) = con_bruto;
  i := array_position(grupo, p.id);
  j := case p_a when 'antes' then greatest(i - 1, 1) when 'despues' then least(i + 1, array_length(grupo, 1)) else 1 end;
  if p_a = 'primera' then grupo := array_prepend(p.id, array_remove(grupo, p.id));
  elsif j <> i then grupo[i] := grupo[j]; grupo[j] := p.id; end if;
  -- el grupo, en los mismos huecos que ocupaba en la cola entera
  foreach x in array todo loop
    if (select (bruto_ruta is not null) = con_bruto from piezas where id = x) then k := k + 1; nuevo := nuevo || grupo[k]; else nuevo := nuevo || x; end if;
  end loop;
  perform _accion();
  update piezas set orden_edicion = array_position(nuevo, id)
    where espacio_id = p.espacio_id and (orden_edicion is not null or id = any(nuevo));
  return jsonb_build_object('posicion', array_position(grupo, p.id), 'total', array_length(grupo, 1));
end $$;
revoke execute on function mover_en_cola(uuid, text) from public, anon;
grant execute on function mover_en_cola(uuid, text) to authenticated;

-- La de la parte 8, con el mismo permiso que mover (asignar o editar el calendario)
create or replace function ordenar_cola(p_espacio uuid, p_orden uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not _puede_ordenar_cola(p_espacio) then perform _sin_permiso('no puedes ordenar la cola'); end if;
  perform _accion();
  update piezas set orden_edicion = array_position(p_orden, id) where espacio_id = p_espacio and (orden_edicion is not null or id = any(p_orden));
end $$;

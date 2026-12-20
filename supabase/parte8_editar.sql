-- Estudio de contenido · parte 8: mandar a editar desde el Estudio (fase 2b, 20-12-2026).
-- Migración sobre las partes 1 a 7. Se puede ejecutar dos veces sin romper nada.
-- Como en la app Panel: el dueño escribe indicaciones, elige el estilo y pulsa «Mandar a editar»; el trabajador del Mac
-- (trabajador/estudio_trabajador.py, con la clave secreta) la edita (director → montador → revisión), sube el editado a
-- «2 · Editados para revisar» y la deja «Para revisar». Corregir vuelve a ponerla en la cola; Aprobar la cierra.
-- Lo pedido en la Panel lo sigue editando el editor de siempre: cada pieza se edita desde un solo sitio.

-- ------------------------------------------------------------------ columnas de la edición automática
alter table piezas add column if not exists editar text;           -- pedido · editando · corregir · hecho · dudas · error · espera · aprobado
alter table piezas add column if not exists estilo text not null default '';
alter table piezas add column if not exists editar_pedido timestamptz;
alter table piezas add column if not exists orden_edicion integer;   -- orden de la cola que pone el dueño (flechas); vacío = por fecha
alter table piezas add column if not exists bruto_ruta text;         -- carpeta de trabajo en el Mac (la pone el trabajador al recoger el bruto)
alter table piezas add column if not exists editor_dudas text not null default '';   -- dudas o fallo del editor, para el dueño
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'piezas_editar_valido') then
    alter table piezas add constraint piezas_editar_valido check (editar is null or editar in ('pedido', 'editando', 'corregir', 'hecho', 'dudas', 'error', 'espera', 'aprobado'));
  end if;
end $$;
create index if not exists piezas_cola on piezas(espacio_id, editar) where editar in ('pedido', 'corregir');

-- Guardián de piezas (partes 2, 5 y 6) ampliado: fuera de las funciones, quien no es dueño no toca nada de la edición.
create or replace function guardar_pieza() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('estudio.accion', true), '') = '1' or auth.uid() is null or mi_rol(old.espacio_id) = 'dueno' then return new; end if;
  if (new.espacio_id, new.fase, new.fecha, new.hora, new.indicaciones, new.asignado_a, new.asignado_claude, new.bruto_url, new.editado_url, new.version_actual,
      new.creado_por, new.pieza_madre, new.origen, new.publicado_url, new.editar, new.estilo, new.editar_pedido, new.orden_edicion, new.bruto_ruta, new.editor_dudas)
     is distinct from (old.espacio_id, old.fase, old.fecha, old.hora, old.indicaciones, old.asignado_a, old.asignado_claude, old.bruto_url, old.editado_url, old.version_actual,
      old.creado_por, old.pieza_madre, old.origen, old.publicado_url, old.editar, old.estilo, old.editar_pedido, old.orden_edicion, old.bruto_ruta, old.editor_dudas)
  then raise exception 'Sin permiso: solo puedes cambiar el título, el formato, el canal, las redes, la idea y el guion de tus ideas' using errcode = '42501'; end if;
  return new;
end $$;

-- ------------------------------------------------------------------ acciones
-- «Mandar a editar»: solo el dueño. La pieza pasa a Claude y entra en la cola (si aún no hay bruto, espera a que llegue).
create or replace function mandar_a_editar(p_pieza uuid, p_estilo text default null, p_indicaciones text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño manda a editar'); end if;
  if coalesce(p.editar = 'editando', false) then raise exception 'Ya se está editando.'; end if;
  if fase_orden(p.fase) >= fase_orden('para_revisar') then raise exception 'Ya está editada: corrígela o apruébala desde la revisión.'; end if;
  perform _accion();
  update piezas set editar = case when editar = 'corregir' then 'corregir' else 'pedido' end, editar_pedido = now(), editor_dudas = '', asignado_claude = true, asignado_a = null,
    estilo = coalesce(nullif(trim(p_estilo), ''), estilo), indicaciones = coalesce(p_indicaciones, indicaciones),
    fase = case when (bruto_ruta is not null or bruto_url is not null) and fase_orden(fase) < fase_orden('grabado') then 'grabado' else fase end
  where id = p_pieza;
end $$;

-- Quitar de la cola lo que aún no ha empezado (o lo que quedó con dudas, en espera o sin terminar)
create or replace function cancelar_edicion(p_pieza uuid) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if not coalesce(mi_rol(p.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño quita de la cola'); end if;
  if not coalesce(p.editar in ('pedido', 'corregir', 'espera', 'dudas', 'error'), false) then raise exception 'No hay ninguna edición en cola.'; end if;
  perform _accion(); update piezas set editar = null where id = p_pieza;
end $$;

-- Orden de la cola (flechas de la pestaña Editor): el dueño o quien puede editar el calendario. Lo que no está en la lista va detrás, por fecha.
create or replace function ordenar_cola(p_espacio uuid, p_orden uuid[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(tiene_permiso(p_espacio, 'editar_calendario'), false) then perform _sin_permiso('no puedes ordenar la cola'); end if;
  perform _accion();
  update piezas set orden_edicion = array_position(p_orden, id) where espacio_id = p_espacio and (orden_edicion is not null or id = any(p_orden));
end $$;

-- Corregir (sustituye a la de la parte 3): igual, y si la editó el Mac desde el Estudio (editar con valor) vuelve a su cola
-- como corrección. Lo que vino de la Panel (editar vacío) no entra en la cola del Estudio: se sigue editando allí.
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
  perform _accion();
  update piezas set fase = 'editando',
    editar = case when asignado_claude and editar is not null then 'corregir' else editar end,
    editar_pedido = case when asignado_claude and editar is not null then now() else editar_pedido end
  where id = p_pieza;
end $$;

-- Aprobar (sustituye a la de la parte 3): igual, y cierra la edición automática
create or replace function aprobar(p_pieza uuid) returns void language plpgsql security definer set search_path = public as $$
declare p piezas := _pieza(p_pieza);
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño aprueba'); end if;
  if p.fase <> 'para_revisar' then raise exception 'Solo se aprueba lo que está «Para revisar».'; end if;
  perform _accion(); update piezas set fase = 'listo', editar = case when editar is not null then 'aprobado' else editar end where id = p_pieza;
end $$;

revoke execute on function mandar_a_editar(uuid, text, text), cancelar_edicion(uuid), ordenar_cola(uuid, uuid[]), corregir(uuid, jsonb), aprobar(uuid) from anon;

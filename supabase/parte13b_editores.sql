-- Estudio de contenido · parte 13b · Cambiar quién edita saca la pieza de la cola (0.10.0, revisión)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 13. Es repetible. Luego, pruebas_rls.sql.
--
-- El revisor lo cazó: al pasar a «La edito yo», a una persona o a «Sin asignar» una pieza que estaba en la cola del editor
-- automático, seguía en la cola («qué toca» y la pestaña Editor la daban por encolada, y el trabajador la habría cogido).
-- Ahora, en la misma acción:
--   · a una persona o a nadie: la pieza sale de la cola (como «Quitar de la cola»: pedido, corrección, espera, dudas o error);
--   · mientras se está editando (`editar = 'editando'`), no se cambia quién edita: error claro;
--   · lo mismo con `asignar` (la acción de antes, que siguen usando la app para «persona» y «nadie», el chat y el conector).

create or replace function asignar_editor(p_pieza uuid, p_tipo text, p_usuario uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); quien uuid;
begin
  if not coalesce(tiene_permiso(p.espacio_id, 'asignar_piezas'), false) then perform _sin_permiso('no puedes elegir quién edita'); end if;
  if coalesce(p.editar = 'editando', false) then
    raise exception 'Se está editando ahora mismo: espera a que termine para cambiar quién la edita.';
  end if;
  if p_tipo = 'nadie' then
    perform _accion();
    update piezas set asignado_a = null, asignado_claude = false, editor_auto_de = null,
      editar = case when editar in ('pedido', 'corregir', 'espera', 'dudas', 'error') then null else editar end where id = p_pieza;
  elsif p_tipo = 'persona' then
    if p_usuario is null or not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol <> 'colaborador') then
      raise exception 'Solo se asigna a un editor o al dueño del espacio.'; end if;
    perform _accion();
    update piezas set asignado_a = p_usuario, asignado_claude = false, editor_auto_de = null,
      editar = case when editar in ('pedido', 'corregir', 'espera', 'dudas', 'error') then null else editar end where id = p_pieza;
  elsif p_tipo = 'auto' then
    quien := coalesce(p_usuario, auth.uid());
    if not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = quien) then
      raise exception 'Ese editor automático es de alguien que no está en el espacio.'; end if;
    if not exists (select 1 from editores_auto where usuario_id = quien and activo) then
      raise exception 'Esa persona no tiene editor automático.'; end if;
    perform _accion(); update piezas set asignado_a = null, asignado_claude = true, editor_auto_de = quien where id = p_pieza;
  else
    raise exception 'Tipo desconocido: nadie, persona o auto.';
  end if;
end $$;
revoke execute on function asignar_editor(uuid, text, uuid) from public, anon;
grant execute on function asignar_editor(uuid, text, uuid) to authenticated;

-- La de antes, con las mismas reglas (persona o nadie → fuera de la cola; editándose → no)
create or replace function asignar(p_pieza uuid, p_usuario uuid, p_claude boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); defecto uuid;
begin
  if coalesce(p_claude, false) then
    defecto := editor_auto_por_defecto(p.espacio_id);
    if defecto is not null then
      perform asignar_editor(p_pieza, 'auto', defecto);
    else   -- espacio sin editor automático dado de alta: como antes (el disparador deja editor_auto_de vacío)
      if not coalesce(tiene_permiso(p.espacio_id, 'asignar_piezas'), false) then perform _sin_permiso('no puedes asignar piezas'); end if;
      if coalesce(p.editar = 'editando', false) then raise exception 'Se está editando ahora mismo: espera a que termine para cambiar quién la edita.'; end if;
      perform _accion(); update piezas set asignado_a = null, asignado_claude = true where id = p_pieza;
    end if;
  elsif p_usuario is null then
    perform asignar_editor(p_pieza, 'nadie', null);
  else
    perform asignar_editor(p_pieza, 'persona', p_usuario);
  end if;
end $$;
revoke execute on function asignar(uuid, uuid, boolean) from public, anon;
grant execute on function asignar(uuid, uuid, boolean) to authenticated;

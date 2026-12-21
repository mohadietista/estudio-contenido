-- Estudio de contenido · parte 17b · Editor instalable, fase B: con qué estilo se edita cada pieza (0.14.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 17. Es repetible. Luego, pruebas_rls.sql.
--
-- El editor de cada persona lee el estilo DE LA FILA del Estudio (los de quien no tiene bóveda son `origen = 'estudio'`;
-- los de Moha, que vienen de su bóveda, también están en la fila con su texto entero). Con las reglas de la app: el de la
-- pieza; vacío, el del canal (vertical o largo según el formato); «auto» o carrusel, ninguno (lo decide el editor).
-- Solo de una pieza encargada a su editor, y solo un estilo activo de ese espacio.

create or replace function editor_estilo(p_token text, p_pieza uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; v_clave text; e estilos;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if p.formato = 'carrusel' or coalesce(p.estilo, '') = 'auto' then return jsonb_build_object('clave', null); end if;
  v_clave := nullif(p.estilo, '');
  if v_clave is null then
    select case when p.formato = 'largo' then c.estilo_largo else c.estilo_vertical end into v_clave from canales c where c.id = p.canal_id;
  end if;
  if v_clave is null then return jsonb_build_object('clave', null); end if;
  select * into e from estilos where espacio_id = p.espacio_id and estilos.clave = v_clave and estado = 'activo';
  if not found then return jsonb_build_object('clave', null, 'pedido', v_clave); end if;   -- archivado o en borrador: lo decide el editor
  return jsonb_build_object('clave', e.clave, 'nombre', e.nombre, 'formato', e.formato, 'origen', e.origen, 'descripcion', e.descripcion,
    'montaje', coalesce(e.secciones ->> 'montaje', ''), 'reglas', coalesce(e.secciones -> 'reglas', '[]'::jsonb), 'contenido_md', e.contenido_md);
end $$;
revoke execute on function editor_estilo(text, uuid) from public, anon, authenticated;
grant execute on function editor_estilo(text, uuid) to service_role;

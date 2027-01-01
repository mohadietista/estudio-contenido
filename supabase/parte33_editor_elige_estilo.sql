-- ConteniOS · parte 33 · «Que lo decida el editor»: el editor instalado recibe los estilos del espacio y elige uno (editor 0.22.2)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 32. Es repetible. Luego, pruebas_rls.sql.
--
-- Con el estilo en blanco, la app dice «El editor elige el que mejor encaje con el bruto», pero el editor instalado solo recibía «ninguno».
-- Ahora recibe los activos de ese formato, con su texto, y dice cuál ha elegido: queda en la pieza, y así también aprende de las correcciones.
-- La de la parte 17b, con un dato más que puede faltar: la función «editor» de antes sigue valiendo.

drop function if exists editor_estilo(text, uuid);
create or replace function editor_estilo(p_token text, p_pieza uuid, p_elegido text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; v_clave text; v_formato text; e estilos; ops jsonb;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if p.formato = 'carrusel' then return jsonb_build_object('clave', null); end if;
  v_formato := case when p.formato = 'largo' then 'largo' else 'vertical' end;
  v_clave := nullif(p.estilo, '');
  if v_clave is null then
    select case when p.formato = 'largo' then c.estilo_largo else c.estilo_vertical end into v_clave from canales c where c.id = p.canal_id;
  end if;
  if v_clave is not null and v_clave <> 'auto' then
    select * into e from estilos where espacio_id = p.espacio_id and estilos.clave = v_clave and estado = 'activo';
    if found then
      return jsonb_build_object('clave', e.clave, 'nombre', e.nombre, 'formato', e.formato, 'origen', e.origen, 'descripcion', e.descripcion,
        'montaje', coalesce(e.secciones ->> 'montaje', ''), 'reglas', coalesce(e.secciones -> 'reglas', '[]'::jsonb), 'contenido_md', e.contenido_md);
    end if;
  end if;
  -- lo decide el editor: dice cuál ha elegido, y se apunta (solo en los espacios donde los estilos viven en ConteniOS)
  if p_elegido is not null then
    if _espacio_de_estilos(t.usuario_id, p.espacio_id) and exists (select 1 from estilos where espacio_id = p.espacio_id and clave = p_elegido and estado = 'activo' and formato = v_formato) then
      update piezas set estilo = p_elegido where id = p.id;
      return jsonb_build_object('clave', p_elegido);
    end if;
    return jsonb_build_object('clave', null);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('clave', x.clave, 'nombre', x.nombre, 'formato', x.formato, 'origen', x.origen, 'descripcion', x.descripcion, 'cuando', x.cuando,
      'montaje', coalesce(x.secciones ->> 'montaje', ''), 'reglas', coalesce(x.secciones -> 'reglas', '[]'::jsonb)) order by x.nombre), '[]'::jsonb) into ops
    from (select * from estilos where espacio_id = p.espacio_id and estado = 'activo' and formato = v_formato order by nombre limit 8) x;
  return jsonb_build_object('clave', null, 'opciones', ops) || case when v_clave is null or v_clave = 'auto' then '{}'::jsonb else jsonb_build_object('pedido', v_clave) end;
end $$;
revoke execute on function editor_estilo(text, uuid, text) from public, anon, authenticated;
grant execute on function editor_estilo(text, uuid, text) to service_role;
select 'parte 33 pasada' as resultado, count(*) as funciones from pg_proc where proname = 'editor_estilo';

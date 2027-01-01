-- ConteniOS · parte 29 · Editor instalable con carpeta única: la cuenta en su cola y lo que se sube, a la app (editor 0.16.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 28. Es repetible. Luego, pruebas_rls.sql.
--
-- 1. Con varias cuentas de Instagram, el editado tiene que decir de cuál es. Igual que la de la parte 17, más «canal» (el nombre
-- del canal de la pieza). No cambia quién ve qué: solo lo encargado a su editor, en espacios donde sigue. Sin esta parte, el
-- editor funciona y deja el editado sin el nombre de la cuenta.

-- Sus pedidos, por orden: lo encargado a su editor que espera edición o corrección (con las correcciones abiertas)
create or replace function editor_cola(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'espacio_id', p.espacio_id, 'canal_id', p.canal_id, 'canal', (select c.nombre from canales c where c.id = p.canal_id), 'titulo', p.titulo, 'formato', p.formato, 'fase', p.fase,
      'estilo', p.estilo, 'indicaciones', p.indicaciones, 'editar', p.editar, 'bruto_ruta', p.bruto_ruta, 'version_actual', p.version_actual, 'fecha', p.fecha,
      'guion', jsonb_build_object('gancho', p.guion_gancho, 'desarrollo', p.guion_desarrollo, 'cta', p.guion_cta),
      'correcciones', coalesce((select jsonb_agg(jsonb_build_object('minuto', c.minuto, 'texto', c.texto) order by c.minuto nulls first) from correcciones c where c.pieza_id = p.id and not c.hecha), '[]'::jsonb))
      order by p.orden_edicion nulls last, p.fecha nulls last, p.editar_pedido nulls last)   -- el mismo orden que la app y el trabajador
    from piezas p join miembros m on m.espacio_id = p.espacio_id and m.usuario_id = t.usuario_id and m.rol in ('dueno', 'editor')   -- quien pasa a colaborador ya no ve su cola
    where p.borrado is null and p.asignado_claude and p.editor_auto_de = t.usuario_id and p.editar in ('pedido', 'corregir')), '[]'::jsonb);
end $$;
revoke execute on function editor_cola(text) from public, anon, authenticated;
grant execute on function editor_cola(text) to service_role;

-- 2. Lo que sube a su carpeta de brutos sale en ConteniOS para darle instrucciones (Moha, 01-01-2027: «cada vez que suba un vídeo a
-- la carpeta le salga en su app conteniOS para darle instrucciones y empezar a editar»). Con `p_pieza`, esa pieza pasa a «Grabado»;
-- sin ella, se crea una nueva, «Grabado» y sin mandar a editar, en el primer espacio del que ES DUEÑO quien tiene el editor. El canal,
-- solo si no hay duda (uno activo de esa red): con varias cuentas lo elige la persona. `p_clave` hace que repetir la llamada no la
-- duplique (ni la resucite si la borró). Nunca crea nada en un espacio ajeno.
create or replace function editor_subido(p_token text, p_clave text, p_titulo text, p_formato text, p_pieza uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; e uuid; o text; c uuid; n int; nueva uuid;
begin
  if p_formato not in ('reel', 'largo') then raise exception 'Formato no válido.'; end if;
  if p_pieza is not null then
    p := _pieza_de_editor(t.usuario_id, p_pieza, false);
    if fase_orden(p.fase) < fase_orden('grabado') then
      perform _accion();
      update piezas set fase = 'grabado' where id = p.id;
    end if;
    return p.id;
  end if;
  if coalesce(p_clave, '') !~ '^[0-9a-f]{32}$' then raise exception 'Clave no válida.'; end if;
  o := 'editor:' || t.usuario_id || ':' || p_clave;
  select id into nueva from piezas where origen = o;
  if found then return nueva; end if;
  select m.espacio_id into e from miembros m join espacios s on s.id = m.espacio_id where m.usuario_id = t.usuario_id and m.rol = 'dueno' order by s.creado, s.id limit 1;
  if e is null then raise exception 'Para que salga en ConteniOS necesitas tu propio espacio.'; end if;
  select count(*) into n from piezas where origen like 'editor:' || t.usuario_id || ':%' and creado > now() - interval '1 day';
  if n >= 60 then raise exception 'Demasiados vídeos nuevos en un día: lo demás saldrá mañana.'; end if;
  select case when count(*) = 1 then min(id::text)::uuid end into c from canales
    where espacio_id = e and activo and plataforma = case when p_formato = 'largo' then 'youtube' else 'instagram' end;
  perform _accion();
  insert into piezas (espacio_id, canal_id, titulo, formato, fase, redes, creado_por, origen)
    values (e, c, left(coalesce(nullif(trim(p_titulo), ''), 'Sin título'), 200), p_formato, 'grabado',
            case when p_formato = 'largo' then array['youtube'] else array['instagram'] end, t.usuario_id, o)
    returning id into nueva;
  perform _editor_estado(t.usuario_id, e, 'esperando', '', nueva, 'Ha llegado «' || left(p_titulo, 200) || '»: dale instrucciones');
  return nueva;
end $$;
revoke execute on function editor_subido(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function editor_subido(text, text, text, text, uuid) to service_role;

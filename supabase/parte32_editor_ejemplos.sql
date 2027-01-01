-- ConteniOS · parte 32 · Vídeos de ejemplo de los estilos de cada persona, y rehacer una ficha a petición suya (editor 0.22.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 31. Es repetible. Luego, pruebas_rls.sql.
--
-- Amal: «un vídeo de ejemplo en cada estilo». Como los de Moha (parte 15b): clips de 5 s de sus propios vídeos, en el cubo privado.

-- Dónde subir el ejemplo. Con una pieza, el estilo es el suyo (o el de su canal) y se renueva hasta tener 3; sin ella (los estilos que se
-- cargan escritos), solo si ese estilo aún no tiene ninguno. Solo en su espacio y con estilos que viven en ConteniOS.
create or replace function editor_ejemplo(p_token text, p_clave text default null, p_pieza uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; esp uuid; k text := p_clave; r text;
begin
  if p_pieza is not null then
    p := _pieza_de_editor(t.usuario_id, p_pieza, true);
    esp := p.espacio_id;
    k := nullif(p.estilo, '');
    if k is null then select case when p.formato = 'largo' then c.estilo_largo else c.estilo_vertical end into k from canales c where c.id = p.canal_id; end if;
  else
    select m.espacio_id into esp from miembros m join espacios s on s.id = m.espacio_id where m.usuario_id = t.usuario_id and m.rol = 'dueno' and _espacio_de_estilos(t.usuario_id, m.espacio_id)
      order by s.creado, s.id limit 1;
    if k like 'nombre:%' then select clave into k from estilos where espacio_id = esp and lower(nombre) = lower(substr(p_clave, 8)) limit 1; end if;
  end if;
  if esp is null or k is null or k = 'auto' or not _espacio_de_estilos(t.usuario_id, esp) or not exists (select 1 from estilos where espacio_id = esp and clave = k and estado <> 'archivado') then return null; end if;
  if p_pieza is null and exists (select 1 from estilo_ejemplos where espacio_id = esp and estilo_clave = k) then return null; end if;
  r := esp::text || '/' || k || '/' || replace(gen_random_uuid()::text, '-', '');
  return jsonb_build_object('clave', k, 'video', r || '.mp4', 'poster', r || '.jpg');
end $$;

-- Ya está subido: se apunta y se devuelven las rutas que sobran (el ejemplo anterior de esa misma pieza y los más viejos, de 3 en adelante)
create or replace function editor_ejemplo_listo(p_token text, p_clave text, p_video text, p_poster text, p_titulo text default '', p_pieza uuid default null, p_bytes integer default 0) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); esp uuid := nullif(split_part(coalesce(p_video, ''), '/', 1), '')::uuid; fuera jsonb;
begin
  if not _espacio_de_estilos(t.usuario_id, esp) then perform _sin_permiso('ese estilo no es de un espacio tuyo'); end if;
  if p_video !~ ('^' || esp::text || '/' || p_clave || '/[0-9a-f]{32}\.mp4$') or p_poster is distinct from regexp_replace(p_video, '\.mp4$', '.jpg') or p_clave !~ '^[a-z0-9][a-z0-9-]{0,39}$' then raise exception 'Ruta del ejemplo no válida.'; end if;
  if p_pieza is not null then perform _pieza_de_editor(t.usuario_id, p_pieza, true); end if;
  insert into estilo_ejemplos (espacio_id, estilo_clave, video, poster, titulo, pieza_id, bytes, orden)
    values (esp, p_clave, p_video, p_poster, left(coalesce(p_titulo, ''), 200), p_pieza, greatest(0, coalesce(p_bytes, 0)), 0);
  with sobran as (
    delete from estilo_ejemplos where espacio_id = esp and estilo_clave = p_clave and video <> p_video
      and ((p_pieza is not null and pieza_id = p_pieza) or id in (select id from estilo_ejemplos where espacio_id = esp and estilo_clave = p_clave order by (video = p_video) desc, creado desc offset 3)) returning video, poster)
  select coalesce(jsonb_agg(x), '[]'::jsonb) into fuera from (select video as x from sobran union all select poster from sobran where poster <> '') y;
  return jsonb_build_object('quitar', fuera);
end $$;

-- La de la parte 31 y, además, «rehacer»: cuando lo pide la persona, cambia también lo que ya ponía. Solo lo que creó su editor y sin editar.
create or replace function editor_ficha(p_token text, p_pieza uuid, p_antes text, p_ficha jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; nuevo text := left(trim(coalesce(p_ficha ->> 'titulo', '')), 120); cambia boolean; re boolean := coalesce((p_ficha ->> 'rehacer')::boolean, false);
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if coalesce(p.origen, '') not like 'editor:' || t.usuario_id || ':%' or fase_orden(p.fase) >= fase_orden(case when re then 'editando' else 'para_revisar' end) then return false; end if;
  cambia := length(nuevo) >= 3 and p.titulo = p_antes and nuevo <> p_antes;
  perform _accion();
  update piezas set titulo = case when cambia then nuevo else titulo end,
    idea = case when re or coalesce(trim(idea), '') = '' then left(coalesce(p_ficha ->> 'idea', ''), 2000) else idea end,
    guion_gancho = case when re or coalesce(trim(guion_gancho), '') = '' then left(coalesce(p_ficha ->> 'gancho', ''), 1000) else guion_gancho end,
    guion_desarrollo = case when re or coalesce(trim(guion_desarrollo), '') = '' then left(coalesce(p_ficha ->> 'desarrollo', ''), 6000) else guion_desarrollo end,
    guion_cta = case when re or coalesce(trim(guion_cta), '') = '' then left(coalesce(p_ficha ->> 'cta', ''), 1000) else guion_cta end
  where id = p.id;
  return cambia;
end $$;

revoke execute on function editor_ejemplo(text, text, uuid), editor_ejemplo_listo(text, text, text, text, text, uuid, integer), editor_ficha(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function editor_ejemplo(text, text, uuid), editor_ejemplo_listo(text, text, text, text, text, uuid, integer), editor_ficha(text, uuid, text, jsonb) to service_role;

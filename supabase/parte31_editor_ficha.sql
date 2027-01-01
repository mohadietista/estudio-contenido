-- ConteniOS · parte 31 · El editor instalado pone el título, rellena la ficha y enseña el bruto de lo que se sube (editor 0.21.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 30. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «que se renombren los reels o vídeos y se haga su ficha automáticamente que no salga lo de "reel sin título"». Como el editor de Moha.

-- La vista previa del bruto, antes de editar nada
alter table ediciones drop constraint if exists ediciones_previa_tipo_check;
alter table ediciones add constraint ediciones_previa_tipo_check check (previa_tipo is null or previa_tipo in ('corte', 'montaje', 'final', 'anterior', 'bruto'));

-- Solo piezas que creó SU editor al subir el vídeo, aún sin editar, y solo lo que siga vacío: nunca pisa lo que haya escrito una persona.
-- El título, solo si sigue siendo el que puso el editor (`p_antes`). Devuelve si ha cambiado el título.
create or replace function editor_ficha(p_token text, p_pieza uuid, p_antes text, p_ficha jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; nuevo text := left(trim(coalesce(p_ficha ->> 'titulo', '')), 120); cambia boolean;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if coalesce(p.origen, '') not like 'editor:' || t.usuario_id || ':%' or fase_orden(p.fase) >= fase_orden('para_revisar') then return false; end if;
  cambia := length(nuevo) >= 3 and p.titulo = p_antes and nuevo <> p_antes;
  perform _accion();
  update piezas set titulo = case when cambia then nuevo else titulo end,
    idea = case when coalesce(trim(idea), '') = '' then left(coalesce(p_ficha ->> 'idea', ''), 2000) else idea end,
    guion_gancho = case when coalesce(trim(guion_gancho), '') = '' then left(coalesce(p_ficha ->> 'gancho', ''), 1000) else guion_gancho end,
    guion_desarrollo = case when coalesce(trim(guion_desarrollo), '') = '' then left(coalesce(p_ficha ->> 'desarrollo', ''), 6000) else guion_desarrollo end,
    guion_cta = case when coalesce(trim(guion_cta), '') = '' then left(coalesce(p_ficha ->> 'cta', ''), 1000) else guion_cta end
  where id = p.id;
  return cambia;
end $$;

create or replace function editor_previa_bruto(p_token text, p_pieza uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if fase_orden(p.fase) >= fase_orden('editando') then raise exception 'Esa pieza ya se está editando.'; end if;
  return jsonb_build_object('ruta', p.espacio_id::text || '/' || p.id::text || '/' || replace(gen_random_uuid()::text, '-', '') || '.mp4');
end $$;

create or replace function editor_previa_bruto_lista(p_token text, p_pieza uuid, p_ruta text, p_seg numeric default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; e ediciones;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if coalesce(p_ruta, '') !~ ('^' || p.espacio_id::text || '/' || p.id::text || '/[0-9a-f]{32}\.mp4$') then raise exception 'Ruta de vista previa no válida.'; end if;
  select * into e from ediciones where pieza_id = p.id for update;
  if found and (not e.terminado or coalesce(e.previa_tipo, 'bruto') <> 'bruto') then return jsonb_build_object('anterior', p_ruta); end if;   -- entretanto ha empezado la edición: esta ya sobra
  insert into ediciones (pieza_id, espacio_id, inicio, pasos, terminado, resultado, previa, previa_tipo, previa_hora, previa_seg, actualizado)
    values (p.id, p.espacio_id, now(), '[]'::jsonb, true, null, p_ruta, 'bruto', now(), p_seg, now())
    on conflict (pieza_id) do update set previa = excluded.previa, previa_tipo = 'bruto', previa_hora = now(), previa_seg = excluded.previa_seg, actualizado = now();
  return jsonb_build_object('anterior', case when e.previa is distinct from p_ruta then e.previa end);
end $$;

-- Al empezar a editar, el bruto sigue llamándose «bruto» y no «versión anterior»
create or replace function _previa_bruto_quieta() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.previa_tipo = 'bruto' and new.previa_tipo = 'anterior' and new.previa = old.previa then new.previa_tipo := 'bruto'; end if;
  return new;
end $$;
drop trigger if exists ediciones_bruto on ediciones;
create trigger ediciones_bruto before update on ediciones for each row execute function _previa_bruto_quieta();

revoke execute on function editor_ficha(text, uuid, text, jsonb), editor_previa_bruto(text, uuid), editor_previa_bruto_lista(text, uuid, text, numeric), _previa_bruto_quieta() from public, anon, authenticated;
grant execute on function editor_ficha(text, uuid, text, jsonb), editor_previa_bruto(text, uuid), editor_previa_bruto_lista(text, uuid, text, numeric) to service_role;

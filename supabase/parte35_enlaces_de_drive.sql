-- ConteniOS · parte 35 · Los enlaces de Drive de lo que edita el editor instalado (app 0.30.0, editor 0.24.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la 34. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha, sobre Amal: «a ella no le salen los botones para descargar o para ir a drive a ver los videos directamente como a mi».
-- Su editor solo decía en qué carpeta estaban. Ahora manda los enlaces aparte, cuando Drive ya los sabe (tarda en subir).

alter table versiones add column if not exists otros jsonb not null default '[]'::jsonb;   -- las demás versiones de ese vídeo: [{para, url}]

create or replace function editor_enlaces(p_token text, p_pieza uuid, p_bruto text default null, p_editado text default null, p_otros jsonb default '[]') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; x jsonb; otros jsonb := '[]';
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if (p_bruto is not null and (p_bruto !~ '^https://drive\.google\.com/' or length(p_bruto) > 1000)) or (p_editado is not null and (p_editado !~ '^https://drive\.google\.com/' or length(p_editado) > 1000)) then
    raise exception 'El enlace tiene que ser de Google Drive.'; end if;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_otros) = 'array' then p_otros else '[]'::jsonb end) limit 3 loop
    if coalesce(x ->> 'url', '') ~ '^https://drive\.google\.com/' and length(x ->> 'url') <= 1000 and length(coalesce(x ->> 'para', '')) between 1 and 40 then
      otros := otros || jsonb_build_array(jsonb_build_object('para', x ->> 'para', 'url', x ->> 'url')); end if;
  end loop;
  perform _accion();
  -- el que puso una persona no se cambia: solo lo vacío y los de búsqueda que puso este editor mientras subía
  if p_bruto is not null then
    update piezas set bruto_url = p_bruto where id = p.id and bruto_url is distinct from p_bruto and (coalesce(bruto_url, '') = '' or bruto_url like 'https://drive.google.com/drive/search?%');
  end if;
  if p_editado is not null and coalesce(p.version_actual, 0) > 0 then
    insert into versiones (pieza_id, n, url, nota, otros) values (p.id, p.version_actual, p_editado, 'Editor automático', otros)
      on conflict (pieza_id, n) do update set url = excluded.url, otros = excluded.otros where versiones.url like 'https://drive.google.com/drive/search?%' or versiones.nota = 'Editor automático';
    update piezas set editado_url = (select url from versiones where pieza_id = p.id and n = p.version_actual) where id = p.id;
  end if;
end $$;
revoke execute on function editor_enlaces(text, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function editor_enlaces(text, uuid, text, text, jsonb) to service_role;
select 'parte 35 pasada' as resultado, count(*) as funciones from pg_proc where proname = 'editor_enlaces';

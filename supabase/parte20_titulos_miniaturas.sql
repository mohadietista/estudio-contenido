-- ConteniOS · parte 20 · Título y miniatura de los vídeos (packaging de YouTube) (0.14.1)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 19 (17 y 17b incluidas). Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «para Youtube, para las fichas habría que dejar un hueco para las miniaturas y los títulos».
--   · `piezas.titulos`: hasta 5 opciones de título, una «elegida» ({texto, elegido}).
--   · `piezas.miniaturas`: hasta 4 conceptos de miniatura ({id, nota, ruta (imagen en el cubo privado «miniaturas») o url
--     (enlace de Drive), elegida}).
--   · Los cambia quien cambia la ficha (el dueño; un colaborador, en su idea), como el título o el guion. Los ve quien ve la pieza.
--   · Las imágenes, en el cubo privado «miniaturas» (2 MB, jpg/png/webp), en <espacio>/<pieza>/<archivo>: las ve quien ve la
--     pieza (con enlace firmado) y las sube o borra el dueño del espacio.

create or replace function _paquete_valido(a jsonb, maximo int, campo text) returns boolean language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(a) = 'array' and jsonb_array_length(a) <= maximo and pg_column_size(a) < 16000
    and not exists (select 1 from jsonb_array_elements(a) e where jsonb_typeof(e) <> 'object'
                    or length(coalesce(e ->> campo, '')) > case campo when 'texto' then 150 else 300 end
                    or (e ? 'ruta' and coalesce(e ->> 'ruta', '') !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-zA-Z._-]{1,80}$' and e ->> 'ruta' is not null)
                    or (e ? 'url' and e ->> 'url' is not null and e ->> 'url' !~ '^https://'))
    and (select count(*) from jsonb_array_elements(a) e where (e ->> (case campo when 'texto' then 'elegido' else 'elegida' end))::boolean is true) <= 1;
$$;

revoke execute on function _paquete_valido(jsonb, int, text) from public, anon;
grant execute on function _paquete_valido(jsonb, int, text) to authenticated, service_role;

alter table piezas add column if not exists titulos jsonb not null default '[]'::jsonb;
alter table piezas add column if not exists miniaturas jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'piezas_titulos_validos') then
    alter table piezas add constraint piezas_titulos_validos check (_paquete_valido(titulos, 5, 'texto'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'piezas_miniaturas_validas') then
    alter table piezas add constraint piezas_miniaturas_validas check (_paquete_valido(miniaturas, 4, 'nota'));   -- desde la parte 26, 10
  end if;
end $$;

-- El cubo de las miniaturas (privado)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('miniaturas', 'miniaturas', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- <espacio>/<pieza>/<archivo>: las ve quien ve la pieza; las sube y las borra el dueño del espacio
create or replace function puede_subir_miniatura(p_nombre text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(exists (select 1 from piezas p where p.id::text = split_part(p_nombre, '/', 2) and p.espacio_id::text = split_part(p_nombre, '/', 1)
                          and p.borrado is null and mi_rol(p.espacio_id) = 'dueno' and not coalesce(es_conector(), false)), false)
         and p_nombre ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-zA-Z._-]{1,80}$';
$$;
revoke execute on function puede_subir_miniatura(text) from public, anon;
grant execute on function puede_subir_miniatura(text) to authenticated;

drop policy if exists miniaturas_ver on storage.objects;
create policy miniaturas_ver on storage.objects for select to authenticated using (bucket_id = 'miniaturas' and puede_ver_previa(name));
drop policy if exists miniaturas_subir on storage.objects;
create policy miniaturas_subir on storage.objects for insert to authenticated with check (bucket_id = 'miniaturas' and puede_subir_miniatura(name));
drop policy if exists miniaturas_borrar on storage.objects;
create policy miniaturas_borrar on storage.objects for delete to authenticated using (bucket_id = 'miniaturas' and puede_subir_miniatura(name));

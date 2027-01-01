-- ConteniOS · parte 27 · En qué redes está ya subida cada pieza (0.25.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 26. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (01-01-2027): «para saber lo que se ha subido y lo que no». Una casilla por red. Con todas marcadas, la pieza está publicada y el
-- Mac guarda el vídeo en «5 · Subidos». Publicada con la lista vacía = de antes de las casillas: cuenta como subida en todas.
alter table piezas add column if not exists subido text[] not null default '{}';
alter table piezas drop constraint if exists piezas_subido_valido;
alter table piezas add constraint piezas_subido_valido check (subido <@ array['instagram', 'youtube', 'shorts', 'tiktok'] and cardinality(subido) <= 4);

-- Solo lo marca el dueño (o el trabajador). Aparte del guardián de siempre, que no cambia.
create or replace function guardar_subido() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.subido is distinct from old.subido and mi_rol(old.espacio_id) is distinct from 'dueno' then
    raise exception 'Sin permiso: solo el dueño marca dónde está subida' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function guardar_subido() from public, anon, authenticated;
drop trigger if exists piezas_subido on piezas;
create trigger piezas_subido before update of subido on piezas for each row execute function guardar_subido();

notify pgrst, 'reload schema';

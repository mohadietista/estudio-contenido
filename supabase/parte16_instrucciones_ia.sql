-- Estudio de contenido · parte 16 · Instrucciones para la IA (0.12.2)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de la parte 12 (no depende de la 14 ni de la 15). Es repetible.
-- Luego, pruebas_rls.sql.
--
-- Moha: «se tiene que poder hacer es hablar directamente contigo por aquí como hago en nutríOS poder hacer cambios por chat o
-- por audio directamente» y «Y que cada cliente o usuario pueda hacerlo también». Por eso el conector lleva unas
-- instrucciones GENERALES (iguales para todos, en el código) y estas, que son DATOS:
--   · las del espacio («Instrucciones para la IA»): reparto de la semana, voz, estilo de cada canal, normas de la casa.
--     Las leen los miembros del espacio; las escribe solo el dueño, desde la app.
--   · las de cada persona («Sobre mí para la IA»): solo las lee y las escribe esa persona, desde la app.
-- Ninguna la cambia el conector: una IA no reescribe las instrucciones que la guían.

-- ================================================================== 1. las del espacio
alter table espacios add column if not exists instrucciones_ia text not null default '' check (length(instrucciones_ia) <= 8000);

create or replace function guardar_instrucciones_ia(p_espacio uuid, p_texto text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then perform _sin_permiso('solo el dueño escribe las instrucciones del espacio'); end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501'; end if;
  if length(coalesce(p_texto, '')) > 8000 then raise exception 'Como mucho, 8.000 caracteres.'; end if;
  update espacios set instrucciones_ia = trim(coalesce(p_texto, '')) where id = p_espacio;
end $$;
revoke execute on function guardar_instrucciones_ia(uuid, text) from public, anon;
grant execute on function guardar_instrucciones_ia(uuid, text) to authenticated;

-- ================================================================== 2. las de cada persona
create table if not exists instrucciones_persona (
  usuario_id  uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  texto       text not null default '' check (length(texto) <= 4000),
  actualizado timestamptz not null default now()
);
alter table instrucciones_persona enable row level security;
drop policy if exists instrucciones_persona_ver on instrucciones_persona;
create policy instrucciones_persona_ver on instrucciones_persona for select using (usuario_id = auth.uid());
revoke all on instrucciones_persona from anon;
revoke insert, update, delete, truncate on instrucciones_persona from authenticated;
grant select on instrucciones_persona to authenticated;
grant all on instrucciones_persona to service_role;   -- la copia de seguridad

create or replace function guardar_sobre_mi(p_texto text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Entra con tu cuenta.'; end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app del Estudio' using errcode = '42501'; end if;
  if length(coalesce(p_texto, '')) > 4000 then raise exception 'Como mucho, 4.000 caracteres.'; end if;
  insert into instrucciones_persona (usuario_id, texto, actualizado) values (auth.uid(), trim(coalesce(p_texto, '')), now())
    on conflict (usuario_id) do update set texto = excluded.texto, actualizado = now();
end $$;
revoke execute on function guardar_sobre_mi(text) from public, anon;
grant execute on function guardar_sobre_mi(text) to authenticated;

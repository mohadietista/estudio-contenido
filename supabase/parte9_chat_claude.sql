-- Estudio de contenido · parte 9: chat con Claude (fase 2c, 21-12-2026).
-- Migración sobre las partes 1 a 8. Se puede ejecutar dos veces sin romper nada.
-- Encargo: «Fase 2 - Encargo.md», apartado 2c. Se habla con Claude en el chat de cada pieza («Preguntar a Claude») y en
-- un chat GENERAL del espacio (pestaña «Claude» del dueño). Contesta el trabajador del Mac (estudio_trabajador.py chat),
-- con la clave secreta: los mensajes de Claude solo los escribe él. De momento solo el dueño habla con Claude.

-- ------------------------------------------------------------------ mensajes: chat general y mensajes de Claude
alter table mensajes add column if not exists espacio_id uuid references espacios(id) on delete cascade;
alter table mensajes add column if not exists de_claude boolean not null default false;      -- lo escribió Claude (el trabajador)
alter table mensajes add column if not exists a_claude boolean not null default false;       -- pregunta para Claude
alter table mensajes add column if not exists claude_estado text;                            -- pendiente · pensando · hecho · error
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'mensajes_claude_estado_valido') then
    alter table mensajes add constraint mensajes_claude_estado_valido check (claude_estado is null or claude_estado in ('pendiente', 'pensando', 'hecho', 'error'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'mensajes_autor_o_claude') then
    alter table mensajes add constraint mensajes_autor_o_claude check (de_claude or autor_id is not null);   -- sin autor, solo Claude
  end if;
end $$;
alter table mensajes alter column pieza_id drop not null;     -- vacío = chat general del espacio
alter table mensajes alter column autor_id drop not null;
update mensajes m set espacio_id = p.espacio_id from piezas p where p.id = m.pieza_id and m.espacio_id is null;
alter table mensajes alter column espacio_id set not null;
create index if not exists mensajes_general on mensajes(espacio_id, creado) where pieza_id is null;
create index if not exists mensajes_para_claude on mensajes(claude_estado) where a_claude;

-- El espacio sale de la pieza (siempre; no se puede poner otro). En el chat general es obligatorio.
create or replace function mensajes_completar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.pieza_id is not null then
    new.espacio_id := (select espacio_id from piezas where id = new.pieza_id);
  end if;
  if new.espacio_id is null then raise exception 'El mensaje tiene que ser de una pieza o de un espacio.'; end if;
  return new;
end $$;
drop trigger if exists mensajes_completar on mensajes;
create trigger mensajes_completar before insert or update of pieza_id, espacio_id on mensajes for each row execute function mensajes_completar();

-- ------------------------------------------------------------------ quién habla con Claude
-- Hoy: solo el dueño. Preparado (sin enseñarlo en la app): el interruptor por persona `hablar_con_claude`, apagado por defecto.
create or replace function permisos_defecto(p_rol text) returns jsonb language sql immutable as $$
  select case p_rol
    when 'dueno'       then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":true,"hablar_con_claude":true}'::jsonb
    when 'editor'      then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":false,"hablar_con_claude":false}'::jsonb
    else                    '{"ver_todas_las_piezas":false,"editar_calendario":false,"asignar_piezas":false,"hablar_con_claude":false}'::jsonb end;
$$;
create or replace function habla_con_claude(e uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(mi_rol(e) = 'dueno', false);   -- más adelante: or tiene_permiso(e, 'hablar_con_claude')
$$;
revoke execute on function habla_con_claude(uuid) from anon;

-- ------------------------------------------------------------------ RLS de mensajes
-- Ver: los de una pieza, quien ve la pieza; los del chat general, solo los dueños de ese espacio.
drop policy if exists mensaje_ver on mensajes;
create policy mensaje_ver on mensajes for select using (
  case when pieza_id is not null then coalesce(puede_ver_pieza(pieza_id), false) else coalesce(mi_rol(espacio_id) = 'dueno', false) end);
-- Escribir: siempre en tu nombre y nunca como Claude; preguntar a Claude, solo quien habla con Claude (el dueño), y la
-- pregunta nace «pendiente» (el resto de estados los pone el trabajador).
drop policy if exists mensaje_escribir on mensajes;
create policy mensaje_escribir on mensajes for insert with check (
  coalesce(autor_id = auth.uid(), false) and not de_claude
  and case when pieza_id is not null then coalesce(puede_ver_pieza(pieza_id), false) else coalesce(mi_rol(espacio_id) = 'dueno', false) end
  and case when a_claude then coalesce(habla_con_claude(espacio_id), false) and coalesce(claude_estado = 'pendiente', false) else claude_estado is null end);
-- Sin política de cambiar ni borrar: los estados los mueve el trabajador; «Reintentar» va por reintentar_claude().

create or replace function reintentar_claude(p_mensaje uuid) returns void language plpgsql security definer set search_path = public as $$
declare m mensajes;
begin
  select * into m from mensajes where id = p_mensaje; if not found then raise exception 'Ese mensaje ya no existe.'; end if;
  if not coalesce(habla_con_claude(m.espacio_id), false) then perform _sin_permiso('solo el dueño habla con Claude'); end if;
  if not coalesce(m.a_claude and m.claude_estado = 'error', false) then raise exception 'Solo se reintenta una pregunta a Claude que falló.'; end if;
  update mensajes set claude_estado = 'pendiente' where id = p_mensaje;
end $$;
revoke execute on function reintentar_claude(uuid) from anon;

-- Estudio de contenido · parte 13 · Quién edita cada pieza (fase 3, paso 1 · 0.10.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 12. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (encargo de la fase 3): «a él que elija si edita a mano o se lo encarga a su editor propio de claude». Cada pieza
-- la edita una persona a mano o el EDITOR AUTOMÁTICO DE ALGUIEN. Hoy solo hay uno (el de Moha, en su ordenador), pero el
-- modelo admite uno por persona (paso 3: el editor instalable, también en Windows).
--   · `editores_auto`: quién tiene editor automático (uno por persona). Lo registra su propio editor (con su clave) o, de
--     momento, esta parte para el dueño cuyo espacio ya tiene editor en marcha.
--   · `piezas.editor_auto_de`: de quién es el editor automático que edita la pieza (si `asignado_claude`).
--   · `asignar_editor(pieza, tipo, persona)`: nadie, una persona a mano o el editor automático de una persona.
--   · Un disparador mantiene `editor_auto_de` al día en todos los caminos que ya existen (asignar, mandar a editar,
--     reparto, crear): si la edita un editor automático y no se dice de quién, el del dueño del espacio que lo tiene.

-- ================================================================== 1. quién tiene editor automático
create table if not exists editores_auto (
  usuario_id  uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null default 'Editor automático' check (length(nombre) between 1 and 80),
  activo      boolean not null default true,
  sistema     text check (sistema is null or sistema in ('mac', 'windows', 'linux')),   -- dónde corre (informativo)
  latido      timestamptz,                                                             -- última señal (la pone el editor)
  creado      timestamptz not null default now()
);
alter table editores_auto enable row level security;
-- Lo ve uno mismo y quien comparte un espacio con esa persona (para poder elegirlo en una pieza)
drop policy if exists editores_auto_ver on editores_auto;
create policy editores_auto_ver on editores_auto for select using (
  usuario_id = auth.uid() or exists (select 1 from miembros a join miembros b on b.espacio_id = a.espacio_id
                                     where a.usuario_id = auth.uid() and b.usuario_id = editores_auto.usuario_id));
revoke all on editores_auto from anon;
revoke insert, update, delete, truncate on editores_auto from authenticated;
grant select on editores_auto to authenticated;

-- Hoy: el dueño de cada espacio que ya tiene el editor de siempre en marcha (el de Moha)
insert into editores_auto (usuario_id, nombre, sistema)
  select distinct on (m.usuario_id) m.usuario_id, 'Editor automático', 'mac'
  from editor_estado e join miembros m on m.espacio_id = e.espacio_id and m.rol = 'dueno' and m.usuario_id is not null
  order by m.usuario_id
on conflict (usuario_id) do nothing;

-- ================================================================== 2. de quién es el editor de cada pieza
alter table piezas add column if not exists editor_auto_de uuid references auth.users(id) on delete set null;
create index if not exists piezas_editor_auto on piezas(editor_auto_de) where asignado_claude;

-- El editor por defecto de un espacio: el del dueño más antiguo que tenga editor automático activo
create or replace function editor_auto_por_defecto(p_espacio uuid) returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select m.usuario_id from miembros m join editores_auto e on e.usuario_id = m.usuario_id and e.activo
  where m.espacio_id = p_espacio and m.rol = 'dueno' order by m.creado limit 1;
$$;
revoke execute on function editor_auto_por_defecto(uuid) from public, anon, authenticated;

create or replace function piezas_editor_auto() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(new.asignado_claude, false) then
    new.editor_auto_de := null;
  elsif new.editor_auto_de is null then
    new.editor_auto_de := editor_auto_por_defecto(new.espacio_id);
  end if;
  -- A mano (sin pasar por una acción), solo el dueño cambia de quién es el editor; el trabajador (sin sesión), también
  if tg_op = 'UPDATE' and new.editor_auto_de is distinct from old.editor_auto_de and auth.uid() is not null
     and coalesce(current_setting('estudio.accion', true), '') <> '1' and coalesce(mi_rol(old.espacio_id), '') <> 'dueno'
     and coalesce(new.asignado_claude, false) then
    raise exception 'Sin permiso: el editor de la pieza se elige con «Quién edita»' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function piezas_editor_auto() from public, anon, authenticated;   -- solo la usa el disparador
drop trigger if exists piezas_editor_auto on piezas;
create trigger piezas_editor_auto before insert or update of asignado_claude, editor_auto_de, espacio_id on piezas
  for each row execute function piezas_editor_auto();

-- Las que ya edita el editor automático: el del dueño del espacio
update piezas set editor_auto_de = editor_auto_por_defecto(espacio_id) where asignado_claude and editor_auto_de is null;

-- ================================================================== 3. elegir quién edita
-- p_tipo: 'nadie' · 'persona' (p_usuario: editor o dueño del espacio; quien llama puede elegirse a sí mismo) ·
--         'auto' (p_usuario: de quién es el editor automático; vacío = el de quien llama)
create or replace function asignar_editor(p_pieza uuid, p_tipo text, p_usuario uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); quien uuid;
begin
  if not coalesce(tiene_permiso(p.espacio_id, 'asignar_piezas'), false) then perform _sin_permiso('no puedes elegir quién edita'); end if;
  if p_tipo = 'nadie' then
    perform _accion(); update piezas set asignado_a = null, asignado_claude = false, editor_auto_de = null where id = p_pieza;
  elsif p_tipo = 'persona' then
    if p_usuario is null or not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol <> 'colaborador') then
      raise exception 'Solo se asigna a un editor o al dueño del espacio.'; end if;
    perform _accion(); update piezas set asignado_a = p_usuario, asignado_claude = false, editor_auto_de = null where id = p_pieza;
  elsif p_tipo = 'auto' then
    quien := coalesce(p_usuario, auth.uid());
    if not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = quien) then
      raise exception 'Ese editor automático es de alguien que no está en el espacio.'; end if;
    if not exists (select 1 from editores_auto where usuario_id = quien and activo) then
      raise exception 'Esa persona no tiene editor automático.'; end if;
    perform _accion(); update piezas set asignado_a = null, asignado_claude = true, editor_auto_de = quien where id = p_pieza;
  else
    raise exception 'Tipo desconocido: nadie, persona o auto.';
  end if;
end $$;
revoke execute on function asignar_editor(uuid, text, uuid) from public, anon;
grant execute on function asignar_editor(uuid, text, uuid) to authenticated;

-- Los editores automáticos que se pueden elegir en un espacio (con el nombre de su persona)
create or replace function editores_auto_del_espacio(p_espacio uuid) returns table (usuario_id uuid, nombre text, persona text, latido timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.usuario_id, e.nombre, m.nombre, e.latido from editores_auto e join miembros m on m.usuario_id = e.usuario_id and m.espacio_id = p_espacio
  where e.activo and mi_rol(p_espacio) is not null order by m.creado;
$$;
revoke execute on function editores_auto_del_espacio(uuid) from public, anon;
grant execute on function editores_auto_del_espacio(uuid) to authenticated;

-- El conector (parte 12) puede elegir quién edita como la app; registrar editores no (lo hace cada editor con su clave)

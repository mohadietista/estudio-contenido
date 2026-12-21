-- Estudio de contenido · parte 2: permisos (RLS). Mismas reglas que el motor demo de app/datos.js.
-- Dueño: todo su espacio. Los demás: lo que digan su rol y sus interruptores (miembros.permisos).
-- Las escrituras con reglas (subir, marcar listo, corregir, aprobar, mover, asignar…) van por funciones (parte 3);
-- directamente sobre las tablas solo puede escribir el dueño (y el colaborador en sus ideas, con un guardián).

-- ------------------------------------------------------------------ permisos por defecto de cada rol
-- Decisión de Moha (20-12-2026): el editor (Ayman) ve todas las piezas y puede modificar el calendario.
-- (Redefinida en la parte 9 y en la 22: la vigente es la de la parte 22.) Para añadir un interruptor nuevo: ponerlo en la última, en app/datos.js (PERMISOS y PERMISOS_DEFECTO) y usarlo con tiene_permiso().
create or replace function permisos_defecto(p_rol text) returns jsonb language sql immutable as $$
  select case p_rol
    when 'dueno'       then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":true}'::jsonb
    when 'editor'      then '{"ver_todas_las_piezas":true,"editar_calendario":true,"asignar_piezas":false}'::jsonb
    else                    '{"ver_todas_las_piezas":false,"editar_calendario":false,"asignar_piezas":false}'::jsonb end;
$$;

-- ------------------------------------------------------------------ funciones de ayuda (security definer: leen sin RLS)
create or replace function mi_rol(e uuid) returns text language sql stable security definer set search_path = public as $$
  select rol from miembros where espacio_id = e and usuario_id = auth.uid();
$$;
-- El dueño lo tiene todo; los demás, su interruptor (si falta, el de su rol)
create or replace function tiene_permiso(e uuid, k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select m.rol = 'dueno' or coalesce((m.permisos ->> k)::boolean, (permisos_defecto(m.rol) ->> k)::boolean, false)
                   from miembros m where m.espacio_id = e and m.usuario_id = auth.uid()), false);
$$;
create or replace function puede_ver_pieza(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from piezas p where p.id = pid and mi_rol(p.espacio_id) is not null
                 and (p.asignado_a = auth.uid() or p.creado_por = auth.uid() or tiene_permiso(p.espacio_id, 'ver_todas_las_piezas')));
$$;
create or replace function mis_permisos(p_espacio uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when m.rol = 'dueno' then permisos_defecto('dueno') else permisos_defecto(m.rol) || m.permisos end
  from miembros m where m.espacio_id = p_espacio and m.usuario_id = auth.uid();
$$;
create or replace function fase_orden(f text) returns int language sql immutable as $$
  select array_position(array['idea','guion','por_grabar','grabado','editando','para_revisar','listo','programado','publicado'], f);
$$;

-- ------------------------------------------------------------------ activar RLS
alter table perfiles     enable row level security;
alter table espacios     enable row level security;
alter table miembros     enable row level security;
alter table piezas       enable row level security;
alter table versiones    enable row level security;
alter table correcciones enable row level security;
alter table mensajes     enable row level security;

-- perfiles: el tuyo y los de quien comparte espacio contigo (para ver nombres)
drop policy if exists perfil_ver on perfiles;
create policy perfil_ver on perfiles for select using (
  id = auth.uid() or exists (select 1 from miembros a join miembros b on a.espacio_id = b.espacio_id where a.usuario_id = auth.uid() and b.usuario_id = perfiles.id));
drop policy if exists perfil_cambiar on perfiles;
create policy perfil_cambiar on perfiles for update using (id = auth.uid()) with check (id = auth.uid());

-- espacios: los ven sus miembros; los cambia el dueño (se crean con crear_espacio)
drop policy if exists espacio_ver on espacios;
create policy espacio_ver on espacios for select using (mi_rol(id) is not null);
drop policy if exists espacio_cambiar on espacios;
create policy espacio_cambiar on espacios for update using (mi_rol(id) = 'dueno') with check (mi_rol(id) = 'dueno');

-- miembros: los ven los del espacio; se cambian solo con funciones (invitar, cambiar_rol, cambiar_permisos, quitar_miembro)
drop policy if exists miembro_ver on miembros;
create policy miembro_ver on miembros for select using (mi_rol(espacio_id) is not null);

-- piezas: ver según el interruptor «ver_todas_las_piezas» (o si es tuya); cambiar: dueño, o colaborador en su idea
drop policy if exists pieza_ver on piezas;
create policy pieza_ver on piezas for select using (
  mi_rol(espacio_id) is not null and (asignado_a = auth.uid() or creado_por = auth.uid() or tiene_permiso(espacio_id, 'ver_todas_las_piezas')));
drop policy if exists pieza_cambiar on piezas;
create policy pieza_cambiar on piezas for update
  using (mi_rol(espacio_id) = 'dueno' or (mi_rol(espacio_id) = 'colaborador' and creado_por = auth.uid() and fase = 'idea'))
  with check (mi_rol(espacio_id) = 'dueno' or (mi_rol(espacio_id) = 'colaborador' and creado_por = auth.uid() and fase = 'idea'));
drop policy if exists pieza_borrar on piezas;
create policy pieza_borrar on piezas for delete using (mi_rol(espacio_id) = 'dueno');

-- Guardián de piezas: quien no es dueño, y no viene de una función de la parte 3, solo toca los campos de su idea.
-- (Las funciones de la parte 3 marcan «estudio.accion» y ya hacen sus propias comprobaciones.)
create or replace function guardar_pieza() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('estudio.accion', true), '') = '1' or auth.uid() is null or mi_rol(old.espacio_id) = 'dueno' then return new; end if;
  if (new.espacio_id, new.fase, new.fecha, new.hora, new.indicaciones, new.asignado_a, new.asignado_claude, new.bruto_url, new.editado_url, new.version_actual, new.creado_por)
     is distinct from (old.espacio_id, old.fase, old.fecha, old.hora, old.indicaciones, old.asignado_a, old.asignado_claude, old.bruto_url, old.editado_url, old.version_actual, old.creado_por)
  then raise exception 'Sin permiso: solo puedes cambiar el título, el formato, las redes, la idea y el guion de tus ideas' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists piezas_guardian on piezas;
create trigger piezas_guardian before update on piezas for each row execute function guardar_pieza();

-- versiones y correcciones: las ve quien ve la pieza; se escriben con funciones
drop policy if exists version_ver on versiones;
create policy version_ver on versiones for select using (puede_ver_pieza(pieza_id));
drop policy if exists correccion_ver on correcciones;
create policy correccion_ver on correcciones for select using (puede_ver_pieza(pieza_id));

-- chat: lo leen y escriben quienes ven la pieza, siempre en su nombre
drop policy if exists mensaje_ver on mensajes;
create policy mensaje_ver on mensajes for select using (puede_ver_pieza(pieza_id));
drop policy if exists mensaje_escribir on mensajes;
create policy mensaje_escribir on mensajes for insert with check (autor_id = auth.uid() and puede_ver_pieza(pieza_id));

-- Nadie anónimo toca nada
revoke all on perfiles, espacios, miembros, piezas, versiones, correcciones, mensajes from anon;

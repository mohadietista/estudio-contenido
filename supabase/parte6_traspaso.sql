-- Estudio de contenido · parte 6: preparar el traspaso de las fichas de la app Panel (fase 1.2, 20-12-2026).
-- Migración sobre las partes 1 a 5. Se puede ejecutar dos veces sin romper nada.
-- Moha (20-12-2026): «¿Podrías trasladar todo lo que hay en la app antigua a la nueva y usar esas mismas carpetas?».
-- Después de esta parte se pega `traspaso_generado.sql` (lo genera herramientas/traspaso_panel.py; no va al repositorio).

-- De dónde viene la pieza: ruta de su ficha en la bóveda (null = creada en el Estudio). Con ella el traspaso
-- se puede repetir: actualiza lo que viene de la Panel sin duplicar ni borrar lo creado en el Estudio.
alter table piezas add column if not exists origen text;
create unique index if not exists piezas_origen on piezas(origen);
-- Enlace de la publicación (YouTube, Instagram…), para lo que ya salió
alter table piezas add column if not exists publicado_url text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'piezas_publicado_url_https') then
    alter table piezas add constraint piezas_publicado_url_https check (publicado_url is null or publicado_url ~* '^https://');
  end if;
end $$;

-- Guardián de piezas (partes 2 y 5) ampliado: quien no es dueño tampoco cambia el origen ni el enlace publicado.
create or replace function guardar_pieza() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('estudio.accion', true), '') = '1' or auth.uid() is null or mi_rol(old.espacio_id) = 'dueno' then return new; end if;
  if (new.espacio_id, new.fase, new.fecha, new.hora, new.indicaciones, new.asignado_a, new.asignado_claude, new.bruto_url, new.editado_url, new.version_actual, new.creado_por, new.pieza_madre, new.origen, new.publicado_url)
     is distinct from (old.espacio_id, old.fase, old.fecha, old.hora, old.indicaciones, old.asignado_a, old.asignado_claude, old.bruto_url, old.editado_url, old.version_actual, old.creado_por, old.pieza_madre, old.origen, old.publicado_url)
  then raise exception 'Sin permiso: solo puedes cambiar el título, el formato, el canal, las redes, la idea y el guion de tus ideas' using errcode = '42501'; end if;
  return new;
end $$;

-- Invitaciones: un dueño invitado por correo (sin cuenta todavía) se une a su espacio al entrar por primera vez,
-- igual que un editor: lo hace el disparador al crear su usuario y, si la invitación llega después, aceptar_invitaciones().
-- Con coalesce(…, false): sin sesión (auth.uid() vacío) no se une nadie.
create or replace function aceptar_invitaciones() returns void language sql security definer set search_path = public as $$
  update miembros set usuario_id = auth.uid()
  where usuario_id is null and auth.uid() is not null
    and coalesce(email = lower((select email from auth.users where id = auth.uid())), false)
    and not exists (select 1 from miembros x where x.espacio_id = miembros.espacio_id and x.usuario_id = auth.uid());
$$;
revoke execute on function aceptar_invitaciones() from anon;

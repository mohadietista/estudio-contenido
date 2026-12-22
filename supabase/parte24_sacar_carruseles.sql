-- ConteniOS · parte 24 · Sacar carruseles de un vídeo largo (0.19.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 23. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (22-12-2026), sobre sacar los carruseles de cada vídeo como los clips: «Sí, añádelo».
--   1. En un vídeo largo ya aprobado, el dueño pulsa «Sacar carruseles»: `pedir_carruseles` deja una petición (aparte de la
--      de los clips: una puede estar en marcha mientras la otra ya tiene propuestas).
--   2. El editor automático (el trabajador, con su clave) transcribe el editado y propone de 2 a 4 carruseles de dos tipos:
--      «frase» (dos fotogramas y frase: unas 5 diapositivas, cada mitad con un trozo LITERAL de lo que se dice y su minuto) y
--      «guardar» (la regla o la lista del vídeo: portada, 3-7 pasos y cierre), con título, por qué y el texto de la publicación.
--   3. El dueño marca los que quiere, corrige el título y el texto de cada diapositiva (o quita una) y pulsa «Hacer estos
--      carruseles». Regla suya: primero se aprueba el texto y después se monta. `elegir_carruseles` crea una pieza «carrusel»
--      por cada uno (o rellena un hueco ya previsto y vacío que elige él: hereda su fecha), unida al vídeo (`pieza_madre`), en
--      Instagram, con el texto en `piezas.carrusel`, y directa a la cola del editor automático.
--   4. El trabajador lo monta (con plantillas fijas: el texto es un dato) y la pieza pasa a «Para revisar». Las diapositivas,
--      en el cubo privado «carruseles» (<espacio>/<pieza>/<archivo>.jpg, ligeras) y en su carpeta de Drive. Una corrección del
--      dueño vuelve a montarlo con el texto cambiado.

-- El carrusel de una pieza: {tipo: frase|guardar, diapos: [...], pie, imagenes: [rutas], drive: url, version}
alter table piezas add column if not exists carrusel jsonb check (carrusel is null or (jsonb_typeof(carrusel) = 'object' and pg_column_size(carrusel) < 40000));

-- Un carrusel bien formado (lo que manda la app al elegir): el tipo, de 2 a 10 diapositivas con textos cortos y el pie
create or replace function _carrusel_valido(c jsonb) returns boolean language sql immutable set search_path = public, pg_temp as $$
  select jsonb_typeof(c) = 'object'
     and c ->> 'tipo' in ('frase', 'guardar')
     and jsonb_typeof(c -> 'diapos') = 'array'
     and jsonb_array_length(c -> 'diapos') between 2 and 10
     and length(coalesce(c ->> 'pie', '')) <= 2200
     and not exists (select 1 from jsonb_array_elements(c -> 'diapos') d
                     where jsonb_typeof(d) <> 'object'
                        or length(coalesce(d ->> 'arriba', '')) > 220 or length(coalesce(d ->> 'abajo', '')) > 220
                        or length(coalesce(d ->> 'titulo', '')) > 160 or length(coalesce(d ->> 'texto', '')) > 600
                        or (c ->> 'tipo' = 'frase' and (nullif(trim(d ->> 'arriba'), '') is null and nullif(trim(d ->> 'abajo'), '') is null))
                        or (c ->> 'tipo' = 'guardar' and nullif(trim(coalesce(d ->> 'titulo', '') || coalesce(d ->> 'texto', '')), '') is null))
$$;

create table if not exists carruseles_peticiones (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  pieza_id    uuid not null references piezas(id) on delete cascade,
  estado      text not null default 'pedida' check (estado in ('pedida', 'trabajando', 'lista', 'hecha', 'error')),
  propuestas  jsonb not null default '[]'::jsonb check (jsonb_typeof(propuestas) = 'array' and jsonb_array_length(propuestas) <= 6 and pg_column_size(propuestas) < 60000),
  error       text not null default '' check (length(error) <= 500),
  pedida_por  uuid references auth.users(id) on delete set null,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists carruseles_peticiones_pieza on carruseles_peticiones(pieza_id, creado desc);
create unique index if not exists carruseles_peticiones_una_viva on carruseles_peticiones(pieza_id) where estado in ('pedida', 'trabajando', 'lista');
alter table carruseles_peticiones enable row level security;
drop policy if exists carruseles_peticiones_ver on carruseles_peticiones;
create policy carruseles_peticiones_ver on carruseles_peticiones for select using (coalesce(puede_ver_pieza(pieza_id), false));
revoke all on carruseles_peticiones from anon, authenticated;
grant select on carruseles_peticiones to authenticated;
grant all on carruseles_peticiones to service_role;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'carruseles_peticiones') then
    execute 'alter publication supabase_realtime add table carruseles_peticiones';
  end if;
end $$;

-- 1 · Pedir carruseles de un vídeo largo ya aprobado (el dueño)
create or replace function pedir_carruseles(p_pieza uuid) returns carruseles_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); r carruseles_peticiones;
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño saca carruseles'); end if;
  if p.formato <> 'largo' then raise exception 'Los carruseles se sacan de un vídeo largo.'; end if;
  if coalesce(p.version_actual, 0) < 1 and p.editado_url is null then raise exception 'Todavía no está editado: los carruseles se sacan del editado.'; end if;
  if fase_orden(p.fase) < fase_orden('listo') then raise exception 'Apruébalo antes: los carruseles se sacan del vídeo ya aprobado.'; end if;
  select * into r from carruseles_peticiones where pieza_id = p.id and estado in ('pedida', 'trabajando', 'lista');
  if found then return r; end if;   -- ya hay una en marcha (o con propuestas por elegir)
  insert into carruseles_peticiones (espacio_id, pieza_id, pedida_por) values (p.espacio_id, p.id, auth.uid()) returning * into r;
  return r;
end $$;

-- 2 · Elegir: p_elegidas = [{i, titulo, diapos, pie, hueco}], con el texto ya revisado por el dueño. Un carrusel por cada una,
-- nuevo o en el hueco elegido (una pieza carrusel prevista y vacía del espacio: en idea o guion, sin vídeo madre ni versiones).
create or replace function elegir_carruseles(p_peticion uuid, p_elegidas jsonb, p_canal uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r carruseles_peticiones; p piezas; c uuid; e jsonb; i int; pr jsonb; t text; car jsonb; h piezas; hueco uuid;
        nuevas uuid[] := '{}'; usadas int[] := '{}'; huecos uuid[] := '{}'; nueva piezas;
begin
  select * into r from carruseles_peticiones where id = p_peticion for update;
  if not found then raise exception 'No existe esa petición de carruseles.'; end if;
  p := _pieza(r.pieza_id);
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño elige los carruseles'); end if;
  if r.estado <> 'lista' then raise exception 'Esa petición no tiene propuestas por elegir.'; end if;
  if jsonb_typeof(p_elegidas) <> 'array' or jsonb_array_length(p_elegidas) = 0 then raise exception 'Marca al menos un carrusel.'; end if;
  if jsonb_array_length(p_elegidas) > 6 then raise exception 'Como mucho 6 carruseles.'; end if;
  c := coalesce(p_canal, (select id from canales where espacio_id = p.espacio_id and plataforma = 'instagram' and activo order by orden limit 1), p.canal_id);
  if c is not null and not exists (select 1 from canales where id = c and espacio_id = p.espacio_id) then raise exception 'Ese canal no es de este espacio.'; end if;
  perform _accion();
  perform set_config('estudio.carrusel', '1', true);   -- la única que escribe un carrusel desde una sesión (ver los disparadores de abajo)
  for e in select * from jsonb_array_elements(p_elegidas) loop
    begin i := (e ->> 'i')::int; exception when others then raise exception 'Esa propuesta no existe.'; end;
    if i is null or i < 0 or i >= jsonb_array_length(r.propuestas) then raise exception 'Esa propuesta no existe.'; end if;
    if i = any(usadas) then raise exception 'Has marcado una propuesta dos veces.'; end if;
    usadas := usadas || i;
    pr := r.propuestas -> i;
    if pr ->> 'rechazada' is not null then raise exception 'Esa propuesta la descartaste («No me convence»).'; end if;
    car := jsonb_build_object('tipo', pr ->> 'tipo', 'diapos', coalesce(e -> 'diapos', pr -> 'diapos'), 'pie', left(coalesce(e ->> 'pie', pr ->> 'pie', ''), 2200),
                              'de', jsonb_build_object('peticion', r.id, 'propuesta', i));
    if not _carrusel_valido(car) then raise exception 'El carrusel «%» no es válido: de 2 a 10 diapositivas, cada una con su texto (y no muy largo).', coalesce(e ->> 'titulo', pr ->> 'titulo', i::text); end if;
    t := left(coalesce(nullif(trim(e ->> 'titulo'), ''), pr ->> 'titulo', 'Carrusel de ' || p.titulo), 200);
    hueco := nullif(e ->> 'hueco', '')::uuid;
    if hueco is not null then
      if hueco = any(huecos) then raise exception 'Has elegido el mismo hueco para dos carruseles.'; end if;
      select * into h from piezas where id = hueco for update;
      if not found or h.espacio_id <> p.espacio_id or h.formato <> 'carrusel' or h.borrado is not null or h.pieza_madre is not null
         or h.fase not in ('idea', 'guion') or coalesce(h.version_actual, 0) > 0 or h.editado_url is not null or h.carrusel is not null then
        raise exception 'Ese hueco ya no está libre (tiene que ser un carrusel previsto y vacío).'; end if;
      huecos := huecos || hueco;
      update piezas set titulo = t, carrusel = car, pieza_madre = p.id, fase = 'editando', idea = coalesce(nullif(idea, ''), left(coalesce(pr ->> 'porque', ''), 2000)),
             asignado_claude = true, asignado_a = null, editar = 'pedido', editar_pedido = now(), canal_id = coalesce(canal_id, c), actualizado = now()
       where id = hueco returning * into nueva;
    else
      insert into piezas (espacio_id, canal_id, titulo, formato, fase, redes, idea, creado_por, pieza_madre, carrusel,
                          asignado_claude, asignado_a, editar, editar_pedido)
      values (p.espacio_id, c, t, 'carrusel', 'editando', array['instagram'], left(coalesce(pr ->> 'porque', ''), 2000), auth.uid(), p.id, car,
              true, null, 'pedido', now())
      returning * into nueva;
    end if;
    nuevas := nuevas || nueva.id;
  end loop;
  update carruseles_peticiones set estado = 'hecha', actualizado = now() where id = r.id;
  perform set_config('estudio.carrusel', '', true);
  return jsonb_build_object('carruseles', to_jsonb(nuevas));
end $$;

-- Descartar las propuestas sin hacer ninguno (para poder pedir otros)
create or replace function descartar_carruseles(p_peticion uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r carruseles_peticiones;
begin
  select * into r from carruseles_peticiones where id = p_peticion for update;
  if not found then raise exception 'No existe esa petición de carruseles.'; end if;
  if mi_rol(r.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño descarta los carruseles'); end if;
  update carruseles_peticiones set estado = 'hecha', actualizado = now() where id = r.id and estado in ('pedida', 'lista', 'error');
end $$;

revoke execute on function pedir_carruseles(uuid), elegir_carruseles(uuid, jsonb, uuid), descartar_carruseles(uuid) from public, anon;
grant execute on function pedir_carruseles(uuid), elegir_carruseles(uuid, jsonb, uuid), descartar_carruseles(uuid) to authenticated;
revoke execute on function _carrusel_valido(jsonb) from public, anon, authenticated;

-- 3 · El texto y las imágenes de un carrusel no se cambian a mano desde la app ni el conector: el texto, al elegir (o con una
-- corrección, que aplica el editor automático); las imágenes, las pone el trabajador. Solo el trabajador (sin sesión) y
-- elegir_carruseles (con su propia marca, no la de las demás acciones: crear_pieza copia lo que le pasen).
create or replace function piezas_carrusel_quieto() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(current_setting('estudio.carrusel', true), '') = '1' then return new; end if;   -- solo elegir_carruseles (o el trabajador)
  if new.carrusel is distinct from old.carrusel then
    raise exception 'Sin permiso: el texto del carrusel se cambia con una corrección' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists piezas_carrusel_quieto on piezas;
create trigger piezas_carrusel_quieto before update on piezas for each row execute function piezas_carrusel_quieto();
revoke execute on function piezas_carrusel_quieto() from public, anon, authenticated;

-- Al crear una pieza desde la app, tampoco con un carrusel ya puesto (solo elegir_carruseles)
create or replace function piezas_carrusel_nuevo() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(current_setting('estudio.carrusel', true), '') = '1' then return new; end if;   -- crear_pieza no lo pone, aunque se lo pasen
  if new.carrusel is not null then raise exception 'Sin permiso: el carrusel sale de «Sacar carruseles»' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists piezas_carrusel_nuevo on piezas;
create trigger piezas_carrusel_nuevo before insert on piezas for each row execute function piezas_carrusel_nuevo();
revoke execute on function piezas_carrusel_nuevo() from public, anon, authenticated;

-- 4 · El cubo de las diapositivas (privado, ligeras): <espacio>/<pieza>/<archivo>.jpg. Las ve quien ve la pieza; las sube y las
-- borra solo el trabajador (clave de servicio).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('carruseles', 'carruseles', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists carruseles_ver on storage.objects;
create policy carruseles_ver on storage.objects for select to authenticated using (bucket_id = 'carruseles' and puede_ver_previa(name));

-- ================================================================== 5 · El método de la 0.19.0, también para los clips
-- Moha (22-12-2026), sobre los clips del método anterior: «tiene que sacar reels con su hook, no sacar clips por sacarlos […]
-- tiene que venir con su gancho, solucionando un problema». Cada propuesta trae ahora su problema, su gancho, el texto en
-- pantalla de los 3 primeros segundos, su solución y de 1 a 4 tramos del vídeo en el orden del montaje (`tramos`); o «graba»:
-- la frase de gancho que Moha tendría que grabar. Las peticiones y las piezas de antes siguen valiendo (un solo tramo).

-- las propuestas, ahora más largas (con los tramos, el problema y la nota del juez)
alter table clips_peticiones drop constraint if exists clips_peticiones_propuestas_check;
alter table clips_peticiones add constraint clips_peticiones_propuestas_check check (jsonb_typeof(propuestas) = 'array' and jsonb_array_length(propuestas) <= 8 and pg_column_size(propuestas) < 60000);
alter table piezas drop constraint if exists piezas_clip_de_check;
alter table piezas add constraint piezas_clip_de_check check (clip_de is null or (jsonb_typeof(clip_de) = 'object' and pg_column_size(clip_de) < 8000));

create or replace function _mmss(s numeric) returns text language sql immutable set search_path = public, pg_temp as $$
  select (floor(round(s) / 60))::int || ':' || lpad((round(s)::int % 60)::text, 2, '0');
$$;

drop function if exists elegir_clips(uuid, int[], text[], uuid);
create or replace function elegir_clips(p_peticion uuid, p_elegidas int[], p_titulos text[] default null, p_canal uuid default null, p_ganchos text[] default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r clips_peticiones; p piezas; c uuid; i int; k int; pr jsonb; t text; gp text; graba text; tr jsonb; x jsonb; donde text;
        nuevas uuid[] := '{}'; nueva piezas;
begin
  select * into r from clips_peticiones where id = p_peticion for update;
  if not found then raise exception 'No existe esa petición de clips.'; end if;
  p := _pieza(r.pieza_id);
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño elige los clips'); end if;
  if r.estado <> 'lista' then raise exception 'Esa petición no tiene propuestas por elegir.'; end if;
  if coalesce(array_length(p_elegidas, 1), 0) = 0 then raise exception 'Marca al menos un clip.'; end if;
  if exists (select 1 from unnest(p_elegidas) x(n) where x.n is null or x.n < 0 or x.n >= jsonb_array_length(r.propuestas)) then raise exception 'Esa propuesta no existe.'; end if;
  if (select count(distinct x.n) from unnest(p_elegidas) x(n)) <> array_length(p_elegidas, 1) then raise exception 'Has marcado una propuesta dos veces.'; end if;
  c := coalesce(p_canal, (select id from canales where espacio_id = p.espacio_id and plataforma = 'instagram' and activo order by orden limit 1), p.canal_id);
  if c is not null and not exists (select 1 from canales where id = c and espacio_id = p.espacio_id) then raise exception 'Ese canal no es de este espacio.'; end if;
  perform _accion();
  for k in 1 .. array_length(p_elegidas, 1) loop
    i := p_elegidas[k];
    pr := r.propuestas -> i;
    if pr ->> 'rechazada' is not null then raise exception 'Esa propuesta la descartaste («No me convence»).'; end if;
    -- los tramos, en el orden del montaje (las de antes, un solo tramo)
    tr := case when jsonb_typeof(pr -> 'tramos') = 'array' then pr -> 'tramos' else jsonb_build_array(jsonb_build_object('desde', pr -> 'desde', 'hasta', pr -> 'hasta')) end;
    if jsonb_array_length(tr) not between 1 and 4 then raise exception 'Un clip va de 1 a 4 tramos del vídeo.'; end if;
    if exists (select 1 from jsonb_array_elements(tr) y where (y ->> 'desde') is null or (y ->> 'hasta') is null or (y ->> 'desde')::numeric < 0 or (y ->> 'desde')::numeric >= (y ->> 'hasta')::numeric) then
      raise exception 'Un tramo de ese clip no es válido.'; end if;
    tr := (select jsonb_agg(jsonb_build_object('desde', (y ->> 'desde')::numeric, 'hasta', (y ->> 'hasta')::numeric)) from jsonb_array_elements(tr) y);
    donde := (select string_agg(format('del %s al %s', _mmss((y ->> 'desde')::numeric), _mmss((y ->> 'hasta')::numeric)), ', luego ') from jsonb_array_elements(tr) y);
    t := left(coalesce(nullif(trim(p_titulos[k]), ''), pr ->> 'titulo', 'Clip de ' || p.titulo), 200);
    -- el texto en pantalla corregido; vacío = sin texto (distinto de no enviado, que deja el propuesto)
    gp := left(case when p_ganchos is not null and k <= coalesce(array_length(p_ganchos, 1), 0) and p_ganchos[k] is not null then trim(p_ganchos[k])
                    else coalesce(pr ->> 'gancho_pantalla', '') end, 90);
    graba := nullif(left(trim(coalesce(pr ->> 'graba', '')), 200), '');
    insert into piezas (espacio_id, canal_id, titulo, formato, fase, redes, idea, indicaciones, estilo, creado_por, pieza_madre, clip_de,
                        asignado_claude, asignado_a, editar, editar_pedido)
    values (p.espacio_id, c, t, 'clip', case when graba is null then 'editando' else 'por_grabar' end,
            case when (select plataforma from canales where id = c) = 'youtube' then array['shorts'] else array['instagram', 'shorts'] end,
            left(concat_ws(' ', nullif(pr ->> 'problema', ''), nullif(pr ->> 'porque', '')), 2000),
            format('Clip del vídeo largo «%s»: %s.%s%s En vertical, con subtítulos grandes.', p.titulo, donde,
                   case when graba is not null then format(' Antes, el gancho que tienes que grabar (3-5 s, a cámara): «%s».', graba) else '' end,
                   case when gp <> '' then format(' Texto en pantalla los 3 primeros segundos: «%s».', gp) else '' end),
            coalesce(nullif(pr ->> 'estilo', ''), ''), auth.uid(), p.id,
            jsonb_strip_nulls(jsonb_build_object('desde', (tr -> 0 ->> 'desde')::numeric, 'hasta', (tr -> 0 ->> 'hasta')::numeric, 'tramos', tr,
                                                 'gancho', pr ->> 'gancho', 'gancho_pantalla', nullif(gp, ''), 'graba', graba)),
            true, null, 'pedido', now())
    returning * into nueva;
    nuevas := nuevas || nueva.id;
  end loop;
  update clips_peticiones set estado = 'hecha', actualizado = now() where id = r.id;
  return jsonb_build_object('clips', to_jsonb(nuevas));
end $$;
revoke execute on function elegir_clips(uuid, int[], text[], uuid, text[]) from public, anon;
grant execute on function elegir_clips(uuid, int[], text[], uuid, text[]) to authenticated;
revoke execute on function _mmss(numeric) from public, anon, authenticated;

-- «No me convence»: el dueño descarta una propuesta (de clip o de carrusel) con un motivo; se guarda y el editor y el juez lo
-- leen la próxima vez que propongan en ese espacio.
create table if not exists propuestas_rechazos (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  pieza_id    uuid references piezas(id) on delete set null,
  tipo        text not null check (tipo in ('clip', 'carrusel')),
  resumen     text not null default '' check (length(resumen) <= 600),
  motivo      text not null check (motivo in ('gancho', 'nada', 'contado', 'otro')),
  nota        text not null default '' check (length(nota) <= 500),
  creado_por  uuid references auth.users(id) on delete set null,
  creado      timestamptz not null default now()
);
create index if not exists propuestas_rechazos_espacio on propuestas_rechazos(espacio_id, creado desc);
alter table propuestas_rechazos enable row level security;
drop policy if exists propuestas_rechazos_ver on propuestas_rechazos;
create policy propuestas_rechazos_ver on propuestas_rechazos for select using (coalesce(mi_rol(espacio_id) = 'dueno', false));
revoke all on propuestas_rechazos from anon, authenticated;
grant select on propuestas_rechazos to authenticated;
grant all on propuestas_rechazos to service_role;

create or replace function rechazar_propuesta(p_tipo text, p_peticion uuid, p_i int, p_motivo text, p_nota text default '') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare esp uuid; pid uuid; est text; props jsonb; pr jsonb;
begin
  if p_tipo = 'clip' then select espacio_id, pieza_id, estado, propuestas into esp, pid, est, props from clips_peticiones where id = p_peticion for update;
  elsif p_tipo = 'carrusel' then select espacio_id, pieza_id, estado, propuestas into esp, pid, est, props from carruseles_peticiones where id = p_peticion for update;
  else raise exception 'Tipo no válido.'; end if;
  if esp is null then raise exception 'No existe esa petición.'; end if;
  if mi_rol(esp) is distinct from 'dueno' then perform _sin_permiso('solo el dueño descarta propuestas'); end if;
  if est <> 'lista' then raise exception 'Esa petición no tiene propuestas por elegir.'; end if;
  if p_i is null or p_i < 0 or p_i >= jsonb_array_length(props) then raise exception 'Esa propuesta no existe.'; end if;
  if coalesce(p_motivo, '') not in ('gancho', 'nada', 'contado', 'otro') then raise exception 'Elige un motivo.'; end if;
  pr := props -> p_i;
  insert into propuestas_rechazos (espacio_id, pieza_id, tipo, resumen, motivo, nota, creado_por)
  values (esp, pid, p_tipo, left(concat_ws(' · ', pr ->> 'titulo', nullif(pr ->> 'gancho', ''), nullif(pr ->> 'problema', '')), 600), p_motivo, left(coalesce(p_nota, ''), 500), auth.uid());
  props := jsonb_set(props, array[p_i::text], pr || jsonb_build_object('rechazada', p_motivo));
  if p_tipo = 'clip' then update clips_peticiones set propuestas = props, actualizado = now() where id = p_peticion;
  else update carruseles_peticiones set propuestas = props, actualizado = now() where id = p_peticion; end if;
end $$;
revoke execute on function rechazar_propuesta(text, uuid, int, text, text) from public, anon;
grant execute on function rechazar_propuesta(text, uuid, int, text, text) to authenticated;

-- ================================================================== 6 · Salida para un carrusel que no se pudo montar
-- Sin caras buenas para la pantalla dividida (dudas) o con un error de montaje, y sin ninguna versión montada: el dueño lo pasa a
-- «texto en negro» (cada diapositiva: arriba → título, abajo → texto, sin perder nada) o lo vuelve a intentar.
create or replace function rehacer_carrusel(p_pieza uuid, p_negro boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas; car jsonb; ds jsonb;
begin
  p := _pieza(p_pieza);
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño rehace un carrusel'); end if;
  if p.formato <> 'carrusel' or p.carrusel is null then raise exception 'Esta pieza no es un carrusel sacado de un vídeo.'; end if;
  if coalesce(p.editar, '') not in ('dudas', 'error') then raise exception 'Este carrusel no está parado: no hace falta rehacerlo.'; end if;
  car := p.carrusel;
  if p_negro and car ->> 'tipo' = 'frase' then
    ds := (select jsonb_agg(case when length(coalesce(d ->> 'arriba', '')) between 1 and 160
                                 then jsonb_strip_nulls(jsonb_build_object('titulo', d ->> 'arriba', 'texto', coalesce(d ->> 'abajo', ''), 't', d -> 't_arriba'))
                                 else jsonb_strip_nulls(jsonb_build_object('titulo', '', 'texto', trim(concat_ws(' ', d ->> 'arriba', d ->> 'abajo')), 't', d -> 't_arriba')) end
                           order by o)
           from jsonb_array_elements(car -> 'diapos') with ordinality x(d, o));
    car := (car - 'fotos') || jsonb_build_object('tipo', 'guardar', 'diapos', ds);
    if not _carrusel_valido(car) then raise exception 'No se ha podido pasar a texto en negro: el texto no cabe.'; end if;
  end if;
  perform _accion();
  perform set_config('estudio.carrusel', '1', true);
  -- si ya estaba montado y se paró aplicando una corrección, se vuelve a intentar la corrección (no el texto de antes)
  update piezas set carrusel = car, editar_pedido = now(), editor_dudas = '', fase = 'editando', asignado_claude = true,
    editar = case when coalesce(p.version_actual, 0) > 0 and exists (select 1 from correcciones where pieza_id = p.id and not hecha) then 'corregir' else 'pedido' end
   where id = p.id;
  perform set_config('estudio.carrusel', '', true);
end $$;
revoke execute on function rehacer_carrusel(uuid, boolean) from public, anon;
grant execute on function rehacer_carrusel(uuid, boolean) to authenticated;

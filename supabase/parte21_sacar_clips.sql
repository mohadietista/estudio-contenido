-- ConteniOS · parte 21 · Sacar clips de un vídeo largo (0.14.2)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 20 (17 y 17b incluidas). Es repetible. Luego, pruebas_rls.sql.
--
-- Moha: «lo de los clips que salgan los mejores momentos y poder elegir cuál quiero me parece bien y así ya una vez elegidos me
-- quedo con los que quiero y ya se quedan listos».
--   1. En un vídeo largo ya editado, el dueño pulsa «Sacar clips»: `pedir_clips` deja una petición.
--   2. El editor automático del ordenador (el trabajador, con su clave) la coge, busca los mejores momentos con el método del
--      paso 11 de la skill editar-video-youtube (sobre el editado y su transcripción) y deja de 3 a 6 propuestas: desde, hasta,
--      gancho, por qué funciona, estilo vertical y título.
--   3. El dueño marca las que quiere y pulsa «Hacer estos clips»: `elegir_clips` crea una pieza «clip» por cada una, unida al
--      vídeo largo (`pieza_madre`), con su tramo (`clip_de`), en el canal vertical que elija (Instagram por defecto), directa a
--      la cola del editor automático. Las que no marca se descartan. La fecha la pone Moha.

alter table piezas add column if not exists clip_de jsonb check (clip_de is null or (jsonb_typeof(clip_de) = 'object' and pg_column_size(clip_de) < 4000));

create table if not exists clips_peticiones (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  pieza_id    uuid not null references piezas(id) on delete cascade,
  estado      text not null default 'pedida' check (estado in ('pedida', 'trabajando', 'lista', 'hecha', 'error')),
  propuestas  jsonb not null default '[]'::jsonb check (jsonb_typeof(propuestas) = 'array' and jsonb_array_length(propuestas) <= 8 and pg_column_size(propuestas) < 20000),
  error       text not null default '' check (length(error) <= 500),
  pedida_por  uuid references auth.users(id) on delete set null,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists clips_peticiones_pieza on clips_peticiones(pieza_id, creado desc);
create unique index if not exists clips_peticiones_una_viva on clips_peticiones(pieza_id) where estado in ('pedida', 'trabajando', 'lista');
alter table clips_peticiones enable row level security;
drop policy if exists clips_peticiones_ver on clips_peticiones;
create policy clips_peticiones_ver on clips_peticiones for select using (coalesce(puede_ver_pieza(pieza_id), false));
revoke all on clips_peticiones from anon, authenticated;
grant select on clips_peticiones to authenticated;
grant all on clips_peticiones to service_role;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'clips_peticiones') then
    execute 'alter publication supabase_realtime add table clips_peticiones';
  end if;
end $$;

-- 1 · Pedir clips de un vídeo largo ya editado (el dueño)
create or replace function pedir_clips(p_pieza uuid) returns clips_peticiones
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); r clips_peticiones;
begin
  if mi_rol(p.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño saca clips'); end if;
  if p.formato <> 'largo' then raise exception 'Los clips se sacan de un vídeo largo.'; end if;
  if coalesce(p.version_actual, 0) < 1 and p.editado_url is null then raise exception 'Todavía no está editado: los clips se sacan del editado.'; end if;
  if fase_orden(p.fase) < fase_orden('listo') then raise exception 'Apruébalo antes: los clips se sacan del vídeo ya aprobado.'; end if;
  select * into r from clips_peticiones where pieza_id = p.id and estado in ('pedida', 'trabajando', 'lista');
  if found then return r; end if;   -- ya hay una en marcha (o con propuestas por elegir)
  insert into clips_peticiones (espacio_id, pieza_id, pedida_por) values (p.espacio_id, p.id, auth.uid()) returning * into r;
  return r;
end $$;

-- 2 · Elegir: una pieza «clip» por cada propuesta marcada (índices desde 0), con su título; las demás se descartan
create or replace function elegir_clips(p_peticion uuid, p_elegidas int[], p_titulos text[] default null, p_canal uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r clips_peticiones; p piezas; c uuid; i int; pr jsonb; t text; nuevas uuid[] := '{}'; nueva piezas;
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
  foreach i in array p_elegidas loop
    pr := r.propuestas -> i;
    if pr is null then raise exception 'No hay la propuesta %.', i + 1; end if;
    t := left(coalesce(nullif(trim(p_titulos[array_position(p_elegidas, i)]), ''), pr ->> 'titulo', 'Clip de ' || p.titulo), 200);
    insert into piezas (espacio_id, canal_id, titulo, formato, fase, redes, idea, indicaciones, estilo, creado_por, pieza_madre, clip_de,
                        asignado_claude, asignado_a, editar, editar_pedido)
    values (p.espacio_id, c, t, 'clip', 'editando', case when (select plataforma from canales where id = c) = 'youtube' then array['shorts'] else array['instagram', 'shorts'] end,
            coalesce(pr ->> 'porque', ''),
            format('Clip del vídeo largo «%s», del %s al %s. Empieza con: «%s». En vertical, con el título arriba y subtítulos grandes.',
                   p.titulo, pr ->> 'desde_txt', pr ->> 'hasta_txt', coalesce(pr ->> 'gancho', '')),
            coalesce(nullif(pr ->> 'estilo', ''), ''), auth.uid(), p.id,
            jsonb_build_object('desde', (pr ->> 'desde')::numeric, 'hasta', (pr ->> 'hasta')::numeric, 'gancho', pr ->> 'gancho'),
            true, null, 'pedido', now())
    returning * into nueva;
    nuevas := nuevas || nueva.id;
  end loop;
  update clips_peticiones set estado = 'hecha', actualizado = now() where id = r.id;
  return jsonb_build_object('clips', to_jsonb(nuevas));
end $$;

-- Descartar las propuestas sin hacer ninguna (para poder pedir otras)
create or replace function descartar_clips(p_peticion uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r clips_peticiones;
begin
  select * into r from clips_peticiones where id = p_peticion for update;
  if not found then raise exception 'No existe esa petición de clips.'; end if;
  if mi_rol(r.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño descarta los clips'); end if;
  update clips_peticiones set estado = 'hecha', actualizado = now() where id = r.id and estado in ('pedida', 'lista', 'error');
end $$;

revoke execute on function pedir_clips(uuid), elegir_clips(uuid, int[], text[], uuid), descartar_clips(uuid) from public, anon;
grant execute on function pedir_clips(uuid), elegir_clips(uuid, int[], text[], uuid), descartar_clips(uuid) to authenticated;

-- 3 · Lo publicado ya no se cambia (revisión de la 0.14.2): ni el título, ni los títulos y miniaturas, ni la idea y el guion,
-- ni las indicaciones, desde la app o el conector. El trabajador (sin sesión) y las acciones (con sus propias reglas), sí.
create or replace function piezas_publicada_quieta() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(current_setting('estudio.accion', true), '') = '1' then return new; end if;
  if old.fase = 'publicado' and (new.titulo, new.titulos, new.miniaturas, new.idea, new.guion_gancho, new.guion_desarrollo, new.guion_cta, new.indicaciones, new.formato)
       is distinct from (old.titulo, old.titulos, old.miniaturas, old.idea, old.guion_gancho, old.guion_desarrollo, old.guion_cta, old.indicaciones, old.formato) then
    raise exception 'Sin permiso: ya está publicada: no se cambia' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists piezas_publicada_quieta on piezas;
create trigger piezas_publicada_quieta before update on piezas for each row execute function piezas_publicada_quieta();
revoke execute on function piezas_publicada_quieta() from public, anon, authenticated;

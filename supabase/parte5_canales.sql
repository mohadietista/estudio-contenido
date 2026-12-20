-- Estudio de contenido · parte 5: canales y cuentas dentro de cada espacio (fase 1.1, 20-12-2026).
-- Migración sobre las partes 1 a 4 ya ejecutadas. Se puede ejecutar dos veces sin romper nada.
-- Decisión de Moha (20-12-2026): «tiene que tener opción por ejemplo yo de elegir entre mis dos canales de YouTube o si quiero
-- elegir otra cuenta de Instagram, Amal igual poder tener varias cuentas de Instagram o YouTube».
-- Reglas: los canales los ven todos los miembros del espacio; los crean, cambian y archivan SOLO los dueños (con funciones).
-- Si el espacio tiene canales activos, cada pieza nueva va a uno (obligatorio). El reparto de la semana pasa a ser por canal.

-- ------------------------------------------------------------------ canales
create table if not exists canales (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  plataforma  text not null check (plataforma in ('youtube', 'instagram', 'tiktok', 'otra')),
  nombre      text not null check (length(nombre) between 1 and 60),
  cuenta      text not null default '' check (length(cuenta) <= 80),        -- @usuario o nombre del canal
  color       text not null default '#0077B6' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  estilo      text not null default '' check (length(estilo) <= 4000),      -- estilo de edición por defecto (texto libre de momento)
  -- Reparto de la semana de este canal: {"1":{"tipo":"persona","usuario_id":"…"},"3":…,"defecto":{"tipo":"claude"}}
  -- (1 = lunes … 7 = domingo). Día sin regla y sin «defecto» = ese día no se crea pieza en este canal.
  reparto     jsonb not null default '{}'::jsonb,
  activo      boolean not null default true,                                -- archivado = false (sus piezas se quedan)
  orden       integer not null default 0,
  creado      timestamptz not null default now()
);
create index if not exists canales_espacio on canales(espacio_id, orden);

-- La pieza va a un canal principal. Preparado (sin usar aún en la app): «pieza_madre» enlaza la versión de una pieza para
-- otro canal (p. ej. el Short de un reel) con la pieza original; cada versión lleva su propio canal, fecha y fase.
alter table piezas add column if not exists canal_id uuid references canales(id) on delete set null;
alter table piezas add column if not exists pieza_madre uuid references piezas(id) on delete set null;
create index if not exists piezas_canal on piezas(canal_id);

-- El canal (y la pieza madre) tienen que ser del mismo espacio que la pieza
create or replace function piezas_canal_del_espacio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.canal_id is not null and not exists (select 1 from canales where id = new.canal_id and espacio_id = new.espacio_id) then
    raise exception 'Ese canal no es de este espacio.'; end if;
  if new.pieza_madre is not null and (new.pieza_madre = new.id or not exists (select 1 from piezas where id = new.pieza_madre and espacio_id = new.espacio_id)) then
    raise exception 'La pieza original no es de este espacio.'; end if;
  return new;
end $$;
drop trigger if exists piezas_canal on piezas;
create trigger piezas_canal before insert or update of canal_id, pieza_madre, espacio_id on piezas for each row execute function piezas_canal_del_espacio();

-- Guardián de piezas (parte 2) ampliado: quien no es dueño tampoco cambia la pieza madre fuera de las funciones.
-- El canal sí lo puede cambiar el colaborador en sus ideas (como el título o el formato).
create or replace function guardar_pieza() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('estudio.accion', true), '') = '1' or auth.uid() is null or mi_rol(old.espacio_id) = 'dueno' then return new; end if;
  if (new.espacio_id, new.fase, new.fecha, new.hora, new.indicaciones, new.asignado_a, new.asignado_claude, new.bruto_url, new.editado_url, new.version_actual, new.creado_por, new.pieza_madre)
     is distinct from (old.espacio_id, old.fase, old.fecha, old.hora, old.indicaciones, old.asignado_a, old.asignado_claude, old.bruto_url, old.editado_url, old.version_actual, old.creado_por, old.pieza_madre)
  then raise exception 'Sin permiso: solo puedes cambiar el título, el formato, el canal, las redes, la idea y el guion de tus ideas' using errcode = '42501'; end if;
  return new;
end $$;

-- ------------------------------------------------------------------ RLS: ver, los miembros; escribir, solo con funciones (dueño)
alter table canales enable row level security;
drop policy if exists canal_ver on canales;
create policy canal_ver on canales for select using (mi_rol(espacio_id) is not null);
revoke all on canales from anon;

-- Comprueba y limpia el reparto de un canal: solo días 1-7 y «defecto», tipos conocidos, personas del espacio que editan
create or replace function _reparto_limpio(p_espacio uuid, p_reparto jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k text; v jsonb; limpio jsonb := '{}'::jsonb;
begin
  if p_reparto is null or jsonb_typeof(p_reparto) <> 'object' then return '{}'::jsonb; end if;
  for k, v in select * from jsonb_each(p_reparto) loop
    continue when k not in ('1','2','3','4','5','6','7','defecto') or jsonb_typeof(v) <> 'object';
    if v ->> 'tipo' = 'claude' then limpio := limpio || jsonb_build_object(k, jsonb_build_object('tipo', 'claude'));
    elsif v ->> 'tipo' = 'nadie' then limpio := limpio || jsonb_build_object(k, jsonb_build_object('tipo', 'nadie'));
    elsif v ->> 'tipo' = 'persona' then
      if not coalesce(exists (select 1 from miembros where espacio_id = p_espacio and usuario_id::text = v ->> 'usuario_id' and rol <> 'colaborador'), false) then
        raise exception 'El reparto solo puede asignar a un editor o al dueño del espacio.'; end if;
      limpio := limpio || jsonb_build_object(k, jsonb_build_object('tipo', 'persona', 'usuario_id', v ->> 'usuario_id'));
    end if;
  end loop;
  return limpio;
end $$;

create or replace function crear_canal(p_espacio uuid, p_datos jsonb) returns canales language plpgsql security definer set search_path = public as $$
declare c canales;
begin
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then perform _sin_permiso('solo el dueño crea canales'); end if;
  if nullif(trim(p_datos ->> 'nombre'), '') is null then raise exception 'Ponle nombre al canal.'; end if;
  insert into canales (espacio_id, plataforma, nombre, cuenta, color, estilo, reparto, orden)
  values (p_espacio, coalesce(nullif(p_datos ->> 'plataforma', ''), 'otra'), trim(p_datos ->> 'nombre'), coalesce(trim(p_datos ->> 'cuenta'), ''),
    coalesce(nullif(p_datos ->> 'color', ''), '#0077B6'), coalesce(p_datos ->> 'estilo', ''), _reparto_limpio(p_espacio, p_datos -> 'reparto'),
    coalesce((select max(orden) + 1 from canales where espacio_id = p_espacio), 0))
  returning * into c;
  return c;
end $$;

-- Cambiar un canal (nombre, cuenta, plataforma, color, estilo, reparto, orden): solo los campos que vengan en p_datos
create or replace function guardar_canal(p_canal uuid, p_datos jsonb) returns canales language plpgsql security definer set search_path = public as $$
declare c canales;
begin
  select * into c from canales where id = p_canal for update; if not found then raise exception 'Ese canal ya no existe.'; end if;
  if not coalesce(mi_rol(c.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño cambia los canales'); end if;
  if p_datos ? 'nombre' and nullif(trim(p_datos ->> 'nombre'), '') is null then raise exception 'Ponle nombre al canal.'; end if;
  update canales set
    nombre     = case when p_datos ? 'nombre' then trim(p_datos ->> 'nombre') else nombre end,
    cuenta     = case when p_datos ? 'cuenta' then coalesce(trim(p_datos ->> 'cuenta'), '') else cuenta end,
    plataforma = case when p_datos ? 'plataforma' then p_datos ->> 'plataforma' else plataforma end,
    color      = case when p_datos ? 'color' then p_datos ->> 'color' else color end,
    estilo     = case when p_datos ? 'estilo' then coalesce(p_datos ->> 'estilo', '') else estilo end,
    reparto    = case when p_datos ? 'reparto' then _reparto_limpio(c.espacio_id, p_datos -> 'reparto') else reparto end,
    orden      = case when p_datos ? 'orden' then (p_datos ->> 'orden')::int else orden end
  where id = p_canal returning * into c;
  return c;
end $$;

-- Archivar (p_activo = false) o recuperar un canal. No se borra: sus piezas lo siguen enseñando.
create or replace function archivar_canal(p_canal uuid, p_activo boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare c canales;
begin
  select * into c from canales where id = p_canal; if not found then raise exception 'Ese canal ya no existe.'; end if;
  if not coalesce(mi_rol(c.espacio_id) = 'dueno', false) then perform _sin_permiso('solo el dueño archiva canales'); end if;
  update canales set activo = coalesce(p_activo, false) where id = p_canal;
end $$;

-- ------------------------------------------------------------------ crear_pieza con canal (sustituye a la de la parte 3)
create or replace function crear_pieza(p_espacio uuid, p_datos jsonb) returns piezas language plpgsql security definer set search_path = public as $$
declare r text := mi_rol(p_espacio); p piezas; asig uuid := nullif(p_datos ->> 'asignado_a', '')::uuid; can uuid := nullif(p_datos ->> 'canal_id', '')::uuid;
begin
  if r is null or r = 'editor' then perform _sin_permiso('los editores no crean piezas'); end if;
  if r = 'dueno' and asig is not null and not exists (select 1 from miembros where espacio_id = p_espacio and usuario_id = asig) then
    raise exception 'Solo se asigna a miembros del espacio.'; end if;
  -- Canal: obligatorio si el espacio tiene canales activos; tiene que ser de este espacio y estar activo
  if can is null and exists (select 1 from canales where espacio_id = p_espacio and activo) then raise exception 'Elige el canal de la pieza.'; end if;
  if can is not null and not exists (select 1 from canales where id = can and espacio_id = p_espacio and activo) then raise exception 'Ese canal no es de este espacio o está archivado.'; end if;
  insert into piezas (espacio_id, canal_id, titulo, formato, redes, idea, creado_por, fase, fecha, hora, indicaciones, bruto_url, asignado_a, asignado_claude, guion_gancho, guion_desarrollo, guion_cta)
  values (p_espacio, can, coalesce(nullif(trim(p_datos ->> 'titulo'), ''), 'Sin título'), coalesce(p_datos ->> 'formato', 'reel'),
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_datos -> 'redes', '[]')) x), '{}'), coalesce(p_datos ->> 'idea', ''), auth.uid(),
    -- el colaborador solo crea ideas, sin fecha ni asignar
    case when r = 'dueno' then coalesce(p_datos ->> 'fase', 'idea') else 'idea' end,
    case when r = 'dueno' then nullif(p_datos ->> 'fecha', '')::date end,
    case when r = 'dueno' then nullif(p_datos ->> 'hora', '') end,
    case when r = 'dueno' then coalesce(p_datos ->> 'indicaciones', '') else '' end,
    case when r = 'dueno' then nullif(p_datos ->> 'bruto_url', '') end,
    case when r = 'dueno' and not coalesce((p_datos ->> 'asignado_claude')::boolean, false) then asig end,
    r = 'dueno' and coalesce((p_datos ->> 'asignado_claude')::boolean, false),
    coalesce(p_datos ->> 'guion_gancho', ''), coalesce(p_datos ->> 'guion_desarrollo', ''), coalesce(p_datos ->> 'guion_cta', ''))
  returning * into p;
  return p;
end $$;

-- ------------------------------------------------------------------ calendario con canal (cambia lo que devuelve: hay que borrarla antes)
drop function if exists calendario(uuid, date, date);
create function calendario(p_espacio uuid, p_desde date, p_hasta date)
returns table (id uuid, titulo text, formato text, fase text, fecha date, hora text, redes text[], asignado_a uuid, asignado_claude boolean, canal_id uuid, puede_abrir boolean, puede_mover boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if mi_rol(p_espacio) is null then perform _sin_permiso('no eres de este espacio'); end if;
  return query select p.id, p.titulo, p.formato, p.fase, p.fecha, p.hora, p.redes, p.asignado_a, p.asignado_claude, p.canal_id,
    coalesce(p.asignado_a = auth.uid() or p.creado_por = auth.uid() or tiene_permiso(p_espacio, 'ver_todas_las_piezas'), false),
    tiene_permiso(p_espacio, 'editar_calendario')
  from piezas p where p.espacio_id = p_espacio and p.fecha between p_desde and p_hasta order by p.fecha, p.hora;
end $$;

-- ------------------------------------------------------------------ reparto de la semana por canal
-- p_canal = un canal concreto; vacío = todos los canales activos. Si el espacio no tiene canales, usa espacios.reparto (como antes).
-- Crea la pieza principal (20:00) de cada día que según el reparto toque y que aún no tenga pieza EN ESE CANAL.
drop function if exists rellenar_semana(uuid, date);
create or replace function rellenar_semana(p_espacio uuid, p_lunes date, p_canal uuid default null) returns int language plpgsql security definer set search_path = public as $$
declare i int; f date; regla jsonb; n int := 0; quien uuid; c record;
  dias text[] := array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
begin
  if not coalesce(mi_rol(p_espacio) = 'dueno', false) then perform _sin_permiso('solo el dueño rellena la semana'); end if;
  if p_canal is not null and not exists (select 1 from canales where id = p_canal and espacio_id = p_espacio and activo) then
    raise exception 'Ese canal no es de este espacio o está archivado.'; end if;
  for c in
    select k.id, k.nombre, k.plataforma, k.reparto from canales k where k.espacio_id = p_espacio and k.activo and (p_canal is null or k.id = p_canal)
    union all
    select null, null, null, e.reparto from espacios e where e.id = p_espacio and p_canal is null and not exists (select 1 from canales where espacio_id = p_espacio and activo)
  loop
    for i in 0..6 loop
      f := p_lunes + i;
      regla := coalesce(c.reparto -> (i + 1)::text, c.reparto -> 'defecto');
      continue when regla is null;
      continue when exists (select 1 from piezas where espacio_id = p_espacio and fecha = f and canal_id is not distinct from c.id);
      quien := case when regla ->> 'tipo' = 'persona' then (select usuario_id from miembros where espacio_id = p_espacio and usuario_id::text = regla ->> 'usuario_id') end;
      insert into piezas (espacio_id, canal_id, titulo, formato, fase, fecha, hora, redes, asignado_a, asignado_claude, creado_por)
      values (p_espacio, c.id, 'Pieza principal del ' || dias[i + 1] || coalesce(' · ' || c.nombre, ''),
        case when c.plataforma = 'youtube' then 'largo' else 'reel' end, 'idea', f, '20:00',
        case c.plataforma when 'youtube' then '{youtube}' when 'instagram' then '{instagram}' when 'tiktok' then '{tiktok}' when 'otra' then '{}' else '{instagram,shorts}' end::text[],
        quien, regla ->> 'tipo' = 'claude', auth.uid());
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------------ tiempo real y permisos de ejecución
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'canales') then
    alter publication supabase_realtime add table public.canales;
  end if;
end $$;

revoke execute on function _reparto_limpio(uuid, jsonb) from public, anon, authenticated;
revoke execute on function crear_canal(uuid, jsonb), guardar_canal(uuid, jsonb), archivar_canal(uuid, boolean),
  crear_pieza(uuid, jsonb), calendario(uuid, date, date), rellenar_semana(uuid, date, uuid) from anon;

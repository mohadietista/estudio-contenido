-- Estudio de contenido · parte 1: tablas (Supabase / PostgreSQL)
-- Pegar entero en Supabase → SQL Editor → Run. Se puede volver a ejecutar sin romper nada.
-- Orden: parte1_tablas → parte2_permisos → parte3_acciones → parte4_tiempo_real → parte5_canales.
-- Regla de oro: cada persona solo ve los espacios a los que la han invitado y, dentro, lo que su rol y sus permisos dejan.
-- Aquí NO entra ningún dato de clientes de Nutri OS: es otro proyecto de Supabase.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ personas
create table if not exists perfiles (
  id      uuid primary key references auth.users(id) on delete cascade,
  nombre  text not null,
  email   text not null,
  creado  timestamptz not null default now()
);

-- ------------------------------------------------------------------ espacios de trabajo (el de Moha, el de Amal…)
create table if not exists espacios (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (length(nombre) between 1 and 80),
  drive_brutos    text check (drive_brutos is null or drive_brutos ~* '^https://'),
  drive_editados  text check (drive_editados is null or drive_editados ~* '^https://'),
  -- Reparto de la semana: {"1":{"tipo":"persona","usuario_id":"…"},"3":…,"defecto":{"tipo":"claude"}} (1 = lunes … 7 = domingo)
  reparto         jsonb not null default '{"defecto":{"tipo":"claude"}}'::jsonb,
  creado          timestamptz not null default now()
);

-- ------------------------------------------------------------------ miembros: rol + permisos por persona
-- usuario_id vacío = invitación pendiente (se une sola cuando esa persona entra con ese correo).
-- permisos: interruptores que el dueño enciende o apaga (el rol pone los de por defecto, ver permisos_defecto()).
create table if not exists miembros (
  id          uuid primary key default gen_random_uuid(),
  espacio_id  uuid not null references espacios(id) on delete cascade,
  usuario_id  uuid references auth.users(id) on delete cascade,
  email       text not null check (email = lower(email)),
  nombre      text not null,
  rol         text not null check (rol in ('dueno', 'editor', 'colaborador')),
  permisos    jsonb not null default '{}'::jsonb,
  creado      timestamptz not null default now(),
  unique (espacio_id, email),
  unique (espacio_id, usuario_id)
);
create index if not exists miembros_usuario on miembros(usuario_id);

-- ------------------------------------------------------------------ piezas de contenido
create table if not exists piezas (
  id                uuid primary key default gen_random_uuid(),
  espacio_id        uuid not null references espacios(id) on delete cascade,
  titulo            text not null check (length(titulo) between 1 and 200),
  formato           text not null default 'reel' check (formato in ('reel', 'largo', 'carrusel', 'clip')),
  fase              text not null default 'idea' check (fase in ('idea','guion','por_grabar','grabado','editando','para_revisar','listo','programado','publicado')),
  fecha             date,
  hora              text check (hora is null or hora ~ '^\d{2}:\d{2}$'),
  redes             text[] not null default '{}',
  idea              text not null default '',
  guion_gancho      text not null default '',
  guion_desarrollo  text not null default '',
  guion_cta         text not null default '',
  indicaciones      text not null default '',
  asignado_a        uuid references auth.users(id) on delete set null,   -- una persona…
  asignado_claude   boolean not null default false,                      -- …o Claude (fase 2)
  bruto_url         text check (bruto_url is null or bruto_url ~* '^https://'),
  editado_url       text check (editado_url is null or editado_url ~* '^https://'),
  version_actual    integer not null default 0,
  creado_por        uuid references auth.users(id) on delete set null,
  creado            timestamptz not null default now(),
  actualizado       timestamptz not null default now(),
  check (not (asignado_claude and asignado_a is not null))
);
create index if not exists piezas_espacio_fecha on piezas(espacio_id, fecha);
create index if not exists piezas_asignado on piezas(asignado_a);

create table if not exists versiones (                -- cada editado que se sube
  id          uuid primary key default gen_random_uuid(),
  pieza_id    uuid not null references piezas(id) on delete cascade,
  n           integer not null,
  url         text not null check (url ~* '^https://'),
  nota        text not null default '',
  subida_por  uuid references auth.users(id) on delete set null,
  creado      timestamptz not null default now(),
  unique (pieza_id, n)
);

create table if not exists correcciones (             -- «Corregir aquí»: el minuto (segundos) y qué cambiar
  id          uuid primary key default gen_random_uuid(),
  pieza_id    uuid not null references piezas(id) on delete cascade,
  version     integer not null,
  minuto      integer check (minuto is null or minuto >= 0),
  texto       text not null check (length(texto) between 1 and 4000),
  autor_id    uuid references auth.users(id) on delete set null,
  hecha       boolean not null default false,
  hecha_por   uuid references auth.users(id) on delete set null,
  hecha_en    timestamptz,
  creado      timestamptz not null default now()
);
create index if not exists correcciones_pieza on correcciones(pieza_id);

create table if not exists mensajes (                 -- chat entre las personas de una pieza
  id        uuid primary key default gen_random_uuid(),
  pieza_id  uuid not null references piezas(id) on delete cascade,
  autor_id  uuid not null references auth.users(id) on delete cascade,
  texto     text not null check (length(texto) between 1 and 4000),
  creado    timestamptz not null default now()
);
create index if not exists mensajes_pieza on mensajes(pieza_id, creado);

-- ------------------------------------------------------------------ al entrar por primera vez: perfil + invitaciones
create or replace function al_crear_usuario() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre, email) values (new.id, split_part(new.email, '@', 1), lower(new.email)) on conflict (id) do nothing;
  update miembros set usuario_id = new.id where email = lower(new.email) and usuario_id is null;
  return new;
end $$;
drop trigger if exists estudio_al_crear_usuario on auth.users;
create trigger estudio_al_crear_usuario after insert on auth.users for each row execute function al_crear_usuario();

create or replace function tocar_actualizado() returns trigger language plpgsql as $$ begin new.actualizado = now(); return new; end $$;
drop trigger if exists piezas_actualizado on piezas;
create trigger piezas_actualizado before update on piezas for each row execute function tocar_actualizado();

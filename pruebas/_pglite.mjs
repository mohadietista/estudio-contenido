// PGlite con un remedo mínimo de Supabase (auth.uid/jwt, los roles anon, authenticated y service_role, y storage), y todas
// las partes del SQL del Estudio. Lo usan pruebas/sql_prueba.mjs y pruebas/editor_funcion_prueba.mjs.
// PGlite no va en el repositorio: npm install --prefix ~/.cache/estudio-pglite @electric-sql/pglite
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PG = process.env.ESTUDIO_PGLITE || join(homedir(), '.cache/estudio-pglite/node_modules/@electric-sql/pglite');
export const hayPglite = () => existsSync(join(PG, 'dist', 'index.js'));
const REMEDO = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator nologin noinherit;
grant anon, authenticated, service_role to authenticator; grant anon, authenticated, service_role to postgres;
create schema auth; create schema storage; create schema extensions;
create table auth.users (id uuid primary key, email text, aud text, role text, instance_id uuid, raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), email_confirmed_at timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(auth.jwt() ->> 'role', '') $$;
create function auth.email() returns text language sql stable as $$ select auth.jwt() ->> 'email' $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[], owner uuid, created_at timestamptz default now(), updated_at timestamptz default now());
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant select on storage.objects, storage.buckets to anon, authenticated; alter table storage.buckets enable row level security;   -- como Supabase: sin política, la app no ve los cubos (sí la clave de servicio)
 grant insert, update, delete on storage.objects to anon, authenticated; grant all on storage.objects, storage.buckets to service_role;   -- como Supabase: lo decide la RLS
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create publication supabase_realtime;
`;
// Una base nueva con todas las partes pasadas (en orden: 1, 2… 13, 13b, 14…)
export async function baseConPartes() {
  const { PGlite } = await import(pathToFileURL(join(PG, 'dist', 'index.js')).href);
  const { pgcrypto } = await import(pathToFileURL(join(PG, 'dist', 'contrib', 'pgcrypto.js')).href);
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(REMEDO);
  const dir = join(RAIZ, 'supabase');
  const partes = readdirSync(dir).filter(f => /^parte\d+[a-z]?_.*\.sql$/.test(f))
    .sort((a, b) => { const k = f => { const m = f.match(/^parte(\d+)([a-z]?)/); return +m[1] * 10 + (m[2] ? m[2].charCodeAt(0) - 96 : 0); }; return k(a) - k(b); });
  const hechas = [];
  for (const f of partes) {
    try { await db.exec(readFileSync(join(dir, f), 'utf8')); hechas.push([f, null]); }
    catch (e) { hechas.push([f, e.message.split('\n')[0]]); break; }
  }
  return { db, hechas };
}

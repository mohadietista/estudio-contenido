-- Estudio de contenido · comprobación del conector (parte 12). NO deja nada guardado: todo va en una transacción que se
-- deshace al final. Pegar en SQL Editor → Run DESPUÉS de las partes 1 a 12 (y además de pruebas_rls.sql).
-- Hace de dueño, editor y otra persona, con token de la app y con token de un conector (claims con `client_id`), y mira
-- qué deja el filtro de antes de cada petición (simulando la ruta y el método de PostgREST), la política de mensajes y el
-- registro de uso. Resultado esperado: un mensaje en rojo (a propósito) con una línea «OK» por comprobación y ninguna «FALLA».
begin;
create temp table resultado (paso text, ok boolean) on commit drop;
grant all on resultado to authenticated, anon;
create temp table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, anon;

insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000d2', 'dueno-c@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-0000000000e2', 'editor-c@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-0000000000f2', 'otro-c@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

-- Una petición de la app (sin client_id) o de un conector (con client_id), a una ruta y con un método
create or replace function pg_temp.peticion(u text, conector boolean, metodo text default 'GET', ruta text default '/piezas') returns void language sql as $$
  select set_config('request.jwt.claims', (json_build_object('sub', u, 'role', 'authenticated')::jsonb
           || case when conector then jsonb_build_object('client_id', 'cliente-de-prueba') else '{}'::jsonb end)::text, true),
         set_config('role', 'authenticated', true), set_config('estudio.accion', '', true),
         set_config('request.method', metodo, true), set_config('request.path', ruta, true);
$$;
create or replace function pg_temp.falla(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;
create or replace function pg_temp.filtra(u text, conector boolean, metodo text, ruta text) returns boolean language plpgsql as $$
begin perform pg_temp.peticion(u, conector, metodo, ruta); perform conector_filtro(); return false; exception when others then return true; end $$;

-- Espacio y equipo
insert into altas_permitidas (email, puede_crear_espacio) values ('dueno-c@prueba.test', true) on conflict do nothing;
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', false);
insert into ids select 'esp', (crear_espacio('@conector')).id;
select invitar((select v from ids where k='esp'), 'editor-c@prueba.test', 'editor', 'Editor');
select pg_temp.peticion('00000000-0000-0000-0000-0000000000e2', false);
select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1));
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', false);
insert into ids select 'p', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Pieza del conector","fase":"guion"}')).id;

-- 1. ¿es un conector?
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', false);
insert into resultado values ('token de la app: no es conector', not es_conector());
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', true);
insert into resultado values ('token con client_id: es conector', es_conector());

-- 2. el filtro de antes de cada petición
insert into resultado values ('conector: no invita', pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/invitar'));
insert into resultado values ('conector: no cambia permisos ni roles ni quita a nadie', pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/cambiar_permisos')
  and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/cambiar_rol') and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/quitar_miembro'));
insert into resultado values ('conector: no crea espacios ni toca canales', pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/crear_espacio')
  and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/crear_canal') and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/archivar_canal'));
insert into resultado values ('conector: no saca de la papelera, no aprueba, no reintenta a Claude', pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/sacar_de_papelera')
  and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/aprobar') and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/reintentar_claude'));
insert into resultado values ('conector: no acepta invitaciones (eso, en la app)', pg_temp.filtra('00000000-0000-0000-0000-0000000000e2', true, 'POST', '/rpc/aceptar_invitacion'));
insert into resultado values ('conector: no escribe en las tablas del equipo', pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'PATCH', '/miembros')
  and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/canales') and pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'DELETE', '/espacios'));
insert into resultado values ('conector: sí lee (GET) el equipo, los canales y las piezas', not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'GET', '/miembros')
  and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'GET', '/canales') and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'GET', '/piezas'));
insert into resultado values ('conector: sí llama a las de leer y a las de trabajo (calendario, mover, corregir)', not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/calendario')
  and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/mover_pieza') and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/corregir'));
insert into resultado values ('la app (sin client_id) sigue pudiendo todo lo suyo', not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', false, 'POST', '/rpc/invitar')
  and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', false, 'PATCH', '/miembros') and not pg_temp.filtra('00000000-0000-0000-0000-0000000000d2', false, 'POST', '/rpc/aprobar'));
insert into resultado values ('una ruta parecida no se confunde (/rpc/invitaciones_pendientes)', not pg_temp.filtra('00000000-0000-0000-0000-0000000000e2', true, 'POST', '/rpc/invitaciones_pendientes'));
insert into resultado values ('el filtro está puesto para la API', exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
  where r.rolname = 'authenticator' and array_to_string(s.setconfig, ',') like '%pgrst.db_pre_request=public.conector_filtro%'));

-- 3. mensajes: el conector no escribe «a Claude»
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/mensajes');
insert into resultado values ('conector: escribe en el chat de la pieza', not pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto) values (%L, %L, %L)',
  (select v from ids where k='p'), '00000000-0000-0000-0000-0000000000d2', 'Hola desde mi IA')));
insert into resultado values ('conector: no escribe «a Claude»', pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)',
  (select v from ids where k='p'), '00000000-0000-0000-0000-0000000000d2', 'Claude, haz algo', 'pendiente')));
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', false, 'POST', '/mensajes');
insert into resultado values ('la app (el dueño) sí escribe a Claude', not pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)',
  (select v from ids where k='p'), '00000000-0000-0000-0000-0000000000d2', 'Claude, ¿qué falta?', 'pendiente')));

-- 4. registro de uso
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', true, 'POST', '/rpc/conector_apuntar');
select conector_apuntar('piezas', true);
select conector_apuntar('pieza', false);
insert into resultado values ('conector: cada uso queda apuntado, con su cliente', (select count(*) from conector_uso) = 2 and (select bool_and(client_id = 'cliente-de-prueba') from conector_uso));
select pg_temp.peticion('00000000-0000-0000-0000-0000000000d2', false, 'POST', '/rpc/conector_apuntar');
select conector_apuntar('piezas', true);
insert into resultado values ('desde la app no se apunta nada', (select count(*) from conector_uso) = 2);
insert into resultado values ('nadie escribe a mano en el registro', pg_temp.falla('insert into conector_uso (herramienta) values (''x'')')
  and (select count(*) from conector_uso) = 2);
select pg_temp.peticion('00000000-0000-0000-0000-0000000000f2', false);
insert into resultado values ('cada persona ve solo su registro', (select count(*) from conector_uso) = 0);
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('anon no ve el registro ni apunta', not has_table_privilege('anon', 'public.conector_uso', 'select')
  and not has_function_privilege('anon', 'public.conector_apuntar(text, boolean)', 'execute'));

-- Último paso: el resultado como un «error» a propósito, para que Supabase deshaga TODO lo de la prueba.
do $$ begin raise exception E'Resultado de la prueba del conector (no es un fallo: así se deshace todo)\n%',
  (select string_agg(case when ok then 'OK     ' else 'FALLA  ' end || paso, E'\n') from resultado); end $$;

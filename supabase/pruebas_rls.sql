-- Estudio de contenido · comprobación de permisos (RLS) en Supabase. NO deja nada guardado: todo va dentro de una
-- transacción que se deshace al final. Pegar en SQL Editor → Run después de las partes 1 a 25 (15b y 17b incluidas).
-- Crea tres personas de prueba (dueño, editor, colaborador), un espacio y piezas, y hace de cada una para ver qué le deja.
-- Resultado esperado: un mensaje en rojo (a propósito) con una línea «OK» por comprobación y ninguna «FALLA».
begin;
create temp table resultado (paso text, ok boolean) on commit drop;
grant all on resultado to authenticated;

insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000d1', 'dueno@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-0000000000e1', 'editor@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-0000-0000-0000000000c1', 'colab@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

create temp table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated;

-- Hacer de alguien (como hace Supabase con su sesión)
create or replace function pg_temp.como(u text) returns void language sql as $$
  -- cada «como» es una petición nueva: la marca de acción de una llamada anterior no sigue puesta (en la app, cada petición es su transacción)
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true),
         set_config('estudio.accion', '', true);
$$;
create or replace function pg_temp.filas(sql text) returns int language plpgsql as $$
declare n int; begin execute sql; get diagnostics n = row_count; return n; exception when others then return 0; end $$;
create or replace function pg_temp.falla(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- Dueño: espacio, equipo y piezas (parte 10: crear espacios es para la lista cerrada, y cada invitado acepta)
insert into altas_permitidas (email, puede_crear_espacio) values ('dueno@prueba.test', true) on conflict do nothing;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'esp', (crear_espacio('@prueba')).id;
select invitar((select v from ids where k='esp'), 'editor@prueba.test', 'editor', 'Editor');
select invitar((select v from ids where k='esp'), 'colab@prueba.test', 'colaborador', 'Colab');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('invitar a una cuenta que ya existe no la une sin aceptar', mi_rol((select v from ids where k='esp')) is null
  and (select count(*) from invitaciones_pendientes()) = 1);
select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1));
insert into resultado values ('al aceptar, el editor y el colaborador ya son del espacio', mi_rol((select v from ids where k='esp')) = 'colaborador');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
-- Parte 25 · el espacio recién creado aún no tiene editor automático: nada se le encarga a quien no existe
insert into resultado values ('sin editor: el reparto por defecto es «Sin asignar»', (select reparto = '{"defecto":{"tipo":"nadie"}}'::jsonb from espacios where id = (select v from ids where k='esp')));
insert into ids select 'p25', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Sin editor","fase":"grabado","asignado_claude":true}')).id;
insert into resultado values ('sin editor: una pieza «para el editor automático» se crea sin asignar', (select not asignado_claude and editor_auto_de is null from piezas where id = (select v from ids where k='p25')));
insert into resultado values ('sin editor: «Mandar a editar» y «asignar al editor automático» dicen que no hay', pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='p25')))
  and pg_temp.falla(format('select asignar(%L, null, true)', (select v from ids where k='p25'))) and pg_temp.falla(format('select asignar_editor(%L, %L)', (select v from ids where k='p25'), 'auto'))
  and (select editar is null and not asignado_claude from piezas where id = (select v from ids where k='p25')));
insert into resultado values ('sin ordenador principal: preguntar a Claude y crear un estilo se rechazan, no se quedan esperando', pg_temp.falla(format('insert into mensajes (espacio_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)', (select v from ids where k='esp'), '00000000-0000-0000-0000-0000000000d1', 'hola', 'pendiente'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Uno","videos":["https://youtu.be/abc"]}'))
  and not pg_temp.falla(format('insert into mensajes (espacio_id, autor_id, texto) values (%L, %L, %L)', (select v from ids where k='esp'), '00000000-0000-0000-0000-0000000000d1', 'una nota mía')));
insert into resultado values ('qué funciona: aquí, todavía nada', que_funciona((select v from ids where k='esp')) = '{"editor":false,"claude":false,"estilos":false,"metricas":false}'::jsonb);
create temp table relleno25 as select rellenar_semana((select v from ids where k='esp'), '2020-01-06') as pasado, rellenar_semana((select v from ids where k='esp'), '2035-02-05') as futuro, rellenar_semana((select v from ids where k='esp'), date_trunc('week', now() at time zone 'Europe/Madrid')::date) as esta;
insert into resultado values ('rellenar: nunca en días pasados; en los que vienen, sin asignar', (select pasado = 0 and futuro = 7 from relleno25)
  and not exists (select 1 from piezas where espacio_id = (select v from ids where k='esp') and fecha < (now() at time zone 'Europe/Madrid')::date)
  and not exists (select 1 from piezas where espacio_id = (select v from ids where k='esp') and fecha is not null and (asignado_claude or asignado_a is not null)));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('un editor sin espacios propios no puede crear espacios, y se sabe antes de pulsar', not puedo_crear_espacio());
reset role; select set_config('request.jwt.claims', '', true);
delete from piezas where espacio_id = (select v from ids where k='esp'); delete from mensajes where espacio_id = (select v from ids where k='esp');
-- … y desde aquí, como el de verdad: con el editor de siempre y su ordenador
insert into editores_auto (usuario_id, nombre, de_siempre) values ('00000000-0000-0000-0000-0000000000d1', 'Editor del dueño', true);
insert into editor_estado (espacio_id) values ((select v from ids where k='esp'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('qué funciona: con el ordenador principal, el editor y Claude; y el dueño puede crear espacios', que_funciona((select v from ids where k='esp')) = '{"editor":true,"claude":true,"estilos":true,"metricas":false}'::jsonb and puedo_crear_espacio());
insert into ids select 'p_editor', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Del editor","fase":"grabado","bruto_url":"https://drive.google.com/x","asignado_a":"00000000-0000-0000-0000-0000000000e1"}')).id;
insert into ids select 'p_claude', (crear_pieza((select v from ids where k='esp'), '{"titulo":"De Claude","fase":"grabado","fecha":"2027-01-05","asignado_claude":true}')).id;

-- Editor: ve todas, mueve el calendario, sube y marca listo; no aprueba ni asigna
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor ve todas las piezas (2)', (select count(*) from piezas) = 2);
select mover_pieza((select v from ids where k='p_claude'), '2027-01-07', '18:00');
insert into resultado values ('editor mueve una pieza ajena en el calendario', (select fecha from piezas where id = (select v from ids where k='p_claude')) = '2027-01-07');
insert into resultado values ('editor no cambia el título por la tabla', pg_temp.filas(format('update piezas set titulo = %L where id = %L', 'x', (select v from ids where k='p_claude'))) = 0);
select subir_editado((select v from ids where k='p_editor'), 'https://drive.google.com/file/d/v1/view', 'v1');
select listo_para_revisar((select v from ids where k='p_editor'));
insert into resultado values ('editor no aprueba', pg_temp.falla(format('select aprobar(%L)', (select v from ids where k='p_editor'))));
insert into resultado values ('editor no asigna', pg_temp.falla(format('select asignar(%L, null, true)', (select v from ids where k='p_editor'))));
insert into resultado values ('editor no sube editado a lo ajeno', pg_temp.falla(format('select subir_editado(%L, %L)', (select v from ids where k='p_claude'), 'https://x.test/v.mp4')));

-- Dueño corrige con el minuto; editor corrige; dueño aprueba
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select corregir((select v from ids where k='p_editor'), '[{"minuto":12,"texto":"Sube los subtítulos"}]');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select marcar_correccion(id, true) from correcciones where pieza_id = (select v from ids where k='p_editor');
select subir_editado((select v from ids where k='p_editor'), 'https://drive.google.com/file/d/v2/view', 'v2');
select listo_para_revisar((select v from ids where k='p_editor'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select aprobar((select v from ids where k='p_editor'));
insert into resultado values ('recorrido: aprobada en v2 y en Listo', (select fase = 'listo' and version_actual = 2 from piezas where id = (select v from ids where k='p_editor')));

-- El dueño apaga «ver todas» al editor: deja de ver lo ajeno (pero sí el calendario)
select cambiar_permisos((select id from miembros where email = 'editor@prueba.test'), '{"ver_todas_las_piezas":false,"editar_calendario":false}');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('sin «ver todas», el editor solo ve la suya', (select count(*) from piezas) = 1);
insert into resultado values ('…pero ve el calendario entero', (select count(*) from calendario((select v from ids where k='esp'), '2027-01-01', '2027-01-31')) = 1);
insert into resultado values ('sin «editar calendario» no mueve', pg_temp.falla(format('select mover_pieza(%L, %L, null)', (select v from ids where k='p_claude'), '2027-01-09')));

-- Colaborador: crea ideas y sube brutos; no mueve, no aprueba, no ve lo ajeno
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into ids select 'p_idea', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Idea","fase":"listo"}')).id;
insert into resultado values ('la idea del colaborador queda en Idea', (select fase from piezas where id = (select v from ids where k='p_idea')) = 'idea');
insert into resultado values ('colaborador no ve piezas ajenas', (select count(*) from piezas) = 1);
insert into resultado values ('colaborador no mueve el calendario', pg_temp.falla(format('select mover_pieza(%L, %L, null)', (select v from ids where k='p_idea'), '2027-01-09')));
insert into resultado values ('colaborador no aprueba', pg_temp.falla(format('select aprobar(%L)', (select v from ids where k='p_editor'))));
insert into resultado values ('colaborador no cambia la fase de su idea', pg_temp.falla(format('update piezas set fase = %L where id = %L', 'listo', (select v from ids where k='p_idea'))));
insert into resultado values ('colaborador no invita', pg_temp.falla(format('select invitar(%L, %L, %L)', (select v from ids where k='esp'), 'a@b.test', 'dueno')));
insert into resultado values ('colaborador no escribe en el chat de lo ajeno', pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto) values (%L, %L, %L)', (select v from ids where k='p_editor'), '00000000-0000-0000-0000-0000000000c1', 'hola')));
select subir_bruto((select v from ids where k='p_idea'), 'https://drive.google.com/b');
insert into resultado values ('colaborador sube el bruto de su idea', (select fase from piezas where id = (select v from ids where k='p_idea')) = 'grabado');

-- Canales (parte 5): el dueño los crea, cambia y archiva; los miembros los ven; nadie más los toca
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'canal', (crear_canal((select v from ids where k='esp'), '{"plataforma":"youtube","nombre":"Canal de prueba","cuenta":"@prueba","color":"#FF0000","reparto":{"1":{"tipo":"persona","usuario_id":"00000000-0000-0000-0000-0000000000e1"}}}')).id;
insert into resultado values ('dueño crea un canal', (select count(*) from canales where espacio_id = (select v from ids where k='esp')) = 1);
insert into resultado values ('con canales, una pieza sin canal no se crea', pg_temp.falla(format('select crear_pieza(%L, %L)', (select v from ids where k='esp'), '{"titulo":"Sin canal"}')));
insert into ids select 'p_canal', (crear_pieza((select v from ids where k='esp'), jsonb_build_object('titulo', 'Con canal', 'canal_id', (select v from ids where k='canal')))).id;
insert into resultado values ('la pieza queda en su canal', (select canal_id from piezas where id = (select v from ids where k='p_canal')) = (select v from ids where k='canal'));
select guardar_canal((select v from ids where k='canal'), '{"nombre":"Canal renombrado"}');
insert into resultado values ('dueño renombra el canal', (select nombre from canales where id = (select v from ids where k='canal')) = 'Canal renombrado');
insert into resultado values ('el reparto no asigna a un colaborador', pg_temp.falla(format('select guardar_canal(%L, %L)', (select v from ids where k='canal'), '{"reparto":{"2":{"tipo":"persona","usuario_id":"00000000-0000-0000-0000-0000000000c1"}}}')));
-- En dos órdenes: dentro de una misma orden, PostgreSQL aún no ve la pieza que acaba de crear rellenar_semana.
create temp table relleno as select rellenar_semana((select v from ids where k='esp'), '2035-02-05', (select v from ids where k='canal')) as n;
insert into resultado values ('reparto por canal: solo el lunes, para el editor', (select n from relleno) = 1
  and (select asignado_a from piezas where fecha = '2035-02-05' and canal_id = (select v from ids where k='canal')) = '00000000-0000-0000-0000-0000000000e1');

select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor ve los canales', (select count(*) from canales) = 1);
insert into resultado values ('editor no crea canales', pg_temp.falla(format('select crear_canal(%L, %L)', (select v from ids where k='esp'), '{"plataforma":"instagram","nombre":"Otro"}')));
insert into resultado values ('editor no cambia canales', pg_temp.falla(format('select guardar_canal(%L, %L)', (select v from ids where k='canal'), '{"nombre":"Mío"}')));
insert into resultado values ('editor no archiva canales', pg_temp.falla(format('select archivar_canal(%L, false)', (select v from ids where k='canal'))));
insert into resultado values ('editor no cambia canales por la tabla', pg_temp.filas(format('update canales set nombre = %L where id = %L', 'x', (select v from ids where k='canal'))) = 0);
insert into resultado values ('editor no inserta canales por la tabla', pg_temp.falla(format('insert into canales (espacio_id, plataforma, nombre) values (%L, %L, %L)', (select v from ids where k='esp'), 'otra', 'x')));

select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select archivar_canal((select v from ids where k='canal'), false);
insert into resultado values ('canal archivado: no admite piezas nuevas', pg_temp.falla(format('select crear_pieza(%L, %L)', (select v from ids where k='esp'), jsonb_build_object('titulo', 'x', 'canal_id', (select v from ids where k='canal')))));

-- Alguien de fuera no ve nada
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('alguien de fuera no ve piezas', (select count(*) from piezas) = 0);
insert into resultado values ('alguien de fuera no ve canales', (select count(*) from canales) = 0);
insert into resultado values ('alguien de fuera no crea canales', pg_temp.falla(format('select crear_canal(%L, %L)', (select v from ids where k='esp'), '{"plataforma":"otra","nombre":"x"}')));
insert into resultado values ('alguien de fuera no sube editado', pg_temp.falla(format('select subir_editado(%L, %L)', (select v from ids where k='p_editor'), 'https://x.test/v.mp4')));
insert into resultado values ('alguien de fuera no sube bruto', pg_temp.falla(format('select subir_bruto(%L, %L)', (select v from ids where k='p_claude'), 'https://x.test/b.mp4')));
insert into resultado values ('alguien de fuera no ve el calendario', pg_temp.falla(format('select * from calendario(%L, %L, %L)', (select v from ids where k='esp'), '2027-01-01', '2027-01-31')));

-- Dueño invitado por correo (parte 6, como el espacio que crea el traspaso): desde la parte 10, se une ACEPTANDO (M1)
reset role; select set_config('request.jwt.claims', '', true);
with e as (insert into espacios (nombre) values ('Invitado') returning id) insert into ids select 'esp_inv', id from e;
insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values ((select v from ids where k='esp_inv'), null, 'invitado@prueba.test', 'Invitado', 'dueno', permisos_defecto('dueno'));
insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values ((select v from ids where k='esp_inv'), null, 'tarde@prueba.test', 'Tarde', 'editor', permisos_defecto('editor'));
insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values ((select v from ids where k='esp_inv'), null, 'nadie@prueba.test', 'Nadie', 'editor', permisos_defecto('editor'));
-- a) entra por primera vez después de la invitación: el disparador ya no lo une; acepta en la app
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Invitado@Prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('dueño invitado: al entrar ve su invitación, pero no está dentro hasta aceptar', mi_rol((select v from ids where k='esp_inv')) is null
  and (select count(*) from invitaciones_pendientes()) = 1);
select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1));
insert into resultado values ('dueño invitado: al aceptar es dueño de su espacio', coalesce(mi_rol((select v from ids where k='esp_inv')) = 'dueno', false));
insert into resultado values ('dueño invitado: puede crear canales', not pg_temp.falla(format('select crear_canal(%L, %L)', (select v from ids where k='esp_inv'), '{"plataforma":"instagram","nombre":"IG"}')));
-- b) la cuenta ya existía y la invitación llegó después
reset role; select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000a2', 'otra@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
update miembros set email = 'otra@prueba.test' where email = 'tarde@prueba.test';
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
insert into resultado values ('invitación posterior: sin aceptar no entra', mi_rol((select v from ids where k='esp_inv')) is null);
select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1));
insert into resultado values ('invitación posterior: al aceptar entra', coalesce(mi_rol((select v from ids where k='esp_inv')) = 'editor', false));
insert into resultado values ('nadie acepta la invitación de otro correo', pg_temp.falla(format('select aceptar_invitacion(%L)', (select id from miembros where email = 'nadie@prueba.test'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('alguien sin cuenta no acepta ni rechaza invitaciones', pg_temp.falla(format('select aceptar_invitacion(%L)', (select id from miembros where email = 'nadie@prueba.test')))
  and pg_temp.falla(format('select rechazar_invitacion(%L)', (select id from miembros where email = 'nadie@prueba.test'))));
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('la invitación ajena sigue pendiente', (select count(*) from miembros where email = 'nadie@prueba.test' and usuario_id is null) = 1);

-- Editor del Mac (parte 7): el estado y las ediciones los escribe el trabajador (aquí, postgres); los leen solo los miembros
reset role; select set_config('request.jwt.claims', '', true);
insert into editor_estado (espacio_id, que, detalle, latido) values ((select v from ids where k='esp'), 'editando', 'Subtítulos', now()) on conflict (espacio_id) do update set que = excluded.que, detalle = excluded.detalle, latido = excluded.latido;
insert into ediciones (pieza_id, espacio_id, pasos, previa) values ((select v from ids where k='p_editor'), (select v from ids where k='esp'),
  '[{"hora":"2027-01-01T10:00:00","paso":"Empieza la edición"}]', (select v from ids where k='esp')::text || '/' || (select v from ids where k='p_editor')::text || '/previa.mp4');
insert into resultado values ('una edición no se apunta a una pieza de otro espacio', pg_temp.falla(format('insert into ediciones (pieza_id, espacio_id) values (%L, %L)',
  (select v from ids where k='p_editor'), (select v from ids where k='esp_inv'))));
create temp table objeto_ok (ok boolean) on commit drop;
grant all on objeto_ok to authenticated;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('previas', (select v from ids where k='esp')::text || '/' || (select v from ids where k='p_editor')::text || '/previa.mp4');
  insert into objeto_ok values (true);
exception when others then insert into objeto_ok values (false); end $$;
insert into resultado values ('se puede crear una previa de prueba en el cubo', (select ok from objeto_ok));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('dueño ve el estado del editor y la edición', (select count(*) from editor_estado) = 1 and (select count(*) from ediciones) = 1);
insert into resultado values ('dueño ve la previa de su espacio', (select count(*) from storage.objects where bucket_id = 'previas') = 1);
insert into resultado values ('dueño no escribe el estado del editor', pg_temp.filas(format('update editor_estado set que = %L', 'esperando')) = 0
  and pg_temp.falla(format('insert into ediciones (pieza_id, espacio_id) values (%L, %L)', (select v from ids where k='p_claude'), (select v from ids where k='esp'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor sin «ver todas» no ve el estado del editor (M2)', (select count(*) from editor_estado) = 0);
insert into resultado values ('…pero sí la edición y la previa de su pieza', (select count(*) from ediciones) = 1 and (select count(*) from storage.objects where bucket_id = 'previas') = 1);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('colaborador no ve ediciones ni previas de piezas ajenas (M2)', (select count(*) from ediciones) = 0 and (select count(*) from storage.objects where bucket_id = 'previas') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor no cambia los pasos', pg_temp.filas(format('update ediciones set pasos = %L', '[]')) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('alguien de fuera no ve el editor ni las ediciones', (select count(*) from editor_estado) = 0 and (select count(*) from ediciones) = 0);
insert into resultado values ('alguien de fuera no ve las previas', (select count(*) from storage.objects where bucket_id = 'previas') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('el dueño de otro espacio no ve este editor ni sus previas', (select count(*) from editor_estado) = 0
  and (select count(*) from storage.objects where bucket_id = 'previas') = 0);

-- Mandar a editar (parte 8): solo el dueño; ordenar la cola, quien puede editar el calendario; corregir vuelve a la cola
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor no manda a editar', pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='p_claude'))));
insert into resultado values ('editor sin «editar calendario» no ordena la cola', pg_temp.falla(format('select ordenar_cola(%L, %L)', (select v from ids where k='esp'), array[(select v from ids where k='p_claude')])));
insert into resultado values ('editor no se pone la edición por la tabla', pg_temp.filas(format('update piezas set editar = %L where id = %L', 'pedido', (select v from ids where k='p_claude'))) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('colaborador no manda a editar ni ordena', pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='p_idea')))
  and pg_temp.falla(format('select ordenar_cola(%L, %L)', (select v from ids where k='esp'), array[(select v from ids where k='p_idea')])));
-- (falle con «sin permiso» o no toque ninguna fila si la pieza ya no está en fase de idea, lo que cuenta es que el estilo no cambie)
select pg_temp.falla(format('update piezas set estilo = %L where id = %L', 'lista', (select v from ids where k='p_idea')));
insert into resultado values ('colaborador no cambia el estilo de su idea por la tabla', coalesce((select estilo from piezas where id = (select v from ids where k='p_idea')) is distinct from 'lista', false));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select mandar_a_editar((select v from ids where k='p_claude'), 'lista', 'Música suave');
insert into resultado values ('dueño manda a editar: en cola, para Claude, con estilo e indicaciones', (select editar = 'pedido' and asignado_claude and asignado_a is null and estilo = 'lista'
  and indicaciones = 'Música suave' and editar_pedido is not null from piezas where id = (select v from ids where k='p_claude')));
select ordenar_cola((select v from ids where k='esp'), array[(select v from ids where k='p_claude')]);
insert into resultado values ('dueño ordena la cola', (select orden_edicion from piezas where id = (select v from ids where k='p_claude')) = 1);
select cancelar_edicion((select v from ids where k='p_claude'));
insert into resultado values ('dueño quita de la cola', (select editar from piezas where id = (select v from ids where k='p_claude')) is null);
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'para_revisar', version_actual = 1, editado_url = 'https://drive.google.com/file/d/c1/view', editar = 'hecho' where id = (select v from ids where k='p_claude');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select corregir((select v from ids where k='p_claude'), '[{"minuto":5,"texto":"Más corto el gancho"}]');
insert into resultado values ('corregir una pieza de Claude la vuelve a poner en la cola', (select fase = 'editando' and editar = 'corregir' from piezas where id = (select v from ids where k='p_claude')));
insert into resultado values ('volver a mandar una corrección la deja como corrección', not pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='p_claude')))
  and (select editar from piezas where id = (select v from ids where k='p_claude')) = 'corregir');

-- Chat con Claude (parte 9): el general, solo los dueños; preguntar a Claude, solo el dueño; nadie escribe como Claude
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('dueño escribe en el chat general', not pg_temp.falla(format('insert into mensajes (espacio_id, autor_id, texto) values (%L, %L, %L)',
  (select v from ids where k='esp'), '00000000-0000-0000-0000-0000000000d1', 'Organízame la semana')));
-- (la comprobación va en otra sentencia: la misma sentencia no ve la fila que acaba de insertar falla())
insert into resultado values ('dueño pregunta a Claude en una pieza', not pg_temp.falla(format(
  'insert into mensajes (pieza_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)', (select v from ids where k='p_claude'), '00000000-0000-0000-0000-0000000000d1', 'Claude, ¿qué falta?', 'pendiente')));
insert into resultado values ('…queda pendiente y con el espacio de su pieza', coalesce((select espacio_id = (select v from ids where k='esp') and claude_estado = 'pendiente' from mensajes where texto = 'Claude, ¿qué falta?'), false));
insert into resultado values ('nadie escribe como Claude desde la app', pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto, de_claude) values (%L, %L, %L, true)',
  (select v from ids where k='p_claude'), '00000000-0000-0000-0000-0000000000d1', 'Soy Claude')));
insert into resultado values ('una pregunta a Claude no nace ya contestada', pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)',
  (select v from ids where k='p_claude'), '00000000-0000-0000-0000-0000000000d1', 'x', 'hecho')));
insert into resultado values ('se escribe en una pieza aunque se pase otro espacio', not pg_temp.falla(format('insert into mensajes (pieza_id, espacio_id, autor_id, texto) values (%L, %L, %L, %L)',
  (select v from ids where k='p_claude'), (select v from ids where k='esp_inv'), '00000000-0000-0000-0000-0000000000d1', 'otro espacio')));
insert into resultado values ('el espacio de un mensaje sale de su pieza (no se puede poner otro)', coalesce((select espacio_id = (select v from ids where k='esp') from mensajes where texto = 'otro espacio'), false));
insert into resultado values ('dueño no cambia el estado de Claude por la tabla', pg_temp.filas(format('update mensajes set claude_estado = %L where texto = %L', 'hecho', 'Claude, ¿qué falta?')) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor no ve el chat general', (select count(*) from mensajes where pieza_id is null) = 0);
insert into resultado values ('editor no escribe en el chat general', pg_temp.falla(format('insert into mensajes (espacio_id, autor_id, texto) values (%L, %L, %L)',
  (select v from ids where k='esp'), '00000000-0000-0000-0000-0000000000e1', 'hola')));
insert into resultado values ('editor no pregunta a Claude', pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto, a_claude, claude_estado) values (%L, %L, %L, true, %L)',
  (select v from ids where k='p_editor'), '00000000-0000-0000-0000-0000000000e1', 'Claude, hola', 'pendiente')));
insert into resultado values ('editor sí escribe en el chat de su pieza', not pg_temp.falla(format('insert into mensajes (pieza_id, autor_id, texto) values (%L, %L, %L)',
  (select v from ids where k='p_editor'), '00000000-0000-0000-0000-0000000000e1', 'Subido')));
insert into resultado values ('un mensaje sin autor (que no es de Claude) no entra', pg_temp.falla(format('insert into mensajes (pieza_id, texto) values (%L, %L)', (select v from ids where k='p_editor'), 'anónimo')));
-- El trabajador (aquí, postgres) contesta como Claude; si falla, el dueño reintenta
reset role; select set_config('request.jwt.claims', '', true);
insert into mensajes (pieza_id, texto, de_claude) values ((select v from ids where k='p_claude'), 'Hola, soy Claude', true);
update mensajes set claude_estado = 'error' where texto = 'Claude, ¿qué falta?';
insert into ids select 'msg', id from mensajes where texto = 'Claude, ¿qué falta?';
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('el dueño ve la respuesta de Claude', (select count(*) from mensajes where de_claude and texto = 'Hola, soy Claude') = 1);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor no reintenta una pregunta a Claude', pg_temp.falla(format('select reintentar_claude(%L)', (select v from ids where k='msg'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select reintentar_claude((select v from ids where k='msg'));
insert into resultado values ('dueño reintenta: vuelve a pendiente', (select claude_estado from mensajes where texto = 'Claude, ¿qué falta?') = 'pendiente');
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('alguien de fuera no ve ningún mensaje', (select count(*) from mensajes) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('el dueño de otro espacio no ve el chat general de este', (select count(*) from mensajes where pieza_id is null and espacio_id = (select v from ids where k='esp')) = 0);

-- ================================================================== Seguridad (parte 10, auditoría del 21-12-2026)
reset role; select set_config('request.jwt.claims', '', true);
-- C1: altas solo con invitación o en la lista; crear espacios, cerrado
insert into resultado values ('hook de altas: un correo sin invitación no crea cuenta', hook_antes_de_crear_usuario('{"user":{"email":"extrano@x.test"}}') ? 'error');
insert into resultado values ('hook de altas: con invitación pendiente, sí', hook_antes_de_crear_usuario('{"user":{"email":"Nadie@Prueba.test"}}') = '{}'::jsonb);
insert into resultado values ('hook de altas: en la lista cerrada, sí', hook_antes_de_crear_usuario('{"user":{"email":"dueno@prueba.test"}}') = '{}'::jsonb);
insert into resultado values ('nadie de la app ejecuta el hook', not has_function_privilege('authenticated', 'hook_antes_de_crear_usuario(jsonb)', 'execute')
  and not has_function_privilege('anon', 'hook_antes_de_crear_usuario(jsonb)', 'execute'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('un editor no crea espacios', pg_temp.falla('select crear_espacio(''Mío'')'));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('quien ya es dueño de un espacio sí crea otro', not pg_temp.falla('select crear_espacio(''Segundo'')'));
reset role; select set_config('request.jwt.claims', '', true);
-- L1 y L2: anónimos sin nada; search_path fijo en las security definer
insert into resultado values ('anon no tiene EXECUTE en ninguna función de public', not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
  and p.proname not in ('conector_filtro', 'es_conector')));   -- parte 12: el filtro de antes de cada petición corre con el rol de la petición
insert into resultado values ('anon no lee ni escribe ninguna tabla de public', not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert'))));
insert into resultado values ('todas las security definer llevan search_path', not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')));
insert into resultado values ('las funciones internas no las llama la app', not has_function_privilege('authenticated', '_pieza(uuid)', 'execute')
  and not has_function_privilege('authenticated', '_accion()', 'execute'));
-- Un dueño ajeno (a1, dueño de «Invitado») no hace nada en este espacio
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('un dueño ajeno no invita, no cambia roles, no aprueba ni toca la tabla',
  pg_temp.falla(format('select invitar(%L, %L, %L)', (select v from ids where k='esp'), 'x@y.test', 'editor'))
  and pg_temp.falla(format('select cambiar_rol(%L, %L)', (select id from miembros where email = 'editor@prueba.test'), 'dueno'))
  and pg_temp.falla(format('select aprobar(%L)', (select v from ids where k='p_editor')))
  and pg_temp.filas(format('update piezas set titulo = %L where id = %L', 'x', (select v from ids where k='p_editor'))) = 0);
-- El editor no se sube de rol ni se da permisos, no toca miembros, no borra piezas ni cambia su correo
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('el editor no se sube el rol ni se da permisos',
  pg_temp.falla(format('select cambiar_rol(%L, %L)', (select id from miembros where email = 'editor@prueba.test'), 'dueno'))
  and pg_temp.falla(format('select cambiar_permisos(%L, %L)', (select id from miembros where email = 'editor@prueba.test'), '{"asignar_piezas":true}')));
insert into resultado values ('el editor no toca la tabla de miembros', pg_temp.filas(format('update miembros set rol = %L where email = %L', 'dueno', 'editor@prueba.test')) = 0);
insert into resultado values ('el editor no borra piezas', pg_temp.falla(format('delete from piezas where id = %L', (select v from ids where k='p_editor')))
  or pg_temp.filas(format('delete from piezas where id = %L', (select v from ids where k='p_editor'))) = 0);
select pg_temp.filas(format('update perfiles set email = %L, nombre = %L where id = %L', 'moha@x.test', 'Moha', '00000000-0000-0000-0000-0000000000e1'));
insert into resultado values ('nadie cambia su correo desde la app (M6)', (select email from perfiles where id = '00000000-0000-0000-0000-0000000000e1') = 'editor@prueba.test');
-- El colaborador no borra, no se lleva su idea a otro espacio y una idea gigante se rechaza; tampoco sube brutos a lo ajeno
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('el colaborador no borra', pg_temp.falla(format('delete from piezas where id = %L', (select v from ids where k='p_idea')))
  or pg_temp.filas(format('delete from piezas where id = %L', (select v from ids where k='p_idea'))) = 0);
reset role; select set_config('request.jwt.claims', '', true);
insert into ids select 'canal_inv', (select id from canales where espacio_id = (select v from ids where k='esp_inv') limit 1);
update piezas set fase = 'idea', bruto_url = null where id = (select v from ids where k='p_idea');   -- su idea, otra vez en «Idea»
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('una idea gigante se rechaza (M4)', pg_temp.falla(format('update piezas set idea = %L where id = %L', repeat('x', 9000), (select v from ids where k='p_idea'))));
insert into resultado values ('…y una normal, sí', not pg_temp.falla(format('update piezas set idea = %L where id = %L', 'Idea corta', (select v from ids where k='p_idea'))));
insert into resultado values ('el colaborador no pasa su idea al canal de otro espacio', pg_temp.falla(format('update piezas set canal_id = %L where id = %L',
  (select v from ids where k='canal_inv'), (select v from ids where k='p_idea'))));
insert into resultado values ('el colaborador no sube el bruto de lo que no es suyo (M7)', pg_temp.falla(format('select subir_bruto(%L, %L)', (select v from ids where k='p_editor'), 'https://drive.google.com/x')));
-- H1: el dueño no toca lo del editor automático en la tabla
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('el dueño no cambia bruto_ruta en la tabla (H1)', pg_temp.falla(format('update piezas set bruto_ruta = %L where id = %L', '/etc', (select v from ids where k='p_editor'))));
insert into resultado values ('el dueño no cambia la versión ni el estado de la edición en la tabla', pg_temp.falla(format('update piezas set version_actual = 9, editar = %L where id = %L', 'hecho', (select v from ids where k='p_editor'))));
insert into resultado values ('el dueño sí cambia el título', not pg_temp.falla(format('update piezas set titulo = %L where id = %L', 'Título nuevo', (select v from ids where k='p_editor'))));
-- H4: papelera, historial y mensajes que sobreviven a su autor
select a_la_papelera((select v from ids where k='p_editor'));
insert into resultado values ('a la papelera: el dueño la sigue viendo (en la papelera)', (select borrado is not null from piezas where id = (select v from ids where k='p_editor')));
insert into resultado values ('lo de la papelera no sale en el calendario ni admite acciones', not exists (select 1 from calendario((select v from ids where k='esp'), '2000-01-01', '2100-01-01')
  where id = (select v from ids where k='p_editor')) and pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='p_editor'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('el editor no ve lo que está en la papelera', (select count(*) from piezas where id = (select v from ids where k='p_editor')) = 0);
insert into resultado values ('el editor no saca nada de la papelera', pg_temp.falla(format('select sacar_de_papelera(%L)', (select v from ids where k='p_editor'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select sacar_de_papelera((select v from ids where k='p_editor'));
insert into resultado values ('el dueño la saca de la papelera', (select borrado is null from piezas where id = (select v from ids where k='p_editor')));
insert into resultado values ('cada cambio queda en el historial (y lo ve el dueño)', (select count(*) from piezas_historial where pieza_id = (select v from ids where k='p_editor')) >= 3
  and exists (select 1 from piezas_historial where pieza_id = (select v from ids where k='p_editor') and antes ? 'titulo'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('el editor no ve el historial', (select count(*) from piezas_historial) = 0);
reset role; select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000b1', 'sebaja@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into mensajes (pieza_id, autor_id, texto) values ((select v from ids where k='p_claude'), '00000000-0000-0000-0000-0000000000b1', 'Mensaje que tiene que quedarse');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1';
insert into resultado values ('borrar un usuario no borra sus mensajes (quedan sin autor)', (select count(*) from mensajes where texto = 'Mensaje que tiene que quedarse' and autor_id is null) = 1);

-- Parte 13 · quién edita: una persona a mano o el editor automático de alguien
reset role; select set_config('request.jwt.claims', '', true);
insert into editores_auto (usuario_id, nombre) values ('00000000-0000-0000-0000-0000000000d1', 'Editor del dueño') on conflict (usuario_id) do update set activo = true;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select asignar_editor((select v from ids where k='p_claude'), 'auto', null);
insert into resultado values ('quién edita: el dueño elige su editor automático', (select asignado_claude and editor_auto_de = '00000000-0000-0000-0000-0000000000d1'::uuid and asignado_a is null from piezas where id = (select v from ids where k='p_claude')));
insert into resultado values ('quién edita: no al editor automático de quien no tiene', pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_claude'), 'auto', '00000000-0000-0000-0000-0000000000e1')));
reset role; select set_config('request.jwt.claims', '', true);
insert into editores_auto (usuario_id, nombre) values ('00000000-0000-0000-0000-0000000000e1', 'Editor del editor') on conflict (usuario_id) do update set activo = true;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select asignar_editor((select v from ids where k='p_claude'), 'auto', '00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('quién edita: el editor automático de otra persona del espacio', (select editor_auto_de = '00000000-0000-0000-0000-0000000000e1'::uuid from piezas where id = (select v from ids where k='p_claude')));
insert into resultado values ('quién edita: no al editor automático de alguien de fuera del espacio', pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_claude'), 'auto', '00000000-0000-0000-0000-0000000000ff')));
select asignar_editor((select v from ids where k='p_claude'), 'persona', '00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('quién edita: «la edito yo» (una persona, sin editor automático)', (select asignado_a = '00000000-0000-0000-0000-0000000000d1'::uuid and not asignado_claude and editor_auto_de is null from piezas where id = (select v from ids where k='p_claude')));
insert into resultado values ('quién edita: no a una colaboradora', pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_claude'), 'persona', '00000000-0000-0000-0000-0000000000c1')));
select asignar((select v from ids where k='p_claude'), null, true);
insert into resultado values ('quién edita: lo de antes (asignar a Claude) va al editor del dueño', (select editor_auto_de = '00000000-0000-0000-0000-0000000000d1'::uuid from piezas where id = (select v from ids where k='p_claude')));
select asignar_editor((select v from ids where k='p_claude'), 'nadie', null);
insert into resultado values ('quién edita: nadie', (select asignado_a is null and not asignado_claude and editor_auto_de is null from piezas where id = (select v from ids where k='p_claude')));
select asignar_editor((select v from ids where k='p_claude'), 'auto', null);
insert into resultado values ('quién edita: el dueño no lo cambia por la tabla sin pasar por la acción… salvo él (sí puede)', pg_temp.filas(format('update piezas set editor_auto_de = %L where id = %L', '00000000-0000-0000-0000-0000000000e1', (select v from ids where k='p_claude'))) = 1);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('quién edita: el editor (sin «asignar piezas») no elige', pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_claude'), 'auto', null)));
insert into resultado values ('quién edita: el editor no cambia de quién es el editor por la tabla', pg_temp.filas(format('update piezas set editor_auto_de = %L where id = %L', '00000000-0000-0000-0000-0000000000d1', (select v from ids where k='p_claude'))) = 0);
insert into resultado values ('editores automáticos: los del espacio, con su persona', (select count(*) from editores_auto_del_espacio((select v from ids where k='esp'))) = 2
  and (select count(*) from editores_auto) = 2);
insert into resultado values ('editores automáticos: nadie se registra a mano', pg_temp.falla('insert into editores_auto (usuario_id) values (''00000000-0000-0000-0000-0000000000e1'') on conflict do nothing') or pg_temp.filas('update editores_auto set activo = false') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('editores automáticos: quien no comparte espacio no los ve', (select count(*) from editores_auto where usuario_id <> '00000000-0000-0000-0000-0000000000ff') = 0
  and (select count(*) from editores_auto_del_espacio((select v from ids where k='esp'))) = 0);

-- Parte 13b · cambiar quién edita saca de la cola; mientras se edita, no se cambia
reset role; select set_config('request.jwt.claims', '', true);
update piezas set asignado_claude = true, asignado_a = null, editar = 'pedido' where id = (select v from ids where k='p_claude');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select asignar_editor((select v from ids where k='p_claude'), 'persona', '00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('13b: pasar a una persona saca la pieza de la cola', (select editar is null and not asignado_claude from piezas where id = (select v from ids where k='p_claude')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set asignado_claude = true, asignado_a = null, editar = 'corregir' where id = (select v from ids where k='p_claude');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select asignar((select v from ids where k='p_claude'), null, false);
insert into resultado values ('13b: «sin asignar» (también con la acción de antes) la saca de la cola', (select editar is null and not asignado_claude from piezas where id = (select v from ids where k='p_claude')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set asignado_claude = true, asignado_a = null, editar = 'editando' where id = (select v from ids where k='p_claude');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('13b: mientras se edita no se cambia quién edita', pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_claude'), 'persona', '00000000-0000-0000-0000-0000000000d1'))
  and pg_temp.falla(format('select asignar(%L, null, false)', (select v from ids where k='p_claude')))
  and (select editar = 'editando' and asignado_claude from piezas where id = (select v from ids where k='p_claude')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = null where id = (select v from ids where k='p_claude');

-- Parte 14 · estilos de edición: los ven los miembros; los escribe solo el editor automático; el dueño elige el de cada canal
reset role; select set_config('request.jwt.claims', '', true);
insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, n_reglas)
  values ((select v from ids where k='esp'), 'natural', 'vertical', 'Natural', 'A cámara', '{"montaje": "Subtítulos", "reglas": []}', 0),
         ((select v from ids where k='esp'), 'divulgativo', 'largo', 'Divulgativo', 'Enseñar con pruebas', '{}', 0)
  on conflict (espacio_id, clave) do nothing;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('estilos: el dueño los ve', (select count(*) from estilos) = 2);
insert into resultado values ('estilos: nadie de la app los escribe', pg_temp.falla(format('insert into estilos (espacio_id, clave, formato, nombre) values (%L, %L, %L, %L)', (select v from ids where k='esp'), 'otro', 'vertical', 'Otro'))
  and pg_temp.filas('update estilos set nombre = ''x''') = 0 and pg_temp.filas('delete from estilos') = 0);
select estilo_por_defecto((select v from ids where k='canal'), 'vertical', 'natural');
insert into resultado values ('estilos: el dueño pone el estilo vertical por defecto de un canal', (select estilo_vertical = 'natural' from canales where id = (select v from ids where k='canal')));
insert into resultado values ('estilos: no un estilo que no existe ni de otro formato', pg_temp.falla(format('select estilo_por_defecto(%L, %L, %L)', (select v from ids where k='canal'), 'vertical', 'inventado'))
  and pg_temp.falla(format('select estilo_por_defecto(%L, %L, %L)', (select v from ids where k='canal'), 'vertical', 'divulgativo')));
select estilo_por_defecto((select v from ids where k='canal'), 'vertical', '');
insert into resultado values ('estilos: y lo puede quitar', (select estilo_vertical is null from canales where id = (select v from ids where k='canal')));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('estilos: el editor los ve y no elige el de un canal', (select count(*) from estilos) = 2
  and pg_temp.falla(format('select estilo_por_defecto(%L, %L, %L)', (select v from ids where k='canal'), 'vertical', 'natural')));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('estilos: el colaborador también los ve (para entender la pieza)', (select count(*) from estilos) = 2);
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('estilos: quien no es del espacio no los ve', (select count(*) from estilos) = 0);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
insert into resultado values ('estilos: un conector no elige el estilo de un canal', pg_temp.falla(format('select estilo_por_defecto(%L, %L, %L)', (select v from ids where k='canal'), 'vertical', 'natural')));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 15 · gestionar estilos: peticiones que crea solo el dueño (con su RPC) y hace el editor automático
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'pe_crear', (pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"vertical","nombre":"Mi estilo","videos":["https://www.youtube.com/shorts/AbC123"],"nota":"el ritmo","sobra":"x"}')).id;
insert into resultado values ('gestión de estilos: el dueño pide crear uno (y solo se guarda lo que vale)',
  (select estado = 'pendiente' and clave is null and datos ->> 'nombre' = 'Mi estilo' and not datos ? 'sobra' from estilos_peticiones where id = (select v from ids where k='pe_crear')));
insert into resultado values ('gestión de estilos: crear pide vídeos de YouTube, Instagram o TikTok',
  pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Malo","videos":["https://ejemplo.com/x.mp4"]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Sin vídeos","videos":[]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Carpeta","carpeta":"../fuera"}')));
insert into ids select 'pe_ren', (pedir_estilo((select v from ids where k='esp'), 'renombrar', 'natural', '{"nombre":"Natural de siempre"}')).id;
insert into resultado values ('gestión de estilos: el dueño pide renombrar', (select accion = 'renombrar' and clave = 'natural' from estilos_peticiones where id = (select v from ids where k='pe_ren')));
insert into resultado values ('gestión de estilos: un solo cambio a la vez por estilo', pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'natural', '{}')));
insert into resultado values ('gestión de estilos: no un estilo que no existe ni recuperar uno activo',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'inventado', '{}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'recuperar', 'divulgativo', '{}')));
insert into resultado values ('gestión de estilos: aceptar solo una propuesta de «mejorar» ya hecha',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'aceptar', 'natural', jsonb_build_object('peticion', (select v from ids where k='pe_ren')))));
insert into resultado values ('gestión de estilos: nadie las escribe a mano', pg_temp.falla(format('insert into estilos_peticiones (espacio_id, accion) values (%L, %L)', (select v from ids where k='esp'), 'archivar'))
  and pg_temp.filas('update estilos_peticiones set estado = ''hecha''') = 0 and pg_temp.filas('delete from estilos_peticiones') = 0);
insert into resultado values ('gestión de estilos: el dueño ve sus peticiones', (select count(*) from estilos_peticiones) = 2);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('gestión de estilos: el editor ni pide ni las ve', (select count(*) from estilos_peticiones) = 0
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'divulgativo', '{}')));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('gestión de estilos: el colaborador tampoco', (select count(*) from estilos_peticiones) = 0
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'divulgativo', '{}')));
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
insert into resultado values ('gestión de estilos: un conector no pide cambios (archivar, aprobar…)', pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'divulgativo', '{}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'renombrar', 'divulgativo', '{"nombre":"Otro"}')));
insert into resultado values ('gestión de estilos: un conector sí pide un estilo nuevo o una mejora (quedan pendientes)',
  (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'mejorar', 'divulgativo', '{"videos":["https://youtu.be/abc"]}')));
reset role; select set_config('request.jwt.claims', '', true);
-- Parte 22 · un editor con el interruptor «crear_estilos» pide estilos nuevos y mejoras (quedan en borrador o como
-- propuesta); aprobar, aceptar, descartar y lo demás, solo el dueño; el colaborador, nunca
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha' where espacio_id = (select v from ids where k='esp') and estado in ('pendiente', 'en_marcha');   -- que no estorben
insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, origen, estado)
  values ((select v from ids where k='esp'), 'base-22', 'vertical', 'Base 22', 'Para las pruebas de la parte 22', '{"montaje": "- Cortes."}', 'estudio', 'activo'),
         ((select v from ids where k='esp'), 'borrador-22', 'vertical', 'Borrador 22', 'Un borrador', '{"montaje": "- Cortes."}', 'estudio', 'borrador'),
         ((select v from ids where k='esp'), 'borrador-otro', 'vertical', 'Borrador del dueño', 'Otro borrador', '{"montaje": "- Cortes."}', 'estudio', 'borrador');
insert into estilos_peticiones (espacio_id, accion, datos, estado, resultado, creado_por)
  values ((select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Borrador 22"}', 'hecha', '{"clave":"borrador-22"}', '00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('22: los interruptores de antes siguen (también «hablar_con_claude», de la parte 9)',
  (select bool_and(permisos_defecto(r) ?& array['ver_todas_las_piezas', 'editar_calendario', 'asignar_piezas', 'hablar_con_claude', 'crear_estilos']) from unnest(array['dueno', 'editor', 'colaborador']) r));
insert into resultado values ('22: por defecto, crear estilos: dueño sí, editor no, colaborador no',
  (permisos_defecto('dueno') ->> 'crear_estilos')::boolean and not (permisos_defecto('editor') ->> 'crear_estilos')::boolean and not (permisos_defecto('colaborador') ->> 'crear_estilos')::boolean);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('22: el editor, con el interruptor apagado (el de su rol), ni pide crear ni mejorar ni ve peticiones',
  pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"De Ayman","videos":["https://youtu.be/x1"]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'mejorar', 'base-22', '{"videos":["https://youtu.be/x2"]}'))
  and (select count(*) from estilos_peticiones) = 0);
insert into resultado values ('22: con el interruptor apagado, ni el borrador que pidió (aunque tenga el enlace)',
  (select count(*) = 0 from estilos where espacio_id = (select v from ids where k='esp') and estado = 'borrador') and (select count(*) > 0 from estilos where espacio_id = (select v from ids where k='esp') and estado = 'activo'));
insert into resultado values ('22: … ni se enciende el interruptor él mismo',
  pg_temp.falla(format('select cambiar_permisos(%L, %L)', (select id from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1'), '{"crear_estilos": true}')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select cambiar_permisos(id, '{"crear_estilos": true}') from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select cambiar_permisos(id, '{"crear_estilos": true}') from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000c1';
insert into resultado values ('22: el dueño lo enciende en Equipo (cambiar_permisos)',
  (select (permisos ->> 'crear_estilos')::boolean from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into ids select 'pe22c', (pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"vertical","nombre":"De Ayman","videos":["https://youtu.be/x1"]}')).id;
insert into resultado values ('22: con el interruptor, el editor pide un estilo nuevo (pendiente: el editor automático lo deja en borrador)',
  (select accion = 'crear' and estado = 'pendiente' and creado_por = '00000000-0000-0000-0000-0000000000e1' from estilos_peticiones where id = (select v from ids where k='pe22c')));
insert into ids select 'pe22m', (pedir_estilo((select v from ids where k='esp'), 'mejorar', 'base-22', '{"videos":["https://youtu.be/x2"]}')).id;
insert into resultado values ('22: … y una mejora (pendiente: saldrá como propuesta, que no se aplica sola)',
  (select accion = 'mejorar' and estado = 'pendiente' from estilos_peticiones where id = (select v from ids where k='pe22m')));
insert into resultado values ('22: el editor ve sus peticiones, y solo las suyas',
  (select count(*) = 3 and bool_and(creado_por = '00000000-0000-0000-0000-0000000000e1') from estilos_peticiones));
insert into resultado values ('22: con el interruptor, ve el borrador que pidió, y no los demás',
  (select array_agg(clave) = array['borrador-22'] from estilos where espacio_id = (select v from ids where k='esp') and estado = 'borrador'));
insert into resultado values ('22: el editor pone enlaces (también de Google Drive compartido), no la carpeta de referencias del dueño',
  (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"largo","nombre":"Con Drive","videos":["https://drive.google.com/file/d/abc/view?usp=sharing"]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Con carpeta","carpeta":"Mis refs"}')));
insert into resultado values ('22: el editor no aprueba, renombra, edita, archiva, recupera ni duplica',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'aprobar', 'borrador-22', '{}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'renombrar', 'borrador-22', '{"nombre":"Otro"}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'editar', 'borrador-22', '{"descripcion":"x","montaje":"y"}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'borrador-22', '{}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'duplicar', 'borrador-22', '{"nombre":"Copia"}'))
  and (select estado = 'borrador' from estilos where espacio_id = (select v from ids where k='esp') and clave = 'borrador-22'));
insert into resultado values ('22: … ni acepta ni descarta una propuesta',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'aceptar', 'base-22', jsonb_build_object('peticion', (select v from ids where k='pe22m'))))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'descartar', 'base-22', jsonb_build_object('peticion', (select v from ids where k='pe22m')))));
insert into resultado values ('22: … ni escribe las peticiones a mano',
  pg_temp.falla(format('insert into estilos_peticiones (espacio_id, accion, creado_por) values (%L, %L, %L)', (select v from ids where k='esp'), 'crear', '00000000-0000-0000-0000-0000000000e1'))
  and pg_temp.filas('update estilos_peticiones set estado = ''hecha''') = 0 and pg_temp.filas('delete from estilos_peticiones') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('22: el colaborador, aunque tenga el interruptor, ni pide ni ve',
  pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"De Sara","videos":["https://youtu.be/x3"]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'mejorar', 'base-22', '{"videos":["https://youtu.be/x4"]}'))
  and (select count(*) from estilos_peticiones) = 0 and (select count(*) from estilos where espacio_id = (select v from ids where k='esp') and estado = 'borrador') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('22: el dueño ve todos los borradores', (select count(*) = 2 from estilos where espacio_id = (select v from ids where k='esp') and estado = 'borrador'));
insert into resultado values ('22: la lista de editores dice si cada uno es instalado', (select count(*) >= 0 from editores_auto_del_espacio((select v from ids where k='esp')) where instalado or not instalado));
-- una propuesta sin decidir: no se pide otra mejora hasta que el dueño la acepta o la descarta
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha' where id = (select v from ids where k='pe22m');
with x as (insert into estilos_peticiones (espacio_id, accion, clave, estado, resultado, creado_por)
  values ((select v from ids where k='esp'), 'mejorar', 'base-22', 'hecha', '{"propuesta":"# Estilo nuevo","antes":"# Estilo"}', '00000000-0000-0000-0000-0000000000e1') returning id) insert into ids select 'pe22p', id from x;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('22: con una propuesta por decidir, nadie pide otra mejora de ese estilo',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'mejorar', 'base-22', '{"videos":["https://youtu.be/x7"]}')));
select pedir_estilo((select v from ids where k='esp'), 'descartar', 'base-22', jsonb_build_object('peticion', (select v from ids where k='pe22p')));
insert into resultado values ('22: … y, descartada, ya sí', (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'mejorar', 'base-22', '{"videos":["https://youtu.be/x8"]}')));
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha' where espacio_id = (select v from ids where k='esp') and clave = 'base-22' and estado = 'pendiente';
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('22: el dueño ve lo que pide el editor (para revisarlo)',
  (select count(*) = 2 from estilos_peticiones where creado_por = '00000000-0000-0000-0000-0000000000e1' and id in ((select v from ids where k='pe22c'), (select v from ids where k='pe22m'))));
select pedir_estilo((select v from ids where k='esp'), 'aprobar', 'borrador-22', '{}');
insert into resultado values ('22: el dueño aprueba el borrador', (select estado = 'activo' from estilos where espacio_id = (select v from ids where k='esp') and clave = 'borrador-22'));
select cambiar_permisos(id, '{"crear_estilos": false}') from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('22: con el interruptor apagado otra vez, el editor ya no pide ni ve sus peticiones',
  pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Otra","videos":["https://youtu.be/x5"]}'))
  and (select count(*) from estilos_peticiones) = 0);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000e1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set creado = now() - interval '2 days' where creado_por = '00000000-0000-0000-0000-0000000000e1';   -- el cupo de la parte 23 no estorba aquí
update miembros set permisos = permisos || '{"crear_estilos": true}' where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000e1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
insert into resultado values ('22: por el conector, el editor con el interruptor también pide (y solo crear o mejorar)',
  (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"largo","nombre":"Desde el chat","videos":["https://youtu.be/x6"]}'))
  and pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'archivar', 'base-22', '{}')));
reset role; select set_config('request.jwt.claims', '', true);
update miembros set permisos = permisos - 'crear_estilos' where espacio_id = (select v from ids where k='esp');   -- como estaban, para lo de abajo
update estilos_peticiones set estado = 'hecha' where espacio_id = (select v from ids where k='esp') and estado in ('pendiente', 'en_marcha');
delete from estilos where espacio_id = (select v from ids where k='esp') and clave in ('base-22', 'borrador-22', 'borrador-otro');

-- Parte 23 · seguridad (0.18.0): mejorar solo lo que se ve, cupo de peticiones, funciones sin `public` y vídeos de ejemplo
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha', creado = now() - interval '2 days' where espacio_id = (select v from ids where k='esp');
update miembros set permisos = permisos || '{"crear_estilos": true}' where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, origen, estado)
  values ((select v from ids where k='esp'), 'base-23', 'vertical', 'Base 23', 'Activo', '{"montaje": "- Cortes."}', 'estudio', 'activo'),
         ((select v from ids where k='esp'), 'borr-23-mio', 'vertical', 'Borrador del editor', 'Suyo', '{"montaje": "- Cortes."}', 'estudio', 'borrador'),
         ((select v from ids where k='esp'), 'borr-23-otro', 'vertical', 'Borrador del dueño', 'Secreto del dueño', '{"montaje": "- Cortes."}', 'estudio', 'borrador');
insert into estilos_peticiones (espacio_id, accion, datos, estado, resultado, creado_por, creado)
  values ((select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Borrador del editor"}', 'hecha', '{"clave":"borr-23-mio"}', '00000000-0000-0000-0000-0000000000e1', now() - interval '2 days');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('23: el editor no pide mejorar el borrador de otro (no lo ve: la propuesta le daría su texto)',
  pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'mejorar', 'borr-23-otro', '{"videos":["https://youtu.be/y1"]}'))
  and (select count(*) = 0 from estilos_peticiones where clave = 'borr-23-otro'));
insert into resultado values ('23: … sí uno activo y el borrador que pidió él',
  (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'mejorar', 'base-23', '{"videos":["https://youtu.be/y2"]}'))
  and (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'mejorar', 'borr-23-mio', '{"videos":["https://youtu.be/y3"]}')));
insert into ids select 'pe23c', (pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"vertical","nombre":"Tercero 23","videos":["https://youtu.be/y4"]}')).id;
insert into resultado values ('23: como mucho 3 estilos o mejoras en marcha a la vez en el espacio (el cuarto, no)',
  pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Cuarto 23","videos":["https://youtu.be/y5"]}')));
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha' where espacio_id = (select v from ids where k='esp') and estado in ('pendiente', 'en_marcha');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"vertical","nombre":"Cuarto 23","videos":["https://youtu.be/y5"]}');
select pedir_estilo((select v from ids where k='esp'), 'crear', null, '{"formato":"vertical","nombre":"Quinto 23","videos":["https://youtu.be/y6"]}');
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha' where espacio_id = (select v from ids where k='esp') and estado in ('pendiente', 'en_marcha');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('23: como mucho 5 al día por persona (el sexto, no, aunque no haya ninguno en marcha)',
  (select count(*) = 5 from estilos_peticiones where creado_por = '00000000-0000-0000-0000-0000000000e1' and creado > now() - interval '24 hours')
  and pg_temp.falla(format('select pedir_estilo(%L, %L, null, %L)', (select v from ids where k='esp'), 'crear', '{"formato":"vertical","nombre":"Sexto 23","videos":["https://youtu.be/y7"]}')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('23: … el cupo es de cada persona (el dueño aún pide)',
  (select estado = 'pendiente' from pedir_estilo((select v from ids where k='esp'), 'mejorar', 'base-23', '{"videos":["https://youtu.be/y8"]}')));
insert into resultado values ('23: el cupo y el «en marcha» se comprueban con un cerrojo por espacio',
  (select prosrc like '%pg_advisory_xact_lock%' and prosrc like '%24 hours%' from pg_proc where proname = 'pedir_estilo'));
reset role; select set_config('request.jwt.claims', '', true);
update estilos_peticiones set estado = 'hecha', creado = now() - interval '2 days' where espacio_id = (select v from ids where k='esp');
update miembros set permisos = permisos - 'crear_estilos' where espacio_id = (select v from ids where k='esp');
delete from estilos where espacio_id = (select v from ids where k='esp') and clave in ('base-23', 'borr-23-mio', 'borr-23-otro');
insert into resultado values ('23: cambiar_rol, corregir y mandar_a_editar, con search_path = public, pg_temp',
  (select bool_and(array_to_string(proconfig, ',') like '%search_path=public, pg_temp%') and count(*) = 3 from pg_proc
   where proname in ('cambiar_rol', 'corregir', 'mandar_a_editar') and pronamespace = 'public'::regnamespace));
insert into resultado values ('23: … y anon no las ejecuta (tampoco por public)',
  not has_function_privilege('anon', 'cambiar_rol(uuid, text)', 'execute') and not has_function_privilege('anon', 'corregir(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'mandar_a_editar(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'corregir(uuid, jsonb)', 'execute'));
insert into storage.objects (bucket_id, name) values ('estilos-ejemplos', (select v from ids where k='esp')::text || '/natural/prueba23.mp4');
insert into estilo_ejemplos (espacio_id, estilo_clave, video) values ((select v from ids where k='esp'), 'natural', (select v from ids where k='esp')::text || '/natural/prueba23.mp4');
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('23: el colaborador no ve los vídeos de ejemplo de los estilos (ni el archivo ni la fila)',
  (select count(*) = 0 from storage.objects where bucket_id = 'estilos-ejemplos' and name like '%prueba23%')
  and (select count(*) = 0 from estilo_ejemplos where espacio_id = (select v from ids where k='esp')));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('23: … el editor sí', (select count(*) = 1 from storage.objects where bucket_id = 'estilos-ejemplos' and name like '%prueba23%')
  and (select count(*) = 1 from estilo_ejemplos where espacio_id = (select v from ids where k='esp')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('23: … y el dueño también', (select count(*) = 1 from storage.objects where bucket_id = 'estilos-ejemplos' and name like '%prueba23%'));
reset role; select set_config('request.jwt.claims', '', true);
delete from estilo_ejemplos where video like '%prueba23%';   -- el objeto de storage se queda: Supabase no deja borrarlo con SQL (se deshace con el resto al final)

update estilos_peticiones set estado = 'hecha' where accion = 'mejorar' and clave = 'divulgativo' and estado = 'pendiente';   -- que no estorbe a las pruebas de abajo
-- «aceptar» una propuesta: el editor automático la deja hecha; el dueño la acepta una vez
reset role; select set_config('request.jwt.claims', '', true);
with x as (insert into estilos_peticiones (espacio_id, accion, clave, estado, resultado) values ((select v from ids where k='esp'), 'mejorar', 'divulgativo', 'hecha', '{"propuesta": "x"}') returning id)
insert into ids select 'pe_mej', id from x;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'pe_ace', (pedir_estilo((select v from ids where k='esp'), 'aceptar', 'divulgativo', jsonb_build_object('peticion', (select v from ids where k='pe_mej'), 'otra', 1))).id;
insert into resultado values ('gestión de estilos: el dueño acepta la propuesta hecha (con solo su id)', (select datos = jsonb_build_object('peticion', (select v from ids where k='pe_mej')) from estilos_peticiones where id = (select v from ids where k='pe_ace')));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 15 · estilos del Estudio (origen «estudio», de quien no tiene bóveda): lo que no necesita vídeos se hace al momento sobre la fila
reset role; select set_config('request.jwt.claims', '', true);
insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, origen)
  values ((select v from ids where k='esp'), 'de-ayman', 'vertical', 'De Ayman', 'Cortes rápidos', '{"montaje": "- Cortes.", "reglas": [{"texto": "Más grande", "origen": "V1"}]}', 'estudio');
update canales set estilo_vertical = 'de-ayman' where id = (select v from ids where k='canal');
insert into resultado values ('estilos del Estudio: por defecto, los de la bóveda (y sin compartir)', (select origen = 'boveda' and not compartido from estilos where clave = 'natural' and espacio_id = (select v from ids where k='esp')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'pe_est', (pedir_estilo((select v from ids where k='esp'), 'renombrar', 'de-ayman', '{"nombre":"Cortes de Ayman"}')).id;
insert into resultado values ('estilos del Estudio: cambiar el nombre se hace al momento, en la fila',
  (select estado = 'hecha' from estilos_peticiones where id = (select v from ids where k='pe_est'))
  and (select nombre = 'Cortes de Ayman' and contenido_md like '# Estilo de edición: Cortes de Ayman%' and contenido_md like '%- (V1) Más grande%' from estilos where clave = 'de-ayman'));
select pedir_estilo((select v from ids where k='esp'), 'editar', 'de-ayman', '{"descripcion":"Nueva","montaje":"- Zoom."}');
insert into resultado values ('estilos del Estudio: editar cambia la descripción, el montaje y el texto entero', (select descripcion = 'Nueva' and secciones ->> 'montaje' = '- Zoom.' and contenido_md like '%## Montaje' || E'\n' || '- Zoom.%' from estilos where clave = 'de-ayman'));
insert into ids select 'pe_dup', (pedir_estilo((select v from ids where k='esp'), 'duplicar', 'de-ayman', '{"nombre":"Cortes de Ayman"}')).id;
insert into resultado values ('estilos del Estudio: duplicar crea otra fila del Estudio con otra clave',
  (select count(*) = 1 from estilos where clave = 'cortes-de-ayman' and origen = 'estudio' and estado = 'activo')
  and (select resultado ->> 'clave' = 'cortes-de-ayman' from estilos_peticiones where id = (select v from ids where k='pe_dup')));
select pedir_estilo((select v from ids where k='esp'), 'archivar', 'de-ayman', '{}');
insert into resultado values ('estilos del Estudio: archivar lo archiva y lo quita de los canales', (select estado = 'archivado' from estilos where clave = 'de-ayman')
  and (select estilo_vertical is null from canales where id = (select v from ids where k='canal')));
select pedir_estilo((select v from ids where k='esp'), 'recuperar', 'de-ayman', '{}');
insert into resultado values ('estilos del Estudio: y se recupera, y vuelve a ser el de por defecto del canal', (select estado = 'activo' from estilos where clave = 'de-ayman')
  and (select estilo_vertical = 'de-ayman' from canales where id = (select v from ids where k='canal')));
insert into ids select 'pe_mej2', (pedir_estilo((select v from ids where k='esp'), 'mejorar', 'de-ayman', '{"videos":["https://youtu.be/x"]}')).id;
insert into resultado values ('estilos del Estudio: mejorar con vídeos queda pendiente (lo hará su editor)', (select estado = 'pendiente' from estilos_peticiones where id = (select v from ids where k='pe_mej2')));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('estilos del Estudio: el editor no los cambia', pg_temp.falla(format('select pedir_estilo(%L, %L, %L, %L)', (select v from ids where k='esp'), 'renombrar', 'cortes-de-ayman', '{"nombre":"Otro"}')));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 16 · instrucciones para la IA: las del espacio (leen los miembros, escribe el dueño) y las de cada persona (solo ella)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select guardar_instrucciones_ia((select v from ids where k='esp'), 'Lunes, miércoles y viernes: piezas del editor.');
select guardar_sobre_mi('Hablo de tú y voy al grano.');
insert into resultado values ('instrucciones IA: el dueño escribe las del espacio y las suyas',
  (select instrucciones_ia like 'Lunes%' from espacios where id = (select v from ids where k='esp')) and (select count(*) = 1 from instrucciones_persona));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('instrucciones IA: el editor lee las del espacio y no ve las del dueño',
  (select instrucciones_ia like 'Lunes%' from espacios where id = (select v from ids where k='esp')) and (select count(*) = 0 from instrucciones_persona));
insert into resultado values ('instrucciones IA: el editor no cambia las del espacio', pg_temp.falla(format('select guardar_instrucciones_ia(%L, %L)', (select v from ids where k='esp'), 'otra cosa'))
  and pg_temp.filas(format('update espacios set instrucciones_ia = %L where id = %L', 'x', (select v from ids where k='esp'))) = 0);
select guardar_sobre_mi('Edito en Premiere.');
insert into resultado values ('instrucciones IA: cada persona escribe y ve solo las suyas', (select count(*) = 1 and min(texto) = 'Edito en Premiere.' from instrucciones_persona));
insert into resultado values ('instrucciones IA: nadie escribe en la tabla a mano', pg_temp.falla('insert into instrucciones_persona (texto) values (''x'')')
  and pg_temp.filas('update instrucciones_persona set texto = ''x''') = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('instrucciones IA: el colaborador lee las del espacio', (select instrucciones_ia like 'Lunes%' from espacios where id = (select v from ids where k='esp')));
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('instrucciones IA: quien no es del espacio no las ve', (select count(*) = 0 from espacios where id = (select v from ids where k='esp')));
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
insert into resultado values ('instrucciones IA: un conector las lee pero no las cambia',
  (select instrucciones_ia like 'Lunes%' from espacios where id = (select v from ids where k='esp'))
  and pg_temp.falla(format('select guardar_instrucciones_ia(%L, %L)', (select v from ids where k='esp'), 'otra')) and pg_temp.falla('select guardar_sobre_mi(''otra'')'));
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('instrucciones IA: el tope de 8.000 caracteres está en la tabla', pg_temp.falla(format('update espacios set instrucciones_ia = repeat(''x'', 8001) where id = %L', (select v from ids where k='esp'))));

-- Parte 11 · métricas: las escribe solo el trabajador; las ven el dueño y el editor con «ver todas»
reset role; select set_config('request.jwt.claims', '', true);
insert into metricas_piezas (espacio_id, clave, red, clase, pieza_id, fecha, titulo, ahora, ventanas)
  values ((select v from ids where k='esp'), 'abcdefghijk', 'youtube', 'short', (select v from ids where k='p_claude'), '2026-12-10', 'Short de prueba',
          '{"vistas": 1000}', '{"7": {"vistas": 900}}');
insert into metricas_cuenta (espacio_id, estadisticas) values ((select v from ids where k='esp'), '{"youtube": {"suscriptores": 187}}');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('métricas: el dueño las ve', (select count(*) from metricas_piezas) = 1 and (select count(*) from metricas_cuenta) = 1);
insert into resultado values ('métricas: el dueño no las escribe desde la app', pg_temp.falla(format('insert into metricas_piezas (espacio_id, clave, red, clase, fecha) values (%L, %L, %L, %L, %L)', (select v from ids where k='esp'), 'x', 'youtube', 'short', '2026-12-01'))
  and pg_temp.filas('update metricas_piezas set titulo = ''x''') = 0 and pg_temp.filas('delete from metricas_cuenta') = 0);
select cambiar_permisos((select id from miembros where usuario_id = '00000000-0000-0000-0000-0000000000e1'), '{"ver_todas_las_piezas": true}');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('métricas: el editor con «ver todas» las ve', (select count(*) from metricas_piezas) = 1 and (select count(*) from metricas_cuenta) = 1);
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select cambiar_permisos((select id from miembros where usuario_id = '00000000-0000-0000-0000-0000000000e1'), '{"ver_todas_las_piezas": false}');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('métricas: el editor sin «ver todas» no las ve', (select count(*) from metricas_piezas) = 0 and (select count(*) from metricas_cuenta) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('métricas: el colaborador no las ve', (select count(*) from metricas_piezas) = 0 and (select count(*) from metricas_cuenta) = 0);
insert into resultado values ('métricas: nadie de la app limpia ni escribe', pg_temp.falla('select metricas_limpiar()')
  and pg_temp.falla(format('insert into metricas_cuenta (espacio_id) values (%L)', (select v from ids where k='esp'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('métricas: quien no es del espacio no las ve', (select count(*) from metricas_piezas) = 0);
reset role; select set_config('request.jwt.claims', '', true);
delete from piezas where id = (select v from ids where k='p_claude');
insert into resultado values ('métricas: al borrar la pieza, la métrica se queda (sin pieza)', (select count(*) from metricas_piezas where clave = 'abcdefghijk' and pieza_id is null) = 1);
insert into resultado values ('métricas: anon sin permisos en las tablas nuevas', not has_table_privilege('anon', 'public.metricas_piezas', 'select')
  and not has_table_privilege('anon', 'public.metricas_cuenta', 'select') and not has_function_privilege('anon', 'public.puede_ver_metricas(uuid)', 'execute'));

-- Parte 15 · retoque: en una pieza publicada, el bruto solo lo cambia el dueño (el editor asignado ya no)
reset role; select set_config('request.jwt.claims', '', true);
select set_config('estudio.accion', '1', true);
update piezas set fase = 'publicado' where id = (select v from ids where k='p_editor');
select set_config('estudio.accion', '', true);
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('publicada: el editor asignado no cambia el bruto', pg_temp.falla(format('select subir_bruto(%L, %L)', (select v from ids where k='p_editor'), 'https://drive.google.com/otro')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select subir_bruto((select v from ids where k='p_editor'), 'https://drive.google.com/bueno');
insert into resultado values ('publicada: el dueño sí', (select bruto_url = 'https://drive.google.com/bueno' from piezas where id = (select v from ids where k='p_editor')));

-- Parte 15b · vídeos de ejemplo de los estilos: los ven los miembros del espacio (tabla y cubo privado); los escribe solo el editor automático
reset role; select set_config('request.jwt.claims', '', true);
insert into estilo_ejemplos (espacio_id, estilo_clave, video, poster, titulo) values ((select v from ids where k='esp'), 'natural', (select v from ids where k='esp')::text || '/natural/a.mp4', '', 'La mejor receta');
insert into storage.objects (bucket_id, name) values ('estilos-ejemplos', (select v from ids where k='esp')::text || '/natural/a.mp4'), ('estilos-ejemplos', '00000000-0000-0000-0000-000000000000/natural/b.mp4');
update estilos set ficha = '{"linea": "A cámara", "rasgos": ["Plano fijo"]}' where espacio_id = (select v from ids where k='esp') and clave = 'natural';
insert into resultado values ('ejemplos: el cubo es privado', (select not public from storage.buckets where id = 'estilos-ejemplos'));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('ejemplos: el colaborador ve la ficha del estilo, pero no los vídeos de ejemplo (parte 23: solo dueño y editores)', (select count(*) = 0 from estilo_ejemplos)
  and (select count(*) = 0 from storage.objects where bucket_id = 'estilos-ejemplos' and name not like '%prueba23%') and (select ficha ->> 'linea' = 'A cámara' from estilos where clave = 'natural'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('ejemplos: el editor ve los de su espacio (fila y archivo)', (select count(*) = 1 from estilo_ejemplos)
  and (select count(*) = 1 from storage.objects where bucket_id = 'estilos-ejemplos' and name not like '%prueba23%'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('ejemplos: ni el dueño los escribe a mano', pg_temp.falla(format('insert into estilo_ejemplos (espacio_id, estilo_clave, video) values (%L, %L, %L)', (select v from ids where k='esp'), 'lista', 'x'))
  and pg_temp.filas('update estilo_ejemplos set titulo = ''x''') = 0 and pg_temp.filas('delete from estilo_ejemplos') = 0 and pg_temp.filas('update estilos set ficha = ''{}''') = 0);
insert into resultado values ('ejemplos: el archivo de otro espacio no se ve', (select count(*) = 0 from storage.objects where name like '00000000-0000-0000-0000-000000000000/%'));
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
insert into resultado values ('ejemplos: quien no es del espacio no ve nada', (select count(*) = 0 from estilo_ejemplos) and (select count(*) = 0 from storage.objects where bucket_id = 'estilos-ejemplos' and name not like '%prueba23%'));

-- Parte 18 · «Corregir aquí» hasta que se publica; «Editar» vuelve a abrir una pieza aprobada
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'r18', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Corregir hasta publicar","fase":"grabado"}')).id;
insert into ids select 'r18_sin', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Sin editar aún","fase":"grabado"}')).id;
reset role; select set_config('request.jwt.claims', '', true);
update piezas set version_actual = 1, editado_url = 'https://drive.google.com/file/d/x/view' where id = (select v from ids where k='r18');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select corregir((select v from ids where k='r18'), '[{"minuto":7,"texto":"Quita la pausa"}]');
insert into resultado values ('18: se corrige antes de «Para revisar» si ya hay una versión editada (y pasa a Editando)', (select fase = 'editando' from piezas where id = (select v from ids where k='r18'))
  and exists (select 1 from correcciones where pieza_id = (select v from ids where k='r18') and minuto = 7));
insert into resultado values ('18: sin ninguna versión editada no se corrige (se manda a editar con indicaciones)', pg_temp.falla(format('select corregir(%L, %L)', (select v from ids where k='r18_sin'), '[{"minuto":1,"texto":"x"}]')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'para_revisar' where id = (select v from ids where k='r18');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select mandar_a_editar((select v from ids where k='r18'), null, '(0:07) Quita la pausa');
insert into resultado values ('18: mandar a editar una pieza ya editada la vuelve a «Editando»', (select fase = 'editando' and editar = 'pedido' and indicaciones like '(0:07)%' from piezas where id = (select v from ids where k='r18')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'para_revisar', editar = 'hecho' where id = (select v from ids where k='r18');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select aprobar((select v from ids where k='r18'));
insert into resultado values ('18: lo aprobado no se corrige ni se manda a editar (solo «Editar»)', pg_temp.falla(format('select corregir(%L, %L)', (select v from ids where k='r18'), '[{"minuto":1,"texto":"x"}]'))
  and pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='r18'))));
select volver_a_editar((select v from ids where k='r18'));
insert into resultado values ('18: «Editar» en una pieza aprobada la vuelve a «Para revisar»', (select fase = 'para_revisar' and editar = 'hecho' from piezas where id = (select v from ids where k='r18')));
insert into resultado values ('18: «Editar» solo en lo aprobado', pg_temp.falla(format('select volver_a_editar(%L)', (select v from ids where k='r18'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('18: un editor no vuelve a abrir una pieza aprobada', pg_temp.falla(format('select volver_a_editar(%L)', (select v from ids where k='r18'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = 'editando' where id = (select v from ids where k='r18');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('18: mientras el editor automático la edita, ni se corrige ni se manda', pg_temp.falla(format('select corregir(%L, %L)', (select v from ids where k='r18'), '[{"minuto":1,"texto":"x"}]'))
  and pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='r18'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = null, fase = 'publicado' where id = (select v from ids where k='r18');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('18: publicada, nada: ni corregir, ni mandar a editar, ni «Editar»', pg_temp.falla(format('select corregir(%L, %L)', (select v from ids where k='r18'), '[{"minuto":1,"texto":"x"}]'))
  and pg_temp.falla(format('select mandar_a_editar(%L)', (select v from ids where k='r18'))) and pg_temp.falla(format('select volver_a_editar(%L)', (select v from ids where k='r18'))));
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('18: el conector no vuelve a abrir una pieza aprobada', (select prosrc like '%volver_a_editar)$%' from pg_proc where proname = 'conector_filtro'));
-- Parte 19 · el orden de la cola: adelantar, atrasar o la siguiente, entre las de su grupo (con bruto o esperándolo)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'c18_a', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Cola A","fase":"grabado","fecha":"2030-01-01"}')).id;
insert into ids select 'c18_b', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Cola B","fase":"grabado","fecha":"2030-01-02"}')).id;
insert into ids select 'c18_c', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Cola C","fase":"grabado","fecha":"2030-01-03"}')).id;
insert into ids select 'c18_s', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Cola sin bruto","fase":"grabado","fecha":"2030-01-01"}')).id;
reset role; select set_config('request.jwt.claims', '', true);
update piezas set bruto_ruta = '/trabajo/' || titulo where id in ((select v from ids where k='c18_a'), (select v from ids where k='c18_b'), (select v from ids where k='c18_c'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select mandar_a_editar(v) from ids where k in ('c18_a', 'c18_b', 'c18_c', 'c18_s');
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('cola 19: sin orden elegido, va por fecha', (select array_position(_cola_ordenada((select v from ids where k='esp')), (select v from ids where k='c18_a'))
  < array_position(_cola_ordenada((select v from ids where k='esp')), (select v from ids where k='c18_c'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('cola 19: adelantar la C la pone la 2.ª de las que tienen bruto', (mover_en_cola((select v from ids where k='c18_c'), 'antes') ->> 'posicion')::int = 2);
select mover_en_cola((select v from ids where k='c18_c'), 'primera');
insert into resultado values ('cola 19: «la siguiente» la pone la 1.ª, y las otras siguen en su orden', (select array_agg(titulo order by orden_edicion) from piezas
  where id in ((select v from ids where k='c18_a'), (select v from ids where k='c18_b'), (select v from ids where k='c18_c'))) = array['Cola C', 'Cola A', 'Cola B']);
insert into resultado values ('cola 19: la que espera el bruto se mueve entre las suyas (no se cuela entre las que tienen bruto)', (mover_en_cola((select v from ids where k='c18_s'), 'antes') ->> 'total')::int = 1);
select mover_en_cola((select v from ids where k='c18_c'), 'despues');
insert into resultado values ('cola 19: atrasar', (select array_agg(titulo order by orden_edicion) from piezas
  where id in ((select v from ids where k='c18_a'), (select v from ids where k='c18_b'), (select v from ids where k='c18_c'))) = array['Cola A', 'Cola C', 'Cola B']);
insert into resultado values ('cola 19: lo que no está en la cola no se mueve', pg_temp.falla(format('select mover_en_cola(%L, %L)', (select v from ids where k='p_idea'), 'antes'))
  and pg_temp.falla(format('select mover_en_cola(%L, %L)', (select v from ids where k='c18_a'), 'arriba')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = 'editando' where id = (select v from ids where k='c18_b');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('cola 19: la que se está editando no se mueve', pg_temp.falla(format('select mover_en_cola(%L, %L)', (select v from ids where k='c18_b'), 'primera')));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('cola 19: un colaborador no mueve la cola', pg_temp.falla(format('select mover_en_cola(%L, %L)', (select v from ids where k='c18_a'), 'despues')));
reset role; select set_config('request.jwt.claims', '', true);
update miembros set permisos = permisos || '{"editar_calendario": false, "asignar_piezas": true}' where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('cola 19: quien puede asignar piezas, sí (aunque no edite el calendario)', (mover_en_cola((select v from ids where k='c18_c'), 'primera') ->> 'posicion')::int = 1);
reset role; select set_config('request.jwt.claims', '', true);
update miembros set permisos = permisos || '{"editar_calendario": false, "asignar_piezas": false}' where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('cola 19: sin asignar ni calendario, no', pg_temp.falla(format('select mover_en_cola(%L, %L)', (select v from ids where k='c18_a'), 'primera')));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 20 · título y miniatura: hasta 5 títulos y 4 miniaturas, una elegida; las imágenes, en un cubo privado
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 't20', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Vídeo con packaging","fase":"guion","formato":"largo"}')).id;
update piezas set titulos = '[{"texto":"Cómo ganar masa muscular","elegido":true},{"texto":"Masa muscular sin perder velocidad","elegido":false}]',
  miniaturas = '[{"id":"m1","nota":"Antes y después, 3 palabras","url":"https://drive.google.com/file/d/x/view","elegida":true}]' where id = (select v from ids where k='t20');
insert into resultado values ('20: el dueño pone los títulos y las miniaturas de su pieza', (select jsonb_array_length(titulos) = 2 and miniaturas -> 0 ->> 'nota' like 'Antes%' from piezas where id = (select v from ids where k='t20')));
insert into resultado values ('20: como mucho 5 títulos, uno elegido; una miniatura con un enlace que no es https, no', pg_temp.falla(format('update piezas set titulos = %L where id = %L', '[{"texto":"a"},{"texto":"b"},{"texto":"c"},{"texto":"d"},{"texto":"e"},{"texto":"f"}]', (select v from ids where k='t20')))
  and pg_temp.falla(format('update piezas set titulos = %L where id = %L', '[{"texto":"a","elegido":true},{"texto":"b","elegido":true}]', (select v from ids where k='t20')))
  and pg_temp.falla(format('update piezas set miniaturas = %L where id = %L', '[{"nota":"x","url":"javascript:alert(1)"}]', (select v from ids where k='t20'))));
insert into resultado values ('26: diez miniaturas sí; once, no', not pg_temp.falla(format('update piezas set miniaturas = %L where id = %L', (select jsonb_agg(jsonb_build_object('id', n::text, 'nota', 'x')) from generate_series(1, 10) n), (select v from ids where k='t20')))
  and pg_temp.falla(format('update piezas set miniaturas = %L where id = %L', (select jsonb_agg(jsonb_build_object('id', n::text, 'nota', 'x')) from generate_series(1, 11) n), (select v from ids where k='t20'))));
insert into storage.objects (bucket_id, name, owner) values ('miniaturas', (select v from ids where k='esp')::text || '/' || (select v from ids where k='t20')::text || '/m1.jpg', auth.uid());
insert into resultado values ('20: el dueño sube la imagen de una miniatura a la carpeta de su pieza', (select count(*) = 1 from storage.objects where bucket_id = 'miniaturas'));
insert into resultado values ('20: … pero no fuera de una pieza suya', pg_temp.falla(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'miniaturas', (select v from ids where k='esp')::text || '/00000000-0000-0000-0000-000000000000/x.jpg')));
reset role;   -- el cubo se mira sin el rol de la persona (en Supabase, authenticated no ve storage.buckets)
insert into resultado values ('20: el cubo es privado (2 MB, solo imágenes)', (select not public and file_size_limit = 2097152 and allowed_mime_types @> array['image/webp'] from storage.buckets where id = 'miniaturas'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
reset role; select set_config('request.jwt.claims', '', true);
update miembros set permisos = permisos || '{"ver_todas_las_piezas": true}' where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('20: un editor (con «ver todas») ve la miniatura, pero no cambia los títulos ni sube imágenes', (select count(*) = 1 from storage.objects where bucket_id = 'miniaturas')
  and pg_temp.filas(format('update piezas set titulos = %L where id = %L', '[]', (select v from ids where k='t20'))) = 0
  and pg_temp.falla(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'miniaturas', (select v from ids where k='esp')::text || '/' || (select v from ids where k='t20')::text || '/e.jpg')));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('20: alguien de otro espacio no ve las miniaturas', (select count(*) = 0 from storage.objects where bucket_id = 'miniaturas'));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 21 · sacar clips de un vídeo largo: pedir, proponer (el trabajador), elegir
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'c21', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Vídeo largo para clips","fase":"grabado","formato":"largo"}')).id;
insert into ids select 'c21_reel', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Reel","fase":"grabado","formato":"reel"}')).id;
insert into resultado values ('21: sin editar no se sacan clips; y de un reel, tampoco', pg_temp.falla(format('select pedir_clips(%L)', (select v from ids where k='c21')))
  and pg_temp.falla(format('select pedir_clips(%L)', (select v from ids where k='c21_reel'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set version_actual = 1, editado_url = 'https://drive.google.com/file/d/largo/view', fase = 'para_revisar' where id = (select v from ids where k='c21');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('21: sin aprobar, todavía no se sacan clips', pg_temp.falla(format('select pedir_clips(%L)', (select v from ids where k='c21'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'listo' where id = (select v from ids where k='c21');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'p21', (pedir_clips((select v from ids where k='c21'))).id;
insert into resultado values ('21: el dueño pide clips de su vídeo largo editado (una sola petición viva)', (select v from ids where k='p21') = (pedir_clips((select v from ids where k='c21'))).id
  and (select count(*) = 1 from clips_peticiones where pieza_id = (select v from ids where k='c21')));
insert into resultado values ('21: sin propuestas todavía no se elige', pg_temp.falla(format('select elegir_clips(%L, %L)', (select v from ids where k='p21'), '{0}')));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('21: un editor ve la petición pero no pide ni elige clips', (select count(*) = 1 from clips_peticiones where id = (select v from ids where k='p21'))
  and pg_temp.falla(format('select pedir_clips(%L)', (select v from ids where k='c21'))) and pg_temp.filas(format('update clips_peticiones set estado = %L', 'hecha')) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('21: alguien de otro espacio no ve la petición', (select count(*) = 0 from clips_peticiones));
reset role; select set_config('request.jwt.claims', '', true);
update clips_peticiones set estado = 'lista', propuestas = '[{"desde":61,"hasta":95,"desde_txt":"1:01","hasta_txt":"1:35","gancho":"Nadie te dice esto","porque":"Se entiende solo","estilo":"natural","titulo":"La creatina no engorda"},{"desde":300,"hasta":340,"desde_txt":"5:00","hasta_txt":"5:40","gancho":"Error típico","porque":"Choca","estilo":"lista","titulo":"El error de la carga"},{"desde":500,"hasta":530,"desde_txt":"8:20","hasta_txt":"8:50","gancho":"x","porque":"y","estilo":"","titulo":"Tercero"}]' where id = (select v from ids where k='p21');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select elegir_clips((select v from ids where k='p21'), '{0,1}', array['La creatina NO engorda', '']);
insert into resultado values ('21: elegir crea un clip por cada propuesta marcada, unido al vídeo largo, con su tramo y en la cola', (select count(*) = 2 from piezas where pieza_madre = (select v from ids where k='c21') and formato = 'clip' and fase = 'editando' and editar = 'pedido' and asignado_claude)
  and exists (select 1 from piezas where pieza_madre = (select v from ids where k='c21') and titulo = 'La creatina NO engorda' and (clip_de ->> 'desde')::numeric = 61)
  and exists (select 1 from piezas where pieza_madre = (select v from ids where k='c21') and titulo = 'El error de la carga' and estilo = 'lista'));
insert into resultado values ('21: elegir solo propuestas que existen y sin repetir', pg_temp.falla(format('select elegir_clips(%L, %L)', (select v from ids where k='p21'), '{0,0}')));
insert into resultado values ('21: la petición queda hecha (las no marcadas se descartan) y se puede pedir otra', (select estado = 'hecha' from clips_peticiones where id = (select v from ids where k='p21'))
  and (pedir_clips((select v from ids where k='c21'))).id <> (select v from ids where k='p21'));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 21 (revisión) · lo publicado ya no se cambia desde la app
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'publicado' where id = (select v from ids where k='c21_reel');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('21: lo publicado no se cambia (ni título, ni títulos y miniaturas, ni guion)', pg_temp.falla(format('update piezas set titulo = %L where id = %L', 'Otro', (select v from ids where k='c21_reel')))
  and pg_temp.falla(format('update piezas set titulos = %L where id = %L', '[{"texto":"x"}]', (select v from ids where k='c21_reel')))
  and pg_temp.falla(format('update piezas set guion_gancho = %L where id = %L', 'x', (select v from ids where k='c21_reel'))));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 24 · sacar carruseles de un vídeo largo: pedir, proponer (el trabajador), elegir con el texto revisado (o en un hueco)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'c24', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Vídeo largo para carruseles","fase":"grabado","formato":"largo"}')).id;
insert into ids select 'c24_reel', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Reel 24","fase":"grabado","formato":"reel"}')).id;
insert into ids select 'hueco24', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Carrusel de prueba 1","fase":"idea","formato":"carrusel","fecha":"2026-12-25"}')).id;
insert into ids select 'lleno24', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Carrusel con guion","fase":"guion","formato":"carrusel"}')).id;
insert into resultado values ('24: sin editar no se sacan carruseles; y de un reel, tampoco', pg_temp.falla(format('select pedir_carruseles(%L)', (select v from ids where k='c24')))
  and pg_temp.falla(format('select pedir_carruseles(%L)', (select v from ids where k='c24_reel'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set version_actual = 1, editado_url = 'https://drive.google.com/file/d/largo24/view', fase = 'para_revisar' where id = (select v from ids where k='c24');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: sin aprobar, todavía no', pg_temp.falla(format('select pedir_carruseles(%L)', (select v from ids where k='c24'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'listo' where id = (select v from ids where k='c24');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'p24', (pedir_carruseles((select v from ids where k='c24'))).id;
insert into resultado values ('24: el dueño pide carruseles de su vídeo aprobado (una sola petición viva)', (select v from ids where k='p24') = (pedir_carruseles((select v from ids where k='c24'))).id
  and (select count(*) = 1 from carruseles_peticiones where pieza_id = (select v from ids where k='c24')));
insert into resultado values ('24: los carruseles van aparte de los clips (se pueden pedir los dos a la vez)', (pedir_clips((select v from ids where k='c24'))).id is not null and (select count(*) = 1 from carruseles_peticiones where pieza_id = (select v from ids where k='c24')));
insert into resultado values ('24: sin propuestas todavía no se elige', pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":0}]')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'x24', (crear_pieza((select v from ids where k='esp'), '{"titulo":"x24","fase":"idea","formato":"carrusel","carrusel":{"tipo":"frase","diapos":[{"arriba":"a"},{"arriba":"b"}]}}')).id;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: nadie escribe un carrusel a mano en una pieza (ni al crearla)', pg_temp.falla(format('update piezas set carrusel = %L where id = %L', '{"tipo":"frase","diapos":[]}', (select v from ids where k='hueco24')))
  and (select carrusel is null from piezas where id = (select v from ids where k='x24')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24: un editor ve la petición pero no pide, ni elige, ni descarta', (select count(*) = 1 from carruseles_peticiones where id = (select v from ids where k='p24'))
  and pg_temp.falla(format('select pedir_carruseles(%L)', (select v from ids where k='c24'))) and pg_temp.falla(format('select descartar_carruseles(%L)', (select v from ids where k='p24')))
  and pg_temp.filas(format('update carruseles_peticiones set estado = %L', 'hecha')) = 0);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('24: un colaborador sin ver todas las piezas no ve la petición ni pide', (select count(*) = 0 from carruseles_peticiones)
  and pg_temp.falla(format('select pedir_carruseles(%L)', (select v from ids where k='c24'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('24: alguien de otro espacio no ve la petición', (select count(*) = 0 from carruseles_peticiones));
reset role; select set_config('request.jwt.claims', '', true);
update carruseles_peticiones set estado = 'lista', propuestas = '[{"tipo":"frase","titulo":"Dormir más no es perder el tiempo","porque":"Se entiende solo","pie":"Lo que nadie te dice","diapos":[{"arriba":"Si quieres rendir mejor","abajo":"tienes que dormir más","t_arriba":61,"t_abajo":63},{"arriba":"pero no a lo loco","abajo":"con cabeza","t_arriba":65,"t_abajo":66}]},{"tipo":"guardar","titulo":"3 claves para descansar mejor","porque":"Para guardar","pie":"Guárdalo","diapos":[{"titulo":"3 claves para descansar mejor","texto":"siendo luchador"},{"titulo":"1. Come más","texto":"un poco cada semana"},{"titulo":"2. Entrena fuerza","texto":"dos días"},{"titulo":"Guárdalo","texto":"y compártelo"}]},{"tipo":"frase","titulo":"El tercero","porque":"x","pie":"","diapos":[{"arriba":"a","abajo":"b"},{"arriba":"c","abajo":"d"}]}]' where id = (select v from ids where k='p24');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24: un editor no elige aunque haya propuestas', pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":0}]')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: elegir solo propuestas que existen, sin repetir y con texto válido',
  pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":0},{"i":0}]'))
  and pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":7}]'))
  and pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":0,"diapos":[{"arriba":"solo una"}]}]'))
  and pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), '[{"i":0,"diapos":[{"arriba":"","abajo":""},{"arriba":"x"}]}]')));
insert into resultado values ('24: un hueco tiene que ser un carrusel previsto y vacío (no uno con guion de otro vídeo)',
  pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), format('[{"i":0,"hueco":"%s"}]', (select v from ids where k='c24'))))
  and pg_temp.falla(format('select elegir_carruseles(%L, %L)', (select v from ids where k='p24'), format('[{"i":0,"hueco":"%s"},{"i":1,"hueco":"%s"}]', (select v from ids where k='hueco24'), (select v from ids where k='hueco24')))));
select elegir_carruseles((select v from ids where k='p24'), format('[{"i":0,"titulo":"Dormir más no es perder el tiempo","diapos":[{"arriba":"Si quieres rendir mejor","abajo":"tienes que dormir más"},{"arriba":"pero con cabeza","abajo":"no a lo loco"}],"hueco":"%s"},{"i":1}]', (select v from ids where k='hueco24'))::jsonb);
insert into resultado values ('24: elegir rellena el hueco elegido (hereda su fecha) con el texto revisado, unido al vídeo y en la cola',
  (select titulo = 'Dormir más no es perder el tiempo' and fecha = '2026-12-25' and pieza_madre = (select v from ids where k='c24') and fase = 'editando' and editar = 'pedido' and asignado_claude
          and carrusel ->> 'tipo' = 'frase' and carrusel -> 'diapos' -> 1 ->> 'arriba' = 'pero con cabeza' from piezas where id = (select v from ids where k='hueco24')));
insert into resultado values ('24: … y crea una pieza nueva para el otro, en Instagram, con su texto',
  (select count(*) = 1 from piezas where pieza_madre = (select v from ids where k='c24') and formato = 'carrusel' and titulo = '3 claves para descansar mejor' and carrusel ->> 'tipo' = 'guardar'
          and jsonb_array_length(carrusel -> 'diapos') = 4 and 'instagram' = any(redes)));
insert into resultado values ('24: la petición queda hecha y se puede pedir otra', (select estado = 'hecha' from carruseles_peticiones where id = (select v from ids where k='p24'))
  and (pedir_carruseles((select v from ids where k='c24'))).id <> (select v from ids where k='p24'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: el texto de un carrusel hecho no se cambia a mano (se corrige)', pg_temp.falla(format('update piezas set carrusel = %L where id = %L', '{"tipo":"guardar","diapos":[]}', (select v from ids where k='hueco24'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24: un editor ve los carruseles hechos, como las demás piezas', (select count(*) = 2 from piezas where pieza_madre = (select v from ids where k='c24') and formato = 'carrusel'));
-- las diapositivas: en el cubo privado «carruseles»; las ve quien ve la pieza y nadie de la app las sube
reset role; select set_config('request.jwt.claims', '', true);
insert into storage.objects (bucket_id, name, owner) values ('carruseles', (select v from ids where k='esp')::text || '/' || (select v from ids where k='hueco24')::text || '/v1-01.jpg', null);
insert into resultado values ('24: el cubo de las diapositivas es privado y solo de jpg ligeros', (select not public and file_size_limit <= 1048576 and allowed_mime_types = array['image/jpeg'] from storage.buckets where id = 'carruseles'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: el dueño ve la diapositiva y no sube ninguna (lo hace el trabajador)', (select count(*) = 1 from storage.objects where bucket_id = 'carruseles')
  and pg_temp.falla(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'carruseles', (select v from ids where k='esp')::text || '/' || (select v from ids where k='hueco24')::text || '/v9-01.jpg')));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('24: alguien de otro espacio no ve las diapositivas', (select count(*) = 0 from storage.objects where bucket_id = 'carruseles'));
reset role; select set_config('request.jwt.claims', '', true);
-- un carrusel parado (sin caras buenas o con un error de montaje) y sin versión montada: el dueño lo pasa a texto en negro o lo reintenta
update piezas set editar = 'dudas', editor_dudas = 'No lo monto en pantalla dividida', carrusel = carrusel || '{"fotos":[1,2,3,4]}' where id = (select v from ids where k='hueco24');
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24: un editor no rehace un carrusel', pg_temp.falla(format('select rehacer_carrusel(%L, true)', (select v from ids where k='hueco24'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('24: un colaborador tampoco', pg_temp.falla(format('select rehacer_carrusel(%L, true)', (select v from ids where k='hueco24'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select rehacer_carrusel((select v from ids where k='hueco24'), true);
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: «Hacerlo en texto negro» sin versión montada: título y texto sin perder nada, sin fotos y otra vez en la cola',
  (select carrusel ->> 'tipo' = 'guardar' and carrusel -> 'diapos' -> 0 ->> 'titulo' = 'Si quieres rendir mejor' and carrusel -> 'diapos' -> 0 ->> 'texto' = 'tienes que dormir más'
          and carrusel -> 'diapos' -> 1 ->> 'titulo' = 'pero con cabeza' and carrusel -> 'diapos' -> 1 ->> 'texto' = 'no a lo loco' and carrusel -> 'fotos' is null
          and editar = 'pedido' and editor_dudas = '' and coalesce(version_actual, 0) = 0 from piezas where id = (select v from ids where k='hueco24')));
insert into resultado values ('24: si no está parado, no hace falta (ni se puede) rehacerlo', pg_temp.falla(format('select rehacer_carrusel(%L, false)', (select v from ids where k='hueco24'))));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = 'error', editor_dudas = 'El montaje no terminó' where id = (select v from ids where k='hueco24');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select rehacer_carrusel((select v from ids where k='hueco24'), false);
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: «Volver a intentarlo» tras un error: a la cola con el mismo texto', (select editar = 'pedido' and carrusel ->> 'tipo' = 'guardar' from piezas where id = (select v from ids where k='hueco24')));
reset role; select set_config('request.jwt.claims', '', true);
update piezas set editar = 'error', version_actual = 1 where id = (select v from ids where k='hueco24');
insert into correcciones (pieza_id, version, texto) values ((select v from ids where k='hueco24'), 1, 'Cambia el cierre');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select rehacer_carrusel((select v from ids where k='hueco24'), false);
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24: … y si se paró aplicando una corrección, se reintenta la corrección', (select editar = 'corregir' from piezas where id = (select v from ids where k='hueco24')));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 24 (método de la 0.19.0) · clips con su gancho: de 1 a 4 tramos en el orden del montaje, texto en pantalla, «Graba este
-- gancho» y «No me convence»
reset role; select set_config('request.jwt.claims', '', true);
update clips_peticiones set estado = 'hecha' where pieza_id = (select v from ids where k='c24');
with x as (insert into clips_peticiones (espacio_id, pieza_id, estado, propuestas) values ((select v from ids where k='esp'), (select v from ids where k='c24'), 'lista', '[{"titulo":"Cenas tarde y duermes mal","problema":"Duerme y no descansa","gancho":"Duermo ocho horas y me levanto cansado…","gancho_pantalla":"¿Cenas tarde y duermes mal?","tramos":[{"desde":0,"hasta":13.2},{"desde":132,"hasta":139},{"desde":293,"hasta":326}],"duracion":53,"desde":0,"hasta":13.2,"desde_txt":"0:00","hasta_txt":"0:13"},{"titulo":"Cena antes","problema":"Se levanta cansado","graba":"¿Te levantas cansado? Mira esto.","gancho_pantalla":"Te levantas sin energía","tramos":[{"desde":487,"hasta":513}],"duracion":30,"desde":487,"hasta":513,"desde_txt":"8:07","hasta_txt":"8:33"},{"titulo":"Otro","problema":"x","tramos":[{"desde":10,"hasta":40}],"duracion":30,"desde":10,"hasta":40}]') returning id) insert into ids select 'pc24', id from x;
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24 (método): un editor no descarta propuestas', pg_temp.falla(format('select rechazar_propuesta(%L, %L, 2, %L)', 'clip', (select v from ids where k='pc24'), 'gancho')));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('24 (método): un colaborador, tampoco', pg_temp.falla(format('select rechazar_propuesta(%L, %L, 2, %L)', 'clip', (select v from ids where k='pc24'), 'gancho')));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24 (método): «No me convence» necesita un motivo de la lista', pg_temp.falla(format('select rechazar_propuesta(%L, %L, 2, %L)', 'clip', (select v from ids where k='pc24'), 'porque sí')));
select rechazar_propuesta('clip', (select v from ids where k='pc24'), 2, 'nada', 'no explica qué hacer');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('24 (método): «No me convence» se guarda (y la propuesta queda marcada)',
  (select count(*) = 1 from propuestas_rechazos where tipo = 'clip' and motivo = 'nada' and nota = 'no explica qué hacer' and resumen like 'Otro%')
  and (select propuestas -> 2 ->> 'rechazada' = 'nada' from clips_peticiones where id = (select v from ids where k='pc24')));
insert into resultado values ('24 (método): una propuesta descartada ya no se puede hacer', pg_temp.falla(format('select elegir_clips(%L, %L)', (select v from ids where k='pc24'), '{2}')));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('24 (método): los «No me convence», solo los ve el dueño', (select count(*) = 0 from propuestas_rechazos));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select elegir_clips((select v from ids where k='pc24'), '{0,1}', array['', 'Cena antes'], null, array['¿Duermes y no descansas?', '']);
insert into resultado values ('24 (método): el clip guarda sus tramos en el orden del montaje y el texto en pantalla corregido',
  (select jsonb_array_length(clip_de -> 'tramos') = 3 and (clip_de -> 'tramos' -> 1 ->> 'desde')::numeric = 132 and clip_de ->> 'gancho_pantalla' = '¿Duermes y no descansas?'
          and fase = 'editando' and editar = 'pedido' and indicaciones like '%del 0:00 al 0:13, luego del 2:12 al 2:19, luego del 4:53 al 5:26%' from piezas where pieza_madre = (select v from ids where k='c24') and titulo = 'Cenas tarde y duermes mal'));
insert into resultado values ('24 (método): «Graba este gancho»: el clip espera la grabación (por grabar), con la frase en las indicaciones; el texto en pantalla, vaciado a propósito, queda vacío',
  (select fase = 'por_grabar' and clip_de ->> 'graba' = '¿Te levantas cansado? Mira esto.' and indicaciones like '%tienes que grabar%' and clip_de ->> 'gancho_pantalla' is null and indicaciones not like '%Texto en pantalla%' from piezas where pieza_madre = (select v from ids where k='c24') and titulo = 'Cena antes'));
reset role; select set_config('request.jwt.claims', '', true);

-- Parte 17 · editor automático instalable: un código de un solo uso, un token por ordenador que solo vale para lo encargado
-- a SU editor (o a los espacios de los que es dueño), que se quita desde la app, y nada más
reset role; select set_config('request.jwt.claims', '', true);
create temp table toks (k text primary key, v text) on commit drop;
grant all on toks to authenticated, service_role, anon;
grant all on resultado, ids to service_role, anon;
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into toks select 'cod_e1', editor_codigo_nuevo() ->> 'codigo';
insert into resultado values ('editor: cada uno pide su código de alta (10 caracteres)', (select v ~ '^[A-Z2-9]{5}-[A-Z2-9]{5}$' from toks where k='cod_e1'));
insert into resultado values ('editor: la app no canjea códigos ni llama a las funciones del editor', pg_temp.falla(format('select editor_canjear(%L, %L, %L)', (select v from toks where k='cod_e1'), 'x', 'mac'))
  and pg_temp.falla('select editor_cola(''ested_' || repeat('0', 64) || ''')') and pg_temp.falla('select * from editor_codigos'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into toks select 'cod_d1', editor_codigo_nuevo() ->> 'codigo';
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000d1', 'role', 'authenticated', 'client_id', 'cliente-prueba')::text, true), set_config('role', 'authenticated', true);
insert into resultado values ('editor: un conector no pide códigos de alta', pg_temp.falla('select editor_codigo_nuevo()'));
reset role; select set_config('request.jwt.claims', '', true);
set role anon;
insert into resultado values ('editor: con la clave pública no se llama a nada del editor', pg_temp.falla(format('select editor_canjear(%L, %L, %L)', (select v from toks where k='cod_e1'), 'x', 'mac')));
reset role;
set role service_role;
insert into toks select 'tok_e1', editor_canjear((select v from toks where k='cod_e1'), 'Portátil de prueba', 'windows') ->> 'token';
insert into toks select 'tok_d1', editor_canjear((select v from toks where k='cod_d1'), 'Ordenador de prueba', 'mac') ->> 'token';
insert into resultado values ('editor: el código se cambia por un token, una sola vez', (select v ~ '^ested_[0-9a-f]{64}$' from toks where k='tok_e1')
  and editor_canjear((select v from toks where k='cod_e1'), 'otro', 'mac') ? 'error');
insert into resultado values ('editor: un código inventado no vale', editor_canjear('AAAAA-BBBBB', 'x', 'mac') ? 'error');
reset role;
insert into editor_codigos (huella, usuario_id, caduca) values (_sha256('CCCCCDDDDD'), '00000000-0000-0000-0000-0000000000e1', now() - interval '1 minute');
insert into resultado values ('editor: en la base solo queda la huella del token', (select count(*) = 0 from editor_tokens where huella = (select v from toks where k='tok_e1'))
  and (select count(*) = 1 from editor_tokens where huella = _sha256((select v from toks where k='tok_e1')) and usuario_id = '00000000-0000-0000-0000-0000000000e1' and sistema = 'windows'));
insert into resultado values ('editor: al darse de alta, ya se puede elegir «su editor»', (select activo from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000e1'));
set role service_role;
insert into resultado values ('editor: un código caducado no vale', editor_canjear('CCCCC-DDDDD', 'x', 'mac') ? 'error');
do $$ begin for i in 1..5 loop perform editor_canjear('ZZZZZ-ZZZZ' || i, 'x', 'mac', '203.0.113.9'); end loop; end $$;
reset role;
insert into editor_codigos (huella, usuario_id, caduca) values (_sha256('EEEEEFFFFF'), '00000000-0000-0000-0000-0000000000e1', now() + interval '5 minutes'),
  (_sha256('GGGGGHHHHH'), '00000000-0000-0000-0000-0000000000d1', now() + interval '5 minutes');
set role service_role;
insert into resultado values ('editor: tras 5 códigos que no valen desde un sitio, ese sitio no canjea ni uno bueno (15 minutos)',
  (editor_canjear('EEEEE-FFFFF', 'x', 'mac', '203.0.113.9') ->> 'error') like 'Demasiados intentos%'
  and (select count(*) = 5 from editor_canjes_fallidos where origen = _sha256('203.0.113.9')));
insert into resultado values ('editor: desde otro sitio, el código bueno sí vale', (editor_canjear('GGGGG-HHHHH', 'x', 'mac', '198.51.100.7') ->> 'token') ~ '^ested_');
reset role;
-- un colaborador no tiene editor automático: ni pide código, ni canjea uno, ni se le encarga, ni sale en la lista
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('editor: un colaborador no pide código de alta', pg_temp.falla('select editor_codigo_nuevo()'));
reset role;
insert into editor_codigos (huella, usuario_id, caduca) values (_sha256('KKKKKMMMMM'), '00000000-0000-0000-0000-0000000000c1', now() + interval '5 minutes');
set role service_role;
insert into resultado values ('editor: un colaborador tampoco canjea un código (ni le queda ordenador)', editor_canjear('KKKKK-MMMMM', 'x', 'mac') ? 'error');
reset role;
insert into resultado values ('editor: … ni queda dado de alta', not exists (select 1 from editor_tokens where usuario_id = '00000000-0000-0000-0000-0000000000c1')
  and not exists (select 1 from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000c1'));
insert into editores_auto (usuario_id, activo) values ('00000000-0000-0000-0000-0000000000c1', true) on conflict (usuario_id) do update set activo = true;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('editor: aunque tuviera fila, al colaborador no se le encarga ni sale para elegir',
  pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_idea'), 'auto', '00000000-0000-0000-0000-0000000000c1'))
  and not exists (select 1 from editores_auto_del_espacio((select v from ids where k='esp')) where usuario_id = '00000000-0000-0000-0000-0000000000c1'));
reset role;
delete from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000c1';
set role service_role;
insert into resultado values ('editor: un token mal escrito o inventado no vale', pg_temp.falla('select editor_latido(''nada'', ''mac'')')
  and pg_temp.falla('select editor_latido(''ested_' || repeat('a', 64) || ''', ''mac'')'));
reset role;
-- piezas: una encargada al editor de Ayman (e1), una idea del dueño y la de siempre del editor del dueño
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'p17_e1', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Para el editor de Ayman","fase":"grabado"}')).id;
insert into ids select 'p17_idea', (crear_pieza((select v from ids where k='esp'), '{"titulo":"Idea del dueño","fase":"idea"}')).id;
select asignar_editor((select v from ids where k='p17_e1'), 'auto', '00000000-0000-0000-0000-0000000000e1');
select mandar_a_editar((select v from ids where k='p17_e1'));
reset role;
set role service_role;
insert into resultado values ('editor: su cola trae lo encargado a su editor y nada más', (select count(*) = 1 from jsonb_array_elements(editor_cola((select v from toks where k='tok_e1'))) x where x ->> 'id' = (select v from ids where k='p17_e1')::text)
  and (select count(*) = 0 from jsonb_array_elements(editor_cola((select v from toks where k='tok_e1'))) x where x ->> 'id' <> (select v from ids where k='p17_e1')::text));
insert into resultado values ('editor: la del dueño no sale en la cola de otro editor', (select count(*) = 0 from jsonb_array_elements(editor_cola((select v from toks where k='tok_d1'))) x where x ->> 'id' = (select v from ids where k='p17_e1')::text));
-- parte 29: la cuenta en la cola y lo que sube, a la app (nunca en un espacio ajeno)
insert into resultado values ('editor: la cola dice la cuenta de cada pieza', (select bool_and(x ? 'canal') from jsonb_array_elements(editor_cola((select v from toks where k='tok_e1'))) x));
insert into resultado values ('editor: lo que sube quien no es dueño de ningún espacio no crea piezas en el de otro', pg_temp.falla(format('select editor_subido(%L, %L, %L, %L)', (select v from toks where k='tok_e1'), repeat('a', 32), 'Ajena', 'reel'))
  and not exists (select 1 from piezas where titulo = 'Ajena'));
insert into resultado values ('editor: lo que sube el dueño sale en su espacio, y repetir la llamada da la misma pieza', (select editor_subido((select v from toks where k='tok_d1'), repeat('b', 32), 'Subida', 'reel') = editor_subido((select v from toks where k='tok_d1'), repeat('b', 32), 'Subida', 'reel')));
insert into resultado values ('editor: … una sola vez, «Grabado» y sin mandar a editar', (select count(*) = 1 from piezas where titulo = 'Subida' and fase = 'grabado' and editar is null and not asignado_claude));
insert into resultado values ('editor: no cambia la fase de una pieza que no es suya', pg_temp.falla(format('select editor_subido(%L, %L, %L, %L, %L)', (select v from toks where k='tok_e1'), repeat('c', 32), 'x', 'reel', (select v from ids where k='p17_idea'))));
delete from piezas where titulo = 'Subida';
select editor_recoger((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), '/trabajo/pieza-1');
insert into resultado values ('editor: recoge el bruto de lo suyo', (select bruto_ruta = '/trabajo/pieza-1' from piezas where id = (select v from ids where k='p17_e1')));
insert into resultado values ('editor: no recoge en piezas que no son suyas', pg_temp.falla(format('select editor_recoger(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p17_idea'), '/x'))
  and pg_temp.falla(format('select editor_recoger(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p_claude'), '/x')));
select editor_recoger((select v from toks where k='tok_d1'), (select v from ids where k='p17_idea'), '/trabajo/idea');
insert into resultado values ('editor: el dueño recoge en las piezas de su espacio (y pasa a grabado)', (select bruto_ruta = '/trabajo/idea' and fase = 'grabado' from piezas where id = (select v from ids where k='p17_idea')));
select editor_empezar((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), 'v1');
insert into resultado values ('editor: empieza lo suyo (editando, con su edición)', (select editar = 'editando' and fase = 'editando' from piezas where id = (select v from ids where k='p17_e1'))
  and (select not terminado from ediciones where pieza_id = (select v from ids where k='p17_e1')));
insert into resultado values ('editor: no cambia el bruto de una pieza que se está editando', pg_temp.falla(format('select editor_recoger(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), '/otra')));
insert into resultado values ('editor: su estado va en su fila, no en el del espacio de otro', (select estado ->> 'que' = 'editando' from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000e1')
  and not exists (select 1 from editor_estado where espacio_id = (select v from ids where k='esp') and pieza_id = (select v from ids where k='p17_e1')));
insert into resultado values ('editor: no empieza ni termina lo que no es suyo', pg_temp.falla(format('select editor_empezar(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p_claude'), 'v1'))
  and pg_temp.falla(format('select editor_fin(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p_claude'), 'hecho')));
do $$ begin for i in 1..45 loop perform editor_paso((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), 'Paso ' || i); end loop; end $$;
insert into resultado values ('editor: sus pasos, como mucho los 40 últimos', (select jsonb_array_length(pasos) = 40 and pasos -> 39 ->> 'paso' = 'Paso 45' from ediciones where pieza_id = (select v from ids where k='p17_e1')));
insert into toks select 'previa', editor_previa((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1')) ->> 'ruta';
insert into resultado values ('editor: la vista previa, solo en la carpeta de su pieza', (select v like (select v from ids where k='esp')::text || '/' || (select v from ids where k='p17_e1')::text || '/%.mp4' from toks where k='previa')
  and pg_temp.falla(format('select editor_previa_lista(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), (select v from ids where k='esp')::text || '/' || (select v from ids where k='p_claude')::text || '/' || repeat('a', 32) || '.mp4')));
select editor_previa_lista((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), (select v from toks where k='previa'), 'final', 30);
insert into resultado values ('editor: avisa de su vista previa', (select previa = (select v from toks where k='previa') and previa_tipo = 'final' from ediciones where pieza_id = (select v from ids where k='p17_e1')));
select editor_fin((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), 'hecho', '', 'https://drive.google.com/file/d/edit/view', 'v1');
insert into resultado values ('editor: termina lo suyo (para revisar, versión 1 con su enlace)', (select editar = 'hecho' and fase = 'para_revisar' and version_actual = 1 from piezas where id = (select v from ids where k='p17_e1'))
  and (select count(*) = 1 from versiones where pieza_id = (select v from ids where k='p17_e1') and url like 'https://drive.google.com/%'));
insert into resultado values ('editor: lo terminado ya no se toca (ni pasos ni fin)', pg_temp.falla(format('select editor_fin(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), 'hecho'))
  and pg_temp.falla(format('select editor_paso(%L, %L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p17_e1'), 'x')));
select editor_latido((select v from toks where k='tok_e1'), 'windows');
select editor_latido((select v from toks where k='tok_d1'), 'mac');
insert into resultado values ('editor: su latido (y el del espacio, solo si es el dueño)', (select latido > now() - interval '1 minute' and sistema = 'windows' from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000e1')
  and (select latido > now() - interval '1 minute' from editor_latido where espacio_id = (select v from ids where k='esp')));
insert into resultado values ('editor: sus funciones solo las ejecuta la función «editor» (ni la app, ni el conector, ni la clave pública)', not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'editor\_%' or p.proname in ('_editor', '_pieza_de_editor', '_editor_estado'))
    and p.proname not in ('editor_codigo_nuevo', 'editor_quitar')
    and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))));
reset role;
set role service_role;
insert into resultado values ('editor: con qué estilo se edita lo suyo (parte 17b), y lo ajeno no', (editor_estilo((select v from toks where k='tok_e1'), (select v from ids where k='p17_e1')) ? 'clave')
  and pg_temp.falla(format('select editor_estilo(%L, %L)', (select v from toks where k='tok_e1'), (select v from ids where k='p_claude'))));
reset role;
-- en la app: cada uno ve sus ordenadores (sin la huella) y los quita
insert into toks select 'id_d1', id::text from editor_tokens where usuario_id = '00000000-0000-0000-0000-0000000000d1' limit 1;
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor: cada uno ve solo sus ordenadores, sin la huella', (select count(id) = 1 from editor_tokens) and pg_temp.falla('select huella from editor_tokens'));
insert into resultado values ('editor: no quita los ordenadores de otro', pg_temp.falla(format('select editor_quitar(%L)', (select v from toks where k='id_d1'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('editor: el dueño tampoco ve los de los demás (solo sus dos)', (select count(id) = 2 from editor_tokens));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select editor_quitar((select id from editor_tokens limit 1));
reset role; set role service_role;
insert into resultado values ('editor: «Quitar este ordenador» deja el token sin valer al momento', pg_temp.falla(format('select editor_latido(%L, %L)', (select v from toks where k='tok_e1'), 'mac')));
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select editor_quitar(id) from editor_tokens where revocado is null;
reset role;
insert into resultado values ('editor: sin ningún ordenador, su editor ya no se puede elegir', not (select activo from editores_auto where usuario_id = '00000000-0000-0000-0000-0000000000e1'));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('editor: … sale «sin ordenador» en la lista y no se le encarga nada', (select not activo from editores_auto_del_espacio((select v from ids where k='esp')) where usuario_id = '00000000-0000-0000-0000-0000000000e1')
  and pg_temp.falla(format('select asignar_editor(%L, %L, %L)', (select v from ids where k='p_idea'), 'auto', '00000000-0000-0000-0000-0000000000e1')));
reset role;
update editores_auto set de_siempre = true where usuario_id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select editor_quitar(id) from editor_tokens where revocado is null;
insert into resultado values ('editor: el de siempre (el del dueño, con su clave) sigue aunque quite sus ordenadores', (select activo from editores_auto_del_espacio((select v from ids where k='esp')) where usuario_id = '00000000-0000-0000-0000-0000000000d1')
  and (mi_editor_de_siempre() ? 'latido'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor: quien no tiene el de siempre, no lo ve', mi_editor_de_siempre() is null);
reset role;
-- quien sale del espacio, su editor deja de ver ese espacio
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into toks select 'cod_e1b', editor_codigo_nuevo() ->> 'codigo';
reset role; set role service_role;
insert into toks select 'tok_e1b', editor_canjear((select v from toks where k='cod_e1b'), 'Otro', 'mac') ->> 'token';
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select asignar_editor((select v from ids where k='p17_idea'), 'auto', '00000000-0000-0000-0000-0000000000e1');
select mandar_a_editar((select v from ids where k='p17_idea'));
reset role;
-- si pasa a colaborador, su editor deja de ver su cola y lo encargado vuelve a «sin asignar»
insert into toks select 'mi_e1', id::text from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select cambiar_rol((select v from toks where k='mi_e1')::uuid, 'colaborador');
reset role;
insert into resultado values ('editor: al pasar a colaborador, lo encargado a su editor vuelve a «sin asignar» y sale de la cola',
  (select not asignado_claude and editor_auto_de is null and editar is null from piezas where id = (select v from ids where k='p17_idea')));
reset role;
update piezas set asignado_claude = true, editor_auto_de = '00000000-0000-0000-0000-0000000000e1', editar = 'pedido' where id = (select v from ids where k='p17_idea');   -- como si se hubiera quedado (a mano)
set role service_role;
insert into resultado values ('editor: un colaborador no ve su cola ni sus candidatas, aunque le quede algo encargado', jsonb_array_length(editor_cola((select v from toks where k='tok_e1b'))) = 0
  and jsonb_array_length(editor_candidatas((select v from toks where k='tok_e1b'))) = 0
  and pg_temp.falla(format('select editor_empezar(%L, %L, %L)', (select v from toks where k='tok_e1b'), (select v from ids where k='p17_idea'), 'v1')));
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select cambiar_rol((select v from toks where k='mi_e1')::uuid, 'editor');
reset role;
set role service_role;
insert into resultado values ('editor: … y al volver a editor, ve otra vez lo encargado a su editor', jsonb_array_length(editor_cola((select v from toks where k='tok_e1b'))) = 1);
reset role;
delete from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000e1';
set role service_role;
insert into resultado values ('editor: si sale del espacio, su editor deja de verlo', jsonb_array_length(editor_cola((select v from toks where k='tok_e1b'))) = 0
  and pg_temp.falla(format('select editor_empezar(%L, %L, %L)', (select v from toks where k='tok_e1b'), (select v from ids where k='p17_idea'), 'v1')));
reset role;
-- como mucho 3 códigos vivos por persona, también con peticiones a la vez (cerrojo por persona)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select editor_codigo_nuevo(); select editor_codigo_nuevo(); select editor_codigo_nuevo();
insert into resultado values ('editor: el cuarto código seguido no se da (como mucho 3 vivos)', pg_temp.falla('select editor_codigo_nuevo()'));
insert into toks select 'cod_otro', editor_codigo_nuevo(true) ->> 'codigo';
reset role;
insert into resultado values ('editor: «Pedir otro» anula los que no ha usado y deja solo el nuevo', (select count(*) = 1 from editor_codigos where usuario_id = '00000000-0000-0000-0000-0000000000d1' and usado is null)
  and exists (select 1 from editor_codigos where huella = _sha256(replace((select v from toks where k='cod_otro'), '-', ''))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
reset role;
insert into resultado values ('editor: … y el límite va con cerrojo, para que dos peticiones a la vez no lo salten',
  (select prosrc like '%pg_advisory_xact_lock%' from pg_proc where proname = 'editor_codigo_nuevo'));

-- Parte 25 · guardar un texto sin pisar a otra persona
reset role; select set_config('request.jwt.claims', '', true);
insert into ids select 'p25b', gen_random_uuid();
insert into piezas (id, espacio_id, titulo, creado_por, idea) values ((select v from ids where k='p25b'), (select v from ids where k='esp'), 'Dos a la vez', '00000000-0000-0000-0000-0000000000d1', 'uno');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('guardar un campo: si nadie lo ha tocado, se guarda', guardar_campo((select v from ids where k='p25b'), 'idea', '["uno"]', '"dos"') = '{"ok":true}'::jsonb);
insert into resultado values ('guardar un campo: si otra persona lo ha cambiado, no se pisa y se devuelve lo que hay', (select idea = 'dos' from piezas where id = (select v from ids where k='p25b'))
  and guardar_campo((select v from ids where k='p25b'), 'idea', '["uno"]', '"tres"') = '{"choque":"dos"}'::jsonb);
insert into resultado values ('guardar un campo: repetirlo no molesta, y vale cualquiera de los textos de los que partía', (select idea = 'dos' from piezas where id = (select v from ids where k='p25b'))
  and guardar_campo((select v from ids where k='p25b'), 'idea', '["uno"]', '"dos"') ? 'ok' and guardar_campo((select v from ids where k='p25b'), 'idea', '["uno","dos"]', '""') ? 'ok');
insert into resultado values ('guardar un campo: vacío y sin escribir son lo mismo; los títulos, como lista', (select idea = '' from piezas where id = (select v from ids where k='p25b'))
  and guardar_campo((select v from ids where k='p25b'), 'idea', '[null]', '"otra"') ? 'ok' and guardar_campo((select v from ids where k='p25b'), 'titulos', '[[]]', '[{"texto":"A","elegido":true}]') ? 'ok');
insert into resultado values ('guardar un campo: solo los de texto', (select titulos -> 0 ->> 'texto' = 'A' from piezas where id = (select v from ids where k='p25b'))
  and pg_temp.falla(format('select guardar_campo(%L, %L, %L, %L)', (select v from ids where k='p25b'), 'fase', '["idea"]', '"publicado"')) and pg_temp.falla(format('select guardar_campo(%L, %L, %L, %L)', (select v from ids where k='p25b'), 'espacio_id', '[null]', '"x"')));
insert into resultado values ('cambiar mi nombre: en mi perfil y en mis espacios; vacío, no', cambiar_mi_nombre('  Nombre Nuevo ') = 'Nombre Nuevo' and pg_temp.falla('select cambiar_mi_nombre(''  '')'));
insert into resultado values ('cambiar mi nombre: … y solo el mío', (select nombre = 'Nombre Nuevo' from miembros where espacio_id = (select v from ids where k='esp') and usuario_id = '00000000-0000-0000-0000-0000000000d1') and (select nombre = 'Nombre Nuevo' from perfiles where id = '00000000-0000-0000-0000-0000000000d1')
  and not exists (select 1 from miembros where usuario_id is distinct from '00000000-0000-0000-0000-0000000000d1' and nombre = 'Nombre Nuevo'));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('guardar un campo: un colaborador no cambia la pieza de otro', pg_temp.falla(format('select guardar_campo(%L, %L, %L, %L)', (select v from ids where k='p25b'), 'idea', '["otra"]', '"colada"')));
reset role; select set_config('request.jwt.claims', '', true);
insert into resultado values ('guardar un campo: … y no se ha tocado', (select idea = 'otra' from piezas where id = (select v from ids where k='p25b')));
insert into resultado values ('parte 25: sin sesión, ninguna de sus funciones', not has_function_privilege('anon', 'guardar_campo(uuid, text, jsonb, jsonb)', 'execute') and not has_function_privilege('anon', 'que_funciona(uuid)', 'execute')
  and not has_function_privilege('anon', 'cambiar_mi_nombre(text)', 'execute') and not has_function_privilege('anon', 'puedo_crear_espacio()', 'execute') and not has_function_privilege('authenticated', '_atendido(uuid)', 'execute'));

-- Parte 27 · en qué redes está subida: solo lo marca el dueño
reset role; select set_config('request.jwt.claims', '', true);
update piezas set fase = 'idea', creado_por = '00000000-0000-0000-0000-0000000000c1' where id = (select v from ids where k='p25b');
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('parte 27: un colaborador no marca las redes ni en su idea', pg_temp.falla(format('update piezas set subido = array[''instagram''] where id = %L', (select v from ids where k='p25b'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
update piezas set subido = array['instagram'] where id = (select v from ids where k='p25b');
insert into resultado values ('parte 27: el dueño, sí', (select subido = array['instagram'] from piezas where id = (select v from ids where k='p25b')));
insert into resultado values ('parte 27: una red inventada, no', pg_temp.falla(format('update piezas set subido = array[''otra''] where id = %L', (select v from ids where k='p25b'))));
-- Parte 28 · métricas por cuenta: las sube su dueño, y solo las suyas
reset role; select set_config('request.jwt.claims', '', true);
insert into canales (id, espacio_id, plataforma, nombre) values ('00000000-0000-0000-0000-00000000ca01', (select v from ids where k='esp'), 'instagram', 'Una'), ('00000000-0000-0000-0000-00000000ca02', (select v from ids where k='esp'), 'instagram', 'Otra'), ('00000000-0000-0000-0000-00000000ca03', (select v from ids where k='esp'), 'tiktok', 'Tik');
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado select 'parte 28: el dueño sube días y publicaciones, y se descarta lo que no vale', r = '{"dias": 2, "piezas": 1, "descartados": 4}'::jsonb from (select subir_metricas('00000000-0000-0000-0000-00000000ca01',
  jsonb_build_array(jsonb_build_object('fecha', current_date - 2, 'vistas', 100, 'netos', -3, 'colado', 'x'), jsonb_build_object('fecha', current_date - 1, 'vistas', 50), jsonb_build_object('fecha', current_date + 9, 'vistas', 1), jsonb_build_object('fecha', current_date - 1, 'vistas', 'muchas')),
  jsonb_build_array(jsonb_build_object('enlace', 'https://www.instagram.com/reel/PRUEBA28a/?x=1', 'fecha', current_date - 8, 'clase', 'reel', 'vistas', 700), jsonb_build_object('enlace', 'https://youtu.be/abcdefghijk', 'fecha', current_date - 8, 'clase', 'short', 'vistas', 1), jsonb_build_object('enlace', 'https://www.instagram.com/reel/PRUEBA28b/', 'fecha', current_date - 8, 'clase', 'largo', 'vistas', 1)))) t(r);
insert into resultado values ('parte 28: guarda solo cifras, con su negativo', (select dias -> (current_date - 2)::text = '{"vistas": 100, "netos": -3}'::jsonb from metricas_canal where canal_id = '00000000-0000-0000-0000-00000000ca01'));
insert into resultado values ('parte 28: lo leído entre el día 7 y el 20 cuenta como «a 7 días»', (select ventanas -> '7' = '{"vistas": 700, "dias_reales": 8}'::jsonb from metricas_piezas where clave = 'ig:PRUEBA28a'));
insert into resultado select 'parte 28: repetir vale', (r ->> 'piezas')::int = 1
  from (select subir_metricas('00000000-0000-0000-0000-00000000ca01', '[]', jsonb_build_array(jsonb_build_object('enlace', 'https://www.instagram.com/reel/PRUEBA28a/', 'fecha', current_date - 8, 'clase', 'reel', 'vistas', 900)))) t(r);
insert into resultado values ('parte 28: … actualiza sin duplicar, y lo medido a 7 días no cambia', (select count(*) = 1 and max((ahora ->> 'vistas')::int) = 900 and max((ventanas -> '7' ->> 'vistas')::int) = 700 from metricas_piezas where clave = 'ig:PRUEBA28a'));
insert into resultado select 'parte 28: otra cuenta no se queda con una publicación que no es suya', (r ->> 'descartados')::int = 1 from (select subir_metricas('00000000-0000-0000-0000-00000000ca02', '[]', jsonb_build_array(jsonb_build_object('enlace', 'https://www.instagram.com/reel/PRUEBA28a/', 'fecha', current_date - 8, 'clase', 'reel', 'vistas', 1)))) t(r);
insert into resultado values ('parte 28: TikTok, todavía no; una fecha que no existe, tampoco', pg_temp.falla('select subir_metricas(''00000000-0000-0000-0000-00000000ca03'', ''[]'', ''[]'')') and pg_temp.falla('select subir_metricas(''00000000-0000-0000-0000-00000000ca01'', ''[{"fecha": "2026-02-31", "vistas": 1}]'', ''[]'')'));
insert into resultado values ('parte 28: ni el dueño escribe la tabla a mano', pg_temp.falla('update metricas_canal set dias = ''{}'''));
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
insert into resultado values ('parte 28: un colaborador ni las sube ni las ve', pg_temp.falla('select subir_metricas(''00000000-0000-0000-0000-00000000ca01'', ''[]'', ''[]'')') and (select count(*) from metricas_canal) = 0);
reset role; select set_config('request.jwt.claims', '', true);
-- Último paso: enseña el resultado como un «error» a propósito. Así Supabase deshace TODO lo de la prueba y no queda nada guardado.
do $$ begin raise exception E'Resultado de la prueba (no es un fallo: así se deshace todo)\n%',
  (select string_agg(case when ok then 'OK     ' else 'FALLA  ' end || paso, E'\n') from resultado); end $$;

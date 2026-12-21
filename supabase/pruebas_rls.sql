-- Estudio de contenido · comprobación de permisos (RLS) en Supabase. NO deja nada guardado: todo va dentro de una
-- transacción que se deshace al final. Pegar en SQL Editor → Run después de las partes 1 a 9.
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
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true);
$$;
create or replace function pg_temp.filas(sql text) returns int language plpgsql as $$
declare n int; begin execute sql; get diagnostics n = row_count; return n; exception when others then return 0; end $$;
create or replace function pg_temp.falla(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;

-- Dueño: espacio, equipo y piezas
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'esp', (crear_espacio('@prueba')).id;
select invitar((select v from ids where k='esp'), 'editor@prueba.test', 'editor', 'Editor');
select invitar((select v from ids where k='esp'), 'colab@prueba.test', 'colaborador', 'Colab');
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
create temp table relleno as select rellenar_semana((select v from ids where k='esp'), '2027-02-01', (select v from ids where k='canal')) as n;
insert into resultado values ('reparto por canal: solo el lunes, para el editor', (select n from relleno) = 1
  and (select asignado_a from piezas where fecha = '2027-02-01' and canal_id = (select v from ids where k='canal')) = '00000000-0000-0000-0000-0000000000e1');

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

-- Dueño invitado por correo (parte 6, como el espacio que crea el traspaso): sin cuenta, se une al entrar
reset role;
with e as (insert into espacios (nombre) values ('Invitado') returning id) insert into ids select 'esp_inv', id from e;
insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values ((select v from ids where k='esp_inv'), null, 'invitado@prueba.test', 'Invitado', 'dueno', permisos_defecto('dueno'));
insert into miembros (espacio_id, usuario_id, email, nombre, rol, permisos)
  values ((select v from ids where k='esp_inv'), null, 'tarde@prueba.test', 'Tarde', 'editor', permisos_defecto('editor'));
-- a) entra por primera vez después de la invitación: el disparador lo une
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Invitado@Prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into resultado values ('dueño invitado: al entrar ya es dueño de su espacio', coalesce(mi_rol((select v from ids where k='esp_inv')) = 'dueno', false));
insert into resultado values ('dueño invitado: puede crear canales', not pg_temp.falla(format('select crear_canal(%L, %L)', (select v from ids where k='esp_inv'), '{"plataforma":"instagram","nombre":"IG"}')));
-- b) la cuenta ya existía y la invitación llegó después: aceptar_invitaciones() la une
reset role;
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-0000-0000-0000000000a2', 'otra@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
update miembros set email = 'otra@prueba.test' where email = 'tarde@prueba.test';
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
insert into resultado values ('invitación posterior: sin aceptar no entra', mi_rol((select v from ids where k='esp_inv')) is null);
select aceptar_invitaciones();
insert into resultado values ('invitación posterior: aceptar_invitaciones la une', coalesce(mi_rol((select v from ids where k='esp_inv')) = 'editor', false));
select pg_temp.como('00000000-0000-0000-0000-0000000000ff');
select aceptar_invitaciones();
reset role;
insert into resultado values ('aceptar_invitaciones no une a quien no tiene invitación', (select count(*) from miembros where usuario_id = '00000000-0000-0000-0000-0000000000ff') = 0
  and (select count(*) from miembros where espacio_id = (select v from ids where k='esp_inv') and usuario_id is null) = 0);

-- Editor del Mac (parte 7): el estado y las ediciones los escribe el trabajador (aquí, postgres); los leen solo los miembros
reset role;
insert into editor_estado (espacio_id, que, detalle, latido) values ((select v from ids where k='esp'), 'editando', 'Subtítulos', now());
insert into ediciones (pieza_id, espacio_id, pasos, previa) values ((select v from ids where k='p_editor'), (select v from ids where k='esp'),
  '[{"hora":"2027-01-01T10:00:00","paso":"Empieza la edición"}]', (select v from ids where k='esp')::text || '/x/previa.mp4');
insert into resultado values ('una edición no se apunta a una pieza de otro espacio', pg_temp.falla(format('insert into ediciones (pieza_id, espacio_id) values (%L, %L)',
  (select v from ids where k='p_editor'), (select v from ids where k='esp_inv'))));
create temp table objeto_ok (ok boolean) on commit drop;
grant all on objeto_ok to authenticated;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('previas', (select v from ids where k='esp')::text || '/x/previa.mp4');
  insert into objeto_ok values (true);
exception when others then insert into objeto_ok values (false); end $$;
insert into resultado values ('se puede crear una previa de prueba en el cubo', (select ok from objeto_ok));
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
insert into resultado values ('dueño ve el estado del editor y la edición', (select count(*) from editor_estado) = 1 and (select count(*) from ediciones) = 1);
insert into resultado values ('dueño ve la previa de su espacio', (select count(*) from storage.objects where bucket_id = 'previas') = 1);
insert into resultado values ('dueño no escribe el estado del editor', pg_temp.filas(format('update editor_estado set que = %L', 'esperando')) = 0
  and pg_temp.falla(format('insert into ediciones (pieza_id, espacio_id) values (%L, %L)', (select v from ids where k='p_claude'), (select v from ids where k='esp'))));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
insert into resultado values ('editor ve el estado del editor', (select count(*) from editor_estado) = 1);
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
reset role;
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
reset role;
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

reset role;
-- Último paso: enseña el resultado como un «error» a propósito. Así Supabase deshace TODO lo de la prueba y no queda nada guardado.
do $$ begin raise exception E'Resultado de la prueba (no es un fallo: así se deshace todo)\n%',
  (select string_agg(case when ok then 'OK     ' else 'FALLA  ' end || paso, E'\n') from resultado); end $$;

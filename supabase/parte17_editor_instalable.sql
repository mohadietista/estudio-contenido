-- ConteniOS · parte 17 · Editor automático instalable, fase A: la identidad y lo que puede hacer (0.14.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 16. Es repetible. Luego, pruebas_rls.sql.
-- Diseño: docs/EDITOR-INSTALABLE.md (allí se llama «parte 14»; la 14 ya era la de los estilos).
--
-- Moha, sobre Amal: «Mejor su editor propio». Cada persona instala en su ordenador SU editor automático, que edita lo que le
-- encargan A SU EDITOR con SU Claude. Ese programa nunca tiene la clave maestra:
--   1. En la app (Ajustes → «Mi editor automático») pide un CÓDIGO de un solo uso, que vale 10 minutos.
--   2. El instalador lo cambia (función `editor`, acción «canjear») por un TOKEN de ese ordenador, que guarda en el llavero.
--      En la base solo queda su huella (sha256), con el nombre del ordenador, el sistema, el último uso y si está quitado.
--   3. Con cada petición, la función `editor` pasa el token a estas funciones, que comprueban la huella y que la pieza está
--      encargada a SU editor (o es de un espacio suyo), y hacen solo lo que hace hoy el editor de siempre. Nada más.
-- Por qué el token se comprueba aquí y no se cambia por un JWT de la persona: para fabricar un JWT haría falta guardar en
-- la función el secreto del proyecto, que vale para cualquier rol (también el de servicio); y un JWT de la persona dejaría
-- hacer TODO lo que ella puede en la app, no solo editar. Así, un token de editor solo sirve para estas funciones.
-- Solo las puede ejecutar el rol de servicio (la función `editor`, en Supabase): ni la app, ni el conector, ni nadie con la
-- clave pública. El editor de Moha (el trabajador de siempre, con su clave) sigue igual: esto no lo toca.

-- ================================================================== 1. los ordenadores (tokens) y los códigos de alta
create table if not exists editor_tokens (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  huella      text not null unique check (huella ~ '^[0-9a-f]{64}$'),   -- sha256 del token; el token nunca se guarda
  nombre      text not null default 'Mi ordenador' check (length(nombre) between 1 and 80),
  sistema     text not null default 'mac' check (sistema in ('mac', 'windows', 'linux')),
  creado      timestamptz not null default now(),
  ultimo_uso  timestamptz,
  revocado    timestamptz
);
create index if not exists editor_tokens_usuario on editor_tokens(usuario_id, creado desc);
alter table editor_tokens enable row level security;
drop policy if exists editor_tokens_ver on editor_tokens;
create policy editor_tokens_ver on editor_tokens for select using (usuario_id = auth.uid());   -- cada uno, los suyos
revoke all on editor_tokens from anon, authenticated;
grant select (id, nombre, sistema, creado, ultimo_uso, revocado) on editor_tokens to authenticated;   -- la huella, ni a su dueño
grant all on editor_tokens to service_role;

create table if not exists editor_codigos (
  huella      text primary key check (huella ~ '^[0-9a-f]{64}$'),   -- sha256 del código
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  caduca      timestamptz not null,
  usado       timestamptz,
  creado      timestamptz not null default now()
);
alter table editor_codigos enable row level security;   -- sin políticas: nadie de la app lo ve
revoke all on editor_codigos from anon, authenticated;
grant all on editor_codigos to service_role;

-- Los canjes con un código que no vale (revisión de la 0.14.0): de dónde (huella de la IP) y cuándo. Con 5 fallos en 15 minutos
-- desde un mismo sitio, o 200 entre todos, no se canjea nada hasta que pasen. Se guardan un día.
create table if not exists editor_canjes_fallidos (
  id      bigint generated always as identity primary key,
  origen  text not null check (origen ~ '^[0-9a-f]{64}$'),
  cuando  timestamptz not null default now()
);
create index if not exists editor_canjes_fallidos_cuando on editor_canjes_fallidos(cuando);
alter table editor_canjes_fallidos enable row level security;   -- sin políticas
revoke all on editor_canjes_fallidos from anon, authenticated;
grant all on editor_canjes_fallidos to service_role;

-- El estado de cada editor automático (una fila por persona), para cuando el editor no es el del dueño del espacio
alter table editores_auto add column if not exists estado jsonb not null default '{}'::jsonb check (jsonb_typeof(estado) = 'object' and pg_column_size(estado) < 20000);

-- El editor de siempre (el del dueño, con su clave, sin ordenadores dados de alta aquí): no se apaga al quitar ordenadores.
-- Al pasar esta parte por primera vez, son de siempre los que ya había (aún no hay ninguno con ordenador).
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'editores_auto' and column_name = 'de_siempre') then
    alter table editores_auto add column de_siempre boolean not null default false;
    update editores_auto e set de_siempre = true where not exists (select 1 from editor_tokens t where t.usuario_id = e.usuario_id);
  end if;
end $$;

-- Solo el dueño o un editor de algún espacio tiene editor automático (un colaborador no: leería guiones y notas)
create or replace function _puede_tener_editor(p_usuario uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from miembros where usuario_id = p_usuario and rol in ('dueno', 'editor'));
$$;

-- Los últimos n elementos de una lista json (en su orden)
create or replace function _ultimos(a jsonb, n int) returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from jsonb_array_elements(coalesce(a, '[]'::jsonb)) with ordinality as t(e, i)
  where i > jsonb_array_length(coalesce(a, '[]'::jsonb)) - n
$$;

create or replace function _sha256(t text) returns text language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex')
$$;

-- ================================================================== 2. desde la app: pedir un código, ver y quitar ordenadores
-- Un código de 10 caracteres (sin letras que se confundan) que vale 10 minutos. Como mucho 3 vivos por persona.
-- p_anular («Pedir otro» en la app): los códigos que aún no ha usado dejan de valer, y queda solo el nuevo.
drop function if exists editor_codigo_nuevo();
create or replace function editor_codigo_nuevo(p_anular boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()); c text := ''; i int; v_caduca timestamptz := now() + interval '10 minutes';
begin
  if auth.uid() is null then raise exception 'Entra con tu cuenta.'; end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app de ConteniOS' using errcode = '42501'; end if;
  if not _puede_tener_editor(auth.uid()) then perform _sin_permiso('el editor automático es del dueño o de un editor del espacio'); end if;
  perform pg_advisory_xact_lock(hashtext('editor_codigo_nuevo'), hashtext(auth.uid()::text));   -- dos peticiones a la vez no saltan el límite de 3
  delete from editor_codigos where usuario_id = auth.uid() and (caduca < now() or usado is not null or coalesce(p_anular, false));
  if (select count(*) from editor_codigos where usuario_id = auth.uid()) >= 3 then
    raise exception 'Ya tienes 3 códigos sin usar: espera unos minutos o usa uno de ellos.'; end if;
  for i in 0..9 loop c := c || substr(abc, (get_byte(b, i) % 32) + 1, 1); end loop;
  insert into editor_codigos (huella, usuario_id, caduca) values (_sha256(c), auth.uid(), v_caduca);
  return jsonb_build_object('codigo', substr(c, 1, 5) || '-' || substr(c, 6, 5), 'caduca', v_caduca);
end $$;

create or replace function editor_quitar(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Entra con tu cuenta.'; end if;
  if coalesce(es_conector(), false) then raise exception 'El conector no puede cambiar eso: hazlo desde la app de ConteniOS' using errcode = '42501'; end if;
  update editor_tokens set revocado = coalesce(revocado, now()) where id = p_id and usuario_id = auth.uid();
  if not found then raise exception 'Ese ordenador no es tuyo.'; end if;
  -- sin ningún ordenador, su editor ya no se puede elegir («sin ordenador»); lo encargado se queda donde está
  update editores_auto set activo = false
    where usuario_id = auth.uid() and not de_siempre and not exists (select 1 from editor_tokens where usuario_id = auth.uid() and revocado is null);
end $$;

-- ================================================================== 3. para la función `editor`: canjear el código y comprobar el token
-- Los fallos se devuelven como { error } (no como excepción), para que el intento fallido quede apuntado.
drop function if exists editor_canjear(text, text, text);
create or replace function editor_canjear(p_codigo text, p_nombre text, p_sistema text, p_origen text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare cod editor_codigos; tok text; fila editor_tokens; v_origen text := _sha256(coalesce(nullif(trim(p_origen), ''), 'sin origen'));
begin
  delete from editor_canjes_fallidos where cuando < now() - interval '1 day';
  if (select count(*) from editor_canjes_fallidos where origen = v_origen and cuando > now() - interval '15 minutes') >= 5
     or (select count(*) from editor_canjes_fallidos where cuando > now() - interval '15 minutes') >= 200 then
    return jsonb_build_object('error', 'Demasiados intentos con códigos que no valen: espera 15 minutos y pide otro en la app.'); end if;
  select * into cod from editor_codigos where huella = _sha256(upper(replace(replace(trim(coalesce(p_codigo, '')), '-', ''), ' ', ''))) for update;
  if not found or cod.usado is not null or cod.caduca < now() then
    insert into editor_canjes_fallidos (origen) values (v_origen);
    return jsonb_build_object('error', 'Ese código no vale o ya ha caducado: pide otro en la app.'); end if;
  update editor_codigos set usado = now() where huella = cod.huella;
  if not _puede_tener_editor(cod.usuario_id) then
    return jsonb_build_object('error', 'El editor automático es del dueño o de un editor del espacio.'); end if;
  tok := 'ested_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into editor_tokens (usuario_id, huella, nombre, sistema)
    values (cod.usuario_id, _sha256(tok), left(coalesce(nullif(trim(p_nombre), ''), 'Mi ordenador'), 80),
            case when p_sistema in ('mac', 'windows', 'linux') then p_sistema else 'mac' end) returning * into fila;
  insert into editores_auto (usuario_id) values (cod.usuario_id) on conflict (usuario_id) do update set activo = true;   -- ya se puede elegir «su editor»
  return jsonb_build_object('token', tok, 'ordenador', fila.id, 'usuario_id', cod.usuario_id);   -- el token sale UNA vez
end $$;

-- Quién es este token (o error). Apunta el último uso.
create or replace function _editor(p_token text) returns editor_tokens
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens;
begin
  if coalesce(p_token, '') !~ '^ested_[0-9a-f]{64}$' then raise exception 'Token de editor no válido.' using errcode = '28000'; end if;
  select * into t from editor_tokens where huella = _sha256(p_token);
  if not found or t.revocado is not null then raise exception 'Este ordenador ya no tiene permiso: vuelve a instalarlo desde la app.' using errcode = '28000'; end if;
  update editor_tokens set ultimo_uso = now() where id = t.id and (ultimo_uso is null or ultimo_uso < now() - interval '1 minute');
  return t;
end $$;

-- ¿Puede este editor tocar esta pieza? Encargada a SU editor, o de un espacio del que es dueño; y sigue en ese espacio.
create or replace function _pieza_de_editor(p_usuario uuid, p_pieza uuid, p_encargada boolean default true) returns piezas
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas; dueno boolean;
begin
  select * into p from piezas where id = p_pieza and borrado is null for update;
  if not found then raise exception 'No existe esa pieza.'; end if;
  if not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol in ('dueno', 'editor')) then perform _sin_permiso('esa pieza no es de un espacio tuyo'); end if;
  dueno := exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol = 'dueno');
  if p.asignado_claude and p.editor_auto_de = p_usuario then return p; end if;
  if not p_encargada and dueno then return p; end if;   -- recoger un bruto: también las de sus espacios
  perform _sin_permiso('esa pieza no está encargada a tu editor automático');
end $$;

-- El estado del editor: en su fila de `editores_auto` y, en los espacios de los que es dueño, también en `editor_estado`
create or replace function _editor_estado(p_usuario uuid, p_espacio uuid, p_que text, p_detalle text, p_pieza uuid, p_evento text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare viejo editor_estado;
begin
  update editores_auto set latido = now(), estado = jsonb_build_object('que', p_que, 'detalle', left(coalesce(p_detalle, ''), 300), 'pieza_id', p_pieza, 'actualizado', now(),
    'hecho', (case when p_evento is not null then jsonb_build_array(jsonb_build_object('hora', now(), 'texto', left(p_evento, 300), 'pieza_id', p_pieza)) else '[]'::jsonb end)
             || coalesce((select jsonb_agg(h.e) from (select e from jsonb_array_elements(coalesce(estado -> 'hecho', '[]'::jsonb)) as t(e) limit 29) h), '[]'::jsonb))
    where usuario_id = p_usuario;
  if p_espacio is not null and exists (select 1 from miembros where espacio_id = p_espacio and usuario_id = p_usuario and rol = 'dueno') then
    select * into viejo from editor_estado where espacio_id = p_espacio;
    insert into editor_estado (espacio_id, que, detalle, pieza_id, desde, latido, hecho, actualizado)
      values (p_espacio, p_que, left(coalesce(p_detalle, ''), 300), p_pieza, now(), now(),
              case when p_evento is not null then jsonb_build_array(jsonb_build_object('hora', now(), 'texto', left(p_evento, 300), 'pieza_id', p_pieza)) else '[]'::jsonb end, now())
      on conflict (espacio_id) do update set que = excluded.que, detalle = excluded.detalle, pieza_id = excluded.pieza_id, latido = now(), actualizado = now(),
        desde = case when editor_estado.que is distinct from excluded.que then now() else editor_estado.desde end,
        hecho = (excluded.hecho || coalesce((select jsonb_agg(h.e) from (select e from jsonb_array_elements(coalesce(viejo.hecho, '[]'::jsonb)) as t(e) limit 29) h), '[]'::jsonb));
    insert into editor_latido (espacio_id, latido) values (p_espacio, now()) on conflict (espacio_id) do update set latido = now();
  end if;
end $$;

-- ================================================================== 4. lo que puede hacer un editor (como el de siempre, y nada más)
create or replace function editor_latido(p_token text, p_sistema text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); e uuid;
begin
  update editor_tokens set sistema = p_sistema where id = t.id and p_sistema in ('mac', 'windows', 'linux') and sistema is distinct from p_sistema;
  insert into editores_auto (usuario_id, sistema, latido) values (t.usuario_id, case when p_sistema in ('mac', 'windows', 'linux') then p_sistema end, now())
    on conflict (usuario_id) do update set latido = now(), sistema = coalesce(excluded.sistema, editores_auto.sistema);
  for e in select espacio_id from miembros where usuario_id = t.usuario_id and rol = 'dueno' loop
    insert into editor_latido (espacio_id, latido) values (e, now()) on conflict (espacio_id) do update set latido = now();
  end loop;
  return jsonb_build_object('usuario_id', t.usuario_id, 'ordenador', t.id,
    'espacios', coalesce((select jsonb_agg(jsonb_build_object('id', m.espacio_id, 'rol', m.rol)) from miembros m where m.usuario_id = t.usuario_id), '[]'::jsonb));
end $$;

-- Sus pedidos, por orden: lo encargado a su editor que espera edición o corrección (con las correcciones abiertas)
create or replace function editor_cola(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'espacio_id', p.espacio_id, 'canal_id', p.canal_id, 'titulo', p.titulo, 'formato', p.formato, 'fase', p.fase,
      'estilo', p.estilo, 'indicaciones', p.indicaciones, 'editar', p.editar, 'bruto_ruta', p.bruto_ruta, 'version_actual', p.version_actual, 'fecha', p.fecha,
      'guion', jsonb_build_object('gancho', p.guion_gancho, 'desarrollo', p.guion_desarrollo, 'cta', p.guion_cta),
      'correcciones', coalesce((select jsonb_agg(jsonb_build_object('minuto', c.minuto, 'texto', c.texto) order by c.minuto nulls first) from correcciones c where c.pieza_id = p.id and not c.hecha), '[]'::jsonb))
      order by p.orden_edicion nulls last, p.fecha nulls last, p.editar_pedido nulls last)   -- el mismo orden que la app y el trabajador
    from piezas p join miembros m on m.espacio_id = p.espacio_id and m.usuario_id = t.usuario_id and m.rol in ('dueno', 'editor')   -- quien pasa a colaborador ya no ve su cola
    where p.borrado is null and p.asignado_claude and p.editor_auto_de = t.usuario_id and p.editar in ('pedido', 'corregir')), '[]'::jsonb);
end $$;

-- Las piezas a las que puede unir un bruto: las encargadas a su editor y, en los espacios de los que es dueño, las aún sin grabar
create or replace function editor_candidatas(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'espacio_id', p.espacio_id, 'titulo', p.titulo, 'formato', p.formato, 'fase', p.fase, 'fecha', p.fecha) order by p.fecha nulls last)
    from piezas p join miembros m on m.espacio_id = p.espacio_id and m.usuario_id = t.usuario_id and m.rol in ('dueno', 'editor')
    where p.borrado is null and coalesce(p.editar, '') <> 'editando'
      and ((p.asignado_claude and p.editor_auto_de = t.usuario_id) or (m.rol = 'dueno' and fase_orden(p.fase) <= fase_orden('grabado')))), '[]'::jsonb);
end $$;

create or replace function editor_recoger(p_token text, p_pieza uuid, p_ruta text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, false);
  if p.editar = 'editando' then raise exception 'Esa pieza se está editando: su bruto no se cambia ahora.'; end if;
  if length(coalesce(p_ruta, '')) not between 1 and 500 then raise exception 'Ruta de trabajo no válida.'; end if;
  perform _accion();
  update piezas set bruto_ruta = p_ruta, fase = case when fase_orden(fase) < fase_orden('grabado') then 'grabado' else fase end where id = p.id;
  perform _editor_estado(t.usuario_id, p.espacio_id, 'esperando', '', p.id, 'Recogido el bruto de «' || p.titulo || '»');
end $$;

create or replace function editor_empezar(p_token text, p_pieza uuid, p_version text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if coalesce(p.editar, '') not in ('pedido', 'corregir') then raise exception 'Esa pieza no está en la cola.'; end if;
  if p.bruto_ruta is null then raise exception 'Esa pieza aún no tiene bruto.'; end if;
  perform _accion();
  update piezas set editar = 'editando', fase = 'editando', editor_dudas = '' where id = p.id;
  insert into ediciones (pieza_id, espacio_id, inicio, version, pasos, terminado, resultado, actualizado)
    values (p.id, p.espacio_id, now(), left(p_version, 10), jsonb_build_array(jsonb_build_object('hora', now(), 'paso',
            case when coalesce(p_version, 'v1') = 'v1' then 'Empieza la edición' else 'Empieza la corrección (' || left(p_version, 10) || ')' end)), false, null, now())
    on conflict (pieza_id) do update set inicio = now(), version = excluded.version, pasos = excluded.pasos, terminado = false, resultado = null, actualizado = now(),
      previa_tipo = case when ediciones.previa is not null then 'anterior' else ediciones.previa_tipo end;
  perform _editor_estado(t.usuario_id, p.espacio_id, 'editando', p.titulo, p.id, null);
end $$;

create or replace function editor_paso(p_token text, p_pieza uuid, p_texto text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if coalesce(p.editar, '') <> 'editando' then raise exception 'Esa pieza no se está editando.'; end if;
  update ediciones set actualizado = now(), pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('hora', now(), 'paso', left(coalesce(p_texto, ''), 140))), 40)
    where pieza_id = p.id;
  if not found then raise exception 'Esa pieza no tiene edición en marcha.'; end if;
end $$;

-- Terminar: hecho (con el enlace del editado), dudas, espera (límite de uso de Claude) o error. Igual que el de siempre.
create or replace function editor_fin(p_token text, p_pieza uuid, p_resultado text, p_dudas text default '', p_url text default null, p_nota text default '') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; n int; txt text;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if coalesce(p.editar, '') <> 'editando' then raise exception 'Esa pieza no se está editando.'; end if;
  if p_resultado not in ('hecho', 'dudas', 'espera', 'error') then raise exception 'Resultado no válido.'; end if;
  if p_url is not null and (p_url !~* '^https://' or length(p_url) > 2000) then raise exception 'El enlace del editado tiene que empezar por https://'; end if;
  perform _accion();
  if p_resultado = 'hecho' then
    n := coalesce(p.version_actual, 0) + 1;
    if p_url is not null then insert into versiones (pieza_id, n, url, nota) values (p.id, n, p_url, left(coalesce(nullif(p_nota, ''), 'Editor automático'), 300)); end if;
    update piezas set editar = 'hecho', fase = 'para_revisar', version_actual = n, editado_url = coalesce(p_url, editado_url),
      editor_dudas = case when p_url is null then left(coalesce(p_dudas, ''), 4000) else '' end where id = p.id;
    update correcciones set hecha = true, hecha_en = now() where pieza_id = p.id and not hecha;
  elsif p_resultado = 'dudas' then
    update piezas set editar = 'dudas', fase = 'grabado', editor_dudas = left(coalesce(p_dudas, ''), 4000) where id = p.id;
  elsif p_resultado = 'espera' then
    update piezas set editar = case when exists (select 1 from correcciones where pieza_id = p.id and not hecha) then 'corregir' else 'pedido' end,
      editor_dudas = left(coalesce(p_dudas, ''), 4000) where id = p.id;
  else
    update piezas set editar = 'error', fase = 'grabado', editor_dudas = left(coalesce(nullif(p_dudas, ''), 'La edición no terminó.'), 4000) where id = p.id;
  end if;
  txt := case p_resultado when 'hecho' then 'Listo para revisar' when 'dudas' then 'El editor tiene dudas' when 'espera' then 'En espera' else 'La edición no terminó' end;
  update ediciones set terminado = true, resultado = p_resultado, actualizado = now(),
    pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('hora', now(), 'paso', txt)), 40) where pieza_id = p.id;
  perform _editor_estado(t.usuario_id, p.espacio_id, 'esperando', '', null,
    case p_resultado when 'hecho' then 'Editado «' || p.titulo || '»' when 'dudas' then '«' || p.titulo || '»: el editor tiene dudas' when 'espera' then null else '«' || p.titulo || '»: la edición no terminó' end);
end $$;

-- La vista previa: 1) pedir dónde subirla (la función `editor` firma la subida a esa ruta del cubo «previas»);
-- 2) avisar de que ya está (y se borra la anterior). Solo de una pieza que se está editando con su editor.
create or replace function editor_previa(p_token text, p_pieza uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if coalesce(p.editar, '') <> 'editando' then raise exception 'Esa pieza no se está editando.'; end if;
  return jsonb_build_object('ruta', p.espacio_id::text || '/' || p.id::text || '/' || replace(gen_random_uuid()::text, '-', '') || '.mp4');
end $$;

create or replace function editor_previa_lista(p_token text, p_pieza uuid, p_ruta text, p_tipo text default 'final', p_seg numeric default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t editor_tokens := _editor(p_token); p piezas; anterior text;
begin
  p := _pieza_de_editor(t.usuario_id, p_pieza, true);
  if coalesce(p_ruta, '') !~ ('^' || p.espacio_id::text || '/' || p.id::text || '/[0-9a-f]{32}\.mp4$') then raise exception 'Ruta de vista previa no válida.'; end if;
  if p_tipo not in ('corte', 'montaje', 'final') then raise exception 'Tipo de vista previa no válido.'; end if;
  select previa into anterior from ediciones where pieza_id = p.id;
  update ediciones set previa = p_ruta, previa_tipo = p_tipo, previa_hora = now(), previa_seg = p_seg, actualizado = now(),
    pasos = _ultimos(pasos || jsonb_build_array(jsonb_build_object('hora', now(), 'paso', case p_tipo when 'corte' then 'Ya puedes ver el corte (sin acabar)' when 'montaje' then 'Montaje listo: lo revisa el director' else 'Vista previa del editado lista' end)), 40)
    where pieza_id = p.id;
  if not found then raise exception 'Esa pieza no tiene edición en marcha.'; end if;
  return jsonb_build_object('anterior', case when anterior is distinct from p_ruta then anterior end);   -- la función `editor` la borra del cubo
end $$;

-- ================================================================== 4b. elegir editor (de la parte 13, con la revisión de la 0.14.0)
-- La de la parte 13b, y además: un colaborador no tiene editor automático; y uno sin ordenador no se puede elegir.
create or replace function asignar_editor(p_pieza uuid, p_tipo text, p_usuario uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare p piezas := _pieza(p_pieza); quien uuid;
begin
  if not coalesce(tiene_permiso(p.espacio_id, 'asignar_piezas'), false) then perform _sin_permiso('no puedes elegir quién edita'); end if;
  if coalesce(p.editar = 'editando', false) then
    raise exception 'Se está editando ahora mismo: espera a que termine para cambiar quién la edita.';
  end if;
  if p_tipo = 'nadie' then
    perform _accion();
    update piezas set asignado_a = null, asignado_claude = false, editor_auto_de = null,
      editar = case when editar in ('pedido', 'corregir', 'espera', 'dudas', 'error') then null else editar end where id = p_pieza;
  elsif p_tipo = 'persona' then
    if p_usuario is null or not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = p_usuario and rol <> 'colaborador') then
      raise exception 'Solo se asigna a un editor o al dueño del espacio.'; end if;
    perform _accion();
    update piezas set asignado_a = p_usuario, asignado_claude = false, editor_auto_de = null,
      editar = case when editar in ('pedido', 'corregir', 'espera', 'dudas', 'error') then null else editar end where id = p_pieza;
  elsif p_tipo = 'auto' then
    quien := coalesce(p_usuario, auth.uid());
    if not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = quien) then
      raise exception 'Ese editor automático es de alguien que no está en el espacio.'; end if;
    if not exists (select 1 from miembros where espacio_id = p.espacio_id and usuario_id = quien and rol <> 'colaborador') then
      raise exception 'Solo el dueño o un editor del espacio tienen editor automático.'; end if;
    if not exists (select 1 from editores_auto where usuario_id = quien and activo) then
      raise exception 'Ese editor automático no tiene ningún ordenador: tiene que instalarlo antes.'; end if;
    perform _accion(); update piezas set asignado_a = null, asignado_claude = true, editor_auto_de = quien where id = p_pieza;
  else
    raise exception 'Tipo desconocido: nadie, persona o auto.';
  end if;
end $$;
revoke execute on function asignar_editor(uuid, text, uuid) from public, anon;
grant execute on function asignar_editor(uuid, text, uuid) to authenticated;

-- Los editores automáticos del espacio (sin colaboradores), con «activo»: si no, salen como «sin ordenador» y no se eligen
drop function if exists editores_auto_del_espacio(uuid);
create function editores_auto_del_espacio(p_espacio uuid) returns table (usuario_id uuid, nombre text, persona text, latido timestamptz, activo boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.usuario_id, e.nombre, m.nombre, e.latido, e.activo from editores_auto e
    join miembros m on m.usuario_id = e.usuario_id and m.espacio_id = p_espacio and m.rol <> 'colaborador'
  where mi_rol(p_espacio) is not null and (e.activo or exists (select 1 from editor_tokens t where t.usuario_id = e.usuario_id))
  order by m.creado;
$$;
revoke execute on function editores_auto_del_espacio(uuid) from public, anon;
grant execute on function editores_auto_del_espacio(uuid) to authenticated;

-- Cambiar de rol (la de la parte 3) y, si pasa a colaborador, lo encargado a su editor automático vuelve a «sin asignar» y
-- sale de la cola: un colaborador no tiene editor automático (revisión de la 0.14.0).
create or replace function cambiar_rol(p_miembro uuid, p_rol text) returns void language plpgsql security definer set search_path = public as $$
declare m miembros := _dueno_del_miembro(p_miembro);
begin
  if p_rol not in ('dueno', 'editor', 'colaborador') then raise exception 'Rol desconocido.'; end if;
  if m.rol = 'dueno' and p_rol <> 'dueno' and (select count(*) from miembros where espacio_id = m.espacio_id and rol = 'dueno') < 2 then
    raise exception 'El espacio tiene que tener al menos un dueño.'; end if;
  update miembros set rol = p_rol, permisos = permisos_defecto(p_rol) where id = p_miembro;  -- vuelven los permisos del rol
  if p_rol = 'colaborador' and m.usuario_id is not null then
    perform _accion();
    update piezas set asignado_claude = false, editor_auto_de = null,
      editar = case when editar = 'hecho' then editar else null end
      where espacio_id = m.espacio_id and editor_auto_de = m.usuario_id;
  end if;
end $$;

-- Mi editor: si tengo el de siempre (para enseñarlo en Ajustes con su última señal)
create or replace function mi_editor_de_siempre() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when e.de_siempre then jsonb_build_object('nombre', e.nombre, 'latido', greatest(e.latido,
    (select max(l.latido) from editor_latido l join miembros m on m.espacio_id = l.espacio_id and m.usuario_id = auth.uid() and m.rol = 'dueno'))) end
  from editores_auto e where e.usuario_id = auth.uid();
$$;
revoke execute on function mi_editor_de_siempre() from public, anon;
grant execute on function mi_editor_de_siempre() to authenticated;

-- ================================================================== 5. quién puede llamar a qué
revoke execute on function _puede_tener_editor(uuid), _ultimos(jsonb, int), _sha256(text), _editor(text), _pieza_de_editor(uuid, uuid, boolean), _editor_estado(uuid, uuid, text, text, uuid, text) from public, anon, authenticated;
revoke execute on function editor_canjear(text, text, text, text), editor_latido(text, text), editor_cola(text), editor_candidatas(text), editor_recoger(text, uuid, text),
  editor_empezar(text, uuid, text), editor_paso(text, uuid, text), editor_fin(text, uuid, text, text, text, text), editor_previa(text, uuid),
  editor_previa_lista(text, uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function editor_canjear(text, text, text, text), editor_latido(text, text), editor_cola(text), editor_candidatas(text), editor_recoger(text, uuid, text),
  editor_empezar(text, uuid, text), editor_paso(text, uuid, text), editor_fin(text, uuid, text, text, text, text), editor_previa(text, uuid),
  editor_previa_lista(text, uuid, text, text, numeric) to service_role;
revoke execute on function editor_codigo_nuevo(boolean), editor_quitar(uuid) from public, anon;
grant execute on function editor_codigo_nuevo(boolean), editor_quitar(uuid) to authenticated;

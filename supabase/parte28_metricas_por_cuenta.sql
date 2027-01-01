-- ConteniOS · parte 28 · Métricas de varias cuentas, y cada dueño sube las suyas (0.26.0)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 27. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (01-01-2027): «prepara lo de varias cuentas también» y «que tenga su propia app […] que no tenga que depender de mí».
-- Hasta ahora las cifras de la cuenta eran una por espacio y solo las subía el ordenador de Moha. Ahora hay una fila por canal, y el dueño
-- de un espacio sube las suyas desde su Claude (con su Metricool, por ejemplo). Lo de Moha sigue igual: esto se suma, no lo cambia.
create table if not exists metricas_canal (
  canal_id     uuid primary key references canales(id) on delete cascade,
  espacio_id   uuid not null references espacios(id) on delete cascade,
  red          text not null check (red in ('youtube', 'instagram')),
  dias         jsonb not null default '{}'::jsonb,      -- {"2027-01-01": {"vistas": 10, "netos": 1, "horas": 0.5…}}
  actualizado  timestamptz not null default now()
);
create index if not exists metricas_canal_espacio on metricas_canal(espacio_id);
alter table metricas_canal drop constraint if exists metricas_canal_tamano;
alter table metricas_canal add constraint metricas_canal_tamano check (pg_column_size(dias) < 1000000);
alter table metricas_canal enable row level security;
drop policy if exists metricas_canal_ver on metricas_canal;
create policy metricas_canal_ver on metricas_canal for select using (coalesce(puede_ver_metricas(espacio_id), false));
revoke all on metricas_canal from anon, authenticated;
grant select on metricas_canal to authenticated;   -- se escribe solo con subir_metricas

-- La misma clave que usa el trabajador: el id de YouTube o «ig:» y el código
create or replace function _clave_publicada(u text) returns text language sql immutable set search_path = public, pg_temp as $$
  select coalesce('ig:' || substring(u from 'instagram\.com/(?:[\w.]+/)?(?:reel|reels|p)/([\w-]{5,40})'), substring(u from '(?:youtu\.be/|[?&]v=|/shorts/)([\w-]{11})'));
$$;
-- Solo números de las claves previstas (lo demás se descarta); «netos» puede ser negativo
create or replace function _cifras(x jsonb, claves text[]) returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(case when jsonb_typeof(x) = 'object' then x else '{}'::jsonb end) e(k, v)
  where k = any(claves) and jsonb_typeof(v) = 'number' and abs(v::text::numeric) < 1e11 and (k = 'netos' or v::text::numeric >= 0);
$$;

create or replace function subir_metricas(p_canal uuid, p_dias jsonb default '[]', p_piezas jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c canales; x jsonb; f date; k text; cl text; cifras jsonb; nuevos jsonb := '{}'; v jsonb; edad int; n_dias int := 0; n_piezas int := 0; fuera int := 0; hoy date := (now() at time zone 'Europe/Madrid')::date; n int;
begin
  select * into c from canales where id = p_canal;
  if c.id is null or mi_rol(c.espacio_id) is distinct from 'dueno' then perform _sin_permiso('solo el dueño sube las métricas de sus canales'); end if;
  if c.plataforma not in ('youtube', 'instagram') then raise exception 'De momento solo hay métricas de YouTube y de Instagram.'; end if;
  p_dias := coalesce(p_dias, '[]'); p_piezas := coalesce(p_piezas, '[]');
  if jsonb_typeof(p_dias) <> 'array' or jsonb_typeof(p_piezas) <> 'array' then raise exception 'Los días y las piezas van en listas.'; end if;
  if jsonb_array_length(p_dias) > 400 or jsonb_array_length(p_piezas) > 200 then raise exception 'Demasiado de una vez: hasta 400 días y 200 piezas.'; end if;

  for x in select * from jsonb_array_elements(p_dias) loop
    if coalesce(x ->> 'fecha', '') !~ '^\d{4}-\d{2}-\d{2}$' then fuera := fuera + 1; continue; end if;
    f := (x ->> 'fecha')::date; cifras := _cifras(x, array['vistas', 'netos', 'seguidores', 'alcance', 'horas']);
    if f > hoy or f < hoy - 1100 or not cifras ? 'vistas' then fuera := fuera + 1; continue; end if;
    nuevos := nuevos || jsonb_build_object(f::text, cifras); n_dias := n_dias + 1;
  end loop;
  insert into metricas_canal as m (canal_id, espacio_id, red, dias) values (c.id, c.espacio_id, c.plataforma, nuevos)
  on conflict (canal_id) do update set red = excluded.red, espacio_id = excluded.espacio_id, actualizado = now(),
    dias = (select coalesce(jsonb_object_agg(d.key, d.value), '{}') from jsonb_each(m.dias || excluded.dias) d where d.key >= (hoy - 1100)::text);

  for x in select * from jsonb_array_elements(p_piezas) loop
    k := _clave_publicada(x ->> 'enlace'); cl := x ->> 'clase'; cifras := _cifras(x, array['vistas', 'alcance', 'likes', 'comentarios', 'guardados', 'compartidos', 'subs', 'horas']);
    if k is null or coalesce(x ->> 'fecha', '') !~ '^\d{4}-\d{2}-\d{2}$' or not cifras ? 'vistas' or (k like 'ig:%') <> (c.plataforma = 'instagram')
       or not coalesce(cl = any(case when c.plataforma = 'instagram' then array['reel', 'carrusel', 'foto'] else array['largo', 'short'] end), false)
    then fuera := fuera + 1; continue; end if;
    f := (x ->> 'fecha')::date; edad := hoy - f;
    if edad < 0 or edad > 1095 then fuera := fuera + 1; continue; end if;
    -- Metricool da lo acumulado el día que se lee: vale como «a 7 días» la primera vez que tiene entre 7 y 20, y «a 28», entre 28 y 45
    v := case when edad between 7 and 20 then jsonb_build_object('7', cifras || jsonb_build_object('dias_reales', edad))
              when edad between 28 and 45 then jsonb_build_object('28', cifras || jsonb_build_object('dias_reales', edad)) else '{}'::jsonb end;
    insert into metricas_piezas as m (espacio_id, clave, red, clase, canal_id, pieza_id, fecha, titulo, url, ahora, ventanas)
    values (c.espacio_id, k, c.plataforma, cl, c.id,
      (select p.id from piezas p where p.espacio_id = c.espacio_id and p.borrado is null and _clave_publicada(p.publicado_url) = k limit 1),
      f, left(nullif(trim(x ->> 'titulo'), ''), 300), left(split_part(x ->> 'enlace', '&', 1), 500), cifras, v)
    on conflict (espacio_id, clave) do update set ahora = excluded.ahora, ventanas = excluded.ventanas || m.ventanas, titulo = coalesce(excluded.titulo, m.titulo),
      pieza_id = coalesce(m.pieza_id, excluded.pieza_id), actualizado = now()
      where m.canal_id = excluded.canal_id;   -- nunca lo de otra cuenta
    get diagnostics n = row_count;
    if n = 1 then n_piezas := n_piezas + 1; else fuera := fuera + 1; end if;
  end loop;
  return jsonb_build_object('dias', n_dias, 'piezas', n_piezas, 'descartados', fuera);
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'Hay una fecha que no existe.';
end $$;
revoke execute on function _clave_publicada(text), _cifras(jsonb, text[]) from public, anon, authenticated;
revoke execute on function subir_metricas(uuid, jsonb, jsonb) from public, anon;
grant execute on function subir_metricas(uuid, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';

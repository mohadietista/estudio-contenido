-- Estudio de contenido · parte 4: tiempo real. Así el chat, las correcciones y el estado de cada pieza
-- se ven al instante en el móvil de los demás. El tiempo real respeta los permisos (RLS): nadie recibe lo que no puede ver.
do $$ declare t text; begin
  foreach t in array array['piezas','versiones','correcciones','mensajes','miembros'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

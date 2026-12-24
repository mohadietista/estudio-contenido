-- ConteniOS · parte 26 · Hasta 10 miniaturas por ficha (0.22.1)
-- Pegar en Supabase → SQL Editor → Run DESPUÉS de las partes 1 a 25. Es repetible. Luego, pruebas_rls.sql.
--
-- Moha (24-12-2026), con cinco miniaturas del V16 y sitio para cuatro: «Si van en drive y no ocupan mucho en supabase adelante con las
-- miniaturas». La buena va a Drive; aquí queda una copia ligera (unos 50-150 kB). Solo cambia el máximo: nada más de la parte 20.
alter table piezas drop constraint if exists piezas_miniaturas_validas;
alter table piezas add constraint piezas_miniaturas_validas check (_paquete_valido(miniaturas, 10, 'nota'));

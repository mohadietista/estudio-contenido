// Prueba del SQL sin Supabase: corre TODAS las partes (1 a la última) y supabase/pruebas_rls.sql en PGlite (Postgres de
// verdad, compilado a WebAssembly) con un remedo mínimo de Supabase. Así cada parte nueva se prueba aquí antes de pasarla en
// Supabase (no sustituye a correrlas allí). PGlite se instala aparte, una vez (ver pruebas/_pglite.mjs).
// Uso: node pruebas/sql_prueba.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ, hayPglite, baseConPartes } from './_pglite.mjs';

if (!hayPglite()) { console.log('Sin PGlite: esta prueba se salta (npm install --prefix ~/.cache/estudio-pglite @electric-sql/pglite).'); process.exit(0); }
const { db, hechas } = await baseConPartes();
for (const [f, error] of hechas) console.log(error ? 'FALLA' : 'ok   ', f, error ? '· ' + error : '');
if (hechas.some(([, e]) => e)) process.exit(1);
// pruebas_rls.sql termina con un «error» que trae el resultado
try { await db.exec(readFileSync(join(RAIZ, 'supabase', 'pruebas_rls.sql'), 'utf8')); console.log('pruebas_rls.sql no ha terminado con el resultado'); process.exit(1); }
catch (e) {
  const m = e.message;
  if (!/Resultado de la prueba/.test(m)) { console.log('FALLA pruebas_rls.sql ·', m.split('\n')[0]); process.exit(1); }
  const lineas = m.split('\n').filter(l => /^(OK|FALLA)/.test(l));
  const malas = lineas.filter(l => l.startsWith('FALLA'));
  malas.forEach(l => console.log(l));
  console.log(`\npruebas_rls: ${lineas.length - malas.length}/${lineas.length} bien`);
  process.exit(malas.length ? 1 : 0);
}

// Prueba de la función «editor» (editor automático instalable, fase A, 0.14.0) sin red:
//  · lo que no necesita base (método, JSON, token que falta o no vale, acción desconocida, datos que no valen);
//  · y, si hay PGlite (ver pruebas/_pglite.mjs), un recorrido entero con las funciones DE VERDAD de la parte 17: alta con el
//    código, latido, cola, recoger, empezar, pasos, vista previa (con la subida firmada), terminar, lo que no es suyo y quitar
//    el ordenador. El cubo de Storage es de mentira. Uso: node pruebas/editor_funcion_prueba.mjs
import { readFileSync } from 'node:fs';
import { manejar, ACCIONES } from '../supabase/functions/editor/acciones.js';
import { hayPglite, baseConPartes } from './_pglite.mjs';

let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const pedir = (cuerpo, token, metodo = 'POST') => new Request('http://x/functions/v1/editor', { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
  ...(metodo === 'POST' ? { body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) } : {}) });
const llamar = async (sb, cuerpo, token, metodo) => { const r = await manejar(pedir(cuerpo, token, metodo), sb); return { estado: r.status, j: await r.json() }; };

console.log('Sin base');
const nada = { rpc: async () => { throw new Error('no debería llamar a la base'); } };
const TOK = 'ested_' + 'a'.repeat(64);
ok((await llamar(nada, null, null, 'GET')).estado === 405, 'solo POST');
ok((await llamar(nada, '{no es json', TOK)).estado === 400, 'el cuerpo tiene que ser JSON');
let r = await llamar(nada, { accion: 'cola' });
ok(r.estado === 401 && /token/i.test(r.j.error), 'sin token, 401 (y sin llamar a la base)');
ok((await llamar(nada, { accion: 'cola' }, 'eyJhbGciOi.un.jwt')).estado === 401, 'un JWT de la app no vale aquí: solo tokens de editor');
ok((await llamar(nada, { accion: 'borrar_todo' }, TOK)).estado === 400, 'una acción que no existe, no');
ok((await llamar(nada, { accion: 'empezar', pieza: 'no-es-un-id' }, TOK)).estado === 400, 'una pieza que no es un id, no (sin llamar a la base)');
ok((await llamar(nada, { accion: 'fin', pieza: '00000000-0000-0000-0000-000000000001', resultado: 'hecho', url: 'http://inseguro' }, TOK)).estado === 400, 'el enlace del editado, solo https');
ok((await llamar(nada, 'x'.repeat(70000), TOK)).estado === 413, 'nada demasiado grande');
ok(Object.keys(ACCIONES).sort().join() === 'aprender,candidatas,cola,ejemplo,ejemplo_listo,empezar,enlaces,estilo,estilo_fin,estilo_importar,estilo_paso,estilo_pedido,ficha,fin,latido,paso,previa,previa_bruto,previa_bruto_lista,previa_lista,recoger,sigue,subido', 'solo las acciones del editor (nada de borrar, del chat ni del equipo)');
const fuente = readFileSync(new URL('../supabase/functions/editor/acciones.js', import.meta.url), 'utf8');
const idx = readFileSync(new URL('../supabase/functions/editor/index.ts', import.meta.url), 'utf8');
ok(!/console\.(log|error|warn)/.test(fuente) && !/SERVICE_ROLE/.test(fuente), 'la lógica no escribe registros (ni el token) ni toca la clave de servicio');
ok(/SUPABASE_SERVICE_ROLE_KEY/.test(idx) && !/respuesta|Response\(/.test(idx.replace(/import[^\n]+\n/g, '')), 'la clave de servicio solo la usa la función por dentro');

if (!hayPglite()) {
  console.log('\nSin PGlite: el recorrido con la base se salta (npm install --prefix ~/.cache/estudio-pglite @electric-sql/pglite).');
} else {
  console.log('Con la parte 17 de verdad (PGlite)');
  const { db, hechas } = await baseConPartes();
  ok(!hechas.some(([, e]) => e), `todas las partes del SQL pasan (${hechas.length})`);
  const D1 = '00000000-0000-0000-0000-0000000000d1', E1 = '00000000-0000-0000-0000-0000000000e1';
  const como = async uid => db.query("select set_config('request.jwt.claims', $1, false), set_config('role', 'authenticated', false)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
  const fuera = async () => db.exec("reset role; select set_config('request.jwt.claims', '', false);");
  const uno = async (sql, p = []) => (await db.query(sql, p)).rows[0];
  await db.exec(`insert into auth.users (id, email, aud, role, instance_id) values ('${D1}', 'dueno@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
    ('${E1}', 'editor@prueba.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
    insert into altas_permitidas (email, puede_crear_espacio) values ('dueno@prueba.test', true) on conflict do nothing;`);
  await como(D1);
  const esp = (await uno("select (crear_espacio('@prueba')).id as id")).id;
  await db.query("select invitar($1, 'editor@prueba.test', 'editor', 'Editor')", [esp]);
  await como(E1); await db.exec('select aceptar_invitacion((select miembro_id from invitaciones_pendientes() limit 1))');
  await como(D1);
  const pz = (await uno(`select (crear_pieza($1, '{"titulo":"Reel de Ayman","fase":"grabado"}')).id as id`, [esp])).id;
  const ajena = (await uno(`select (crear_pieza($1, '{"titulo":"Del editor del dueño","fase":"grabado","asignado_claude":true}')).id as id`, [esp])).id;
  await como(E1);
  const codigo = (await uno('select editor_codigo_nuevo() as c')).c.codigo;
  await fuera();
  // la base, como la llama la función: con el rol de servicio; Storage, de mentira
  const subidas = [], borradas = [];
  const sb = {
    rpc: async (nombre, args) => {
      const ks = Object.keys(args);
      try { await db.exec('set role service_role'); const q = await db.query(`select ${nombre}(${ks.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as r`, ks.map(k => args[k])); return { data: q.rows[0].r, error: null }; }
      catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
      finally { await db.exec('reset role'); }
    },
    storage: { from: cubo => ({ createSignedUploadUrl: async ruta => { subidas.push([cubo, ruta]); return { data: { signedUrl: `https://x/storage/v1/object/upload/sign/${cubo}/${ruta}?token=t`, token: 't' }, error: null }; },
      remove: async rutas => { borradas.push(...rutas.map(x => [cubo, x])); return { data: [], error: null }; } }) },
  };
  r = await llamar(sb, { accion: 'canjear', codigo: codigo.toLowerCase().replace('-', ' '), nombre: 'Portátil de Ayman', sistema: 'windows' });
  const token = r.j.datos && r.j.datos.token;
  ok(r.estado === 200 && /^ested_[0-9a-f]{64}$/.test(token || ''), 'canjear: el código (aunque se escriba en minúsculas o con un espacio) da el token de este ordenador');
  ok((await llamar(sb, { accion: 'canjear', codigo })).estado === 400, 'el mismo código no vale dos veces');
  {   // 5 códigos que no valen desde una IP: la sexta petición, 429 (aunque el código fuera bueno); en la base, solo la huella de la IP
    const ip = { 'x-forwarded-for': '203.0.113.50, 10.0.0.1' };
    const conIp = c => manejar(new Request('https://x/functions/v1/editor', { method: 'POST', headers: { 'content-type': 'application/json', ...ip }, body: JSON.stringify({ accion: 'canjear', codigo: c }) }), sb);
    for (let i = 0; i < 5; i++) await conIp('ZZZZZ-ZZZZ' + i);
    const r6 = await conIp('ZZZZZ-ZZZZ9');
    const fallos = (await db.query("select count(*)::int as n from editor_canjes_fallidos where origen = encode(sha256('203.0.113.50'::bytea), 'hex')")).rows[0].n;
    ok(r6.status === 429 && fallos === 5 && !(await db.query("select 1 from editor_canjes_fallidos where origen like '%203%'")).rows.length,
      'tras 5 códigos que no valen desde una IP, esa IP espera (429); en la base, solo la huella de la IP');
  }
  r = await llamar(sb, { accion: 'latido', sistema: 'windows' }, token);
  ok(r.estado === 200 && r.j.datos.usuario_id === E1, 'latido: dice de quién es el editor');
  ok((await llamar(sb, { accion: 'latido' }, 'ested_' + 'b'.repeat(64))).estado === 401, 'un token inventado: 401');
  await como(D1); await db.query("select asignar_editor($1, 'auto', $2)", [pz, E1]); await db.query('select mandar_a_editar($1)', [pz]); await fuera();
  r = await llamar(sb, { accion: 'cola' }, token);
  ok(r.estado === 200 && r.j.datos.length === 1 && r.j.datos[0].id === pz && r.j.datos[0].titulo === 'Reel de Ayman', 'cola: solo lo encargado a su editor');
  ok((await llamar(sb, { accion: 'recoger', pieza: pz, ruta: 'C:\\Users\\ayman\\EstudioEditor\\trabajo\\reel' }, token)).estado === 200, 'recoger: une el bruto a su pieza (también con rutas de Windows)');
  r = await llamar(sb, { accion: 'estilo', pieza: pz }, token);
  ok(r.estado === 200 && r.j.datos.clave === null, 'estilo: sin estilo ni el canal, lo decide el editor');
  await db.exec(`insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, contenido_md, origen) values ('${esp}', 'mio', 'vertical', 'Mío', 'A cámara', '{"montaje": "- Subtítulos grandes."}', '# Estilo: Mío', 'estudio')`);
  await como(D1); await db.query('update piezas set estilo = $1 where id = $2', ['mio', pz]); await fuera();
  r = await llamar(sb, { accion: 'estilo', pieza: pz }, token);
  ok(r.estado === 200 && r.j.datos.clave === 'mio' && r.j.datos.origen === 'estudio' && /Subtítulos grandes/.test(r.j.datos.montaje), 'estilo: el de la pieza, con su texto de la fila del Estudio');
  ok((await llamar(sb, { accion: 'estilo', pieza: ajena }, token)).estado === 403, 'estilo: el de una pieza ajena, no');
  ok((await llamar(sb, { accion: 'empezar', pieza: pz, version: 'v1' }, token)).estado === 200, 'empezar');
  ok((await llamar(sb, { accion: 'paso', pieza: pz, texto: 'Cortando silencios' }, token)).estado === 200, 'un paso');
  r = await llamar(sb, { accion: 'previa', pieza: pz }, token);
  const ruta = r.j.datos && r.j.datos.ruta;
  ok(r.estado === 200 && ruta.startsWith(`${esp}/${pz}/`) && /\/storage\/v1\/object\/upload\/sign\/previas\//.test(r.j.datos.subida) && subidas.at(-1)[1] === ruta, 'previa: una subida firmada solo para la ruta de su pieza');
  ok((await llamar(sb, { accion: 'previa_lista', pieza: pz, ruta, tipo: 'corte', seg: 12 }, token)).estado === 200 && !borradas.length, 'previa_lista: la primera no borra nada');
  const ruta2 = (await llamar(sb, { accion: 'previa', pieza: pz }, token)).j.datos.ruta;
  await llamar(sb, { accion: 'previa_lista', pieza: pz, ruta: ruta2, tipo: 'final', seg: 30 }, token);
  ok(borradas.length === 1 && borradas[0][0] === 'previas' && borradas[0][1] === ruta, 'la siguiente borra la anterior del cubo (solo la última por pieza)');
  r = await llamar(sb, { accion: 'fin', pieza: pz, resultado: 'hecho', url: 'https://drive.google.com/file/d/abc/view', nota: 'v1' }, token);
  const tras = await uno('select fase, editar, version_actual from piezas where id = $1', [pz]);
  ok(r.estado === 200 && tras.fase === 'para_revisar' && tras.editar === 'hecho' && tras.version_actual === 1, 'fin: «Para revisar», versión 1');
  r = await llamar(sb, { accion: 'empezar', pieza: ajena }, token);
  ok(r.estado === 403 && /Sin permiso/.test(r.j.error), 'lo que no es de su editor: 403');
  r = await llamar(sb, { accion: 'recoger', pieza: ajena, ruta: '/x' }, token);
  ok(r.estado === 403, 'ni recoger en una pieza ajena');
  await como(E1); await db.exec('select editor_quitar((select id from editor_tokens limit 1))'); await fuera();
  r = await llamar(sb, { accion: 'latido' }, token);
  ok(r.estado === 401 && /ya no tiene permiso/.test(r.j.error), '«Quitar este ordenador» en la app: el token deja de valer (401)');
}
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

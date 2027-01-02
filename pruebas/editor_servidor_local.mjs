// Servidor de prueba LOCAL para el editor instalable (nunca Supabase): la función «editor» de verdad (acciones.js) por HTTP en
// 127.0.0.1, sobre PGlite con todas las partes del SQL, y un Storage de mentira que acepta las subidas firmadas.
// Lo arranca pruebas/editor_programa_prueba.py. Escribe una línea JSON con { puerto, codigo, piezas } y se queda escuchando.
// Rutas solo de prueba: POST /_prueba/encargar {pieza} (el dueño la encarga al editor de Ayman y la manda a editar),
// GET /_prueba/pieza/<id>, GET /_prueba/subidas, POST /_prueba/quitar (Ayman quita su ordenador en la app).
import { createServer } from 'node:http';
import { manejar } from '../supabase/functions/editor/acciones.js';
import { hayPglite, baseConPartes } from './_pglite.mjs';

if (!hayPglite()) { console.log(JSON.stringify({ error: 'sin PGlite' })); process.exit(3); }
const { db, hechas } = await baseConPartes();
if (hechas.some(([, e]) => e)) { console.log(JSON.stringify({ error: 'SQL: ' + hechas.find(([, e]) => e).join(' · ') })); process.exit(4); }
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
const canal = (await uno(`select (crear_canal($1, '{"plataforma":"instagram","nombre":"@prueba"}')).id as id`, [esp])).id;
const reel = (await uno(`select (crear_pieza($1, jsonb_build_object('titulo', 'Reel de Ayman sobre creatina', 'fase', 'grabado', 'formato', 'reel', 'canal_id', $2::text))).id as id`, [esp, canal])).id;
const otra = (await uno(`select (crear_pieza($1, jsonb_build_object('titulo', 'Carrusel de hidratos', 'fase', 'grabado', 'formato', 'reel', 'canal_id', $2::text))).id as id`, [esp, canal])).id;
await fuera();
await db.query(`insert into estilos (espacio_id, clave, formato, nombre, descripcion, secciones, contenido_md, origen) values ($1, 'de-ayman', 'vertical', 'De Ayman', 'Cortes rápidos', '{"montaje": "- Subtítulos grandes.", "reglas": [{"texto": "Nada de música"}]}', '# Estilo: De Ayman', 'estudio')`, [esp]);
await db.query("update canales set estilo_vertical = 'de-ayman' where id = $1", [canal]);
await como(E1);
const codigo = (await uno('select editor_codigo_nuevo() as c')).c.codigo;
await fuera();

const subidas = {}, borradas = [];
let puerto = 0;
const sb = {
  rpc: async (nombre, args) => {
    const ks = Object.keys(args);
    try { await db.exec('set role service_role'); const q = await db.query(`select ${nombre}(${ks.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as r`, ks.map(k => args[k])); return { data: q.rows[0].r, error: null }; }
    catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
    finally { await db.exec('reset role'); }
  },
  storage: { from: cubo => ({ createSignedUploadUrl: async ruta => ({ data: { signedUrl: `http://127.0.0.1:${puerto}/subida/${cubo}/${ruta}?token=t`, token: 't' }, error: null }),
    remove: async rutas => { borradas.push(...rutas); return { data: [], error: null }; } }) },
};
const leer = req => new Promise(res => { const t = []; req.on('data', c => t.push(c)); req.on('end', () => res(Buffer.concat(t))); });
const json = (res, estado, cuerpo) => { res.writeHead(estado, { 'content-type': 'application/json' }); res.end(JSON.stringify(cuerpo)); };
const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/functions/v1/editor') {
      const cuerpo = await leer(req);
      const r = await manejar(new Request('http://127.0.0.1' + req.url, { method: req.method, headers: req.headers, ...(req.method === 'POST' ? { body: cuerpo } : {}) }), sb);
      res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(await r.text()); return;
    }
    if (url.pathname.startsWith('/subida/') && req.method === 'PUT') { subidas[url.pathname.slice('/subida/'.length)] = (await leer(req)).length; return json(res, 200, { Key: url.pathname }); }
    if (url.pathname === '/_prueba/espacio_propio') {   // 0.16.0: el editor tiene su propio espacio, con dos cuentas de Instagram y un canal de YouTube
      await db.exec(`insert into altas_permitidas (email, puede_crear_espacio) values ('editor@prueba.test', true) on conflict (email) do update set puede_crear_espacio = true`);
      await como(E1);
      const e = (await uno("select (crear_espacio('Mi espacio')).id as id")).id, cs = {};
      for (const [pl, nom] of [['instagram', 'Cuenta Uno'], ['instagram', 'App Dos'], ['youtube', 'Mi canal']]) cs[nom] = (await uno('select (crear_canal($1, $2)).id as id', [e, { plataforma: pl, nombre: nom }])).id;
      await fuera(); return json(res, 200, { espacio: e, canales: cs });
    }
    if (url.pathname === '/_prueba/mandar') {   // desde la app: elige cuenta, título e instrucciones, y «Mandar a editar»
      const d = JSON.parse((await leer(req)).toString()); await como(E1);
      if (d.canal) await db.query('update piezas set canal_id = $2 where id = $1', [d.pieza, d.canal]);
      if (d.titulo) await db.query('update piezas set titulo = $2 where id = $1', [d.pieza, d.titulo]);
      await db.query('select mandar_a_editar($1, null, $2)', [d.pieza, d.indicaciones]); await fuera(); return json(res, 200, {});
    }
    if (['/_prueba/estilo', '/_prueba/estilo_activo', '/_prueba/corregir', '/_prueba/cancelar', '/_prueba/mejorar', '/_prueba/aceptar'].includes(url.pathname)) {   // 0.17.0: como lo hace ella en la app
      const d = JSON.parse((await leer(req)).toString()); await como(E1);
      try {
        if (url.pathname === '/_prueba/estilo') await db.query("select pedir_estilo($1, 'crear', null, $2)", [d.espacio, { formato: 'vertical', nombre: d.nombre, carpeta: d.carpeta }]);
        else if (url.pathname === '/_prueba/cancelar') await db.query('select cancelar_edicion($1)', [d.pieza]);
        else if (url.pathname === '/_prueba/mejorar') await db.query("select pedir_estilo($1, 'mejorar', $2, $3)", [d.espacio, d.clave, { carpeta: d.carpeta }]);
        else if (url.pathname === '/_prueba/aceptar') await db.query("select pedir_estilo($1, 'aceptar', $2, $3)", [d.espacio, d.clave, { peticion: d.peticion }]);
        else if (url.pathname === '/_prueba/corregir') await db.query('select corregir($1, $2)', [d.pieza, JSON.stringify([{ minuto: null, texto: d.texto }])]);
        else { await db.query("select pedir_estilo($1, 'aprobar', $2, '{}')", [d.espacio, d.clave]); if (d.canal) await db.query("select estilo_por_defecto($1, 'vertical', $2)", [d.canal, d.clave]); }
      } finally { await fuera(); }
      return json(res, 200, {});
    }
    if (url.pathname.startsWith('/_prueba/ejemplos/')) return json(res, 200, (await db.query('select * from estilo_ejemplos where espacio_id = $1 order by creado', [url.pathname.split('/').pop()])).rows);
    if (url.pathname.startsWith('/_prueba/estilos/')) { const e = url.pathname.split('/').pop(); return json(res, 200, { estilos: (await db.query('select * from estilos where espacio_id = $1', [e])).rows, peticiones: (await db.query('select * from estilos_peticiones where espacio_id = $1 order by creado desc', [e])).rows }); }
    if (url.pathname.startsWith('/_prueba/versiones/')) return json(res, 200, (await db.query('select * from versiones where pieza_id = $1 order by n', [url.pathname.split('/').pop()])).rows);
    if (url.pathname === '/_prueba/url_a_mano') { const d = JSON.parse((await leer(req)).toString()); await db.query('update piezas set bruto_url = $2 where id = $1', [d.pieza, d.url]); return json(res, 200, {}); }
    if (url.pathname.startsWith('/_prueba/piezas/')) return json(res, 200, (await db.query('select * from piezas where espacio_id = $1 order by creado', [url.pathname.split('/').pop()])).rows);
    if (url.pathname === '/_prueba/encargar') {
      const { pieza } = JSON.parse((await leer(req)).toString() || '{}');
      await como(D1); await db.query("select asignar_editor($1, 'auto', $2)", [pieza, E1]); await db.query('select mandar_a_editar($1)', [pieza]); await fuera();
      return json(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/_prueba/pieza/')) {
      const id = url.pathname.split('/').pop();
      return json(res, 200, { pieza: await uno('select fase, editar, version_actual, editor_dudas, bruto_ruta from piezas where id = $1', [id]),
        edicion: await uno('select previa, previa_tipo, pasos, terminado, resultado from ediciones where pieza_id = $1', [id]) || null });
    }
    if (url.pathname === '/_prueba/subidas') return json(res, 200, { subidas, borradas });
    if (url.pathname === '/_prueba/quitar') { await como(E1); await db.exec('select editor_quitar((select id from editor_tokens where revocado is null limit 1))'); await fuera(); return json(res, 200, { ok: true }); }
    json(res, 404, { error: 'no' });
  } catch (e) { json(res, 500, { error: String(e.message || e) }); }
});
servidor.listen(0, '127.0.0.1', () => { puerto = servidor.address().port; console.log(JSON.stringify({ puerto, codigo, piezas: { reel, otra }, espacio: esp })); });

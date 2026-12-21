// Prueba sin red del conector (fase 3, 0.9.0): las herramientas de supabase/functions/mcp/herramientas.js con un Supabase de
// juguete que hace de PostgREST y de RPC y aplica las reglas de cada rol (como la RLS). Y que la función nunca nombra la
// clave maestra. Uso: node pruebas/conector_prueba.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { HERRAMIENTAS, PROHIBIDAS, llamar, uuid, fecha } from '../supabase/functions/mcp/herramientas.js';
import { paginaConsentimiento } from '../app/conectar.js';

let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const U = { moha: '00000000-0000-0000-0000-0000000000d1', ayman: '00000000-0000-0000-0000-0000000000e1', sara: '00000000-0000-0000-0000-0000000000c1', otro: '00000000-0000-0000-0000-0000000000ff' };
const E = '11111111-1111-1111-1111-111111111111', E2 = '22222222-2222-2222-2222-222222222222';
const P = i => `33333333-3333-3333-3333-${String(i).padStart(12, '0')}`;
const pieza = (i, o) => ({ id: P(i), espacio_id: E, canal_id: null, titulo: `Pieza ${i}`, formato: 'reel', fase: 'idea', fecha: null, hora: null, redes: [], asignado_a: null,
  asignado_claude: false, editar: null, estilo: '', publicado_url: null, version_actual: 0, creado_por: U.moha, actualizado: '2026-12-01', borrado: null,
  idea: '', guion_gancho: '', guion_desarrollo: '', guion_cta: '', indicaciones: '', orden_edicion: null, bruto_ruta: null, ...o });
const BD = {
  espacios: [{ id: E, nombre: 'Moha' }, { id: E2, nombre: 'Ajeno' }],
  miembros: [{ espacio_id: E, usuario_id: U.moha, rol: 'dueno', permisos: {} }, { espacio_id: E, usuario_id: U.ayman, rol: 'editor', permisos: { ver_todas_las_piezas: false } },
    { espacio_id: E, usuario_id: U.sara, rol: 'colaborador', permisos: {} }, { espacio_id: E2, usuario_id: U.otro, rol: 'dueno', permisos: {} }],
  piezas: [pieza(1, { titulo: 'Creatina en 30 segundos', fecha: '2026-12-23', hora: '20:00', fase: 'guion', guion_gancho: '¿Creatina sí o no?' }),
    pieza(2, { titulo: 'Corte de peso seguro', formato: 'largo', fecha: '2026-12-26', asignado_a: U.ayman, fase: 'editando' }),
    pieza(3, { titulo: 'Idea de Sara', creado_por: U.sara }),
    pieza(4, { titulo: 'En la papelera', borrado: '2026-12-20' }),
    pieza(5, { titulo: 'En cola', editar: 'pedido', orden_edicion: 1, fecha: '2026-12-24', bruto_ruta: 'x' }),
    pieza(6, { titulo: 'Del otro espacio', espacio_id: E2, creado_por: U.otro })],
  versiones: [{ pieza_id: P(2), n: 1, url: 'https://drive.google.com/x', nota: '', creado: '2026-12-20' }],
  correcciones: [{ id: 'c1', pieza_id: P(2), version: 1, minuto: 12, texto: 'Sube los subtítulos', hecha: false, creado: '2026-12-20' }],
  mensajes: [{ pieza_id: P(1), texto: 'Hola', autor_id: U.moha, de_claude: false, creado: '2026-12-20' }],
  canales: [{ id: '44444444-4444-4444-4444-444444444444', espacio_id: E, nombre: '@mohadietista', cuenta: '@mohadietista', plataforma: 'instagram', activo: true, orden: 0, reparto: {} }],
  editor_estado: [{ espacio_id: E, que: 'editando', detalle: 'Subtítulos', pieza_id: P(5), actualizado: '2026-12-21' }],
  metricas_piezas: [
    { espacio_id: E, clave: 'ig:A', red: 'instagram', clase: 'reel', pieza_id: P(1), fecha: '2026-12-10', titulo: 'Creatina', ahora: { vistas: 1500 }, ventanas: { 7: { vistas: 1200 }, 28: { vistas: 1500 } } },
    { espacio_id: E, clave: 'ig:B', red: 'instagram', clase: 'reel', pieza_id: null, fecha: '2026-12-12', titulo: 'Otro', ahora: { vistas: 800 }, ventanas: { 7: { vistas: 600 } } },
    { espacio_id: E, clave: 'ig:C', red: 'instagram', clase: 'reel', pieza_id: null, fecha: '2026-12-19', titulo: 'Reciente', ahora: { vistas: 300 }, ventanas: {} }],
};
const DEF = { dueno: { ver_todas_las_piezas: true, editar_calendario: true }, editor: { ver_todas_las_piezas: true, editar_calendario: true }, colaborador: { ver_todas_las_piezas: false } };

function supabaseDe(uid) {
  const llamadas = [];
  const rol = e => (BD.miembros.find(m => m.espacio_id === e && m.usuario_id === uid) || {}).rol || null;
  const permiso = (e, k) => { const m = BD.miembros.find(x => x.espacio_id === e && x.usuario_id === uid); return !!m && (m.rol === 'dueno' || ((m.permisos || {})[k] ?? (DEF[m.rol] || {})[k] ?? false)); };
  const veoPieza = p => !!rol(p.espacio_id) && (p.asignado_a === uid || p.creado_por === uid || permiso(p.espacio_id, 'ver_todas_las_piezas'));
  const RLS = {   // lo que deja ver cada tabla (resumen de la RLS de las partes 1-11)
    espacios: f => !!rol(f.id), miembros: f => !!rol(f.espacio_id), piezas: veoPieza, canales: f => !!rol(f.espacio_id),
    versiones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), correcciones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)),
    mensajes: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), editor_estado: f => permiso(f.espacio_id, 'ver_todas_las_piezas'),
    metricas_piezas: f => rol(f.espacio_id) === 'dueno' || (rol(f.espacio_id) === 'editor' && permiso(f.espacio_id, 'ver_todas_las_piezas')),
  };
  const desde = tabla => {
    llamadas.push(['from', tabla]);
    if (!RLS[tabla]) throw new Error('tabla no prevista en la prueba: ' + tabla);
    let filas = BD[tabla].filter(RLS[tabla]).map(f => ({ ...f })), uno = false;
    const b = {
      select(cols) { if (tabla === 'miembros' && /espacios\(/.test(cols)) filas = filas.map(f => ({ ...f, espacios: BD.espacios.find(e => e.id === f.espacio_id) })); return b; },
      eq(k, v) { filas = filas.filter(f => String(f[k]) === String(v)); return b; },
      is(k, v) { filas = filas.filter(f => (f[k] ?? null) === v); return b; },
      gte(k, v) { filas = filas.filter(f => f[k] != null && f[k] >= v); return b; },
      lte(k, v) { filas = filas.filter(f => f[k] != null && f[k] <= v); return b; },
      in(k, vs) { filas = filas.filter(f => vs.includes(f[k])); return b; },
      ilike(k, pat) { const t = pat.replace(/%/g, '').toLowerCase(); filas = filas.filter(f => String(f[k] || '').toLowerCase().includes(t)); return b; },
      order(k, o = {}) { filas.sort((x, y) => (x[k] == null) - (y[k] == null) || String(x[k] ?? '').localeCompare(String(y[k] ?? '')) * (o.ascending === false ? -1 : 1)); return b; },
      limit(n) { filas = filas.slice(0, n); return b; },
      maybeSingle() { uno = true; return b; },
      insert() { llamadas.push(['ESCRIBE', tabla]); return b; }, update() { llamadas.push(['ESCRIBE', tabla]); return b; }, delete() { llamadas.push(['ESCRIBE', tabla]); return b; },
      then(res, rej) { return Promise.resolve({ data: uno ? (filas[0] || null) : filas, error: null }).then(res, rej); },
    };
    return b;
  };
  const rpc = async (nombre, a) => {
    llamadas.push(['rpc', nombre]);
    if (nombre === 'mi_rol') return { data: rol(a.e), error: null };
    if (nombre === 'mis_permisos') return { data: rol(a.p_espacio) ? { ver_todas_las_piezas: permiso(a.p_espacio, 'ver_todas_las_piezas') } : null, error: null };
    if (nombre === 'puede_ver_metricas') return { data: RLS.metricas_piezas({ espacio_id: a.e }), error: null };
    if (nombre === 'conector_apuntar') return { data: null, error: null };
    if (nombre === 'calendario') {
      if (!rol(a.p_espacio)) return { data: null, error: { message: 'Sin permiso', code: '42501' } };
      return { data: BD.piezas.filter(p => p.espacio_id === a.p_espacio && !p.borrado && p.fecha && p.fecha >= a.p_desde && p.fecha <= a.p_hasta)
        .map(p => ({ id: p.id, titulo: p.titulo, fase: p.fase, fecha: p.fecha, hora: p.hora, formato: p.formato, puede_abrir: veoPieza(p), puede_mover: permiso(p.espacio_id, 'editar_calendario') })), error: null };
    }
    throw new Error('rpc no prevista: ' + nombre);
  };
  return { from: desde, rpc, llamadas };
}
const como = async (quien, herr, args) => { const sb = supabaseDe(U[quien]); const r = await llamar(sb, herr, args, { uid: U[quien], client_id: 'cliente-prueba' }); return { r, sb }; };

console.log('Las herramientas');
const nombres = HERRAMIENTAS.map(h => h.nombre);
ok(JSON.stringify(nombres) === JSON.stringify(['mis_espacios', 'piezas', 'pieza', 'calendario', 'canales', 'cola_edicion', 'metricas']), `las 7 de solo lectura (${nombres.join(', ')})`);
ok(HERRAMIENTAS.every(h => h.anotaciones.readOnlyHint === true && h.anotaciones.destructiveHint === false), 'todas marcadas como de solo leer (Claude y ChatGPT no piden permiso para leer)');
ok(HERRAMIENTAS.every(h => h.descripcion.length > 60 && h.titulo), 'cada una con título y una descripción que dice qué hace y qué comprueba');
ok(!/\bel Mac\b|\bMac\b/.test(HERRAMIENTAS.map(h => h.descripcion + h.titulo).join(' ')), 'ningún texto dice «el Mac» (también para Windows)');

console.log('Mis espacios');
let { r } = await como('moha', 'mis_espacios', {});
ok(r.datos.length === 1 && r.datos[0].rol === 'dueno' && /Moha: dueño/.test(r.texto), 'Moha: su espacio y su rol');
({ r } = await como('otro', 'mis_espacios', {}));
ok(r.datos.length === 1 && r.datos[0].id === E2, 'otra persona: solo el suyo');

console.log('Piezas');
({ r } = await como('moha', 'piezas', { espacio_id: E }));
ok(r.datos.length === 4 && !r.datos.some(p => p.titulo === 'En la papelera' || p.espacio_id === E2), 'el dueño ve todas las de su espacio, sin la papelera ni las de otro espacio');
({ r } = await como('moha', 'piezas', { espacio_id: E, desde: '2026-12-24', fase: 'editando' }));
ok(r.datos.length === 1 && r.datos[0].titulo === 'Corte de peso seguro', 'filtros de fecha y fase');
({ r } = await como('moha', 'piezas', { espacio_id: E, texto: 'creatina' }));
ok(r.datos.length === 1, 'filtro por texto del título');
({ r } = await como('ayman', 'piezas', { espacio_id: E }));
ok(r.datos.length === 1 && r.datos[0].asignado_a === U.ayman, 'Ayman sin «ver todas»: solo lo suyo');
({ r } = await como('sara', 'piezas', { espacio_id: E }));
ok(r.datos.length === 1 && r.datos[0].titulo === 'Idea de Sara', 'la colaboradora: solo lo que creó');
({ r } = await como('otro', 'piezas', { espacio_id: E }));
ok(r.error && /no es tuyo/.test(r.texto), 'de otro espacio: error claro, sin datos');
({ r } = await como('moha', 'piezas', { espacio_id: E, desde: '2026-13-01' }));
ok(r.error && /AAAA-MM-DD/.test(r.texto), 'fecha imposible: error');
({ r } = await como('moha', 'piezas', { espacio_id: E, fase: 'inventada' }));
ok(r.error && /Fase desconocida/.test(r.texto), 'fase que no existe: error');
({ r } = await como('moha', 'piezas', { espacio_id: 'no-es-un-id' }));
ok(r.error && /uuid/.test(r.texto), 'id mal escrito: error');
({ r } = await como('moha', 'piezas', {}));
ok(r.error && /Falta «espacio_id»/.test(r.texto), 'falta un parámetro obligatorio: lo dice');

console.log('Una pieza');
({ r } = await como('moha', 'pieza', { pieza_id: P(2) }));
ok(r.datos.versiones.length === 1 && r.datos.correcciones.length === 1 && /1 por hacer/.test(r.texto), 'con sus versiones y correcciones');
({ r } = await como('moha', 'pieza', { pieza_id: P(1) }));
ok(/Gancho:\n¿Creatina sí o no\?/.test(r.texto) && r.datos.chat.length === 1, 'con su guion y su chat');
({ r } = await como('ayman', 'pieza', { pieza_id: P(1) }));
ok(r.error && /no la puedes ver/.test(r.texto), 'Ayman sin «ver todas» no abre lo ajeno');
({ r } = await como('moha', 'pieza', { pieza_id: P(4) }));
ok(r.error, 'lo de la papelera no se abre');

console.log('Calendario, canales y cola');
({ r } = await como('sara', 'calendario', { espacio_id: E, desde: '2026-12-20', hasta: '2026-12-31' }));
ok(r.datos.length === 3 && r.datos.some(p => p.puede_abrir === false), 'el calendario lo ve entero cualquier miembro, con si puede abrir cada pieza');
({ r } = await como('moha', 'calendario', { espacio_id: E, desde: '2026-12-01', hasta: '2027-03-01' }));
ok(r.error && /62 días/.test(r.texto), 'como mucho 62 días');
({ r } = await como('moha', 'canales', { espacio_id: E }));
ok(r.datos.length === 1 && /@mohadietista · instagram/.test(r.texto), 'canales del espacio');
({ r } = await como('moha', 'cola_edicion', { espacio_id: E }));
ok(/Editor: editando/.test(r.texto) && r.datos.cola.length === 1 && /1\. En cola/.test(r.texto), 'la cola del editor automático');
({ r } = await como('ayman', 'cola_edicion', { espacio_id: E }));
ok(!r.datos.estado && !r.datos.cola.length, 'sin «ver todas», la cola no se ve');

console.log('Métricas');
({ r } = await como('moha', 'metricas', { espacio_id: E, pieza_id: P(1) }));
ok(r.datos.length === 1 && r.datos[0].vistas_7 === 1200 && r.datos[0].mediana_7 === 900 && r.datos[0].frente_a_mediana === 1.33, 'las de una pieza, frente a la mediana de su formato');
({ r } = await como('moha', 'metricas', { espacio_id: E, desde: '2026-12-01', hasta: '2026-12-31' }));
ok(r.datos.length === 3 && /todavía sin datos/.test(r.texto), 'lo que no tiene sus 7 días dice «todavía sin datos» (nada inventado)');
({ r } = await como('ayman', 'metricas', { espacio_id: E }));
ok(r.error && /solo las ven/.test(r.texto), 'el editor sin «ver todas» no ve métricas');
({ r } = await como('sara', 'metricas', { espacio_id: E }));
ok(r.error, 'la colaboradora tampoco');

console.log('Lo que nunca hace');
const todas = [];
for (const q of [['moha', 'mis_espacios', {}], ['moha', 'piezas', { espacio_id: E }], ['moha', 'pieza', { pieza_id: P(2) }], ['moha', 'calendario', { espacio_id: E, desde: '2026-12-01', hasta: '2026-12-31' }],
  ['moha', 'canales', { espacio_id: E }], ['moha', 'cola_edicion', { espacio_id: E }], ['moha', 'metricas', { espacio_id: E }]]) {
  const { sb } = await como(...q); todas.push(...sb.llamadas);
}
ok(!todas.some(([t]) => t === 'ESCRIBE'), 'ninguna herramienta escribe (0.9.0 es de solo lectura)');
ok(!todas.some(([t, x]) => t === 'rpc' && PROHIBIDAS.includes(x)), 'ninguna llama a las funciones prohibidas (equipo, permisos, papelera, aprobar…)');
ok(todas.filter(([t, x]) => t === 'rpc' && x === 'conector_apuntar').length === 7, 'cada llamada queda apuntada (conector_apuntar)');
const carpeta = new URL('../supabase/functions/mcp/', import.meta.url);
const codigo = readdirSync(carpeta).map(f => readFileSync(new URL(f, carpeta), 'utf8')).join('\n');
const sinComentarios = codigo.replace(/\/\/.*$/gm, '');
ok(!/service_role|SERVICE_ROLE|SECRET_KEY|sb_secret|SUPABASE_SECRET/i.test(codigo) && !/supabaseAdmin/.test(sinComentarios), 'la función nunca nombra la clave maestra ni usa el cliente de administración');
ok(/withSupabase\(\{ auth: 'user' \}/.test(codigo) && /ctx\.supabase/.test(codigo) && /claims\.client_id/.test(codigo) && /claims\.iss !== EMISOR/.test(codigo), 'actúa como la persona y solo acepta tokens de un conector de este proyecto');
ok(/from 'npm:@supabase\/server@1\.10\.0'/.test(codigo) && !/@supabase\/middleware/.test(sinComentarios) && /createMcpHandler\([^)]*\)\)?\.fetch\(req\)|\.fetch\(req\)/.test(codigo), 'importa cada cosa de donde de verdad está (versiones fijas) y llama a .fetch del manejador MCP');
ok(!/\bel Mac\b/.test(codigo), 'el código no dice «el Mac»');
ok(uuid(P(1).toUpperCase(), 'x') === P(1), 'ids: da igual mayúsculas o minúsculas');
let err = null; try { fecha('2026-02-29', 'f'); } catch (e) { err = e; }
ok(err && fecha('2028-02-29', 'f') === '2028-02-29', 'fechas: 29 de febrero solo en bisiesto');

console.log('Página de consentimiento (app/conectar.html)');
const pg = paginaConsentimiento({ paso: 'pedir', demo: true, cliente: { name: 'Claude' }, usuario: { email: 'moha@demo.test' }, espacios: [{ nombre: '@mohadietista', rol: 'dueno' }, { nombre: 'Amal', rol: 'editor' }] });
ok(/<b>Claude<\/b> quiere usar el Estudio con tu cuenta <b>moha@demo\.test<\/b>/.test(pg) && /@mohadietista · dueño/.test(pg) && /Amal · editor/.test(pg), 'dice qué IA pide entrar, con qué cuenta y en qué espacios');
ok(/id="c-permitir">Permitir/.test(pg) && /id="c-denegar">No permitir/.test(pg) && /Modo de prueba/.test(pg), 'Permitir o No permitir (y en el modo de prueba lo avisa)');
ok(/Nunca podrá borrar/.test(pg) && /quitarle el permiso/.test(pg), 'explica lo que nunca hará y cómo quitarle el permiso');
const malo = paginaConsentimiento({ paso: 'pedir', cliente: { name: '<img src=x onerror=alert(1)>' }, usuario: { email: 'a@b.test' } });
ok(!/<img/.test(malo) && /&lt;img/.test(malo), 'el nombre que manda la IA se escapa (no puede meter código)');
ok(/c-correo/.test(paginaConsentimiento({ paso: 'correo' })) && /c-codigo/.test(paginaConsentimiento({ paso: 'codigo' })), 'sin sesión: correo y código, como en la app');
ok(/Falta la petición/.test(paginaConsentimiento({ paso: 'sin-peticion' })), 'sin petición: lo dice y manda volver a la IA');
const html = readFileSync(new URL('../app/conectar.html', import.meta.url), 'utf8'), cjs = readFileSync(new URL('../app/conectar.js', import.meta.url), 'utf8');
ok(/Content-Security-Policy/.test(html) && /script-src 'self'/.test(html), 'con la misma CSP estricta que la app');
ok(/window\.top !== window\.self/.test(cjs) && /shouldCreateUser: false/.test(cjs), 'no se abre dentro de otra página y no crea cuentas nuevas');
ok(!/\bMac\b/.test(cjs + html), 'ningún texto dice «Mac»');

console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

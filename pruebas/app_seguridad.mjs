// Seguridad y salida de datos de la app con el motor de Supabase (0.6.0, auditoría del 21-12-2026), sin red ni navegador:
// un cliente de Supabase de juguete que cuenta cada consulta y guarda las suscripciones de tiempo real.
//   node pruebas/app_seguridad.mjs                       (esta carpeta: comprueba)
//   node pruebas/app_seguridad.mjs /ruta/a/otra/app --medir   (solo mide, para comparar con otra versión)
import { pathToFileURL } from 'node:url';
const args = process.argv.slice(2);
const dirApp = args.find(a => !a.startsWith('--')) || new URL('../app/', import.meta.url).pathname;
const soloMedir = args.includes('--medir'), enMarco = args.includes('--marco');
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const app = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [], set onclick(f) {} };
const oyentesDoc = {};
globalThis.location = { hash: '#/', origin: 'http://x', pathname: '/' };
globalThis.document = { addEventListener(t, f) { (oyentesDoc[t] = oyentesDoc[t] || []).push(f); }, querySelector: s => (s === '#app' ? app : null), querySelectorAll: () => [],
  body: { classList: { toggle() {} }, appendChild() {} }, documentElement: { dataset: {} }, activeElement: null, visibilityState: 'visible', createElement: () => ({ setAttribute() {}, remove() {} }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.scrollTo = () => {}; globalThis.scrollY = 0; globalThis.history = { length: 1 };
console.warn = () => {}; console.error = () => {};

// ---------- Supabase de juguete
const cuenta = { n: 0, bytes: 0, log: [] };
const canales = [];
const piezas = Array.from({ length: 40 }, (_, i) => ({ id: `P${i}`, espacio_id: 'E1', titulo: `Pieza ${i}`, formato: 'reel', fase: 'idea', redes: [], asignado_a: null, asignado_claude: false, creado_por: 'U1', borrado: null }));
const datosDe = (t, sel) => t === 'miembros' && /espacios/.test(sel || '') ? [{ rol: 'dueno', espacios: { id: 'E1', nombre: 'Moha', reparto: {} } }]
  : t === 'miembros' ? [{ id: 'M1', espacio_id: 'E1', usuario_id: 'U1', email: 'moha@x.test', nombre: 'Moha', rol: 'dueno', permisos: {} }]
  : t === 'perfiles' ? { id: 'U1', nombre: 'Moha', email: 'moha@x.test' } : t === 'piezas' ? piezas : [];
const consulta = t => {
  const q = { sel: '', unico: false };
  const b = {
    select(s) { q.sel = s; return b; }, eq() { return b; }, in() { return b; }, is() { return b; }, not() { return b; }, order() { return b; }, limit() { return b; },
    gte() { return b; }, insert() { return b; }, update() { return b; }, delete() { return b; }, maybeSingle() { q.unico = true; return b; }, single() { q.unico = true; return b; },
    then(res, rej) { cuenta.n++; let d = datosDe(t, q.sel); if (q.unico && Array.isArray(d)) d = d[0] || null; cuenta.bytes += JSON.stringify(d || '').length; cuenta.log.push(t); return Promise.resolve({ data: d, error: null }).then(res, rej); },
  };
  return b;
};
const cliente = {
  from: consulta,
  rpc(nombre) { cuenta.n++; cuenta.log.push('rpc ' + nombre); const d = nombre === 'mis_permisos' ? {} : nombre === 'calendario' || nombre === 'invitaciones_pendientes' ? [] : null; cuenta.bytes += 20; return Promise.resolve({ data: d, error: null }); },
  auth: { getSession: async () => ({ data: { session: { user: { id: 'U1', email: 'moha@x.test' } } } }), signOut: async () => ({}) },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://x' }, error: null }) }) },
  channel() { const c = { ons: [], on(tipo, opts, cb) { c.ons.push({ opts, cb }); return c; }, subscribe() { return c; } }; canales.push(c); return c; },
  removeChannel(c) { c.cerrado = true; },
};
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: { url: 'https://x.supabase.co', clave_publica: 'k' }, supabase: { createClient: () => cliente } };
if (enMarco) { window.top = {}; window.self = window; } else { window.top = window; window.self = window; }

await import(pathToFileURL(dirApp + (dirApp.endsWith('/') ? '' : '/') + 'app.js').href);
const espera = ms => new Promise(r => setTimeout(r, ms));
await espera(200);
let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (!c) fallos++; console.log(c ? 'ok   ' : 'FALLA', m); };

if (enMarco) {
  ok(/no se puede abrir dentro de otra página/.test(app.innerHTML) && cuenta.n === 0, 'dentro del marco de otra página no se pinta ni pide nada (L4)');
  process.exit(fallos ? 1 : 0);
}
const ch = canales.at(-1);
const disparar = async (tabla, pl) => { for (const o of ch.ons.filter(o => o.opts.table === tabla)) o.cb(pl); await espera(250); };
const medir = async (nombre, fn) => { const n0 = cuenta.n, b0 = cuenta.bytes; await fn(); return { nombre, n: cuenta.n - n0, bytes: cuenta.bytes - b0 }; };
const res = [];
res.push(await medir('un cambio en una pieza', () => disparar('piezas', { eventType: 'UPDATE', new: { ...piezas[3], titulo: 'Nuevo título' }, old: { id: 'P3' } })));
res.push(await medir('el estado del editor, viendo el inicio', () => disparar('editor_estado', { eventType: 'UPDATE', new: { espacio_id: 'E1', que: 'editando' } })));
res.push(await medir('un mensaje, viendo el inicio', () => disparar('mensajes', { eventType: 'INSERT', new: { id: 'G1', espacio_id: 'E1' } })));
console.log(`App: ${dirApp}`);
for (const r of res) console.log(`  ${r.nombre}: ${r.n} consultas, ${r.bytes} bytes`);
if (soloMedir) process.exit(0);

ok(res[0].n === 0, 'un cambio en una pieza se aplica con la fila del aviso, sin consultar nada (H3)');
ok(res[1].n === 0 && res[2].n === 0, 'lo que no se ve en la pantalla actual no consulta nada (H3)');
ok(ch.ons.length >= 8 && ch.ons.every(o => o.opts.filter === 'espacio_id=eq.E1'), `todas las suscripciones de tiempo real, filtradas por el espacio (${ch.ons.length}) (H3/L3)`);
ok(!ch.ons.some(o => o.opts.table === 'editor_latido'), 'el latido no va por el tiempo real');
document.visibilityState = 'hidden'; (oyentesDoc.visibilitychange || []).forEach(f => f());
ok(ch.cerrado === true, 'con la pestaña oculta, el canal se cierra (H3)');
const n0 = cuenta.n;
document.visibilityState = 'visible'; (oyentesDoc.visibilitychange || []).forEach(f => f());
await espera(300);
ok(canales.length >= 2 && !canales.at(-1).cerrado && cuenta.n > n0, 'al volver, se abre otra vez y se recarga una vez');
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

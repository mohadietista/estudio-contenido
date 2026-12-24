// Banco de pruebas en Chrome (0.20.0), sin dependencias: sirve la app, la abre con el motor de Supabase de verdad y la red
// simulada (_red_simulada.js), y la maneja por el protocolo de Chrome. Lo usan fluidez_prueba.mjs y capturas.mjs.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { conHuellas, RE } from '../herramientas/version.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const CHROME = process.env.ESTUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const hayChrome = () => existsSync(CHROME);
export const APP = join(AQUI, '..', 'app');
// La versión de la app que se prueba y una siguiente inventada: las pruebas de versiones no la llevan escrita a mano (0.21.0)
export const versiones = (dir = APP) => { const v = /VERSION = '([^']+)'/.exec(readFileSync(join(dir, 'app.js'), 'utf8'))[1]; return [v, v.replace(/\d+$/, '97')]; };
export const espera = ms => new Promise(r => setTimeout(r, ms));

// Los datos: los del modo de prueba (inventados) y hasta `n` piezas repartidas por fases y días, con un segundo espacio
export async function datosBanco(n = 300) {
  const mem = {}; const g = globalThis;
  g.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
  const antes = g.window; g.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
  const { crearDatos, FASES, sumarDias, hoyIso } = await import(pathToFileURL(join(APP, 'datos.js')).href);
  crearDatos(); const db = JSON.parse(mem['estudio-demo-v4']); g.window = antes;
  const E = db.espacios[0].id, base = db.piezas[3], TIT = ['Tres desayunos para un torneo', 'Lo que nadie revisa antes del pesaje', 'Cómo organizo la semana de entreno', 'La cena de la noche anterior', 'Dos errores con la hidratación', 'Qué llevo en la mochila'];
  for (let i = db.piezas.length; i < n; i++) {
    const fase = FASES[i % 10 < 4 ? 8 : i % 9].id, id = `pz-${String(i).padStart(4, '0')}`, editada = ['para_revisar', 'listo', 'programado', 'publicado'].includes(fase);
    db.piezas.push({ ...base, id, titulo: `${TIT[i % TIT.length]} (${i})`, fase, formato: i % 7 === 0 ? 'largo' : i % 11 === 0 ? 'carrusel' : 'reel', canal_id: db.canales[i % 3].id, fecha: fase === 'idea' ? null : sumarDias(hoyIso(), (i % 60) - (fase === 'publicado' ? 62 : 4)),
      asignado_a: i % 3 ? 'u-ayman' : null, asignado_claude: i % 3 === 0, editor_auto_de: i % 3 ? null : 'u-moha', editar: null, version_actual: editada ? 2 : 0, editado_url: editada ? 'demo/muestra.mp4' : null, idea: 'Una idea de prueba, con dos frases. Sirve para que la ficha tenga algo que enseñar.',
      guion_gancho: 'La frase que abre el vídeo de prueba', guion_desarrollo: 'Un punto.\nOtro punto.\nUn tercero, algo más largo, para que ocupe dos líneas en el móvil.', bruto_url: base.bruto_url });
    if (editada) for (const v of [1, 2]) db.versiones.push({ id: `v-${id}-${v}`, pieza_id: id, espacio_id: E, n: v, url: 'demo/muestra.mp4', nota: v === 1 ? 'Primera' : 'Corregida', subida_por: 'u-ayman', creado: new Date(Date.now() - (3 - v) * 864e5).toISOString() });
    if (fase === 'para_revisar' || fase === 'editando') for (let c = 0; c < 4; c++) db.correcciones.push({ id: `c-${id}-${c}`, pieza_id: id, espacio_id: E, version: 1, minuto: 3 + c * 6, texto: `Corrección de prueba número ${c + 1}: quita la pausa y sube el rótulo`, autor_id: 'u-moha', hecha: c < 2, hecha_por: c < 2 ? 'u-ayman' : null, creado: new Date().toISOString() });
    if (i % 20 === 0) db.mensajes.push({ id: `m-${id}`, espacio_id: E, pieza_id: id, autor_id: 'u-ayman', texto: 'Mensaje de prueba', de_claude: false, a_claude: false, claude_estado: null, creado: new Date().toISOString() });
  }
  db.piezas.forEach(p => { p.borrado = null; }); db.versiones.forEach(v => { v.espacio_id = v.espacio_id || E; });
  // la pieza de la ficha que se mide: para revisar, con vista previa firmada, versiones, correcciones y chat
  const F = db.piezas.find(p => p.fase === 'para_revisar' && p.formato === 'reel') || db.piezas.find(p => p.fase === 'para_revisar'); F.formato = 'reel'; F.titulo = 'La ficha que se mide'; F.fecha = hoyIso(); db.ficha = F.id;
  db.ediciones.push({ pieza_id: F.id, espacio_id: E, inicio: new Date(Date.now() - 36e5).toISOString(), version: 'v2', terminado: true, resultado: 'hecho', actualizado: new Date().toISOString(), pasos: [{ hora: new Date().toISOString(), paso: 'Exportado' }], previa: `${E}/${F.id}/previa.mp4`, previa_tipo: 'final', previa_hora: new Date().toISOString(), previa_seg: 30 });
  F.editado_url = 'https://drive.google.com/file/d/ejemploeditado/view';
  const OTRO = 'esp-otro'; db.espacios.push({ ...db.espacios[0], id: OTRO, nombre: '@otroespacio' });
  db.miembros.push({ ...db.miembros[0], id: 'mb-otro', espacio_id: OTRO });
  db.canales.push({ ...db.canales[2], id: 'can-otro', espacio_id: OTRO, nombre: '@otroespacio' });
  db.piezas.push({ ...base, id: 'pz-otro', espacio_id: OTRO, canal_id: 'can-otro', titulo: 'SOLO DEL OTRO ESPACIO', fase: 'para_revisar', borrado: null, fecha: hoyIso() });
  for (const t of ['clips_peticiones', 'carruseles_peticiones', 'instrucciones_persona', 'estilo_ejemplos']) db[t] = db[t] || [];
  return db;
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
// `cambia(ruta, texto)` deja servir otra versión de un archivo (la prueba de «hay una versión nueva»); las huellas de sw.js son las de lo
// que se sirve. `viejo(ruta, texto)`: lo que llega de verdad de un archivo, sin que las huellas lo sepan (una copia vieja por el camino)
export function servir(dir = APP) {
  const s = { cambia: null, viejo: null, falta: null,   // `falta`: un archivo que todavía no está (404)
    pedidos: [], caido: false };
  const TEXTO = /\.(js|css|html|webmanifest)$/, sirve = ruta => {
    let b = readFileSync(normalize(join(dir, ruta)));
    if (ruta === '/config.js') b = Buffer.from(`window.ESTUDIO_CONFIG = { url: location.origin, clave_publica: 'prueba', sw_local: ${!!s.sw} };\n`);
    if (ruta.endsWith('.html')) b = Buffer.from(b.toString().replace(/connect-src 'self'/, "connect-src 'self' ws: http:"));
    if (s.cambia) { const t = s.cambia(ruta, TEXTO.test(ruta) ? b.toString() : null); if (t != null) b = Buffer.from(t); }
    if (ruta === '/sw.js' && RE.test(b.toString())) b = Buffer.from(conHuellas(b.toString(), f => { try { return sirve('/' + f); } catch (e) { return ''; } }));
    return b;
  };
  const srv = createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); let ruta = decodeURIComponent(u.pathname); s.pedidos.push(ruta);
    if (s.caido) { q.socket.destroy(); return; }
    if (s.falta && ruta === s.falta) { r.writeHead(404, { 'cache-control': 'max-age=600' }); return r.end('No está'); }
    if (ruta.startsWith('/storage/v1/object/')) ruta = '/demo/muestra.mp4';
    if (ruta.endsWith('/')) ruta += 'index.html';
    const f = normalize(join(dir, ruta)); if (!f.startsWith(normalize(dir)) || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    let b = sirve(ruta); if (s.viejo) { const t = s.viejo(ruta, TEXTO.test(ruta) ? b.toString() : null); if (t != null) b = Buffer.from(t); }
    const h = { 'content-type': TIPOS[extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600', 'accept-ranges': 'bytes' };
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (m) { const a = +m[1], z = m[2] ? +m[2] : b.length - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${z}/${b.length}`, 'content-length': z - a + 1 }); return r.end(b.subarray(a, z + 1)); }
    r.writeHead(200, { ...h, 'content-length': b.length }); r.end(b);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(Object.assign(s, { url: `http://127.0.0.1:${srv.address().port}`, cerrar: () => srv.close() }))));
}

export async function abrirChrome() {
  const perfil = mkdtempSync(join(tmpdir(), 'banco-'));
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
  let puerto; for (let i = 0; i < 100 && !puerto; i++) { await espera(100); try { puerto = readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* aún no */ } }
  const jefe = new WebSocket((await (await fetch(`http://127.0.0.1:${puerto}/json/version`)).json()).webSocketDebuggerUrl); await new Promise(r => { jefe.onopen = r; });
  let nj = 0; const esperaJ = new Map(); jefe.onmessage = e => { const m = JSON.parse(e.data), f = esperaJ.get(m.id); if (f) { esperaJ.delete(m.id); if (m.error) f[1](new Error(m.error.message)); else f[0](m.result); } };
  const mando = (method, params = {}) => new Promise((a, b) => { esperaJ.set(++nj, [a, b]); jefe.send(JSON.stringify({ id: nj, method, params })); });
  const cerrar = () => { p.kill('SIGKILL'); setTimeout(() => { try { rmSync(perfil, { recursive: true, force: true }); } catch (e) { /* da igual */ } }, 300); };
  async function pagina({ ancho = 390, alto = 844, movil = ancho < 700, tema = 'light', cpu = 1, banco = null, reducir = false, contexto = null } = {}) {   // `contexto`: el de otra página, para que sean dos pestañas de la misma persona
    // cada página, en su propio perfil: si comparten localStorage, unas pruebas pisan los borradores de otras
    const browserContextId = contexto || (await mando('Target.createBrowserContext', { disposeOnDetach: false })).browserContextId, { targetId } = await mando('Target.createTarget', { url: 'about:blank', browserContextId });
    const ws = new WebSocket(`ws://127.0.0.1:${puerto}/devtools/page/${targetId}`); await new Promise(r => { ws.onopen = r; });
    let id = 0; const espero = new Map(), oyentes = [], errores = [];
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const f = espero.get(m.id); espero.delete(m.id); if (m.error) f[1](new Error(m.error.message)); else f[0](m.result); } else { oyentes.forEach(f => f(m)); if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errores.push(m.params.args.map(a => a.value || a.description).join(' ')); } };
    const cdp = (method, params = {}) => new Promise((a, b) => { espero.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expr, espera_ = true) => { const r = await cdp('Runtime.evaluate', { expression: typeof expr === 'function' ? `(${expr})()` : expr, awaitPromise: espera_, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });   // cada página, como si fuera la de delante: si no, el teclado y el «change» no llegan
    const medidas = (w, h, mv = w < 700) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mv ? 2 : 1, mobile: mv });
    await medidas(ancho, alto, movil); if (movil) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }, { name: 'prefers-reduced-motion', value: reducir ? 'reduce' : 'no-preference' }] });
    if (banco) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.__BANCO = ${JSON.stringify(JSON.stringify(banco))};\n${readFileSync(join(AQUI, '_red_simulada.js'), 'utf8')}` });
    if (cpu > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: cpu });
    const hasta = async (expr, ms = 15000, cada = 20) => { const t0 = Date.now(); for (;;) { let v; try { v = await js(expr); } catch (e) { v = null; } if (v) return v; if (Date.now() - t0 > ms) throw new Error('No llega: ' + String(expr).slice(0, 160)); await espera(cada); } };
    // Al menos `ms` del reloj de la página (con el ordenador cargado va más despacio que el de aquí) y, desde ahí, hasta que no quede nada
    // de camino: ni consultas ni botones trabajando. `solo`: nada más que el tiempo (para mirar algo a medias)
    const calma = async (ms, solo = false) => {
      await js(`new Promise(r => setTimeout(r, ${ms}))`).catch(() => espera(ms)); if (solo) return;
      const fin = Date.now() + 20000; for (let bien = 0; bien < 3 && Date.now() < fin; await espera(20)) bien = await js(`!window.__red || __red.modo !== 'ok' || (!__red.vuelo && !document.querySelector('.ocupado'))`).catch(() => false) ? bien + 1 : 0;
      await js(`new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)))`).catch(() => {});
    };
    const centro = sel => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.offsetParent !== null || getComputedStyle(x).position === 'fixed'); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const pulsar = async sel => { const c = await centro(sel); if (!c) throw new Error('No está: ' + sel); const [x, y] = c;
      for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const captura = async (completa = false) => { const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: completa }); return Buffer.from(r.data, 'base64'); };
    const ir = async url => { await cdp('Page.navigate', { url }); };
    return { contexto: browserContextId, cdp, js, hasta, calma, pulsar, captura, ir, medidas, errores, centro, cerrar: async () => { try { await cdp('Page.close'); } catch (e) { /* ya */ } ws.close(); } };
  }
  return { pagina, cerrar };
}

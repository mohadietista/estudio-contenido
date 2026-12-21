// Capturas de la guía de ConteniOS, en MODO DE PRUEBA (datos inventados; nunca la cuenta de verdad).
// Node 24 sin dependencias: lanza Chrome sin ventana, lo maneja por el protocolo de DevTools (WebSocket global de Node)
// y guarda los PNG en capturas/ y la posición de las marcas numeradas en capturas/marcas.js.
//
// Uso (desde esta carpeta, con app-demo/ ya preparada; ver LEEME.md):
//   node capturar.mjs            todas las capturas
//   node capturar.mjs 25 26      solo las que empiezan por esos números (las demás no se tocan)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'capturas');
const PORT = 8841, DBG = 9241;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SOLO = process.argv.slice(2);
const espera = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

// ---- copia para la pantalla de entrar de verdad (correo y código): config con un servidor que no existe, sin red
if (!existsSync(path.join(DIR, 'app-demo', 'index.html'))) { console.error('Falta app-demo/: ver LEEME.md'); process.exit(2); }
rmSync(path.join(DIR, 'app-login'), { recursive: true, force: true });
cpSync(path.join(DIR, 'app-demo'), path.join(DIR, 'app-login'), { recursive: true });
writeFileSync(path.join(DIR, 'app-login', 'config.js'), "window.ESTUDIO_CONFIG = { url: 'https://servidor-de-ejemplo.invalid', clave_publica: 'ejemplo' };\n");

// ---- servidor y Chrome
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', DIR], { stdio: 'ignore' });
const perfil = mkdtempSync(path.join(DIR, '.perfil-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check',
  '--hide-scrollbars', '--mute-audio', '--lang=es-ES', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const cerrar = () => { try { chrome.kill(); } catch (e) {} try { srv.kill(); } catch (e) {} setTimeout(() => rmSync(perfil, { recursive: true, force: true }), 500); };
process.on('exit', cerrar); process.on('SIGINT', () => process.exit(1));

async function conectar() {
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${DBG}/json/version`); if (r.ok) break; } catch (e) {} await espera(250); }
  const t = await (await fetch(`http://127.0.0.1:${DBG}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  let n = 0; const pend = new Map(), oyentes = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const { ok, mal } = pend.get(d.id); pend.delete(d.id); d.error ? mal(new Error(d.error.message)) : ok(d.result); } else if (d.method) oyentes.forEach(f => f(d)); };
  const send = (method, params = {}) => new Promise((ok, mal) => { const id = ++n; pend.set(id, { ok, mal }); ws.send(JSON.stringify({ id, method, params })); });
  const evento = nombre => new Promise(ok => { const f = d => { if (d.method === nombre) { oyentes.splice(oyentes.indexOf(f), 1); ok(d.params); } }; oyentes.push(f); });
  return { send, evento };
}

const marcas = existsSync(path.join(OUT, 'marcas.json')) ? JSON.parse(readFileSync(path.join(OUT, 'marcas.json'), 'utf8')) : {};
let C, VP = 'pc';

async function ev(expr) {
  const r = await C.send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text) + '\n' + expr.slice(0, 300));
  return r.result.value;
}
async function vista(tipo, alto) {
  VP = tipo;
  if (tipo === 'movil') {
    await C.send('Emulation.setDeviceMetricsOverride', { width: 390, height: alto || 844, deviceScaleFactor: 2, mobile: true });
    await C.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  } else {
    await C.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: alto || 900, deviceScaleFactor: 1, mobile: false });
    await C.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  }
}
async function abrir(url) {
  const cargado = C.evento('Page.loadEventFired');
  await C.send('Page.navigate', { url }); await cargado; await espera(700); await preparar();
}
// Lo que solo existe en el modo de prueba se quita de las capturas: así se ve como lo verá el equipo
async function preparar() {
  await ev(`
    if (!document.getElementById('guia-css')) { const s = document.createElement('style'); s.id = 'guia-css';
      s.textContent = '.demo-band{display:none!important}[data-act=usar-muestra]{display:none!important}video::-webkit-media-controls-panel{opacity:1}*{caret-color:transparent!important}';
      document.head.appendChild(s); }
    try { window.__ICO_SALIR = (await import(location.origin + location.pathname.replace(/[^/]*$/, '') + 'iconos.js')).ico('logout'); } catch (e) {}
    const arreglar = () => {
      document.querySelectorAll('.tb-pie').forEach(x => { if (x.textContent.includes(' · prueba')) x.textContent = x.textContent.replace(' · prueba', ''); });
      const r = document.querySelector('[data-act=reiniciar]'); if (r) r.parentElement.innerHTML = '<button class="btn">' + (window.__ICO_SALIR || '') + 'Salir</button>';
      document.querySelectorAll('main p.help').forEach(p => {
        if (p.textContent.includes('modo de prueba (sin servidor)')) p.textContent = p.textContent.replace('modo de prueba (sin servidor)', 'conectado a Supabase');
        if (p.textContent.startsWith('Modo de prueba: no se manda')) p.textContent = 'Dile que entre en la app con ese correo: al entrar, verá el espacio con su rol.';
      });
    };
    if (!window.__obs) { window.__obs = new MutationObserver(arreglar); window.__obs.observe(document.body, { childList: true, subtree: true }); }
    arreglar(); return true;`);
}
const ir = async (hash, ms = 650) => { await ev(`location.hash = ${JSON.stringify(hash)}; return 1`); await espera(ms); };
const pintar = async () => { await ev('await window.__estudio.pintar(); return 1'); await espera(350); };
const clic = async (sel, ms = 500) => { await ev(`const b = document.querySelector(${JSON.stringify(sel)}); if (!b) throw new Error('No encuentro ' + ${JSON.stringify(sel)}); b.click(); return 1`); await espera(ms); };
const valor = async (sel, v) => ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('No encuentro ' + ${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1`);
const tema = async t => { await ev(`localStorage.setItem('estudio-tema', JSON.stringify('${t}')); document.documentElement.dataset.theme = '${t}'; return 1`); };
const idDe = async titulo => ev(`const p = window.__estudio.S.piezas.find(p => p.titulo.startsWith(${JSON.stringify(titulo)})); if (!p) throw new Error('Sin pieza ' + ${JSON.stringify(titulo)}); return p.id`);
const D = (expr) => ev(`const datos = window.__estudio.datos, S = window.__estudio.S; ${expr}`);
// Cambiar la base de datos de prueba a mano (lo que en la vida real escribe el ordenador de Moha) y volver a cargar
async function tocarDb(cuerpo) {
  await ev(`const db = JSON.parse(localStorage.getItem('estudio-demo-v4')); ${cuerpo}; localStorage.setItem('estudio-demo-v4', JSON.stringify(db)); return 1`);
  await recargar();
}
async function recargar() { const cargado = C.evento('Page.loadEventFired'); await C.send('Page.reload', {}); await cargado; await espera(700); await preparar(); }
async function como(usuario) { await ev(`localStorage.setItem('estudio-demo-sesion', '${usuario}'); return 1`); await ir('#/', 50); await recargar(); }
async function pestanaFicha(id, t) { await ev(`localStorage.setItem('estudio-tab:${id}', JSON.stringify('${t}')); return 1`); }

const quiere = nombre => !SOLO.length || SOLO.some(s => nombre.startsWith(s));
// Captura: nombre, y opcionalmente alto (px), scroll (selector), marcas [{s, n, txt}] y toast (no quitar avisos)
async function foto(nombre, o = {}) {
  if (!quiere(nombre)) return;
  if (o.alto) { await vista(VP, o.alto); await espera(400); }
  if (o.scroll) await ev(`const e = document.querySelector(${JSON.stringify(o.scroll)}); if (e) { const y = e.getBoundingClientRect().top + scrollY - ${o.margen ?? 90}; window.scrollTo(0, y); } return 1`);
  if (o.scrollY != null) await ev(`window.scrollTo(0, ${o.scrollY}); return 1`);
  if (!o.toast) await ev(`document.querySelectorAll('.toast').forEach(t => t.remove()); return 1`);
  await ev(`if (document.activeElement && !${!!o.foco}) document.activeElement.blur(); return 1`);
  // Los vídeos sin tocar se ven con un fotograma (no con el círculo de carga)
  await ev(`await Promise.all([...document.querySelectorAll('video')].filter(v => !v.currentTime).map(v => new Promise(r => { v.addEventListener('seeked', r, { once: true }); setTimeout(r, 2000); v.currentTime = 1; }))); return 1`);
  await espera(350);
  const m = [];
  for (const k of o.marcas || []) {
    const r = await ev(`const xs = [...document.querySelectorAll(${JSON.stringify(k.s)})].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); const e = xs[${k.n || 0}];
      if (!e) return null; const r = e.getBoundingClientRect(); return [r.left / innerWidth, r.top / innerHeight, r.width / innerWidth, r.height / innerHeight];`);
    if (!r) console.warn(`  ${nombre}: sin marca para ${k.s}`);
    m.push({ r, lado: k.lado || 'izq' });
  }
  const { data } = await C.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(path.join(OUT, nombre + '.png'), Buffer.from(data, 'base64'));
  marcas[nombre] = { vp: VP, marcas: m };
  console.log('  ✓', nombre);
  if (o.alto) { await vista(VP); await espera(300); }
}

// ================================================================== recorrido
try {
  C = await conectar();
  await C.send('Page.enable'); await C.send('Runtime.enable');
  await C.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Madrid' });
  await C.send('Emulation.setLocaleOverride', { locale: 'es-ES' }).catch(() => {});
  const BASE = `http://127.0.0.1:${PORT}`;

  // ---------- 1. Entrar (la pantalla de verdad, sin servidor)
  console.log('Entrar');
  await vista('movil');
  await abrir(`${BASE}/app-login/index.html`);
  await ev(`localStorage.clear(); return 1`); await tema('light'); await recargar();
  await valor('#correo', 'tucorreo@ejemplo.com');
  await foto('01-entrar-correo', { marcas: [{ s: '#correo' }, { s: '[data-act=enviar-enlace]' }] });
  await ev(`localStorage.setItem('estudio-codigo-pedido', 'true'); localStorage.setItem('estudio-correo-entrar', JSON.stringify('tucorreo@ejemplo.com')); return 1`);
  await recargar();
  await foto('02-entrar-codigo', { marcas: [{ s: '#codigo' }, { s: '[data-act=entrar-codigo]' }] });
  await ev(`localStorage.clear(); return 1`);

  // ---------- 2. Modo de prueba, desde cero
  await vista('pc');
  await abrir(`${BASE}/app-demo/index.html`);
  await ev(`localStorage.clear(); return 1`); await tema('light');
  await como('u-sara');

  // Invitación pendiente (Sara todavía sin espacio): se pinta con la invitación de ejemplo
  console.log('Invitación');
  await vista('movil');
  await D(`datos.invitacionesPendientes = async () => [{ miembro_id: 'inv-1', espacio_id: 'esp-moha', espacio: '@mohadietista', rol: 'colaborador', invita: 'Moha' }]; S.esp = null; await window.__estudio.pintar(); return 1`);
  await espera(300);
  await foto('03-invitacion', { marcas: [{ s: '[data-act=aceptar-inv]', lado: 'abajo' }] });
  await recargar();

  // Sara (colaboradora): inicio y «Nueva idea»
  console.log('Sara');
  await vista('pc'); await pintar();
  await foto('40-colaborador-inicio', { marcas: [{ s: '[data-act=nueva]' }, { s: '.sec h2', n: 1 }, { s: '.sec h2', n: 2 }] });
  await clic('[data-act=nueva]');
  await valor('#n-titulo', 'Errores con la proteína en vegetarianos');
  await valor('#n-idea', 'Me lo preguntan mucho en el gimnasio: ¿llegan a la proteína sin carne?');
  await foto('41-colaborador-nueva-idea', { foco: true });
  await clic('#n-cancelar', 200);

  // ---------- 3. Ayman (editor): sus piezas y subir el editado
  console.log('Ayman');
  await como('u-ayman');
  await foto('23-editor-mis-piezas', { marcas: [{ s: '.sec h2', n: 0 }, { s: '.sec h2', n: 1 }, { s: '.tabbar', lado: 'dentro' }] });
  const TIER = await idDe('Tier list');
  await pestanaFicha(TIER, 'edicion'); await ir('#/pieza/' + TIER, 900);
  await valor('#editado', 'https://drive.google.com/file/d/ejemplo/view');
  await valor('#nota-ed', 'Primera versión');
  await foto('24-editor-subir', { scroll: 'details.plegable[open]', margen: 260, marcas: [{ s: '.toca' }, { s: '#editado' }, { s: '[data-act=subir-y-mandar]' }, { s: '[data-act=subir-editado]', lado: 'der' }] });
  await vista('movil'); await pintar();
  await ir('#/', 600);
  await foto('23b-editor-mis-piezas-movil', { marcas: [{ s: '.tabbar' , lado: 'arriba'}] });
  await vista('pc'); await pintar();
  // Sube la v1 (el vídeo de muestra, para poder verlo en la revisión) y la manda a revisar
  await D(`await datos.subirEditado('${TIER}', 'demo/muestra.mp4', 'Primera versión'); await datos.listoParaRevisar('${TIER}'); return 1`);
  // Ayman contesta en el chat de la pieza
  await D(`await datos.enviarMensaje('${TIER}', 'Hecho. Te he dejado la música más baja que en el último reel; si la quieres más alta, dímelo.'); return 1`);

  // ---------- 4. Moha (dueño)
  console.log('Moha');
  await como('u-moha');
  await foto('10-te-toca', { marcas: [{ s: '.tabbar', lado: 'dentro' }, { s: '.canales' }, { s: '.resumen' }, { s: '.sec h2', n: 0 }, { s: '[data-act=nueva]' , lado: 'der'}] });
  await ev(`localStorage.setItem('estudio-menu', JSON.stringify('iconos')); return 1`); await pintar();
  await foto('11-menu-iconos', { marcas: [{ s: '.tb-menu .iconbtn' }] });
  await ev(`localStorage.setItem('estudio-menu', JSON.stringify('oculta')); return 1`); await pintar();
  await foto('11b-menu-oculto', { marcas: [{ s: '.menu-mostrar' }] });
  await ev(`localStorage.setItem('estudio-menu', JSON.stringify('abierta')); return 1`); await pintar();

  await ir('#/tablero');
  await foto('12-tablero', { marcas: [{ s: '.board details.col', n: 0 }, { s: '.nc' }, { s: '.board details.col', n: 6 }] });
  await ir('#/calendario');
  await foto('13-calendario-semana', { marcas: [{ s: '.calnav' }, { s: '.vsw' }, { s: '[data-act=rellenar]' }, { s: '.evs' }, { s: '.dia h3 .rep' , lado: 'der'}, { s: 'details.leyenda' }] });
  await clic('[data-act=cal-modo][data-m=mes]', 500);
  await foto('14-calendario-mes');
  await clic('[data-act=cal-modo][data-m=semana]', 400);
  await clic('[data-act=cal-mover][data-n="1"]', 500);
  await clic('[data-act=rellenar]', 900);
  await foto('15-rellenar-deshacer', { toast: true, marcas: [{ s: '.toast-bt' }] });
  await clic('.toast-bt', 900);
  await tocarDb(`db.piezas = db.piezas.filter(p => !(p.borrado && p.titulo.startsWith('Pieza principal del')))`);

  // Nueva pieza
  console.log('Nueva pieza');
  await ir('#/');
  await clic('[data-act=nueva]', 400);
  const IG = 'can-ig-mohadietista';
  await valor('#n-canal', IG);
  await valor('#n-titulo', 'Hidratos la noche antes del pesaje');
  await valor('#n-formato', 'reel');
  const JUEVES = await ev(`const d = new Date(); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w + 3); return d.toISOString().slice(0, 10)`);
  await valor('#n-fecha', JUEVES);
  await ev(`document.querySelector('details.mas').open = true; return 1`);
  await valor('#n-idea', 'Qué cenar la noche del pesaje para recargar sin hincharse.');
  await foto('16-nueva-pieza', { marcas: [{ s: '#n-canal' }, { s: '#n-titulo' }, { s: '#n-fecha' }, { s: 'details.mas summary' }, { s: '#n-asig' }, { s: '#n-crear', lado: 'der' }] });
  await clic('#n-crear', 1000);
  const HID = await idDe('Hidratos la noche');
  await D(`await datos.actualizarPieza('${HID}', { guion_gancho: 'Si cenas esto la noche del pesaje, mañana rindes el doble.', guion_desarrollo: '1. Por qué importan los hidratos tras pesarte.\\n2. Qué cenar: arroz, pasta, pan blanco.\\n3. Qué evitar: mucha fibra y grasa.', guion_cta: 'Guárdalo para tu próxima competición.' }); return 1`);
  await pestanaFicha(HID, 'guion'); await ir('#/pieza/' + HID, 900);
  await foto('17-ficha-guion', { marcas: [{ s: '.ptitle' }, { s: '.pmeta > :last-child', lado: 'der' }, { s: '.toca' }, { s: '.ftabs' }, { s: '[data-panel=guion] textarea', n: 1 }] });
  await ev(`localStorage.setItem('estudio-datos:${HID}', 'true'); return 1`);
  await pestanaFicha(HID, 'resumen'); await pintar();
  await foto('18-ficha-resumen', { alto: 1150, marcas: [{ s: '.rmedia' }, { s: '.blk.resumen' }, { s: 'details.datos summary' }, { s: '[data-act-change=asignar]' }] });
  await ev(`localStorage.setItem('estudio-datos:${HID}', 'false'); return 1`);
  // Grabado: lista para el editor automático
  await D(`await datos.actualizarPieza('${HID}', { fase: 'grabado', indicaciones: 'Natural, subtítulos grandes. Al final, en pantalla: «Comenta HIDRATOS».' }); return 1`);
  await pestanaFicha(HID, 'edicion'); await pintar();
  // desde la 0.11.0 el estilo es de la pieza (su bloque «Estilo de edición»), ya no del botón de mandar a editar
  await foto('19-mandar-a-editar', { marcas: [{ s: '.toca' }, { s: '#ind-ed' }, { s: '.est-pieza select' }, { s: '[data-act=mandar-editar]' }] });
  await clic('[data-act=mandar-editar]', 800);
  await foto('20-en-cola-falta-bruto', { marcas: [{ s: '.toca' }, { s: '.blk.auto .help' }, { s: '[data-act=cancelar-edicion]', lado: 'der' }] });

  // Editándose (el editor automático)
  const CRE = await idDe('Creatina');
  await pestanaFicha(CRE, 'edicion'); await ir('#/pieza/' + CRE, 900);
  await foto('21-editandose', { alto: 1000, marcas: [{ s: '.toca' }, { s: '.stp' }, { s: '.pasos' }, { s: '#vp' }] });
  await ir('#/editor', 800);
  await foto('22-editor', { alto: 1000, marcas: [{ s: '.estrip' }, { s: '.ahora' }, { s: '.ecard' }, { s: 'details.eact summary' }] });
  await vista('movil'); await pintar();
  await foto('22b-editor-movil');
  await vista('pc'); await pintar();

  // Revisión: «Corregir aquí»
  console.log('Revisión');
  await ev(`localStorage.setItem('estudio-corr:${TIER}', JSON.stringify([{ minuto: 4, texto: 'Sube un poco la música aquí: casi no se oye.' }, { minuto: 12, texto: 'Quita la foto del cruasán y pon la de la avena.' }])); return 1`);
  await pestanaFicha(TIER, 'edicion'); await ir('#/pieza/' + TIER, 1200);
  await ev(`const v = document.querySelector('#vv'); if (v) { v.currentTime = 12; await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); }); } document.querySelector('#minuto').value = '0:12'; return 1`);
  await foto('25-revisar', { alto: 1180, marcas: [{ s: '.toca' }, { s: '#vv' }, { s: '#minuto' }, { s: '[data-act=corregir-aqui]' }, { s: '#borrador .corr' }, { s: '[data-act=mandar-corr]' }, { s: '[data-act=aprobar]' }] });
  await vista('movil'); await pintar();
  await ev(`const v = document.querySelector('#vv'); if (v) { v.currentTime = 12; await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); }); } const m = document.querySelector('#minuto'); if (m) m.value = '0:12'; return 1`);
  await foto('26-revisar-movil', { scroll: '#minuto', margen: 330, marcas: [{ s: '[data-act=corregir-aqui]', lado: 'der' }, { s: '[data-act=mandar-corr]', lado: 'der' }, { s: '[data-act=aprobar]', lado: 'der' }] });
  await vista('pc'); await pintar();
  await clic('[data-act=mandar-corr]', 900);

  // Ayman corrige
  await como('u-ayman');
  await pestanaFicha(TIER, 'edicion'); await ir('#/pieza/' + TIER, 900);
  await D(`const p = await datos.pieza('${TIER}'); await datos.marcarCorreccion(p.correcciones[0].id, true); return 1`); await pintar();
  await foto('27-editor-corrige', { scroll: '#corrs', margen: 260, marcas: [{ s: '.toca' }, { s: '#corrs .clist input', n: 1 }, { s: '[data-act=subir-y-mandar]' }] });
  await D(`const p = await datos.pieza('${TIER}'); await datos.marcarCorreccion(p.correcciones[1].id, true); await datos.subirEditado('${TIER}', 'demo/muestra.mp4', 'Música más alta y foto de la avena'); await datos.listoParaRevisar('${TIER}'); return 1`);

  // Moha aprueba la versión 2
  await como('u-moha');
  await pestanaFicha(TIER, 'edicion'); await ir('#/pieza/' + TIER, 900);
  await ev(`localStorage.removeItem('estudio-corr:${TIER}'); return 1`); await pintar();
  await foto('28-revisar-v2', { marcas: [{ s: '.toca' }, { s: '.vtag' }, { s: '[data-act=aprobar]' }] });
  await D(`await datos.aprobar('${TIER}'); return 1`);
  await pestanaFicha(TIER, 'resumen'); await pintar();
  await foto('29-listo', { marcas: [{ s: '.toca' }, { s: '[data-act=publicada]' }] });
  await pestanaFicha(TIER, 'edicion'); await pintar();
  await foto('29b-versiones', { scroll: '#corrs', margen: 120, marcas: [{ s: '#corrs' }, { s: '.versiones' }] });
  await pestanaFicha(TIER, 'chat'); await pintar();
  await vista('movil'); await pintar();
  await foto('33-chat-pieza-movil', { marcas: [{ s: '[data-act=enviar][data-claude]', lado: 'arriba' }, { s: '[data-act=enviar]:not([data-claude])', lado: 'arriba' }] });
  await vista('pc'); await pintar();

  // Publicada: resultados
  const PUB = await idDe('Qué como el día antes');
  await pestanaFicha(PUB, 'resumen'); await ir('#/pieza/' + PUB, 900);
  await foto('30-publicado-resultados', { alto: 1000, marcas: [{ s: '.toca' }, { s: '.blk.resultados' }] });

  // Claude: chat general (una respuesta de ejemplo, una nota, una pregunta en curso y otra con error)
  console.log('Claude');
  const hora = m => `new Date(Date.now() - ${m} * 60000).toISOString()`;
  await D(`await datos.moverPieza('${CRE}', '${JUEVES}', '20:00'); return 1`);
  await tocarDb(`const E = 'esp-moha', id = () => Math.random().toString(36).slice(2);
    const cre = db.piezas.find(p => p.titulo.startsWith('Creatina'));
    db.mensajes.push(
      { id: id(), espacio_id: E, pieza_id: null, autor_id: 'u-moha', texto: '¿Qué tengo esta semana?', de_claude: false, a_claude: true, claude_estado: 'hecho', creado: ${hora(40)} },
      { id: id(), espacio_id: E, pieza_id: null, autor_id: null, texto: 'Esta semana salen 4 piezas. El martes, el reel de la creatina (lo está editando el editor automático). El jueves, el vídeo largo del corte de peso (sigue en guion) y el reel de los hidratos (en cola, falta el bruto). El viernes, la tier list de desayunos, ya aprobada.', de_claude: true, a_claude: false, claude_estado: null, creado: ${hora(39)} },
      { id: id(), espacio_id: E, pieza_id: null, autor_id: 'u-moha', texto: 'Pasa el reel de la creatina al jueves a las 20:00.', de_claude: false, a_claude: true, claude_estado: 'hecho', creado: ${hora(30)} },
      { id: id(), espacio_id: E, pieza_id: null, autor_id: null, texto: 'Hecho: el martes queda libre.\\n\\n✓ «' + cre.titulo + '» al jueves ${JUEVES.slice(8, 10)}-${JUEVES.slice(5, 7)} a las 20:00', de_claude: true, a_claude: false, claude_estado: null, creado: ${hora(29)} },
      { id: id(), espacio_id: E, pieza_id: null, autor_id: 'u-moha', texto: 'Idea para enero: la vuelta al gimnasio después de las fiestas.', de_claude: false, a_claude: false, claude_estado: null, creado: ${hora(10)} },
      { id: id(), espacio_id: E, pieza_id: null, autor_id: 'u-moha', texto: 'Dame 3 ideas de reel para la semana que viene y créalas como ideas.', de_claude: false, a_claude: true, claude_estado: 'pensando', creado: ${hora(1)} });
    const tier = db.piezas.find(p => p.titulo.startsWith('Tier list'));
    db.mensajes.push(
      { id: id(), espacio_id: E, pieza_id: cre.id, autor_id: 'u-moha', texto: 'Claude, dile al editor que los subtítulos vayan en amarillo.', de_claude: false, a_claude: true, claude_estado: 'hecho', creado: ${hora(20)} },
      { id: id(), espacio_id: E, pieza_id: cre.id, autor_id: null, texto: 'Apuntado en las indicaciones.\\n\\n✓ Indicaciones añadidas («' + cre.titulo + '»)', de_claude: true, a_claude: false, claude_estado: null, creado: ${hora(19)} },
      { id: id(), espacio_id: E, pieza_id: cre.id, autor_id: 'u-moha', texto: 'Claude, ¿cuánto le queda a esta edición?', de_claude: false, a_claude: true, claude_estado: 'error', creado: ${hora(5)} })`);
  await ir('#/claude', 900);
  await foto('31-claude', { marcas: [{ s: '.msg.cl', n: 1 }, { s: '.pill.nota' }, { s: '.msg.esc' }, { s: '#chtx' }, { s: '[data-act=enviar-general][data-claude]' }, { s: '[data-act=enviar-general]:not([data-claude])', lado: 'der' }] });
  await pestanaFicha(CRE, 'chat'); await ir('#/pieza/' + CRE, 900);
  await foto('32-claude-en-pieza', { marcas: [{ s: '.msg.cl .bur' }, { s: '[data-act=reintentar-claude]' }, { s: '[data-act=enviar][data-claude]' }] });

  // Métricas
  console.log('Métricas');
  await ir('#/metricas', 900);
  await foto('34-metricas', { alto: 1370, marcas: [{ s: '.mfil .vsw' }, { s: '.mcta' }, { s: '.mleyenda' }, { s: '.kpis' }, { s: '.mps .mp' }] });
  await vista('movil'); await pintar();
  await foto('35-metricas-movil', { scroll: '.mps', margen: 120 });
  await vista('pc'); await pintar();

  // Ajustes, equipo, canal
  console.log('Ajustes y equipo');
  await D(`await datos.invitar(S.esp.id, 'lucia@ejemplo.com', 'colaborador', 'Lucía'); return 1`);
  await ir('#/ajustes', 800);
  await foto('36-ajustes', { alto: 1000, marcas: [{ s: 'a.fila[href="#/equipo"]' }, { s: '[data-act=tema]' }] });
  await ir('#/equipo', 800);
  await foto('37-equipo', { alto: 1100, marcas: [{ s: 'select[data-act-change=rol]' }, { s: '.permisos', n: 0 }, { s: '.inv-pend' }, { s: '[data-act=quitar]', lado: 'der' }] });
  await foto('37b-equipo-invitar', { alto: 1100, scroll: '#inv-correo', margen: 140, marcas: [{ s: '#inv-correo' }, { s: '#inv-rol' }, { s: '[data-act=invitar]' }, { s: '[data-act=canal-editar]' }, { s: '[data-act=canal-nuevo]' }] });
  await clic(`[data-act=canal-editar][data-id="${IG}"]`, 500);
  await foto('38-canal', { alto: 1000, marcas: [{ s: '#c-plat' }, { s: '#c-estilo' }, { s: '.sheet .reparto' }] });
  await ev(`document.querySelector('#c-no').click(); return 1`);

  // Papelera
  console.log('Papelera');
  await D(`await datos.crearPieza(S.esp.id, { titulo: 'Reel repetido de la creatina', formato: 'reel', canal_id: '${IG}', redes: ['instagram'] }); return 1`);
  await recargar();
  const REP = await idDe('Reel repetido');
  await ir('#/pieza/' + REP, 800);
  await clic('[data-act=borrar]', 400);
  await foto('39-borrar', { marcas: [{ s: '.sheet [data-r="1"]' }] });
  await clic('.sheet [data-r="1"]', 900);
  await ir('#/ajustes', 800);
  await foto('39b-papelera', { scroll: '[data-act=sacar-papelera]', margen: 160, marcas: [{ s: '[data-act=sacar-papelera]', lado: 'der' }] });

  // Móvil: Te toca, calendario y ficha
  console.log('Móvil');
  await vista('movil');
  await ir('#/', 700);
  await foto('42-te-toca-movil', { marcas: [{ s: '.tabbar', lado: 'arriba' }] });
  await ir('#/calendario', 800);
  await foto('43-calendario-movil');
  await pestanaFicha(TIER, 'resumen'); await ir('#/pieza/' + TIER, 900);
  await foto('44-ficha-movil', { marcas: [{ s: '.pmeta' }, { s: '.toca' }, { s: '.ftabs' }] });

  // Oscuro
  console.log('Oscuro');
  await tema('dark'); await pintar();
  await ir('#/', 700);
  await foto('45-oscuro-movil');
  await vista('pc'); await pintar();
  await ir('#/calendario', 800);
  await foto('46-oscuro-calendario');
  await tema('light');

  writeFileSync(path.join(OUT, 'marcas.json'), JSON.stringify(marcas, null, 1));
  writeFileSync(path.join(OUT, 'marcas.js'), 'window.MARCAS = ' + JSON.stringify(marcas) + ';\n');
  console.log('Listo:', Object.keys(marcas).length, 'capturas');
} catch (e) {
  console.error(e); writeFileSync(path.join(OUT, 'marcas.json'), JSON.stringify(marcas, null, 1)); process.exitCode = 1;
} finally { cerrar(); setTimeout(() => process.exit(), 800); }

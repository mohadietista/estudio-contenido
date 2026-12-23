// Prueba de que el CSS de los estilos de edición no se sale de su sitio (revisión de la 0.12.0: `.canales`, `.tl` y `.rt`
// rompían Calendario, Tablero, Inicio y la Actividad del Editor, y ninguna prueba lo veía).
// Pinta las pantallas de siempre con el modo de prueba (como vistas-humo), las abre en Chrome sin ventana dos veces, con el
// CSS de `main` y con el de esta rama, y compara los estilos calculados (getComputedStyle, también ::before y ::after) de
// cada elemento, a 1440 y a 390 px. Lo de los estilos (su pestaña y su bloque en la ficha) no se compara: ahí sí cambia.
// Desde la 0.13.0 (ConteniOS, paleta nueva) no compara colores: cambian a propósito y los mide marca_contraste_prueba.mjs
// (contraste AA de todo el texto). Aquí queda lo que es sitio y tamaño. Sin Chrome, se salta (y lo dice). Uso: node pruebas/estilos_css_prueba.mjs [rama-base, por defecto main]
import { execFileSync, execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, symlinkSync, existsSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.ESTUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv[2] || 'main';
let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (!c) { fallos++; console.log('  FALLA', m); } else console.log('  ok  ', m); };
if (!existsSync(CHROME)) { console.log(`Sin Chrome en ${CHROME}: esta prueba se salta (ESTUDIO_CHROME=<ruta> para darle otra).`); process.exit(0); }

// 1. Pintar las pantallas de siempre (mismo DOM de mentira que vistas-humo)
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const app = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [], set onclick(f) {} };
globalThis.location = { hash: '#/', origin: 'http://x', pathname: '/' };
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
globalThis.document = { addEventListener() {}, querySelector: s => (s === '#app' ? app : null), querySelectorAll: () => [], body: { classList: { toggle() {} }, appendChild() {} },
  documentElement: { dataset: {} }, activeElement: null, visibilityState: 'visible', createElement: () => ({ setAttribute() {}, remove() {} }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.scrollTo = () => {}; globalThis.scrollY = 0; globalThis.history = { length: 1 };
console.warn = () => {}; console.error = () => {};
await import('../app/app.js');
const { datos, S, pintar } = window.__estudio;
const espera = () => new Promise(r => setTimeout(r, 30));
await datos.entrarComo('u-moha');
S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '', estilos: await datos.estilos(S.esp.id) });
const enEd = (await datos.editorEstado(S.esp.id)).estado;
const VISTAS = { inicio: '#/', tablero: '#/tablero', calendario: '#/calendario', editor: '#/editor', ajustes: '#/ajustes', equipo: '#/equipo', metricas: '#/metricas',
  pieza: '#/pieza/' + enEd.pieza_id, pieza2: '#/pieza/' + p[0].id };
const html = {};
for (const [k, h] of Object.entries(VISTAS)) { location.hash = h; await pintar(); await espera(); html[k] = app.innerHTML; }
// 0.16.0 (revisión): las pantallas de los estilos, también con una propuesta de mejora abierta, para mirar a 375 que nada se sale
await datos.pedirEstilo(S.esp.id, 'mejorar', 'natural', { videos: ['https://youtu.be/abc'] }); datos.hacerPeticionesDemo();
S.estilos = await datos.estilos(S.esp.id); S.peticiones = await datos.peticionesEstilos(S.esp.id);
const largo = (S.estilos.find(e => e.formato === 'largo' && e.estado === 'activo') || {}).clave;
const ESTILOS_375 = { galeria: '#/estilos', 'estilo con propuesta': '#/estilos/natural', ...(largo ? { 'estilo largo': '#/estilos/' + largo } : {}), equipo: '#/equipo', ajustes: '#/ajustes' };
const html375 = {};
for (const [k, h] of Object.entries(ESTILOS_375)) { location.hash = h; await pintar(); await espera(); html375[k] = app.innerHTML; }
// 0.17.0 · la ficha en Edición con 10 correcciones (Moha: en el ordenador no se podía bajar por la columna del vídeo)
const tier = (await datos.piezas(S.esp.id)).find(x => /Tier list/.test(x.titulo));
await datos.subirEditado(tier.id, 'https://drive.google.com/file/d/abc123/view', 'v1'); await datos.listoParaRevisar(tier.id);
await datos.corregir(tier.id, Array.from({ length: 10 }, (_, i) => ({ minuto: 5 + i * 7, texto: `Corrección ${i + 1}: quita el silencio y sube un poco la música en esta parte, que se oye bajita` })));
await datos.subirEditado(tier.id, 'https://drive.google.com/file/d/abc124/view', 'v2'); await datos.listoParaRevisar(tier.id);
S.piezas = await datos.piezas(S.esp.id);
// … y 10 más escribiéndose con «Corregir aquí» (el borrador, debajo del vídeo: es lo que hacía crecer la columna fija)
localStorage.setItem('estudio-corr:' + tier.id, JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ minuto: 3 + i * 5, texto: `Nueva corrección ${i + 1}, todavía sin mandar` }))));
const PANTALLAS = [];   // [nombre, html, ancho]
for (const ancho of [375, 1440]) {
  globalThis.matchMedia = q => ({ matches: /min-width:\s*1000px/.test(q) ? ancho >= 1000 : false, addEventListener() {} });
  for (const t of ['edicion', 'resumen']) {
    localStorage.setItem('estudio-tab:' + tier.id, JSON.stringify(t));
    location.hash = '#/pieza/' + tier.id; await pintar(); await espera();
    PANTALLAS.push([`ficha (${t}, 10 correcciones)`, app.innerHTML, ancho]);
  }
}
// 0.19.0 · «Sacar carruseles»: las propuestas (con el texto para corregir) y la pieza carrusel con sus diapositivas
{
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo para carruseles', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://drive.google.com/file/d/largo-carr/view', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  const pet = await datos.pedirCarruseles(L.id);
  S.piezas = await datos.piezas(S.esp.id);
  const vistas = [['vídeo con propuestas de carruseles', L.id, 'edicion']];
  for (const ancho of [375, 1440]) {
    globalThis.matchMedia = q => ({ matches: /min-width:\s*1000px/.test(q) ? ancho >= 1000 : false, addEventListener() {} });
    for (const [nom, id, t] of vistas) { localStorage.setItem('estudio-tab:' + id, JSON.stringify(t)); location.hash = '#/pieza/' + id; await pintar(); await espera(); PANTALLAS.push([nom, app.innerHTML, ancho]); }
  }
  await datos.elegirCarruseles(pet.id, [{ i: 0 }, { i: 1 }]);
  S.piezas = await datos.piezas(S.esp.id);
  const K = S.piezas.filter(x => x.pieza_madre === L.id && x.formato === 'carrusel');
  for (const ancho of [375, 1440]) {
    globalThis.matchMedia = q => ({ matches: /min-width:\s*1000px/.test(q) ? ancho >= 1000 : false, addEventListener() {} });
    for (const k of K) for (const t of ['edicion', 'resumen']) { localStorage.setItem('estudio-tab:' + k.id, JSON.stringify(t)); location.hash = '#/pieza/' + k.id; await pintar(); await espera(); PANTALLAS.push([`carrusel ${k.carrusel.tipo} (${t})`, app.innerHTML, ancho]); }
  }
}
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });

// 2. El CSS de `main` y el de esta rama, en la misma carpeta (con las fuentes de la app), y una página por pantalla
const dir = mkdtempSync(join(tmpdir(), 'estudio-css-'));
symlinkSync(join(RAIZ, 'app', 'vendor'), join(dir, 'vendor'));
let base = '';
try { base = execFileSync('git', ['-C', RAIZ, 'show', `${BASE}:app/estilos.css`], { encoding: 'utf8', maxBuffer: 1e8 }); }
catch (e) { console.log(`No encuentro app/estilos.css en «${BASE}»: esta prueba se salta.`); process.exit(0); }
writeFileSync(join(dir, 'base.css'), base);
writeFileSync(join(dir, 'rama.css'), readFileSync(join(RAIZ, 'app', 'estilos.css'), 'utf8'));
const NO_COMPARAR = '.estilos, .est-pieza, .sel-estilo, .ajustes-estilos, .crear-estilo, .ia-instr, .ia-yo, .tb-brand, .tb-pie, .av.sin, .corr-aqui, .vlinks, .revctl, .blk.auto, .mi-editor, main.ajustes, .paquete, .nc-mini, .sacar, .sale-de, main.equipo, .rev-zona, .versiones-blk';   // 0.17.0: Edición, el vídeo arriba y lo demás debajo (a propósito)   // 0.16.0: Equipo, cada interruptor con su explicación, a propósito   // 0.14.0: Ajustes, reordenado a propósito   // 0.13.4: «Corregir aquí» debajo del vídeo (y el bloque de edición sin «Indicar aquí»)   // 0.13.0: el logotipo de ConteniOS (y el pie, que baja con él) y el avatar de «Sin asignar» cambian a propósito   // lo nuevo (estilos e instrucciones para la IA) sí cambia
const PROPS = ['display', 'position', 'flex-direction', 'flex-wrap', 'grid-template-columns', 'text-transform', 'list-style-type',
  'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'margin-top', 'margin-left', 'padding-top', 'padding-left', 'border-top-width', 'border-left-width',
  'border-radius', 'width', 'height', 'gap', 'align-items', 'justify-content', 'overflow', 'white-space', 'opacity', 'transform', 'aspect-ratio', 'visibility'];
const medir = `<script>
Promise.all([...document.fonts].map(f => f.load().catch(() => {}))).then(() => document.fonts.ready).then(() => setTimeout(() => {
const fuera = new Set(document.querySelectorAll(${JSON.stringify(NO_COMPARAR)}));
const r = [];
for (const el of document.querySelectorAll('#app *')) {
  let x = el, salta = false; while (x) { if (fuera.has(x)) { salta = true; break; } x = x.parentElement; }
  if (salta) continue;
  const cs = getComputedStyle(el), b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after');
  const contiene = !!el.querySelector(${JSON.stringify(NO_COMPARAR)});   // lo que lleva dentro algo nuevo puede crecer: su alto no cuenta
  r.push([el.tagName.toLowerCase() + (el.className && el.className.baseVal === undefined ? '.' + String(el.className).trim().split(/\\s+/).join('.') : ''),
    ${JSON.stringify(PROPS)}.map(k => contiene && k === 'height' ? '-' : cs.getPropertyValue(k)).join('|'), b.content + '|' + b.display + '|' + b.position + '|' + b.width, a.content + '|' + a.display + '|' + a.position + '|' + a.width]);
}
document.getElementById('r').textContent = JSON.stringify(r);
}, 50));
<\/script>`;
const pagina = (css, cuerpo) => `<!doctype html><html lang="es" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="${css}"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style></head>
<body class="listo"><div id="app">${cuerpo}</div><pre id="r"></pre>${medir}</body></html>`;
const chrome = (archivo, ancho) => new Promise(res => execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--window-size=${ancho},900`, '--virtual-time-budget=8000',
  '--dump-dom', 'file://' + archivo], { maxBuffer: 2e8, timeout: 60000 }, (e, out) => { const m = String(out || '').match(/<pre id="r">([\s\S]*?)<\/pre>/); res(m && m[1].trim() ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')) : null); }));

// 3. Comparar, pantalla por pantalla y a los dos anchos. Solo dentro de la misma versión menor: si cambia (0.19 → 0.20), el diseño
// cambia a propósito y comparar no dice nada; entonces se mira en el propio CSS que lo de los estilos no salga de su sitio.
const menor = t => (String(t).match(/^\s*(\d+\.\d+)/) || [])[1];
const vBase = menor(execFileSync('git', ['-C', RAIZ, 'show', `${BASE}:VERSION`], { encoding: 'utf8' })), vRama = menor(readFileSync(join(RAIZ, 'VERSION'), 'utf8')), comparar = vBase === vRama;
if (!comparar) console.log(`  --    ${BASE} es ${vBase} y esta rama ${vRama}: el diseño cambia a propósito, no se compara pantalla por pantalla`);
for (const ancho of comparar ? [1440, 390] : []) {
  const trabajos = Object.entries(html).map(async ([k, cuerpo]) => {
    const fb = join(dir, `${k}-${ancho}-base.html`), fr = join(dir, `${k}-${ancho}-rama.html`);
    writeFileSync(fb, pagina('base.css', cuerpo)); writeFileSync(fr, pagina('rama.css', cuerpo));
    let [a, b] = await Promise.all([chrome(fb, ancho), chrome(fr, ancho)]);
    if (!a) a = await chrome(fb, ancho);   // Chrome a veces no contesta a la primera con muchas a la vez
    if (!b) b = await chrome(fr, ancho);
    return [k, a, b];
  });
  for (const [k, a, b] of await Promise.all(trabajos)) {
    if (!a || !b) { ok(false, `${k} a ${ancho} px: Chrome no ha devuelto la medida`); continue; }
    const dif = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (!a[i] || !b[i]) { dif.push(`elemento ${i} falta`); continue; }
      for (const j of [1, 2, 3]) if (a[i][j] !== b[i][j]) {
        const va = a[i][j].split('|'), vb = b[i][j].split('|');
        const props = j === 1 ? PROPS : ['content', 'display', 'position', 'width'];
        const cual = props.map((p_, x) => va[x] !== vb[x] ? `${j === 2 ? '::before ' : j === 3 ? '::after ' : ''}${p_}: ${va[x]} → ${vb[x]}` : '').filter(Boolean).join('; ');
        dif.push(`${a[i][0]} (${cual})`);
      }
    }
    ok(!dif.length, `${k} a ${ancho} px: igual que en ${BASE} (${a.length} elementos)${dif.length ? ' · ' + dif.length + ' cambios: ' + dif.slice(0, 4).join(' | ') : ''}`);
  }
}
// 3b. En el CSS: lo que se añadió con los estilos no redefine a secas una clase que ya usaban las pantallas de siempre (era el fallo
// de la 0.12.0). Las que sí tocan a propósito una pantalla de siempre están en la lista; una nueva hace fallar la prueba.
{
  const css = readFileSync(join(RAIZ, 'app', 'estilos.css'), 'utf8'), i = css.indexOf('0.11.0 · estilos de edición'), j = css.indexOf('0.20.0 · fluidez');
  const primeras = t => new Set([...t.replace(/^[^/]*\*\//, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].trim().startsWith('@') ? [] : m[1].replace(/\([^)]*\)/g, '').split(',')).map(x => (x.trim().match(/^\.[\w-]+(?=$|[:\s>+~])/) || [])[0]).filter(Boolean));
  const A_PROPOSITO = new Set(['.tabbar', '.sh-pie', '.nc', '.pmeta', '.permisos', '.borrador', '.corr', '.clist']);
  const antes = primeras(css.slice(0, i)), choca = [...primeras(css.slice(i, j))].filter(c => antes.has(c) && !A_PROPOSITO.has(c));
  ok(i > 0 && j > i && !choca.length, 'el CSS de los estilos no pisa a secas clases de las pantallas de siempre' + (choca.length ? ': ' + choca.join(' ') : ''));
}
// 4. A 375 px (el móvil más estrecho), nada más ancho que la pantalla: la página no se corta por la derecha. Chrome sin
// ventana no baja de 500 px de ancho, así que la pantalla va en un iframe de 375 (srcdoc: mismo origen, se puede medir dentro).
const conIframe = (cuerpo, ancho = 375) => {
  const dentro = `<!doctype html><html lang="es" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="rama.css"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style></head><body class="listo"><div id="app">${cuerpo}</div></body></html>`;
  const attr = dentro.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><iframe id="f" style="width:${ancho}px;height:900px;border:0" srcdoc="${attr}"></iframe><pre id="r"></pre>
<script>document.getElementById('f').addEventListener('load', () => { const d = document.getElementById('f').contentDocument, v = d.defaultView;
  Promise.all([...d.fonts].map(f => f.load().catch(() => {}))).then(() => d.fonts.ready).then(() => setTimeout(() => {
    const w = v.innerWidth, h = v.innerHeight, nom = e => e.tagName.toLowerCase() + '.' + String(e.className).trim().split(/\s+/).join('.');
    const vis = e => e.getClientRects().length > 0;
    const enTira = e => { for (let x = e.parentElement; x && x.id !== 'app'; x = x.parentElement) if (['auto', 'scroll'].includes(v.getComputedStyle(x).overflowX)) return true; return false; };   // lo que va en una tira que se desliza (0.19.0: las diapositivas)
    const anchos = [...d.querySelectorAll('#app *')].filter(e => vis(e) && e.getBoundingClientRect().right > w + 1 && v.getComputedStyle(e).position !== 'fixed' && !enTira(e));
    // lo que se queda fijo al bajar (sticky o fixed) y es más alto que la pantalla: lo de abajo nunca se vería (el fallo de la 0.16)
    const atascos = [...d.querySelectorAll('#app *')].filter(e => vis(e) && ['sticky', 'fixed'].includes(v.getComputedStyle(e).position) && !e.closest('.tabbar') && e.getBoundingClientRect().height > h - 40);   // el menú lateral es fijo a propósito (y baja por su cuenta)
    const izq = d.querySelector('.rev-video'), escr = d.querySelector('.rev-lista .escribiendo');
    document.getElementById('r').textContent = JSON.stringify([[d.documentElement.scrollWidth, w, anchos.slice(0, 4).map(nom), atascos.slice(0, 4).map(nom), izq ? Math.round(izq.getBoundingClientRect().height) : 0, h, !!escr]]);
  }, 80)); });<\/script></body></html>`;
};
for (const [k, cuerpo, ancho] of [...Object.entries(html375).map(([k, c]) => [k, c, 375]), ...PANTALLAS]) {
  const f = join(dir, `${k.replace(/[^a-z0-9]+/gi, '-')}-${ancho}.html`);
  writeFileSync(f, conIframe(cuerpo, ancho));
  let r = await chrome(f, ancho + 100); if (!r) r = await chrome(f, ancho + 100);
  if (!r) { ok(false, `${k} a ${ancho} px: Chrome no ha devuelto la medida`); continue; }
  const [[sw, w, anchos, atascos, izq, alto, escr]] = r;
  ok(w === ancho && sw <= w && !anchos.length, `${k} a ${ancho} px: nada se sale por la derecha (la página mide ${sw} de ${w})${anchos.length ? ' · más anchos: ' + anchos.join(', ') : ''}`);
  ok(!atascos.length, `${k} a ${ancho} px: nada fijo más alto que la pantalla (todo se ve bajando)${atascos.length ? ' · ' + atascos.join(', ') : ''}`);
  if (ancho >= 1000 && /edicion, 10 correcciones/.test(k)) {   // 0.17.0 (revisión): a la izquierda, el vídeo, «Corregir aquí», «Mandar» y «Aprobar», en una pantalla; lo que se escribe, a la derecha
    ok(izq > 0 && izq <= alto - 60, `${k} a ${ancho} px: la columna del vídeo cabe en una pantalla (${izq} de ${alto} px)`);
    ok(escr, `${k} a ${ancho} px: lo que se está escribiendo, en la columna de la derecha`);
  }
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

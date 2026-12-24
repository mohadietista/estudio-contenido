// Prueba de la marca de ConteniOS (0.13.0, paleta «Noche y lima»): contraste AA de TODO el texto que se ve, en claro y en oscuro.
// Pinta las pantallas de siempre en modo de prueba (como vistas-humo), con los tres roles, las abre en Chrome sin ventana y,
// para cada elemento con texto, calcula su color sobre el fondo de verdad (sumando los fondos semitransparentes de debajo):
// 4,5:1 para el texto normal y 3:1 para el grande (24 px, o 18,7 px en negrita). Los botones desactivados no cuentan (WCAG).
// También comprueba que la marca está (logotipo, título, icono) y que la lima no sale de fondo grande.
// Sin Chrome, se salta. Uso: node pruebas/marca_contraste_prueba.mjs
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, symlinkSync, existsSync, rmSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.ESTUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (!c) { fallos++; console.log('  FALLA', m); } else console.log('  ok  ', m); };

// 0. Sin Chrome: lo que no lo necesita
const css = readFileSync(join(RAIZ, 'app', 'estilos.css'), 'utf8');
const man = JSON.parse(readFileSync(join(RAIZ, 'app', 'manifest.webmanifest'), 'utf8'));
const index = readFileSync(join(RAIZ, 'app', 'index.html'), 'utf8');
ok(man.name === 'ConteniOS' && man.short_name === 'ConteniOS' && man.theme_color === '#111114', 'el manifiesto se llama ConteniOS, con el fondo oscuro grafito (0.13.1)');
ok(/<title>ConteniOS<\/title>/.test(index) && /apple-mobile-web-app-title" content="ConteniOS"/.test(index) && /favicon-32\.png/.test(index), 'título, nombre en la pantalla de inicio y favicon');
ok(/fill="#0A0A0A"/.test(readFileSync(join(RAIZ, 'app', 'icon.svg'), 'utf8')) && /#C8F031/.test(readFileSync(join(RAIZ, 'app', 'icon.svg'), 'utf8')), 'el icono es el de MZ1 (fondo negro, C lavanda y play lima)');
const lima = [...css.matchAll(/([^{}]+)\{[^}]*background(?:-color)?:\s*#C8F031/gi)].map(m => m[1].trim());
ok(!lima.length, 'la lima no se usa de fondo directo en ningún sitio (solo a través del botón principal en oscuro)' + (lima.length ? ': ' + lima.join(', ') : ''));
ok(!/#0077B6|#39C6FF|0,\s*119,\s*182|57,\s*198,\s*255/i.test(css), 'no queda el azul de antes en los estilos');
if (!existsSync(CHROME)) { console.log(`Sin Chrome en ${CHROME}: el resto se salta.`); console.log(`\n${n - fallos}/${n} comprobaciones bien`); process.exit(fallos ? 1 : 0); }

// 1. Pintar las pantallas (mismo DOM de mentira que vistas-humo), con cada rol
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; }, clear: () => { for (const k in mem) delete mem[k]; } };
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
const html = {};
location.hash = '#/'; S.yo = null; await pintar(); await espera(); html['entrar'] = app.innerHTML;
for (const quien of ['u-moha', 'u-ayman', 'u-sara']) {
  await datos.entrarComo(quien);
  S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
  const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
  Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '', estilos: await datos.estilos(S.esp.id).catch(() => []), editoresAuto: await datos.editoresAuto(S.esp.id).catch(() => []) });
  const enEd = (await datos.editorEstado(S.esp.id).catch(() => ({}))).estado;
  const fases = [...new Set(p.map(x => x.fase))].map(f => p.find(x => x.fase === f));   // una pieza de cada fase
  const VISTAS = { inicio: '#/', tablero: '#/tablero', calendario: '#/calendario', editor: '#/editor', ajustes: '#/ajustes', equipo: '#/equipo', metricas: '#/metricas', estilos: '#/estilos' };
  if (enEd && enEd.pieza_id) VISTAS.enEdicion = '#/pieza/' + enEd.pieza_id;
  fases.forEach(x => { VISTAS['pieza-' + x.fase] = '#/pieza/' + x.id; });
  for (const [k, h] of Object.entries(VISTAS)) { location.hash = h; try { await pintar(); await espera(); html[quien.slice(2) + '-' + k] = app.innerHTML; } catch (e) { } }
}

// 2. Medir en Chrome
const dir = mkdtempSync(join(tmpdir(), 'conteniOS-contraste-'));
symlinkSync(join(RAIZ, 'app', 'vendor'), join(dir, 'vendor'));
symlinkSync(join(RAIZ, 'app', 'marca'), join(dir, 'marca'));
writeFileSync(join(dir, 'app.css'), css);
const medir = `<script>
const rgba = s => {   // rgb()/rgba() y color(srgb …) (así devuelve Chrome los color-mix)
  let m = s.match(/color\\(srgb ([^)]+)\\)/); if (m) { const v = m[1].split(/[ \\/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] == null ? 1 : v[3]]; }
  m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const v = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] == null ? 1 : v[3]]; };
const nuevo = [];
const sobre = (a, b) => { const al = a[3] + b[3] * (1 - a[3]); if (!al) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / al).concat(al); };
const lum = c => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const fondo = el => { const capas = []; let x = el; while (x) { const cs = getComputedStyle(x); if (cs.backgroundImage !== 'none') { const g = cs.backgroundImage.match(/(?:rgba?|color)\\([^)]*\\)/g); if (!g || !/gradient/.test(cs.backgroundImage)) return null; capas.push(g.map(rgba).reduce((p, q) => lum(q) < lum(p) ? p : q)); break; } const k = rgba(cs.backgroundColor); if (!k) { nuevo.push(cs.backgroundColor); return null; } capas.push(k); x = x.parentElement; }
  let c = rgba(getComputedStyle(document.documentElement).backgroundColor); if (c[3] < 1) c = sobre(c, [255, 255, 255, 1]); for (const k of capas.reverse()) c = sobre(k, c); return c; };
Promise.all([...document.fonts].map(f => f.load().catch(() => {}))).then(() => document.fonts.ready).then(() => setTimeout(() => {
const r = [];
for (const el of document.querySelectorAll('#app *')) {
  const txt = [...el.childNodes].filter(t => t.nodeType === 3).map(t => t.textContent).join('').trim();
  if (!txt || el.closest('[disabled], option, .sr, svg, select, video')) continue;
  const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || !el.getClientRects().length) continue;
  let op = 1; for (let x = el; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
  const bg = fondo(el); if (!bg) continue;   // sobre una imagen o un vídeo: no se mide
  let fg = rgba(cs.color); if (!fg) { nuevo.push(cs.color); continue; } fg = sobre([fg[0], fg[1], fg[2], fg[3] * op], bg);
  const tam = parseFloat(cs.fontSize), negrita = Number(cs.fontWeight) >= 700, grande = tam >= 24 || (negrita && tam >= 18.66);
  const q = ratio(fg, bg), minimo = grande ? 3 : 4.5;
  if (q < minimo) r.push([el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : ''), txt.slice(0, 40), q.toFixed(2), minimo]);
}
const logo = [...document.querySelectorAll('img.logotipo')].filter(i => i.getClientRects().length && getComputedStyle(i).display !== 'none').map(i => i.getAttribute('src'));
document.getElementById('r').textContent = JSON.stringify({ r, logo, nuevo: [...new Set(nuevo)] });
}, 50));
<\/script>`;
const pagina = (tema, cuerpo) => `<!doctype html><html lang="es" data-theme="${tema}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style></head>
<body class="listo"><div id="app">${cuerpo}</div><pre id="r"></pre>${medir}</body></html>`;
const chrome = (archivo, ancho) => new Promise(res => execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', `--window-size=${ancho},900`, '--virtual-time-budget=8000',
  '--dump-dom', 'file://' + archivo], { maxBuffer: 2e8, timeout: 90000 }, (e, out) => { const m = String(out || '').match(/<pre id="r">([\s\S]*?)<\/pre>/); res(m && m[1].trim() ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')) : null); }));

const malos = {}, desconocidos = new Set();
for (const tema of ['light', 'dark']) for (const ancho of [1440, 390]) {
  const lista = Object.entries(html);
  for (let i = 0; i < lista.length; i += 6) {   // de 6 en 6, para que Chrome conteste
    const res = await Promise.all(lista.slice(i, i + 6).map(async ([k, cuerpo]) => {
      const f = join(dir, `${k}-${tema}-${ancho}.html`); writeFileSync(f, pagina(tema, cuerpo));
      let x = await chrome(f, ancho); if (!x) x = await chrome(f, ancho); return [k, x];
    }));
    for (const [k, x] of res) {
      const clave = `${tema === 'light' ? 'claro' : 'oscuro'} · ${ancho} px`;
      if (!x) { ok(false, `${k} (${clave}): Chrome no ha devuelto la medida`); continue; }
      for (const c of x.nuevo || []) desconocidos.add(c);
      for (const [sel, txt, q, min] of x.r) (malos[clave] = malos[clave] || new Map()).set(sel + ' «' + txt + '»', `${q} < ${min} (${k})`);
      if (ancho === 1440 && (k === 'entrar' || k.endsWith('-inicio'))) ok(x.logo.length === 1 && x.logo[0].includes(tema === 'light' ? 'claro' : 'oscuro'), `${k} (${clave}): el logotipo de su tema`);
    }
  }
}
for (const clave of ['claro · 1440 px', 'claro · 390 px', 'oscuro · 1440 px', 'oscuro · 390 px']) {
  const m = malos[clave] || new Map();
  ok(!m.size, `contraste AA en todas las pantallas (${clave}, ${Object.keys(html).length} pantallas)` + (m.size ? ` · ${m.size} textos bajos: ` + [...m].slice(0, 12).map(([a, b]) => `${a} ${b}`).join(' | ') : ''));
}
ok(!desconocidos.size, 'todos los colores se han podido leer' + (desconocidos.size ? ': ' + [...desconocidos].slice(0, 5).join(', ') : ''));
rmSync(dir, { recursive: true, force: true });
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

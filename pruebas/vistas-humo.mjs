// Prueba de humo de la interfaz sin navegador (modo de prueba): pinta cada vista con cada usuario con un DOM mínimo de mentira
// y comprueba que no falla y que sale lo que tiene que salir. No sustituye a mirarla en el navegador.
// Uso: node pruebas/vistas-humo.mjs
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const app = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [], set onclick(f) {} };
globalThis.location = { hash: '#/', origin: 'http://x', pathname: '/' };
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
globalThis.document = { addEventListener() {}, querySelector: s => (s === '#app' ? app : null), querySelectorAll: () => [], body: { classList: { toggle() {} }, appendChild() {} },
  documentElement: { dataset: {} }, activeElement: null, visibilityState: 'visible', createElement: () => ({ setAttribute() {}, remove() {} }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.scrollTo = () => {}; globalThis.scrollY = 0; globalThis.history = { length: 1 };
const errores = [];
console.error = (...a) => { errores.push(a.map(String).join(' ')); };
console.warn = () => {};
const { VERSION } = await import('../app/app.js');
const { datos, S, pintar } = window.__estudio;
const espera = () => new Promise(r => setTimeout(r, 30));
let fallos = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fallos++; console.log('FALLA', m); } else console.log('ok   ', m); };
const pintadas = [];   // todo lo pintado, para las comprobaciones de abajo
const ver = async h => { location.hash = h; errores.length = 0; await pintar(); await espera(); pintadas.push({ u: S.yo && S.yo.id, h, html: app.innerHTML }); return app.innerHTML; };

for (const u of ['u-moha', 'u-ayman', 'u-sara']) {
  await datos.entrarComo(u);
  S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
  const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
  Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '' });
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  for (const h of ['#/', '#/tablero', '#/calendario', '#/editor', '#/claude', '#/equipo', '#/ajustes', '#/pieza/' + p[0].id, ...(u !== 'u-sara' ? ['#/pieza/' + enEd.pieza_id] : [])]) {
    const html = await ver(h);
    ok(!errores.length && html.length > 200 && !/No se puede abrir/.test(html), `${u} ${h} (${html.length} car.)${errores.length ? ' ' + errores[0] : ''}`);
    const barra = html.split('class="tabbar"')[1] || '';
    if (h === '#/tablero' || h === '#/calendario') ok(/class="canales"/.test(html) && /class="cch/.test(html), `${u} ${h}: filtro de canales y chips`);
    if (h === '#/editor') ok(u === 'u-sara' ? !/Ordenador encendido/.test(html) : /Ordenador encendido/.test(html) && /Editando ahora/.test(html) && /class="stp"/.test(html) && /En cola/.test(html), `${u} pestaña Editor ${u === 'u-sara' ? 'no se le enseña' : 'con estado, ahora y cola'}`);
    if (h === '#/editor' && u === 'u-moha') ok(/Esperando el bruto/.test(html), 'Editor: la pedida sin bruto sale en «Esperando el bruto»');
    if (h === '#/claude') ok(u === 'u-moha' ? /Enviar a Claude/.test(html) && /#\/claude/.test(barra) && !/>Equipo</.test(barra) : !/Enviar a Claude/.test(html), `${u} pestaña Claude ${u === 'u-moha' ? '(y Equipo ya no está en las pestañas)' : 'no se le enseña'}`);
    if (h === '#/ajustes' && u === 'u-moha') ok(/href="#\/equipo"/.test(html), 'Ajustes del dueño lleva a Equipo y canales');
    if (h === '#/equipo' && u === 'u-moha') ok(/Canales y cuentas/.test(html) && /Moha Zouri/.test(html) && /data-act="atras"/.test(html), 'Equipo: canales y botón de volver');
    if (h.startsWith('#/pieza/')) ok(u === 'u-moha' ? /data-act="enviar" data-claude="1"/.test(html) : !/data-claude="1"/.test(html), `${u} ${u === 'u-moha' ? 'tiene' : 'no tiene'} «Preguntar a Claude» en el chat de la pieza`);
    if (h === '#/pieza/' + enEd.pieza_id) ok(/Editor automático/.test(html) && /class="pasos"/.test(html) && /Edición automática/.test(html), `${u} ficha en edición: pasos y estado de la edición automática`);
  }
  if (u === 'u-moha') {
    const g = p.find(x => x.fase === 'guion');
    ok(/data-act="mandar-editar"/.test(await ver('#/pieza/' + g.id)), 'Moha: «Mandar a editar» en una pieza sin pedir');
    // Chat: la pregunta, «escribiendo…», el error con «Reintentar» y la respuesta de Claude
    await datos.enviarMensaje(g.id, 'Claude, ¿qué falta?', { aClaude: true });
    ok(/Enviado: Claude contesta/.test(await ver('#/pieza/' + g.id)), 'pregunta pendiente: «Enviado»');
    await new Promise(r => setTimeout(r, 700));
    ok(/Claude está escribiendo/.test(await ver('#/pieza/' + g.id)), 'pensando: «Claude está escribiendo…»');
    await new Promise(r => setTimeout(r, 1300));
    let html = await ver('#/pieza/' + g.id);
    ok(/class="msg cl/.test(html) && /Modo de prueba: aquí te contestaría Claude/.test(html) && !/escribiendo/.test(html), 'la respuesta de Claude, con su burbuja');
    await datos.enviarGeneral(S.esp.id, 'Esto falla');
    await new Promise(r => setTimeout(r, 2000));
    html = await ver('#/claude');
    ok(/data-act="reintentar-claude"/.test(html) && /No he podido responder/.test(html), 'chat general: el error se ve, con «Reintentar»');
  }
  if (u === 'u-moha') {
    const cal = await ver('#/calendario');
    ok(!/class="eq"/.test(cal) && /class="eav" title="Edita /.test(cal), 'semana: en la tarjeta solo el avatar, con el nombre en el title');
    const deAyman = p.find(x => x.asignado_a === 'u-ayman' && x.fase === 'editando');
    const h = await ver('#/pieza/' + deAyman.id);
    ok(/La edita Ayman/.test(h) && !/Lista para editar/.test(h), '«Qué toca»: una pieza de Ayman dice «La edita Ayman», no lo del Mac');
    ok(/Lo esencial/.test(h) && /class="blk plegable datos"/.test(h) && /Editar datos/.test(h), 'Resumen: lo esencial y «Editar datos» plegado');
    ok(!/Instagram · Instagram/.test(h), 'la lista de canales no repite la plataforma');
  }
  if (u === 'u-ayman') {
    const g = p.find(x => x.fase === 'guion');
    ok(!/data-act="mandar-editar"/.test(await ver('#/pieza/' + g.id)), 'Ayman: sin «Mandar a editar»');
  }
  const ig = S.canales.find(x => x.plataforma === 'instagram');
  S.filtro = ig.id; const html = await ver('#/tablero'); S.filtro = '';
  const nTar = (html.match(/class="nc"/g) || []).length;
  ok(nTar === S.piezas.filter(x => x.canal_id === ig.id).length, `${u} tablero filtrado por el Instagram: ${nTar} tarjetas`);
}
// ---------- comprobaciones de toda la app (0.5.2): enlaces, acciones, «undefined» y nombres internos
import { readFileSync } from 'node:fs';
const fuente = readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
const RUTAS = new Set(['', 'tablero', 'calendario', 'editor', 'claude', 'equipo', 'ajustes', 'pieza']);
const ruta = h => h.replace(/^#\/?/, '').split(/[/?]/)[0];
// 1. Cada href="#/…" pintado y cada go('#/…') del código lleva a una vista que existe; y, para ese rol, no cae en el inicio
const enCodigo = [...fuente.matchAll(/go\('(#\/[^']*)'/g)].map(m => m[1]);
ok(enCodigo.every(h => RUTAS.has(ruta(h))), `go('#/…') del código, todos a vistas que existen (${[...new Set(enCodigo)].join(', ')})`);
const INICIO = /<h1>(Te toca|Mis piezas|Inicio)<\/h1>/;
for (const u of ['u-moha', 'u-ayman', 'u-sara']) {
  await datos.entrarComo(u);
  S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
  const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
  Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '' });
  const hrefs = new Set(pintadas.filter(x => x.u === u).flatMap(x => [...x.html.matchAll(/href="(#\/[^"]*)"/g)].map(m => m[1])));
  const malos = [];
  for (const h of hrefs) {
    if (!RUTAS.has(ruta(h))) { malos.push(h + ' (no existe)'); continue; }
    const html = await ver(h);
    if (/No se puede abrir/.test(html) || errores.length) malos.push(h + ' (falla)');
    else if (ruta(h) !== '' && INICIO.test(html)) malos.push(h + ' (cae en el inicio)');
  }
  ok(!malos.length, `${u}: sus ${hrefs.size} enlaces llevan a una vista que existe y que puede ver${malos.length ? ' · ' + malos.join(', ') : ''}`);
}
// 2. Cada data-act de las plantillas tiene su case en el manejador, y al revés
const manejador = fuente.slice(fuente.indexOf('async function onClick('), fuente.indexOf('\n}\n', fuente.indexOf('async function onClick(')));
const casos = new Set([...manejador.matchAll(/case '([a-z-]+)':/g)].map(m => m[1]));
const acts = new Set([...fuente.matchAll(/data-act="([a-z-]+)"/g)].map(m => m[1]));
const sinCase = [...acts].filter(a => !casos.has(a)), sinUso = [...casos].filter(a => !acts.has(a));
ok(!sinCase.length, `cada data-act tiene su case (${acts.size})${sinCase.length ? ' · faltan: ' + sinCase.join(', ') : ''}`);
ok(!sinUso.length, `cada case se usa en alguna plantilla (${casos.size})${sinUso.length ? ' · sobran: ' + sinUso.join(', ') : ''}`);
const cambios = new Set([...fuente.matchAll(/data-act-change="([a-z-]+)"/g)].map(m => m[1]));
const onChange = fuente.slice(fuente.indexOf('async function onChange('), fuente.indexOf('\n}\n', fuente.indexOf('async function onChange(')));
const sinChange = [...cambios].filter(a => !new RegExp(`a === '${a}'`).test(onChange));
ok(!sinChange.length, `cada data-act-change tiene su manejador (${cambios.size})${sinChange.length ? ' · faltan: ' + sinChange.join(', ') : ''}`);
// 3 y 4. Nada visible dice «undefined», «null», «NaN» ni nombres internos («Panel», «Mac»)
const visible = html => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]*?(?:title|placeholder|aria-label)="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
const raros = pintadas.filter(x => /\b(undefined|null|NaN)\b/.test(visible(x.html))).map(x => `${x.u} ${x.h}: «${visible(x.html).match(/.{0,30}\b(undefined|null|NaN)\b.{0,30}/)[0].trim()}»`);
ok(!raros.length, `ninguna vista pinta «undefined», «null» ni «NaN» (${pintadas.length} vistas)${raros.length ? ' · ' + raros.slice(0, 3).join(' | ') : ''}`);
const internos = pintadas.filter(x => /\bPanel\b|\bMac\b/.test(visible(x.html))).map(x => `${x.u} ${x.h}: «${visible(x.html).match(/.{0,30}\b(Panel|Mac)\b.{0,30}/)[0].trim()}»`);
ok(!internos.length, `ningún texto visible menciona «Panel» ni «Mac»${internos.length ? ' · ' + internos.slice(0, 3).join(' | ') : ''}`);

const nueva = fuente.slice(fuente.indexOf('function abrirNueva('), fuente.indexOf('\n}\n', fuente.indexOf('function abrirNueva(')));
ok(/id="n-fase">[^\n]*f\.id === 'idea' \? 'selected'/.test(nueva) && /hojaFija\(/.test(nueva) && /<details class="mas">/.test(nueva), '«Nueva pieza»: empieza en Idea, ventana con cuerpo propio y «Más opciones»');
ok(!pintadas.some(x => /<span>· /.test(x.html)), 'sin «·» suelto delante de la fecha en las filas');
console.log(`\nv${VERSION}: ${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

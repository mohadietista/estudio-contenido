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
const ver = async h => { location.hash = h; errores.length = 0; await pintar(); await espera(); return app.innerHTML; };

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
    if (h === '#/editor') ok(u === 'u-sara' ? !/Mac encendido/.test(html) : /Mac encendido/.test(html) && /Editando ahora/.test(html) && /class="stp"/.test(html) && /En cola/.test(html), `${u} pestaña Editor ${u === 'u-sara' ? 'no se le enseña' : 'con estado, ahora y cola'}`);
    if (h === '#/editor' && u === 'u-moha') ok(/Esperando el bruto/.test(html), 'Editor: la pedida sin bruto sale en «Esperando el bruto»');
    if (h === '#/claude') ok(u === 'u-moha' ? /Enviar a Claude/.test(html) && /#\/claude/.test(barra) && !/>Equipo</.test(barra) : !/Enviar a Claude/.test(html), `${u} pestaña Claude ${u === 'u-moha' ? '(y Equipo ya no está en las pestañas)' : 'no se le enseña'}`);
    if (h === '#/ajustes' && u === 'u-moha') ok(/href="#\/equipo"/.test(html), 'Ajustes del dueño lleva a Equipo y canales');
    if (h === '#/equipo' && u === 'u-moha') ok(/Canales y cuentas/.test(html) && /Moha Zouri/.test(html) && /data-act="atras"/.test(html), 'Equipo: canales y botón de volver');
    if (h.startsWith('#/pieza/')) ok(u === 'u-moha' ? /data-act="enviar" data-claude="1"/.test(html) : !/data-claude="1"/.test(html), `${u} ${u === 'u-moha' ? 'tiene' : 'no tiene'} «Preguntar a Claude» en el chat de la pieza`);
    if (h === '#/pieza/' + enEd.pieza_id) ok(/Editor del Mac/.test(html) && /class="pasos"/.test(html) && /Edición automática/.test(html), `${u} ficha en edición: pasos y estado de la edición automática`);
  }
  if (u === 'u-moha') {
    const g = p.find(x => x.fase === 'guion');
    ok(/data-act="mandar-editar"/.test(await ver('#/pieza/' + g.id)), 'Moha: «Mandar a editar» en una pieza sin pedir');
    // Chat: la pregunta, «escribiendo…», el error con «Reintentar» y la respuesta de Claude
    await datos.enviarMensaje(g.id, 'Claude, ¿qué falta?', { aClaude: true });
    ok(/Enviado: el Mac lo recoge/.test(await ver('#/pieza/' + g.id)), 'pregunta pendiente: «Enviado»');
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
console.log(`\nv${VERSION}: ${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

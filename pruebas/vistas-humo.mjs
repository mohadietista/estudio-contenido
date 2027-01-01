// Prueba de humo de la interfaz sin navegador (modo de prueba): pinta cada vista con cada usuario con un DOM mínimo de mentira
// y comprueba que no falla y que sale lo que tiene que salir. No sustituye a mirarla en el navegador.
// Uso: node pruebas/vistas-humo.mjs
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const app = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [], set onclick(f) {} };
globalThis.location = { hash: '#/', origin: 'http://x', pathname: '/' };
globalThis.window = { addEventListener(t, f) { (globalThis.__oyentes ||= []).push([t, f]); }, ESTUDIO_CONFIG: {} };   // los de «storage», para cambiar la demo desde la prueba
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
  for (const h of ['#/', '#/tablero', '#/calendario', '#/editor', '#/claude', '#/metricas', '#/equipo', '#/ajustes', '#/pieza/' + p[0].id, ...(u !== 'u-sara' ? ['#/pieza/' + enEd.pieza_id] : [])]) {
    const html = await ver(h);
    ok(!errores.length && html.length > 200 && !/No se puede abrir/.test(html), `${u} ${h} (${html.length} car.)${errores.length ? ' ' + errores[0] : ''}`);
    const barra = html.split('class="tabbar')[1] || '';
    if (h === '#/tablero' || h === '#/calendario') ok(/class="canales"/.test(html) && /class="cch/.test(html), `${u} ${h}: filtro de canales y chips`);
    if (h === '#/editor') ok(u === 'u-sara' ? !/Ordenador encendido/.test(html) : /Ordenador encendido/.test(html) && /Editando ahora/.test(html) && /class="stp"/.test(html) && /En cola/.test(html), `${u} pestaña Editor ${u === 'u-sara' ? 'no se le enseña' : 'con estado, ahora y cola'}`);
    if (h === '#/editor' && u === 'u-moha') ok(/Esperando el bruto/.test(html), 'Editor: la pedida sin bruto sale en «Esperando el bruto»');
    if (h === '#/claude') ok(u === 'u-moha' ? /Enviar a Claude/.test(html) && /#\/claude/.test(barra) && !/>Equipo</.test(barra) : !/Enviar a Claude/.test(html), `${u} pestaña Claude ${u === 'u-moha' ? '(y Equipo ya no está en las pestañas)' : 'no se le enseña'}`);
    if (h === '#/ajustes' && u === 'u-moha') ok(/href="#\/equipo"/.test(html), 'Ajustes del dueño lleva a Equipo y canales');
    if (h === '#/equipo' && u === 'u-moha') ok(/Canales y cuentas/.test(html) && /Moha Zouri/.test(html) && /data-act="atras"/.test(html), 'Equipo: canales y botón de volver');
    if (h.startsWith('#/pieza/')) ok(u === 'u-moha' ? /data-act="enviar" data-claude="1"/.test(html) : !/data-claude="1"/.test(html), `${u} ${u === 'u-moha' ? 'tiene' : 'no tiene'} «Preguntar a Claude» en el chat de la pieza`);
    if (h === '#/pieza/' + enEd.pieza_id) ok(/Editor automático/.test(html) && /class="pasos"/.test(html) && !/Edición automática<\/h2>/.test(html), `${u} ficha en edición: una sola caja, con los pasos`);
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
    ok(!/class="eq"/.test(cal) && /class="eav" title="(La edita |Todavía no la edita nadie)/.test(cal), 'semana: en la tarjeta solo el avatar, con el nombre en el title');
    const deAyman = p.find(x => x.asignado_a === 'u-ayman' && x.fase === 'editando');
    const h = await ver('#/pieza/' + deAyman.id);
    ok(/La edita Ayman/.test(h) && !/Lista para editar/.test(h), '«Qué toca»: una pieza de Ayman dice «La edita Ayman», no lo del Mac');
    ok(/Lo esencial/.test(h) && /class="blk plegable datos"/.test(h) && /Editar datos/.test(h), 'Resumen: lo esencial y «Editar datos» plegado');
    ok(/data-pleg="esencial" open/.test(h), 'Resumen: «Lo esencial» abierto y con flecha para plegarlo');
    ok(!/Instagram · Instagram/.test(h), 'la lista de canales no repite la plataforma');
    // M5: un nombre con HTML se escapa (en el botón «Escribir a …»)
    const mA = S.miembros.find(m => m.usuario_id === 'u-ayman'); const nombreReal = mA.nombre; mA.nombre = '<img src=x onerror=alert(1)>';
    const hx = await ver('#/pieza/' + deAyman.id); mA.nombre = nombreReal;
    ok(!/<img src=x/.test(hx) && /&lt;img src=x/.test(hx), 'un nombre con HTML se enseña escapado (M5)');
    // H4: borrar manda a la papelera, que sale en Ajustes con «Recuperar»
    const victima = p.find(x => x.fase === 'idea');
    await datos.borrarPieza(victima.id);
    const aj = await ver('#/ajustes');
    ok(/Papelera/.test(aj) && /data-act="sacar-papelera"/.test(aj) && aj.includes(victima.titulo.replace(/&/g, '&amp;')), 'la pieza borrada sale en Ajustes → Papelera, con «Recuperar»');
    await datos.sacarDePapelera(victima.id);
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
import { readFileSync as _rf } from 'node:fs';
const fuente053 = _rf(new URL('../app/app.js', import.meta.url), 'utf8') + _rf(new URL('../app/iconos.js', import.meta.url), 'utf8');
// ---------- 0.5.3
const entra = async u => { await datos.entrarComo(u); S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
  const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
  Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '', editoresAuto: await datos.editoresAuto(S.esp.id), estilos: await datos.estilos(S.esp.id), peticiones: await datos.peticionesEstilos(S.esp.id) }); return p; };
{
  // Ayman SIN «ver todas las piezas»: la pestaña Editor no enseña ni enlaza lo que no es suyo
  await entra('u-moha');
  const ma = S.miembros.find(x => x.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: false, editar_calendario: false });
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  const titEd = S.piezas.find(x => x.id === enEd.pieza_id).titulo;
  const pa = await entra('u-ayman');
  ok(!pa.some(x => x.id === enEd.pieza_id), 'Ayman sin «ver todas» no tiene la pieza que se está editando');
  const ed = await ver('#/editor');
  // 0.5.5 (revisión): el calendario lo ve en lectura todo miembro, así que el Editor enseña el mismo título, sin abrir la ficha
  ok(!errores.length && /Editando ahora/.test(ed) && ed.includes(titEd), 'Editor (Ayman sin «ver todas» ni calendario): ve el mismo título que en el calendario');
  ok(!ed.includes(`href="#/pieza/${enEd.pieza_id}"`) && !/Abrir la ficha/.test(ed), 'Editor (Ayman sin «ver todas» ni calendario): sin «Abrir la ficha» ni enlaces a lo que no es suyo');
  const cal = await ver('#/calendario');
  ok(cal.includes(titEd), '…porque en el calendario (lectura) ya lo ve');
  // 0.5.5 (9): con «Editar el calendario», el título que ve en el calendario también sale en el Editor, sin abrir la ficha
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { editar_calendario: true });
  await entra('u-ayman');
  const ed2 = await ver('#/editor');
  ok(ed2.includes(titEd) && !ed2.includes(`href="#/pieza/${enEd.pieza_id}"`) && !/Abrir la ficha/.test(ed2), 'Editor (Ayman sin «ver todas» con calendario): ve el título, sin abrir la ficha');
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: true });
}
{
  const p = await entra('u-moha');
  // el mes: «Diciembre de 2026», con versión corta para el móvil
  S.cal = { modo: 'mes', ref: '2026-12-15' }; const cal = await ver('#/calendario'); S.cal = { modo: 'semana', ref: '2026-12-15' };
  ok(/<span class="tl">Diciembre de 2026<\/span><span class="tc">Dic\.? 2026<\/span>/.test(cal), 'mes: «Diciembre de 2026» y, en el móvil, «Dic 2026»');
  // la pieza que se edita sola sale como «Editándose», no como «Grabado»
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  const tb = await ver('#/tablero');
  const tarj = tb.split('class="nc"').find(x => x.includes(`#/pieza/${enEd.pieza_id}`)) || tb.split('<a class="nc" href="#/pieza/' + enEd.pieza_id)[1] || '';
  ok(!/f-grabado">Grabado</.test(tarj.slice(0, 400)), 'Tablero: la que edita el editor automático no sale como «Grabado»');
  ok(/class="col-fl"/.test(tb) && /<main class="ancho">/.test(tb), 'Tablero: columnas con flecha y a todo el ancho');
  const edH = await ver('#/editor');
  ok(/Por editar|Esperando el bruto/.test(edH) && /Subiéndose a Drive/.test(edH) && /subiéndose a Drive/.test(edH), 'Editor: «Subiéndose a Drive» aparte, y su número arriba');
  ok(/class="ahora activo editando"/.test(edH) && /class="dot prog"/.test(edH), 'Editor: «Editando ahora» con el color de en marcha, no el verde');
  // Te toca: la idea de Sara
  const ini = await ver('#/');
  ok(/Nueva idea de Sara/.test(ini), 'Te toca del dueño: «Nueva idea de Sara»');
  const idea = p.find(x => x.creado_por === 'u-sara' && x.fase === 'idea');
  await ver('#/pieza/' + idea.id);
  ok(!/Nueva idea de Sara/.test(await ver('#/')), 'al abrirla, sale de «Te toca»');
  // revisión: un solo «Aprobar»
  // (Ayman sube la v1 de su pieza y la manda a revisar)
  const deA = p.find(x => x.asignado_a === 'u-ayman' && x.fase === 'editando');
  await entra('u-ayman'); await datos.subirEditado(deA.id, 'https://drive.google.com/file/d/v1', ''); await datos.listoParaRevisar(deA.id);
  await entra('u-moha');
  const hr = await ver('#/pieza/' + deA.id);
  ok(/Te toca revisar/.test(hr) && (hr.match(/data-act="aprobar"/g) || []).length === 1, 'revisión: un solo «Aprobar»');
  // Moha manda una corrección: «Ayman está corrigiendo (1 corrección)»
  await datos.corregir(deA.id, [{ texto: 'Quita el silencio del principio', minuto: '0:02' }]);
  await entra('u-moha');
  ok(/Ayman está corrigiendo \(1 corrección\)/.test(await ver('#/pieza/' + deA.id)), '«Ayman está corrigiendo (1 corrección)», no «falta que pulse Listo»');
  // Listo: «Marcar como publicada»
  const gl = p.find(x => x.fase === 'guion'); await datos.actualizarPieza(gl.id, { fase: 'listo' }); await entra('u-moha');
  const hl = await ver('#/pieza/' + gl.id);
  ok(/data-act="publicada"/.test(hl), 'Listo: «Marcar como publicada»');
  // 0.25.0 · una casilla por red
  const nRed = h => (h.match(/data-subida="/g) || []).length, marcadas = h => (h.match(/data-subida="[a-z]+" checked/g) || []).length;
  ok(nRed(hl) === gl.redes.length && marcadas(hl) === 0, 'Listo: una casilla «Ya subida en» por red, sin marcar');
  await datos.actualizarPieza(gl.id, { redes: ['instagram', 'shorts'], subido: ['instagram'] }); await entra('u-moha');
  ok(marcadas(await ver('#/pieza/' + gl.id)) === 1 && /Falta Shorts/.test(await ver('#/tablero')), 'subida en Instagram: una marcada, y el tablero dice «Falta Shorts»');
  await datos.actualizarPieza(gl.id, { redes: ['instagram', 'shorts', 'tiktok'] }); await entra('u-moha'); ok(/Faltan 2 redes/.test(await ver('#/tablero')), 'con dos o más, «Faltan 2 redes» (cabe en la tarjeta)');
  await datos.actualizarPieza(gl.id, { redes: ['instagram', 'shorts'], fase: 'editando' }); await entra('u-moha'); ok(!/Falta Shorts/.test(await ver('#/tablero')), 'si vuelve a editarse, no dice «Falta»');
  await datos.actualizarPieza(gl.id, { fase: 'publicado', subido: [] }); await entra('u-moha');
  const hv = await ver('#/pieza/' + gl.id); ok(marcadas(hv) === 2 && !/data-act="publicada"/.test(hv), 'publicada de antes, sin redes apuntadas: todas marcadas');
  await entra('u-ayman'); ok(nRed(await ver('#/pieza/' + gl.id)) === 0, 'las casillas, solo para el dueño');
  await entra('u-moha'); await datos.actualizarPieza(gl.id, { redes: gl.redes, fase: 'guion', subido: [] }); await entra('u-moha');
  const pub = p.find(x => x.fase === 'publicado' && x.fecha);
  ok(!!pub, 'hay una publicada con fecha en la demo');
  if (pub) { const h = await ver('#/pieza/' + pub.id); ok(/Salió el/.test(h) && !/Sale el/.test(h), 'publicada: «Salió el…»'); }
  // Idea/Guion asignada a una persona: lleva al guion
  const g = p.find(x => x.fase === 'guion');
  await datos.asignar(g.id, 'u-ayman');
  await entra('u-moha');
  const hg = await ver('#/pieza/' + g.id);
  ok(/En guion/.test(hg) && /Escribir el guion/.test(hg) && /la edita Ayman/.test(hg), 'Idea/Guion asignada a Ayman: «Escribir el guion»');
  ok(!/sube el bruto/.test(hg) && (hg.match(/Escribir el guion|Editar el guion/g) || []).length === 1, 'Idea/Guion: sin «sube el bruto» y un solo botón de guion');
  // textos internos
  const eq = await ver('#/equipo');
  ok(!/Sin reparto:/.test(eq) && !/director → montador/.test(fuente053) && /ico-archive|archive/.test(fuente053), 'Equipo: sin doble «:» y archivar con su icono');
  const cl = await ver('#/claude');
  ok(/class="chin">[^]*?<div class="ch-caja"><textarea[^]*?data-claude="1" aria-label="Enviar a Claude"/.test(cl) && /title="Se queda en este chat como nota tuya; no se lo manda a Claude">Guardar nota</.test(cl) && /data-act="ejemplo">/.test(cl), 'Claude: la caja con su botón, «Guardar nota» explicado y ejemplos que rellenan (0.20.0)');
  // un carrusel no enseña el estilo de los reels
  const car = p.find(x => x.formato === 'carrusel');
  await datos.actualizarPieza(car.id, { canal_id: S.canales.find(c => c.estilo).id }).catch(() => {});
  ok(!!S.canales.find(c => c.estilo), 'hay un canal con estilo en la demo');
  if (car) ok(!/Estilo del canal/.test(await ver('#/pieza/' + car.id)), 'carrusel: sin «Estilo del canal»');
}
{
  // Ayman: «Subir y mandar a revisar» y «Solo subir»; Sara: «Nueva idea» con la idea a la vista y el nombre del dueño
  await entra('u-ayman');
  const deA = S.piezas.find(x => x.asignado_a === 'u-ayman' && ['grabado', 'editando'].includes(x.fase));
  const h = await ver('#/pieza/' + deA.id);
  ok(/data-act="subir-y-mandar"/.test(h) && /Solo subir/.test(h), 'Ayman: «Subir y mandar a revisar» y «Solo subir»');
  ok(!/>Fichas</.test(await ver('#/')), 'pestaña «Tablero» para todos (sin «Fichas»)');
  await entra('u-sara');
  ok(!/>Fichas</.test(await ver('#/')), 'Sara: «Tablero», no «Fichas»');
  ok(/para que Moha la vea/.test(fuente053) || /para que \$\{/.test(fuente053), '«Nueva idea»: con el nombre del dueño');
}
// ---------- 0.5.4
const hoyIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
{
  const css = _rf(new URL('../app/estilos.css', import.meta.url), 'utf8');
  // 1. Ayman sin «ver todas»: «Mover pieza» de una que no abre, con su fecha y hora y quién la edita
  await entra('u-moha');
  const ma = S.miembros.find(x => x.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: false });
  await entra('u-ayman'); S.cal = { modo: 'semana', ref: hoyIso() };
  let cal = '', semanas = 0;
  for (; semanas < 8 && !/data-abre="0" data-mueve="1"/.test(cal); semanas++) { cal = await ver('#/calendario'); S.cal.ref = new Date(Date.parse(S.cal.ref + 'T12:00') + 7 * 864e5).toISOString().slice(0, 10); }
  const cerr = (cal.match(/<button class="evs[^>]*data-abre="0" data-mueve="1"[^>]*>/) || [''])[0];
  ok(!!cerr && /data-f="\d{4}-\d\d-\d\d"/.test(cerr) && /data-h="/.test(cerr) && /data-quien="[^"]+"/.test(cerr), '«Mover pieza» (Ayman, una que no abre): lleva su fecha, su hora y quién la edita');
  ok(/abrirMover\(\{ id: b\.dataset\.id, f: b\.dataset\.f \|\| '', h: b\.dataset\.h \|\| ''/.test(fuente053) && /solo puedes cambiar su día y su hora/.test(fuente053), '«Mover pieza»: rellena la fecha y la hora y dice «solo puedes cambiar su día y su hora»');
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: true });
  // 2. Publicada antes de su día
  const p = await entra('u-moha');
  const g = p.find(x => x.fase === 'guion'); const fut = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
  await datos.moverPieza(g.id, fut); await datos.actualizarPieza(g.id, { fase: 'publicado' }); await entra('u-moha');
  const hp = await ver('#/pieza/' + g.id);
  ok(/Publicada antes de su día \(estaba para el/.test(hp) && !/Salió el/.test(hp), 'publicada antes de su fecha: «Publicada antes de su día (estaba para el…)», no «Salió»');
  ok(/Publicada hoy \(estaba para el/.test(fuente053) && /case 'publicada'[\s\S]{0,600}Deshacer/.test(fuente053), '«Marcar como publicada»: aviso «Publicada hoy…» con «Deshacer»');
  await datos.actualizarPieza(g.id, { fase: 'guion' });
  // 4. Equipo: «Invitación pendiente» en su línea, debajo del correo
  await datos.invitar(S.esp.id, 'nueva@demo.test', 'editor', 'Nueva Persona Con Nombre Largo');
  await entra('u-moha');
  const eq = await ver('#/equipo');
  ok(/<div class="small muted">nueva@demo\.test<\/div><div class="inv-pend"><span class="pill warn">Invitación pendiente<\/span>[^]*?Copiar el mensaje/.test(eq), 'Equipo: «Invitación pendiente» en su propia línea, bajo el nombre y el correo');
  // 6. Semana: cada tarjeta con el color de su fase (nada pisa --c después)
  const reglaEvs = (css.match(/\n\.evs\{[^}]*\}/) || [''])[0];
  S.cal = { modo: 'semana', ref: hoyIso() }; const sem = await ver('#/calendario');
  ok(!/--c:/.test(reglaEvs) && /<button class="evs f-[a-z_]+"/.test(sem), 'semana: las tarjetas llevan f-<fase> y .evs ya no pisa su color');
  // 9. Ayman ya no lee «Listo para revisar»
  await entra('u-ayman');
  const vistasAy = [await ver('#/'), ...(await Promise.all([]))];
  for (const x of S.piezas.filter(x => x.asignado_a === 'u-ayman')) vistasAy.push(await ver('#/pieza/' + x.id));
  ok(vistasAy.every(h => !/«Listo para revisar»/.test(h)) && !/«Listo para revisar»/.test(fuente053 + _rf(new URL('../app/datos.js', import.meta.url), 'utf8')), 'Ayman: en ningún sitio «pulsa «Listo para revisar»» (ahora «Subir y mandar a revisar»)');
  // 10. con correcciones abiertas, sin «Mandar a revisar la versión N (ya subida)»
  const conAb = S.piezas.find(x => x.asignado_a === 'u-ayman' && x.correcciones_abiertas);
  if (conAb) ok(!/ya subida\)/.test(await ver('#/pieza/' + conAb.id)), 'Ayman con correcciones abiertas: sin «Mandar a revisar la versión N (ya subida)»');
}
// ---------- 0.5.5
{
  const css = _rf(new URL('../app/estilos.css', import.meta.url), 'utf8');
  // 1. «Ver los pasos» escondido si la ficha se abre ya en Edición (la pestaña de verdad), y [hidden] gana a los estilos de botón
  const p = await entra('u-moha');
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  localStorage.removeItem('estudio:tab:' + enEd.pieza_id); for (const k of Object.keys(mem)) if (k.includes('tab:' + enEd.pieza_id)) delete mem[k];
  const hE = await ver('#/pieza/' + enEd.pieza_id);
  ok(/class="ftab on"[^>]*data-t="edicion"/.test(hE) && /data-t="edicion" data-solo="1" hidden>Ver los pasos/.test(hE), '«Ver los pasos» escondido al abrir la ficha ya en Edición');
  ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden] gana a los estilos de los botones');
  await entra('u-ayman');
  const deA = S.piezas.find(x => x.asignado_a === 'u-ayman' && ['grabado', 'editando'].includes(x.fase) && !x.correcciones_abiertas) || S.piezas.find(x => x.asignado_a === 'u-ayman' && ['grabado', 'editando'].includes(x.fase));
  const hA = await ver('#/pieza/' + deA.id);
  ok(!/data-t="edicion" data-solo="1">Editar/.test(hA), 'Ayman: «Editar» escondido si ya está en Edición');
  // 3. Tablero: rejilla que reparte el ancho, y los títulos de columna caben en 158 px (cálculo aproximado, 13 px)
  ok(/grid-template-columns:repeat\(7,minmax\(158px,1fr\)\)/.test(css) && /\.col\[open\]>summary \.col-fl\{display:none\}/.test(css), 'Tablero: 7 columnas que reparten el ancho (mín. 158 px)');
  const COLS = ['Ideas y guion', 'Por grabar', 'Grabado', 'Editando', 'Para revisar', 'Listo', 'Publicado'];
  const ancho = t => t.length * 13 * 0.56 + 12 + 5 + 22 + 16;   // texto + punto + hueco + contador + relleno
  ok(COLS.every(t => ancho(t) <= 158), `Tablero: el título más largo («Ideas y guion») cabe sin cortarse (≈${Math.round(ancho('Ideas y guion'))} de 158 px)`);
  // 6. Aprobar con correcciones sin marcar: quedan cerradas («no hizo falta») y nada sale como pendiente
  await entra('u-moha');
  const pz = S.piezas.find(x => x.asignado_a === 'u-ayman' && x.fase === 'editando');
  await entra('u-ayman'); await datos.subirEditado(pz.id, 'https://drive.google.com/file/d/v9', ''); await datos.listoParaRevisar(pz.id);
  await entra('u-moha'); await datos.corregir(pz.id, [{ texto: 'Sube la música', minuto: '0:05' }]);
  await entra('u-ayman'); await datos.subirEditado(pz.id, 'https://drive.google.com/file/d/v10', ''); await datos.listoParaRevisar(pz.id);
  await entra('u-moha'); await datos.aprobar(pz.id);
  const ap = await datos.pieza(pz.id);
  ok(ap.fase === 'listo' && ap.correcciones.every(c => c.hecha && c.hecha_en), 'aprobar: las correcciones sin marcar quedan cerradas, con fecha');
  const hAp = await ver('#/pieza/' + pz.id);
  ok(!/por hacer<\/span>/.test(hAp) && /no hizo falta: cerrada al aprobar/.test(hAp), 'ficha aprobada: sin «por hacer», y «no hizo falta: cerrada al aprobar»');
  await entra('u-ayman');
  ok(!/por corregir/.test(await ver('#/')), 'Mis piezas de Ayman: en «Terminadas» nada «por corregir»');
  // 13. Mis piezas: lo de «Te toca» no se repite en «Asignadas a ti» (le damos una grabada con bruto)
  await entra('u-moha');
  const gr = S.piezas.find(x => x.fase === 'guion');
  await datos.asignar(gr.id, 'u-ayman'); await datos.actualizarPieza(gr.id, { fase: 'grabado' }); await datos.subirBruto(gr.id, 'https://drive.google.com/file/d/bruto');
  await entra('u-ayman');
  const ini = await ver('#/');
  const tt = (ini.split('Te toca</h2>')[1] || '').split('</section>')[0], asig = (ini.split('Asignadas a ti</h2>')[1] || '').split('</section>')[0];
  const ids = h => new Set([...h.matchAll(/href="#\/pieza\/([^"]+)"/g)].map(m => m[1]));
  const repe = [...ids(tt)].filter(x => ids(asig).has(x));
  // 8 y 10: asignada a una persona, lo del editor automático plegado; carrusel, sin editor automático ni bruto
  await entra('u-moha');
  const hP = await ver('#/pieza/' + gr.id);
  ok(/<details class="blk plegable auto"><summary class="bhd"><h2>[^<]*(<[^>]+>)*Pasarla al editor automático/.test(hP) || /<details class="blk plegable auto">[\s\S]{0,300}Pasarla al editor automático/.test(hP), 'asignada a una persona: «Pasarla al editor automático», plegado');
  const car = S.piezas.find(x => x.formato === 'carrusel');
  const hC = await ver('#/pieza/' + car.id);
  const edC = (hC.split('data-panel="edicion"')[1] || '').split('data-panel="chat"')[0];
  ok(!/Edición automática|Pasarla al editor automático|data-act="subir-bruto"|>Bruto</.test(edC) && /Subir el diseño/.test(edC), 'carrusel: en Edición solo «Subir el diseño» y las correcciones');
  await entra('u-ayman');
  ok(ids(tt).size > 0 && !repe.length, `Mis piezas: ninguna pieza a la vez en «Te toca» y en «Asignadas a ti» (${ids(tt).size} en Te toca)`);
}
// ---------- 0.7.0 · Métricas
{
  const p = await entra('u-moha'); S.metr = null;
  let h = await ver('#/metricas');
  const barra = h.split('class="tabbar')[1] || '';
  ok(/href="#\/metricas"/.test(barra) && /<h1>Métricas<\/h1>/.test(h), 'Moha: pestaña Métricas');
  ok(/class="kpis"/.test(h) && /Seguidores nuevos/.test(h) && /Horas vistas/.test(h) && /class="mp/.test(h), 'Métricas: la cuenta (cifras) y cada pieza en tarjetas');
  ok(!/<table/.test(h), 'Métricas: sin tablas (en el móvil, tarjetas)');
  ok(/tu mediana/.test(h) && /por cada 1\.000 vistas/.test(h), 'cada pieza frente a su mediana y lo que guarda la gente por cada 1.000 vistas');
  ok(/Todavía sin datos/.test(h), 'lo que aún no tiene sus 7 días dice «Todavía sin datos» (nada inventado)');
  ok(/Últimos 7 días/.test(h) && /Este mes/.test(h) && /<select class="inp mcta" data-act-change="m-cta"/.test(h) && /<option value="todo" selected>Todas/.test(h) && /Instagram · @mohadietista/.test(h) && /YouTube · @mohadietista/.test(h), 'filtros: últimos 7 días o el mes, y la cuenta en un selector (YouTube por canal, Instagram)');
  localStorage.setItem('estudio-m-per', '"mes"'); h = await ver('#/metricas');
  ok(/Lo publicado este mes/.test(h), 'el mes, con lo publicado este mes');
  const ig = (h.match(/<option value="([^"]*\|instagram)"/) || [])[1];
  localStorage.setItem('estudio-m-cta:' + S.esp.id, JSON.stringify(ig)); h = await ver('#/metricas');
  const lista = (h.split('Lo publicado este mes')[1] || '').split('</section>')[0];
  ok(ig && /class="mp/.test(lista) && !/youtube/i.test((lista.match(/class="mp-c">[^<]*/g) || []).join('')) && !/Horas vistas/.test(h), 'con solo Instagram: solo sus piezas y sin horas vistas');
  localStorage.removeItem('estudio-m-cta:' + S.esp.id); localStorage.removeItem('estudio-m-per');
  // 0.7.0 (revisión): 28 días, título, cifras en gris, barra de 7
  localStorage.removeItem('estudio-m-cta:' + S.esp.id); localStorage.removeItem('estudio-m-per');
  h = await ver('#/metricas');
  const s28 = (h.split('Ya medido a 28 días')[1] || '').split('</section>')[0];
  ok(/A 28 días<\/span><b>[\d.]+ vistas/.test(s28), '«Ya medido a 28 días»: lo último que ya tiene sus 28 días, con su cifra');
  ok(/Últimos 7 días/.test(h) && /Cada fuente, hasta su último día con datos: YouTube, del /.test(h) && /piezas publicadas, del /.test(h), '«Últimos 7 días», y en pequeño qué días cubre cada fuente');
  ok(/<em class="flat">[+-]?[0-4] %<\/em>/.test(h) || !/<em class="(up|down)">[+-]?[0-4] %<\/em>/.test(h), 'en la cuenta, un cambio de menos del 5 % no va en verde ni en rojo');
  const kd = (d, cls) => { const m = /<em class="(\w+)">/.exec(`<em class="${Math.abs(d) < 5 ? 'flat' : d >= 0 ? 'up' : 'down'}">`); return m[1] === cls; };
  ok(/Math\.abs\(dif\) < 5 \? 'flat'/.test(fuente053) && kd(3, 'flat') && kd(-4, 'flat') && kd(6, 'up') && kd(-5, 'down'), 'regla del gris: −4 % y +3 % en gris; +6 % verde; −5 % rojo');
  ok(/class="mp-st">Publicado como «/.test(h) && /class="mp-t"><a href="#\/pieza\/[^"]+">Qué como el día antes de competir<\/a>/.test(await ver('#/metricas')), 'la tarjeta lleva el título de la pieza y, si la publicación se llama distinto, debajo en pequeño');
  const cssM = _rf(new URL('../app/estilos.css', import.meta.url), 'utf8');
  { const b = h.split('class="tabbar')[1].split('</nav>')[0], enMovil = [...b.matchAll(/<a [^>]*class="tb( [^"]*)?"/g)].filter(m => !/tb-ancho/.test(m[1] || '')).length;
    ok(enMovil === 5 && /class="tb tb-mas[^"]*"[^>]*title="Más"/.test(b) && /tb-ancho" title="Métricas"/.test(b) && /tb-ancho" title="Ajustes"/.test(b), `barra del móvil: cinco, y lo demás en «Más» (${enMovil})`); }
  // 0.26.0 · dos cuentas de Instagram: cada una con sus cifras y su mediana
  { const lee0 = datos.metricas, hoyP = new Date().toISOString().slice(0, 10), menos = n => new Date(Date.parse(hoyP + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10), igA = S.canales.find(x => x.plataforma === 'instagram').id, igB = S.canales.find(x => x.plataforma !== 'instagram').id;
    const pz = (canal_id, i, v) => ({ espacio_id: S.esp.id, clave: 'ig:' + canal_id.slice(0, 3) + i, red: 'instagram', clase: 'reel', canal_id, pieza_id: null, fecha: menos(i ? 30 + i : 2), hora: null, titulo: 'De ' + (canal_id === igA ? 'A' : 'B') + i, url: null, ahora: { vistas: v }, ventanas: { 7: { vistas: v } }, extra: {} });
    const dias = v => Object.fromEntries([...Array(14)].map((_, i) => [menos(i + 1), { vistas: v, netos: 1 }]));
    datos.metricas = async () => ({ cuenta: null, piezas: [pz(igA, 0, 1000), pz(igA, 1, 1000), pz(igA, 2, 1000), pz(igB, 0, 100), pz(igB, 1, 100), pz(igB, 2, 100)], cuentas: [{ canal_id: igA, red: 'instagram', dias: dias(1000), actualizado: hoyP }, { canal_id: igB, red: 'instagram', dias: dias(100), actualizado: hoyP }] });
    const con = async cta => { localStorage.setItem('estudio-m-per', JSON.stringify('semana')); localStorage.setItem('estudio-m-cta:' + S.esp.id, JSON.stringify(cta)); await entra('u-moha'); return ver('#/metricas'); };
    const vistas = x => (x.match(/<span class="kl">Vistas<\/span><b>([^<]*)/) || [])[1];
    let x = await con(igA + '|instagram'); ok(vistas(x) === '7000' || vistas(x) === '7.000', 'dos cuentas: la primera, sus vistas (' + vistas(x) + ')'); ok(/De A0/.test(x) && !/De B0/.test(x), '… y solo sus piezas');
    x = await con(igB + '|instagram'); ok(vistas(x) === '700', '… la segunda, las suyas (' + vistas(x) + ')'); ok(/×1,00 frente a tu mediana/.test(x), '… y cada pieza, frente a las de su cuenta');
    x = await con('todo'); ok(/^7\.?700$/.test(vistas(x) || ''), '… y «Todas» las suma (' + vistas(x) + ')');
    datos.metricas = async () => ({ cuenta: null, piezas: [], cuentas: [] }); x = await con('todo'); ok(/actualiza mis métricas/.test(x), 'sin datos: dice cómo subirlas');
    datos.metricas = lee0; await con('todo'); }
  h = await ver('#/metricas');
  // la ficha publicada: «Resultados»
  const pub = p.find(x => x.fase === 'publicado');
  h = await ver('#/pieza/' + pub.id);
  ok(/class="blk resultados"/.test(h) && /A 7 días/.test(h) && /href="#\/metricas"/.test(h), 'ficha publicada: bloque «Resultados» con sus cifras');
  const idea = p.find(x => x.fase === 'idea');
  ok(!/class="blk resultados"/.test(await ver('#/pieza/' + idea.id)), 'una idea no tiene «Resultados»');
  // sin datos todavía
  const orig = datos.metricas; datos.metricas = async () => ({ cuenta: null, piezas: [] }); S.metr = null;
  h = await ver('#/metricas');
  ok(/Todavía sin datos/.test(h) && !/class="kpis"/.test(h), 'sin datos: lo dice, sin cifras a cero');
  ok(/Todavía sin datos\. Las cifras llegan/.test(await ver('#/pieza/' + pub.id)), 'ficha publicada sin cifras: «Todavía sin datos»');
  datos.metricas = orig; S.metr = null;
  // Ayman: con «ver todas», la ve; sin, ni pestaña ni bloque
  await entra('u-ayman'); S.metr = null;
  h = await ver('#/metricas');
  ok(/<h1>Métricas<\/h1>/.test(h) && /<nav class="tabbar"/.test(h), 'Ayman con «ver todas»: pestaña Métricas (barra de 6, letra normal)');
  await entra('u-moha'); const ma = S.miembros.find(x => x.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: false });
  await entra('u-ayman'); S.metr = null;
  h = await ver('#/metricas');
  ok(!/<h1>Métricas<\/h1>/.test(h) && !/href="#\/metricas"/.test(h.split('class="tabbar')[1] || ''), 'Ayman sin «ver todas»: sin pestaña (y #/metricas lleva al inicio)');
  const suya = S.piezas.find(x => x.asignado_a === 'u-ayman' && x.fase === 'publicado');
  if (suya) ok(!/class="blk resultados"/.test(await ver('#/pieza/' + suya.id)), 'Ayman sin «ver todas»: sin «Resultados» en su ficha');
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: true });
  await entra('u-sara'); S.metr = null;
  h = await ver('#/metricas');
  ok(!/<h1>Métricas<\/h1>/.test(h) && /<nav class="tabbar"/.test(h) && !/tabbar t7/.test(h), 'Sara: sin Métricas, y su barra de 4 con la letra normal');
  S.metr = null;
}
// ---------- 0.10.0 · quién edita cada pieza
{
  const p = await entra('u-moha');
  ok(JSON.stringify(S.editoresAuto) === JSON.stringify([{ usuario_id: 'u-moha', nombre: 'Editor automático', activo: true, persona: 'Moha', instalado: false }, { usuario_id: 'u-ayman', nombre: 'Editor automático', activo: true, persona: 'Ayman', instalado: true }]),
    'los editores automáticos del espacio (el de Moha y el de Ayman, que lo tiene en su portátil)');
  const deClaude = p.find(x => x.asignado_claude);
  let h = await ver('#/pieza/' + deClaude.id);
  const sel = (h.match(/<select class="inp" data-act-change="asignar"[\s\S]*?<\/select>/) || [''])[0];
  ok(/<optgroup label="A mano">/.test(sel) && />La edito yo</.test(sel) && />Ayman \(a mano\)</.test(sel) && /<optgroup label="Editor automático">/.test(sel)
     && /<option value="auto:u-moha" selected>Mi editor automático</.test(sel) && !/Sara/.test(sel), '«Quién edita»: la edito yo, una persona a mano o mi editor automático (sin la colaboradora)');
  ok(deClaude.editor_auto_de === 'u-moha', 'lo que edita el editor automático es del de Moha (por defecto, el del dueño)');
  const otra = p.find(x => !x.asignado_claude && x.fase !== 'publicado');
  await datos.asignar(otra.id, 'auto:u-moha'); await entra('u-moha');
  ok(S.piezas.find(x => x.id === otra.id).asignado_claude && S.piezas.find(x => x.id === otra.id).editor_auto_de === 'u-moha', 'elegir «mi editor automático»');
  await datos.asignar(otra.id, 'u-moha'); await entra('u-moha');
  ok(S.piezas.find(x => x.id === otra.id).asignado_a === 'u-moha' && !S.piezas.find(x => x.id === otra.id).asignado_claude && !S.piezas.find(x => x.id === otra.id).editor_auto_de, '«la edito yo»: a mano, sin editor automático');
  let err = null; try { await datos.asignar(otra.id, 'auto:u-sara'); } catch (e) { err = e; }
  ok(err && /Solo el dueño o un editor/.test(err.message), 'una colaboradora no tiene editor automático: no se le encarga');
  err = null; try { await datos.asignar(otra.id, 'auto:u-intruso'); } catch (e) { err = e; }
  ok(err && /no está en el espacio/.test(err.message), 'ni el de alguien de fuera del espacio');
  await datos.asignar(otra.id, null);
  // Ayman (con «ver todas») ve de quién es el editor automático; sin poder elegir
  await entra('u-ayman');
  h = await ver('#/pieza/' + deClaude.id);
  ok(/Editor automático de Moha/.test(h) && !/data-act-change="asignar"/.test(h), 'Ayman ve «Editor automático de Moha» y no elige quién edita');
  await entra('u-moha');
  const fn = fuente053.slice(fuente053.indexOf('function opcionesEditor'), fuente053.indexOf('const valorEditor'));
  ok(!/\bMac\b|ordenador de Moha/.test(fn) && /Mi editor automático/.test(fn) && /El editor automático de/.test(fn), 'los textos no suponen un Mac ni a Moha («Mi editor automático», «El editor automático de <persona>»)');
}
// ---------- 0.10.0 · revisión de «quién edita»
{
  const p = await entra('u-moha');
  // 1. pasar a una persona (o a nadie) saca la pieza de la cola; mientras se edita, no se cambia
  const g = await datos.crearPieza(S.esp.id, { titulo: 'Prueba: en la cola', canal_id: (S.canales[0] || {}).id, formato: 'reel', fase: 'grabado' });
  await datos.mandarAEditar(g.id, { estilo: 'natural' }); await entra('u-moha');
  ok(S.piezas.find(x => x.id === g.id).editar === 'pedido', '(preparación) la pieza está en la cola');
  await datos.asignar(g.id, 'u-moha'); await entra('u-moha');
  let x = S.piezas.find(y => y.id === g.id);
  ok(!x.editar && !x.asignado_claude && x.asignado_a === 'u-moha', 'pasar a «la edito yo» la saca de la cola (la misma acción)');
  let h = await ver('#/pieza/' + g.id);
  ok(!/En cola del editor automático/.test(h) && !/Corrección en cola/.test(h), '«qué toca» ya no la da por encolada');
  await datos.mandarAEditar(g.id, {}); await datos.asignar(g.id, null); await entra('u-moha');
  x = S.piezas.find(y => y.id === g.id);
  ok(!x.editar && !x.asignado_claude && !x.asignado_a, '«sin asignar» también la saca de la cola');
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  let err = null; try { await datos.asignar(enEd.pieza_id, 'u-moha'); } catch (e) { err = e; }
  ok(err && /Se está editando ahora mismo/.test(err.message), 'mientras se edita no se cambia quién edita (error claro)');
  h = await ver('#/pieza/' + enEd.pieza_id);
  ok(/data-act-change="asignar" aria-label="Quién edita" disabled/.test(h) && /cuando termine, podrás cambiar quién la edita/.test(h), 'y en la ficha el selector está apagado, con su explicación');
  // 3. «la editas tú»
  await datos.actualizarPieza(g.id, { fase: 'guion' }); await datos.asignar(g.id, 'u-moha'); await entra('u-moha');
  h = await ver('#/pieza/' + g.id);
  ok(/la editas tú/i.test(h) && !/la edita Moha/i.test(h), '«qué toca»: si la editas tú, «la editas tú» (no «la edita Moha»)');
  // 4. el mismo nombre; 5. «La edito yo» la primera
  const sel = (h.match(/<select class="inp" data-act-change="asignar"[\s\S]*?<\/select>/) || [''])[0];
  ok(/<dt>(?:(?!<\/dt>)[\s\S]){0,600}Quién edita<\/dt>/.test(h) && /<label class="f n-quien">Quién edita/.test(fuente053), '«Quién edita» en la ficha y en «Nueva pieza»');
  ok(/<optgroup label="A mano"><option value="u-moha"[^>]*>La edito yo</.test(sel), '«La edito yo», la primera');
  // 6. un editor automático que ya no está: «(no disponible)», no «Sin asignar»
  const op = window.__estudio.opcionesEditor('auto:u-fuera');
  ok(/<option value="auto:u-fuera" selected disabled>Editor automático de otra persona \(no disponible\)/.test(op) && !/value="" selected/.test(op), 'un editor automático que ya no está sale «(no disponible)»');
  // 2. «Nueva pieza»: «Quién edita» en su propia fila
  const css = _rf(new URL('../app/estilos.css', import.meta.url), 'utf8');
  ok(/\.n-quien\{display:block;width:100%\}/.test(css) && !/<div class="f2"><label class="f">Fase[\s\S]{0,400}n-asig/.test(fuente053), '«Nueva pieza»: «Quién edita» en su propia fila (no al lado de la fase)');
  await datos.borrarPieza(g.id);
}
// ---------- 0.10.1 · el vídeo en todas las fichas
{
  const p = await entra('u-moha');
  const tag = h => (h.match(/<div class="vtag">([^<]*)<\/div>/) || [])[1] || '';
  const fuente = h => (h.match(/class="vprev fv (?:vert|hor) fuente-(\w+)"/) || [])[1] || '';
  const cuenta = (h, re) => (h.match(re) || []).length;
  // 1. la vista previa del editor (la pieza que se está editando tiene la suya)
  const enEd = (await datos.editorEstado(S.esp.id)).estado;
  let h = await ver('#/pieza/' + enEd.pieza_id);
  ok(fuente(h) === 'previa' && /<video id="vp"/.test(h), '1 · la vista previa del editor, si la hay');
  // 2. la última versión editada (vídeo directo; en Drive, su vista de Drive)
  const pub = p.find(x => x.fase === 'publicado');
  h = await ver('#/pieza/' + pub.id);
  ok(fuente(h) === 'editado' && /^Versión 1/.test(tag(h)), '2 · la última versión editada, con su etiqueta');
  const nueva = async t => datos.crearPieza(S.esp.id, { titulo: t, canal_id: (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0] || {}).id, formato: 'reel' });
  const g = await nueva('Prueba vídeo: editado en Drive'), i1 = await nueva('Prueba vídeo: publicada'), nada = await nueva('Prueba vídeo: sin nada');
  await datos.subirEditado(g.id, 'https://drive.google.com/file/d/ABC123def/view', 'v1'); await entra('u-moha');
  h = await ver('#/pieza/' + g.id);
  ok(fuente(h) === 'editado' && /src="https:\/\/drive\.google\.com\/file\/d\/ABC123def\/preview"/.test(h), '2 · el editado de Drive, con /preview');
  // 3. lo publicado: YouTube (sin cookies) e Instagram (tarjeta con el enlace, sin script)
  await datos.actualizarPieza(i1.id, { publicado_url: 'https://www.youtube.com/shorts/AbCdEfGhIjK' }); await entra('u-moha');
  h = await ver('#/pieza/' + i1.id);
  ok(fuente(h) === 'publicado' && /src="https:\/\/www\.youtube-nocookie\.com\/embed\/AbCdEfGhIjK"/.test(h) && tag(h) === 'Publicado en YouTube' && /class="vprev fv vert/.test(h), '3 · publicado en YouTube (Short): reproductor sin cookies, en vertical');
  await datos.actualizarPieza(i1.id, { publicado_url: 'https://www.instagram.com/reel/DgABC123/' }); await entra('u-moha');
  h = await ver('#/pieza/' + i1.id);
  ok(fuente(h) === 'publicado' && /Ver en Instagram/.test(h) && !/<iframe[^>]*instagram/.test(h) && !/<script/.test(h.split('class="fvideo')[1] || ''), '3 · publicado en Instagram: tarjeta con «Ver en Instagram», sin incrustar ni scripts');
  await datos.actualizarPieza(i1.id, { publicado_url: null });
  // 4. el bruto en Drive
  await datos.subirBruto(i1.id, 'https://drive.google.com/file/d/BRUTO987/view'); await entra('u-moha');
  h = await ver('#/pieza/' + i1.id);
  ok(fuente(h) === 'bruto' && tag(h) === 'Bruto' && /drive\.google\.com\/file\/d\/BRUTO987\/preview/.test(h), '4 · el bruto (Drive), con la etiqueta «Bruto»');
  // 5. nada: sin bloque de vídeo
  await entra('u-moha'); h = await ver('#/pieza/' + nada.id);
  ok(!/class="vprev fv/.test(h), '5 · sin nada, sin vídeo (lo de siempre)');
  const car = p.find(x => x.formato === 'carrusel');
  ok(!/class="vprev fv/.test(await ver('#/pieza/' + car.id)), 'un carrusel no enseña vídeo');
  // móvil: arriba del resumen, sin ids repetidos (los de «Corregir aquí» son los de Edición)
  h = await ver('#/pieza/' + pub.id);
  ok(/class="blk fvideo fvideo-res"/.test(h) && cuenta(h, /id="vv"/g) <= 1 && cuenta(h, /id="vp"/g) <= 1 && cuenta(h, /id="vf"/g) <= 1, 'en el móvil, el vídeo arriba del resumen y sin ids repetidos');
  // permisos: Ayman sin «ver todas» no abre lo ajeno (ni su vídeo)
  const ma = S.miembros.find(x => x.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: false });
  await entra('u-ayman'); h = await ver('#/pieza/' + i1.id);
  ok(!/drive\.google\.com\/file\/d\/BRUTO987/.test(h) && !S.piezas.some(x => x.id === i1.id), 'quien no puede ver la pieza no ve su vídeo');
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: true });
  for (const x of [g, i1, nada]) await datos.borrarPieza(x.id);
  // CSP: solo los dominios justos
  const idx = _rf(new URL('../app/index.html', import.meta.url), 'utf8');
  const fs = (idx.match(/frame-src ([^;]+);/) || [])[1] || '';
  ok(fs.trim() === 'https://drive.google.com https://www.youtube-nocookie.com' && /script-src 'self';/.test(idx), 'CSP: frame-src solo Drive y YouTube sin cookies; ningún script de fuera');
}
// ---------- 0.11.0 · estilos de edición (E1): pestaña, ficha del estilo y selector en cada pieza
{
  const p = await entra('u-moha');
  ok(S.estilos.length >= 7 && S.estilos.every(e => ['vertical', 'largo'].includes(e.formato)), `los estilos del espacio (${S.estilos.length}, de prueba e inventados)`);
  const claves = S.estilos.filter(e => e.formato === 'vertical').map(e => e.clave);
  ok(['natural', 'lista', 'clon', 'testimonio', 'pizarra'].every(k => claves.includes(k)), 'los verticales conservan las claves de siempre (natural, lista, clon, testimonio, pizarra)');
  let h = await ver('#/estilos');
  ok(/<h1>Estilos de edición<\/h1>/.test(h) && /class="gsec vertical"/.test(h) && /class="gsec largo"/.test(h), 'la pestaña «Estilos»: dos apartados, Vertical y Largo');
  ok((h.match(/class="gcard vertical"/g) || []).length === claves.length && /class="gcard largo"/.test(h) && /class="media v no-ej "/.test(h), 'cada estilo es una tarjeta, con su aspecto según el formato');
  ok(/class="canal-txt">@mohadietista · Instagram</.test(h) && /class="afinado"/.test(h) && /Sin ejemplo todavía/.test(h), 'la tarjeta dice cuántas reglas ha aprendido y de qué canal es el de por defecto');
  ok(/class="tb[^"]*tb-ancho"[^>]*title="Estilos"/.test(h), 'en el menú lateral del ordenador (en el móvil, desde Ajustes)');
  ok(/class="fila ag-fila ajustes-estilos" href="#\/estilos\?desde=ajustes"/.test(await ver('#/ajustes')), 'en Ajustes, la entrada «Estilos de edición» (la que se ve en el móvil)');
  h = await ver('#/estilos/natural');
  ok(/class="est-nombre">Natural</.test(h) && /<section class="desp" data-desp="montaje">/.test(h) && /<h5>Subtítulos<\/h5>/.test(h) && /<h5>Cierre<\/h5>/.test(h), 'la ficha del estilo: «Cómo se edita» en bloques (Plano, Subtítulos…), en un desplegable cerrado');
  ok(/data-desp="reglas"/.test(h) && /<ol class="reglas-tl">/.test(h) && /<q>se ven demasiado pequeños<\/q>/.test(h), 'y «Reglas aprendidas», en línea de tiempo con su fecha y la frase de Moha');
  ok(/data-act="estilo-defecto"/.test(h), 'el dueño elige ahí de qué canal es el estilo por defecto');
  ok(/Ese estilo no está disponible|<h1>Estilos de edición/.test(await ver('#/estilos/inventado')), 'un estilo que no existe (o un borrador ajeno) no rompe nada: vuelve a la galería');
  // el markdown no deja pasar HTML
  S.estilos = S.estilos.map(e => e.clave === 'pizarra' ? { ...e, secciones: { montaje: '<img src=x onerror=alert(1)> **ok**', reglas: [{ texto: '<script>x</script>', fecha: null, origen: '', cita: null }] } } : e);
  h = await ver('#/estilos/pizarra');
  ok(!/<img src=x/.test(h) && !/<script>x/.test(h) && /&lt;img/.test(h), 'el markdown escapa el HTML del archivo');
  await entra('u-moha');
  // el selector de cada pieza: solo los de su tipo, con el del canal elegido y «Ver estilo»
  const reel = p.find(x => x.formato === 'reel' && !x.estilo && x.fase !== 'publicado' && S.canales.find(c => c.id === x.canal_id && c.estilo_vertical === 'natural'));
  h = await ver('#/pieza/' + reel.id);
  const sel = (h.match(/<select class="inp" data-campo="estilo" data-estilos="vertical">([\s\S]*?)<\/select>/) || [])[1] || '';
  ok(sel && /<option value="" selected>El del canal \(Natural\)<\/option>/.test(sel) && /value="auto"/.test(sel) && /value="natural"/.test(sel) && !/divulgativo/.test(sel), 'en un reel: solo los verticales, con «El del canal (Natural)» elegido');
  ok(/Ver estilo<\/a>/.test(h) && /class="help est-ayuda"/.test(h), 'con su descripción en pequeño y «Ver estilo»');
  const largo = p.find(x => x.formato === 'largo');
  h = await ver('#/pieza/' + largo.id);
  ok(/data-estilos="largo"/.test(h) && !/value="natural"/.test((h.match(/data-estilos="largo">([\s\S]*?)<\/select>/) || [])[1] || ''), 'en un largo: solo los largos');
  const car = p.find(x => x.formato === 'carrusel');
  ok(!/data-estilos=/.test(await ver('#/pieza/' + car.id)), 'en un carrusel: ninguno');
  // guardar el estilo (lo hace el dueño) y mandar a editar con él
  await datos.actualizarPieza(reel.id, { estilo: 'lista' }); await entra('u-moha');
  h = await ver('#/pieza/' + reel.id);
  ok(/data-campo="estilo"[^>]*>[\s\S]*?<option value="lista" selected/.test(h), 'el dueño cambia el estilo de la pieza y se queda guardado');
  await datos.actualizarPieza(reel.id, { estilo: '' });
  // el estilo por defecto de un canal
  const ig = S.canales.find(c => c.plataforma === 'instagram');
  await datos.estiloPorDefecto(ig.id, 'vertical', 'lista'); await entra('u-moha');
  ok(S.canales.find(c => c.id === ig.id).estilo_vertical === 'lista', 'el dueño cambia el estilo por defecto del canal');
  let fallo = ''; try { await datos.estiloPorDefecto(ig.id, 'vertical', 'divulgativo'); } catch (e) { fallo = e.message; }
  ok(/no es de ese formato/.test(fallo), 'no deja poner un estilo largo como vertical');
  await datos.estiloPorDefecto(ig.id, 'vertical', 'natural');
  // roles: el editor con «ver todas» la ve; el colaborador no (ve el estilo de la pieza, sin enlace)
  await entra('u-ayman');
  ok(/<h1>Estilos de edición<\/h1>/.test(await ver('#/estilos')), 'el editor con «ver todas» ve la pestaña');
  fallo = ''; try { await datos.estiloPorDefecto(ig.id, 'vertical', 'lista'); } catch (e) { fallo = e.message; }
  ok(/Solo el dueño/.test(fallo), 'y no elige el estilo de un canal');
  await entra('u-sara');
  h = await ver('#/estilos');
  ok(!/<h1>Estilos de edición<\/h1>/.test(h) && !/title="Estilos"/.test(h), 'el colaborador no tiene la pestaña');
  await entra('u-moha');
  const fuenteApp = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(!/ESTILOS\.map\(/.test(fuenteApp), 'ya no se usa la lista fija de estilos (solo de reserva, si aún no hay ninguno)');
}
// ---------- 0.11.0 · revisión: con qué estilo se edita, dónde se elige y quién lo ve
{
  const p = await entra('u-moha');
  const reel = p.find(x => x.formato === 'reel' && !x.estilo && x.fase !== 'publicado' && S.canales.find(c => c.id === x.canal_id && c.estilo_vertical === 'natural'));
  const panelDe = (h, k) => (h.split(`data-panel="${k}"`)[1] || '').split('data-panel="')[0];
  let h = await ver('#/pieza/' + reel.id);
  ok(/data-campo="estilo"/.test(panelDe(h, 'edicion')) && !/data-campo="estilo"/.test(panelDe(h, 'guion')), '7 · el selector está en Edición, no al final del guion');
  ok(/<span class="rt">Estilo de edición<\/span><p class="rtx">Natural \(el del canal\)<\/p>/.test(h), '7 · y su nombre, en «Lo esencial»');
  ok((h.match(/data-estilos="vertical"/g) || []).length === 1, 'un solo selector de estilo en la ficha (el de «Mandar a editar» usa el mismo)');
  // 2 · «Que lo decida el editor» se puede elegir aunque el canal tenga uno
  await datos.actualizarPieza(reel.id, { estilo: 'auto' }); await entra('u-moha');
  h = await ver('#/pieza/' + reel.id);
  ok(/<option value="auto" selected>Que lo decida el editor<\/option>/.test(h) && /<p class="rtx">Lo decide el editor<\/p>/.test(h), '2 · «Que lo decida el editor» se guarda como «auto» y se queda elegido');
  await datos.actualizarPieza(reel.id, { estilo: '' }); await entra('u-moha');
  ok(/<option value="" selected>El del canal/.test(await ver('#/pieza/' + reel.id)), '2 · vacío vuelve a ser «el del canal»');
  // 9 · publicadas: solo lectura y solo si se guardó (nunca el del canal)
  const pub = p.find(x => x.fase === 'publicado' && ['reel', 'clip'].includes(x.formato));
  h = await ver('#/pieza/' + pub.id);
  ok(pub.estilo === 'lista' && /<b>Lista<\/b>/.test(h) && !/data-campo="estilo"/.test(h), '4 · el modo de prueba trae una publicada con su estilo guardado, de solo lectura');
  await datos.actualizarPieza(pub.id, { estilo: '' }); await entra('u-moha');
  h = await ver('#/pieza/' + pub.id);
  ok(!/data-campo="estilo"/.test(h) && !/class="blk est-pieza/.test(h) && !/<span class="rt">Estilo de edición/.test(h), '9 · publicada sin estilo guardado: no se enseña ninguno (ni el del canal)');
  await datos.actualizarPieza(pub.id, { estilo: 'lista' }); await entra('u-moha');
  h = await ver('#/pieza/' + pub.id);
  ok(!/data-campo="estilo"/.test(h) && /class="blk est-pieza vertical"/.test(h) && /<b>Lista<\/b>/.test(h), '9 · publicada con estilo guardado: se ve, sin poder cambiarlo');
  await datos.actualizarPieza(pub.id, { estilo: '' });
  // 3 · el canal, con su plataforma si hay dos con el mismo nombre
  const dupl = S.canales.filter(c => c.nombre === '@mohadietista').length > 1;
  h = await ver('#/estilos/natural');
  ok(!dupl || /@mohadietista · Instagram/.test(h), '3 · «@mohadietista · Instagram»: los canales con el mismo nombre se distinguen');
  // 5 · «Nueva pieza» no enlaza al estilo (se abría detrás de la ventana)
  const fApp = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(/selectorEstilo\(\$\('#n-formato', el\)\.value, canalSel\(\), antes, \{ id: 'estilo-n', enlace: false \}\)/.test(fApp), '5 · «Nueva pieza», sin «Ver estilo»');
  // 6 · móvil: «Vertical | Largo» arriba para saltar
  h = await ver('#/estilos');
  ok(/class="est-saltos"/.test(h) && /data-act="estilos-ir" data-a="vertical"/.test(h) && /id="est-largo"/.test(h), '6 · «Vertical | Largo» para saltar de uno a otro');
  // 10 · el origen de la regla sin la fecha repetida; Ajustes una sola vez y con vuelta atrás
  h = await ver('#/estilos/natural');
  ok(/<div class="regla-meta"><b>[^<]+<\/b><span>Reel de prueba<\/span>/.test(h) && !/<div class="regla-meta">[^]*?<span>[^<]*\d{2}-\d{2}-\d{4}/.test(h), '10 · el origen de cada regla, sin la fecha que ya sale arriba');
  h = await ver('#/ajustes');
  ok((h.match(/Estilos de edición/g) || []).length === 1 && /href="#\/estilos\?desde=ajustes"/.test(h), '10 · en Ajustes, «Estilos de edición» una sola vez');
  ok(/data-act="atras"/.test(await ver('#/estilos?desde=ajustes')) && !/data-act="atras"/.test(await ver('#/estilos')), '10 · entrando desde Ajustes, con flecha para volver');
  // 8 · el editor sin «ver todas» abre (solo leer) el estilo de sus piezas, y no los demás
  const ma = S.miembros.find(x => x.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: false });
  await entra('u-ayman');
  const suya = S.piezas.find(x => ['reel', 'clip', 'largo'].includes(x.formato) && x.fase !== 'publicado');
  const clave = suya && (suya.estilo && suya.estilo !== 'auto' ? suya.estilo : (S.canales.find(c => c.id === suya.canal_id) || {})[suya.formato === 'largo' ? 'estilo_largo' : 'estilo_vertical']);
  if (clave) {
    h = await ver('#/pieza/' + suya.id);
    ok(new RegExp(`href="#/estilo/${clave}"`).test(h), '8 · en su pieza, «Ver estilo» lleva a la ficha de solo lectura');
    h = await ver('#/estilo/' + clave);
    ok(/Cómo se edita/.test(h) && /solo lectura/i.test(h) && !/data-act="estilo-defecto"/.test(h), '8 · la abre, solo para leer');
  } else ok(false, '8 · el editor tiene alguna pieza con estilo en la prueba');
  const ajena = S.estilos.find(e => e.formato === 'largo' && !S.piezas.some(x => x.formato === 'largo'));
  ok(!ajena || !/Cómo se edita/.test(await ver('#/estilo/' + ajena.clave)), '8 · un estilo que no usa ninguna de sus piezas no lo abre');
  await entra('u-moha'); await datos.cambiarPermisos(S.esp.id, ma.id, { ver_todas_las_piezas: true });
}
// ---------- 0.12.0 · gestionar estilos desde el Estudio (paso E-G): cada acción es una petición al ordenador
{
  const p = await entra('u-moha');
  const pedir = (acc, clave, d) => datos.pedirEstilo(S.esp.id, acc, clave, d);
  const hacer = async () => { datos.hacerPeticionesDemo(); await entra('u-moha'); };
  let h = await ver('#/estilos');
  ok(/data-act="estilo-crear"/.test(h) && /Crear estilo/.test(h), 'el dueño tiene «Crear estilo»');
  // crear: queda pendiente, se ve en marcha y acaba en borrador (fuera de los selectores)
  await pedir('crear', null, { formato: 'vertical', nombre: 'Ritmo rápido', videos: ['https://www.youtube.com/shorts/AbC123'], nota: 'el ritmo' });
  await entra('u-moha'); h = await ver('#/estilos');
  ok(/class="blk est-pets"/.test(h) && /<b>Crear estilo<\/b> «Ritmo rápido»/.test(h) && /Pendiente/.test(h), 'la petición se ve en «En marcha y recientes», pendiente');
  await hacer(); h = await ver('#/estilos');
  const borr = S.estilos.find(e => e.nombre === 'Ritmo rápido');
  ok(borr && borr.estado === 'borrador' && /class="gsec borradores"/.test(h) && /Ver el borrador/.test(h), 'acaba en «Borradores», con «Ver el borrador»');
  const reel = p.find(x => x.formato === 'reel' && x.fase !== 'publicado');
  ok(!new RegExp(`value="${borr.clave}"`).test(await ver('#/pieza/' + reel.id)), 'un borrador no se puede elegir en las piezas');
  h = await ver('#/estilos/' + borr.clave);
  ok(/Todavía no se puede elegir/.test(h) && /data-act="estilo-aprobar"/.test(h) && /data-act="estilo-mejorar"/.test(h), 'su ficha dice que es borrador y deja aprobarlo');
  await pedir('aprobar', borr.clave, {}); await hacer();
  ok(S.estilos.find(e => e.clave === borr.clave).estado === 'activo' && new RegExp(`value="${borr.clave}"`).test(await ver('#/pieza/' + reel.id)), 'aprobado, ya se elige en las piezas');
  // cambiar nombre (misma clave), editar y duplicar
  await pedir('renombrar', 'natural', { nombre: 'Natural de siempre' });
  await entra('u-moha'); h = await ver('#/estilos/natural');
  ok(/data-act="estilo-renombrar"[^>]*disabled/.test(h) && /<b>Cambiar nombre<\/b>/.test(h), 'mientras hay un cambio en marcha, los botones del estilo esperan');
  let fallo = ''; try { await pedir('archivar', 'natural', {}); } catch (e) { fallo = e.message; }
  ok(/Ya hay un cambio en marcha/.test(fallo), 'y no se pide otro cambio a la vez');
  await hacer();
  ok(S.estilos.find(e => e.clave === 'natural').nombre === 'Natural de siempre', '«Cambiar nombre»: el nombre nuevo, con la misma clave');
  await pedir('editar', 'natural', { descripcion: 'A cámara, versión nueva.', montaje: '- Subtítulos más grandes.' }); await hacer();
  h = await ver('#/estilos/natural');
  ok(/A cámara, versión nueva\./.test(h) && /Subtítulos más grandes/.test(h), '«Editar»: la descripción y «Cómo se edita» nuevos');
  await pedir('duplicar', 'natural', { nombre: 'Natural con zooms' }); await hacer();
  ok(S.estilos.some(e => e.nombre === 'Natural con zooms' && e.clave !== 'natural' && e.estado === 'activo'), '«Duplicar»: una copia con otro nombre y otra clave');
  // archivar y recuperar: sale de los selectores; la pieza que lo usaba, con el del canal
  await datos.actualizarPieza(reel.id, { estilo: 'lista' });
  await pedir('archivar', 'lista', {}); await hacer();
  h = await ver('#/estilos');
  ok(/class="blk plegable est-arch"/.test(h) && /data-act="estilo-recuperar" data-clave="lista"/.test(h) && !/class="gcard vertical" href="#\/estilos\/lista"/.test(h), '«Archivar»: pasa a «Archivados», con «Recuperar»');
  h = await ver('#/pieza/' + reel.id);
  const selR = (h.match(/data-campo="estilo" data-estilos="vertical">([\s\S]*?)<\/select>/) || [])[1] || '';
  const defR = (S.canales.find(c => c.id === reel.canal_id) || {}).estilo_vertical;
  ok(!/value="lista"/.test(selR) && (defR ? /<option value="" selected>El del canal/.test(selR) : /<option value="" selected>Que lo decida el editor/.test(selR)), 'la pieza que lo usaba se queda con el estilo de su canal');
  await pedir('recuperar', 'lista', {}); await hacer();
  ok(S.estilos.find(e => e.clave === 'lista').estado === 'activo', '«Recuperar»: vuelve');
  await datos.actualizarPieza(reel.id, { estilo: '' });
  // mejorar con vídeos: propuesta con qué cambia, y aceptarla
  await pedir('mejorar', 'divulgativo', { videos: ['https://www.tiktok.com/@x/video/1'] }); await hacer();
  h = await ver('#/estilos/divulgativo');
  ok(/class="blk est-prop"/.test(h) && /class="df df-mas"/.test(h) && /data-act="estilo-aceptar"/.test(h) && /data-act="estilo-descartar"/.test(h), '«Mejorar con vídeos»: la propuesta, con lo que entra en verde, y «Aceptar» o «Descartar»');
  const prop = S.peticiones.find(x => x.accion === 'mejorar');
  await pedir('aceptar', 'divulgativo', { peticion: prop.id }); await hacer();
  h = await ver('#/estilos/divulgativo');
  ok(!/class="blk est-prop"/.test(h) && /Zoom suave en cada idea clave/.test(h), 'al aceptar, el estilo cambia y la propuesta desaparece');
  fallo = ''; try { await pedir('aceptar', 'divulgativo', { peticion: prop.id }); } catch (e) { fallo = e.message; }
  ok(/ya está decidida/.test(fallo), 'no se acepta dos veces');
  // lo que no vale
  fallo = ''; try { await pedir('crear', null, { formato: 'vertical', nombre: 'Malo', videos: ['https://ejemplo.com/x.mp4'] }); } catch (e) { fallo = e.message; }
  ok(/YouTube, Instagram, TikTok o Google Drive/.test(fallo), 'solo enlaces de YouTube, Instagram, TikTok o Google Drive (o la carpeta de Drive)');
  fallo = ''; try { await pedir('crear', null, { formato: 'vertical', nombre: 'Malo', carpeta: '../fuera' }); } catch (e) { fallo = e.message; }
  ok(!!fallo, 'una carpeta de Drive con «..» no vale');
  await entra('u-ayman');
  h = await ver('#/estilos/natural');
  ok(!/data-act="estilo-crear"/.test(await ver('#/estilos')) && !/data-act="estilo-renombrar"/.test(h) && !S.peticiones.length, 'el editor ve los estilos, pero ni los gestiona ni ve las peticiones');
  fallo = ''; try { await pedir('archivar', 'natural', {}); } catch (e) { fallo = e.message; }
  ok(/Solo el dueño/.test(fallo), 'y si lo intenta, no puede');
  await entra('u-moha');
}
// ---------- 0.12.0 · retoques del revisor de E1
{
  await entra('u-moha');
  let h = await ver('#/ajustes');
  ok(/class="ag-tit">[\s\S]*?Este espacio<\/h2>[\s\S]*?class="fila ag-fila ajustes-estilos"/.test(h) && (h.match(/Estilos de edición/g) || []).length === 1, '1 · en Ajustes, dentro de «Este espacio», la fila «Estilos de edición» una vez');
  h = await ver('#/estilos');
  ok(/class="canal-txt">@mohadietista · Instagram</.test(h) && /class="tag def">[^]*?Por defecto en @mohadietista · Instagram</.test(await ver('#/estilos/natural')), '2 · el canal por defecto, siempre con la plataforma');
  // 3 · publicada: el bruto, solo el dueño
  const p = S.piezas.find(x => x.asignado_a === 'u-ayman' && x.formato !== 'carrusel' && x.editar !== 'editando');
  if (p) {
    const fase0 = p.fase;
    await datos.actualizarPieza(p.id, { fase: 'publicado' });
    await entra('u-ayman');
    h = await ver('#/pieza/' + p.id);
    ok(!/id="bruto"/.test(h), '3 · en una publicada, el editor no puede cambiar el enlace del bruto');
    let fallo = ''; try { await datos.subirBruto(p.id, 'https://drive.google.com/file/d/OTRO/view'); } catch (e) { fallo = e.message; }
    ok(/No puedes subir el bruto/.test(fallo), '3 · y si lo intenta, no puede');
    await entra('u-moha'); await datos.actualizarPieza(p.id, { fase: fase0 });
  } else ok(false, '3 · la prueba necesita una pieza del editor');
  await entra('u-moha');
}
// ---------- 0.12.0 · Estilos «Galería» (diseño A): tarjetas con vídeo, ficha con lo esencial y desplegables cerrados
{
  await entra('u-moha');
  const ejemplos0 = datos.ejemplosEstilos, ejemplosP = { natural: [{ url: 'https://wewmxwjcamoeidnjggwn.supabase.co/storage/v1/object/sign/estilos-ejemplos/a.mp4?token=x', poster: 'https://wewmxwjcamoeidnjggwn.supabase.co/p.jpg', titulo: 'La mejor receta de roscón', detalle: '20 dic' },
    { url: 'https://wewmxwjcamoeidnjggwn.supabase.co/b.mp4', poster: '', titulo: '', detalle: '18 dic' }] };
  datos.ejemplosEstilos = async () => ejemplosP;   // 0.20.0: llegan de la memoria, detrás
  let h = await ver('#/estilos');
  ok(/<video src="https:\/\/wewmxwjcamoeidnjggwn\.supabase\.co[^"]*" poster="[^"]+" muted loop playsinline/.test(h) && !/<video[^>]*autoplay/.test(h) && /data-act="estilo-play"/.test(h), 'la tarjeta con su vídeo de ejemplo (sin sonido, con póster) que no se reproduce solo: botón de play (0.12.1)');
  ok(/class="sello">[^]*?La mejor receta de roscón</.test(h), 'el sello dice de qué pieza sale');
  ok(/class="gcard vertical" href="#\/estilos\/natural">[^]*?class="ln clamp2">A cámara, con una edición que casi no se nota\.</.test(h) && /class="cu clamp2">Cuándo: Rankings/.test(h), 'en la tarjeta, una línea y «Cuándo», sin textos largos');
  ok(/data-act="estilo-crear"[^>]*>[^]*?Crear estilo/.test(h) && /class="gnuevo"/.test(h), '«Crear estilo» arriba a la derecha y como tarjeta en Largo');
  h = await ver('#/estilos/natural');
  ok(/class="det vertical"><div class="izq"><div class="media v ">/.test(h) && /<span class="chip">Plano fijo<\/span>/.test(h), 'la ficha: el vídeo a un lado y los rasgos como etiquetas');
  ok(/class="afinado"[^]*?reglas · última/.test(h) && /data-act="estilo-usar"/.test(h) && /data-act="estilo-mejorar"/.test(h) && /data-act="estilo-renombrar"/.test(h) && /data-act="estilo-duplicar"/.test(h) && /data-act="estilo-archivar"/.test(h) && /data-act="estilo-menu"/.test(h),
    'lo esencial a la vista: afinado con la última regla, «Usar en canal», «Mejorar con vídeos» y el resto (en el móvil, en «···»)');
  const accs = h.match(/<section class="desp[^"]*" data-desp="(\w+)">/g) || [];
  ok(accs.length === 4 && accs.every(x => x.startsWith('<section class="desp"')) && (h.match(/class="desp-b" inert>/g) || []).length === 4, 'cuatro desplegables, cerrados al entrar (Cómo se edita, Reglas, Vídeos de ejemplo, Canales)');
  ok(/data-desp="montaje">[^]*?class="res">\d+ apartados? · \w/.test(h) && /data-desp="ejemplos">[^]*?class="res">2 vídeos</.test(h) && /data-desp="canales">[^]*?class="res">Por defecto en @mohadietista · Instagram</.test(h), 'cada uno con su resumen en la cabecera');
  ok(/class="sw" data-act="estilo-defecto"[^>]*aria-pressed="true"/.test(h), 'en «Canales que lo usan», el dueño lo pone o lo quita por defecto');
  ok(/<div class="cap"><b>La mejor receta de roscón<\/b><span>20 dic<\/span><\/div>/.test(h) && /<div class="cap"><span>18 dic<\/span><\/div>/.test(h), 'en «Vídeos de ejemplo», cada uno con el título de su pieza (o sin título, nunca el del archivo)');
  S.acc = { 'natural:reglas': true };
  h = await ver('#/estilos/natural');
  ok(/<section class="desp open" data-desp="reglas">/.test(h) && /aria-expanded="true"/.test(h) && !/data-desp="reglas">[^]*?class="desp-b" inert/.test(h.split('data-desp="ejemplos"')[0]), 'un desplegable abierto se queda abierto al volver a pintar');
  S.acc = {};
  h = await ver('#/estilos/divulgativo');
  ok(/class="det largo">/.test(h) && /Sin ejemplo todavía/.test(h), 'un largo, con el vídeo arriba; sin ejemplo, «Sin ejemplo todavía»');
  await entra('u-ayman');
  h = await ver('#/estilos/natural');
  ok(!/data-act="estilo-usar"|data-act="estilo-mejorar"|class="sw"/.test(h) && /class="pill ok">Por defecto</.test(h), 'el editor la ve sin acciones ni interruptores');
  const fApp = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(/Analizar vídeos/.test(fApp) && /Paso 1 de 2/.test(fApp) && /data-tipo data-f="largo"/.test(fApp) && /data-ref-mas/.test(fApp), '«Crear estilo» como en el diseño: tipo, nombre, de 1 a 5 vídeos, nota y «Analizar vídeos»');
  const idx = _rf(new URL('../app/index.html', import.meta.url), 'utf8');
  ok(/img-src 'self' data: blob: https:\/\/wewmxwjcamoeidnjggwn\.supabase\.co;/.test(idx), 'CSP: los pósteres firmados de Supabase se pueden ver');
  await entra('u-moha'); datos.ejemplosEstilos = ejemplos0;
}
// ---------- 0.12.0 · «cuaderno» ya no es un estilo: una pieza que aún lo diga se ve con el «Cuaderno de dietista» (divulgativo)
{
  await entra('u-moha');
  const largo = S.piezas.find(x => x.formato === 'largo' && x.fase !== 'publicado');
  await datos.actualizarPieza(largo.id, { estilo: 'cuaderno' }); await entra('u-moha');
  const h = await ver('#/pieza/' + largo.id);
  ok(/data-campo="estilo" data-estilos="largo">[^]*?<option value="divulgativo" selected>/.test(h), 'una pieza con «cuaderno» sale con el estilo «divulgativo» elegido');
  await datos.actualizarPieza(largo.id, { estilo: '' }); await entra('u-moha');
}
// ---------- 0.12.0 · revisión de la Galería: lo que pidió el revisor
{
  await entra('u-moha');
  let h = await ver('#/estilos');
  ok(/<video src="demo\/muestra-vertical\.mp4" poster="demo\/muestra-vertical\.jpg" muted loop playsinline/.test(h) && /<video src="demo\/muestra-largo\.mp4"/.test(h), 'el modo de prueba trae clips inventados en 3 estilos (para poder revisarlo)');
  ok(!/<h1>Natural<\/h1>/.test(await ver('#/estilos/natural')) && /<h1>Estilos<\/h1>/.test(await ver('#/estilos/natural')) && (await ver('#/estilos/natural')).split('Cuaderno de dietista').length >= 1, 'en la ficha, arriba solo «‹ Estilos»; el nombre, una vez');
  h = await ver('#/estilos/natural');
  ok(!/Ver estilo<\/a>/.test(h), 'dentro de la ficha no hay «Ver estilo»');
  ok(/'Enlace o carpeta de Drive' : 'Enlace del vídeo'/.test(_rf(new URL('../app/app.js', import.meta.url), 'utf8')), 'el campo del enlace, con un texto corto');
  // 9 · archivar dice qué canales pierden el estilo por defecto y recuperarlo se lo devuelve
  const ig = S.canales.find(c => c.plataforma === 'instagram');
  await datos.estiloPorDefecto(ig.id, 'vertical', 'lista'); await entra('u-moha');
  const fApp = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(/deja de ser el estilo por defecto en \$\{def\.join\(', '\)\}/.test(fApp) && /otra vez a ser el estilo por defecto en \$\{volveran\.join/.test(fApp), '9 · el aviso de archivar nombra los canales; el de recuperar, a cuáles vuelve');
  await datos.pedirEstilo(S.esp.id, 'archivar', 'lista', {}); datos.hacerPeticionesDemo(); await entra('u-moha');
  ok(!S.canales.find(c => c.id === ig.id).estilo_vertical && (S.peticiones.find(x => x.accion === 'archivar').resultado.canales || []).some(c => c.id === ig.id), '9 · al archivar, se apunta de qué canales era el de por defecto');
  await datos.pedirEstilo(S.esp.id, 'recuperar', 'lista', {}); datos.hacerPeticionesDemo(); await entra('u-moha');
  ok(S.canales.find(c => c.id === ig.id).estilo_vertical === 'lista', '9 · y al recuperarlo vuelve a serlo');
  await datos.estiloPorDefecto(ig.id, 'vertical', 'natural');
  // 4 · solo las abiertas y como mucho 2 hechas en 24 h; el resto, plegado
  for (const nm of ['Uno', 'Dos', 'Tres']) await datos.pedirEstilo(S.esp.id, 'duplicar', 'natural', { nombre: 'Copia ' + nm }).then(() => datos.hacerPeticionesDemo());
  await entra('u-moha'); h = await ver('#/estilos');
  const visibles = ((h.split('<details class="pets-antes">')[0].split('class="blk est-pets"')[1] || '').match(/<li class="pet /g) || []).length;
  ok(visibles <= 2 && /<details class="pets-antes"><summary>Ver \d+ anteriores<\/summary>/.test(h), `4 · «En marcha y recientes»: como mucho 2 hechas a la vista (${visibles}) y el resto plegado`);
  // 10 · «Mejorar con vídeos» ya decidida lo dice
  await datos.pedirEstilo(S.esp.id, 'mejorar', 'lista', { videos: ['https://youtu.be/abc'] }); datos.hacerPeticionesDemo(); await entra('u-moha');
  const pm = S.peticiones.find(x => x.accion === 'mejorar' && x.clave === 'lista');
  await datos.pedirEstilo(S.esp.id, 'descartar', 'lista', { peticion: pm.id }); datos.hacerPeticionesDemo(); await entra('u-moha');
  h = await ver('#/estilos/lista');
  ok(/Propuesta descartada/.test(h) && !/acéptala o descártala/.test(h), '10 · una propuesta ya decidida dice «Propuesta descartada» (o aceptada)');
  // 7 · un largo en «Borradores» va en su rejilla de largos
  await datos.pedirEstilo(S.esp.id, 'crear', null, { formato: 'largo', nombre: 'Largo de prueba', videos: ['https://youtu.be/xyz'] }); datos.hacerPeticionesDemo(); await entra('u-moha');
  h = await ver('#/estilos');
  ok(/class="gsec borradores"[^]*?<div class="ggrid l"><a class="gcard largo borrador"/.test(h), '7 · un largo en «Borradores», con su forma de largo');
  // 5 · en un largo, lo esencial (con las acciones) va antes del vídeo
  h = await ver('#/estilos/divulgativo');
  ok(h.indexOf('data-act="estilo-usar"') > 0 && h.indexOf('data-act="estilo-usar"') < h.indexOf('<div class="izq">'), '5 · en un largo, las acciones antes del vídeo (a la vista sin bajar)');
}
// ---------- 0.12.2 · instrucciones para la IA: las del espacio (el dueño) y «Sobre mí» (cada persona)
{
  await entra('u-moha');
  let h = await ver('#/ajustes');
  ok(/id="ia-espacio"/.test(h) && /data-act="guardar-instr-ia"/.test(h) && /id="ia-yo"/.test(h), 'el dueño escribe las instrucciones del espacio y las suyas');
  await datos.guardarInstruccionesIA(S.esp.id, 'Dos piezas al día si se puede.'); await datos.guardarSobreMi('Háblame de tú.');
  await entra('u-ayman'); h = await ver('#/ajustes');
  ok(!/id="ia-espacio"/.test(h) && /class="texto ia-leer">Dos piezas al día si se puede\.</.test(h), 'el editor las lee, sin poder cambiarlas');
  ok(/id="ia-yo"/.test(h) && !/Háblame de tú/.test(h), '«Sobre mí» de otra persona no se ve; el suyo sí se puede escribir');
  let fallo = ''; try { await datos.guardarInstruccionesIA(S.esp.id, 'otra'); } catch (e) { fallo = e.message; }
  ok(/Solo el dueño/.test(fallo), 'y si lo intenta, no puede');
  await datos.guardarSobreMi('Edito en Premiere.');
  await entra('u-moha'); h = await ver('#/ajustes');
  ok(/Háblame de tú\./.test(h) && !/Edito en Premiere/.test(h), 'cada uno ve solo el suyo');
  await datos.guardarInstruccionesIA(S.esp.id, ''); await datos.guardarSobreMi('');
  await entra('u-sara'); h = await ver('#/ajustes');
  ok(!/ia-instr/.test(h), 'sin instrucciones del espacio, al colaborador no le sale el apartado');
  await entra('u-moha');
}
// ---------- 0.13.4 · «Corregir aquí» debajo del vídeo hasta que se aprueba; después «Editar»; publicada, nada
{
  let p = await entra('u-moha');
  const canal = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const nueva = async (fase, extra = {}) => { const x = await datos.crearPieza(S.esp.id, { canal_id: canal, titulo: 'Corregir ' + fase, fase, formato: 'reel' }); return x; };
  const fuenteApp = (await import('node:fs')).readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  // con el bruto en Drive y sin editar: el botón sin minuto (la vista de Drive no lo deja leer) y se manda a editar con las indicaciones
  const g = await nueva('grabado'); await datos.subirBruto(g.id, 'https://drive.google.com/file/d/brutoCorregir/view');
  let h = await ver('#/pieza/' + g.id);
  const bajo = h.slice(h.indexOf('<section class="blk fvideo">'));
  ok(/<button class="btn primary btn-corr" id="btn-corr" data-act="corregir-aqui">/.test(bajo) && !/min-pill/.test(bajo.slice(0, bajo.indexOf('</section>'))) && /no se puede leer el minuto/.test(bajo),
    'grabado con el bruto en Drive: «Corregir aquí» debajo del vídeo, sin minuto (se escribe en cada corrección)');
  let err = ''; try { await datos.corregir(g.id, [{ minuto: 5, texto: 'x' }]); } catch (e) { err = e.message; }
  ok(/ninguna versión editada/.test(err), 'sin versión editada no se corrige: van a las indicaciones y se manda a editar');
  // para revisar, con vídeo directo: botón con el minuto vivo y «Aprobar»
  const r = await nueva('grabado'); await datos.subirEditado(r.id, 'https://ejemplo.test/editado.mp4', 'v1').catch(() => {});
  await datos.listoParaRevisar(r.id).catch(() => {});
  p = await entra('u-moha'); const rr = S.piezas.find(x => x.id === r.id);
  h = await ver('#/pieza/' + r.id);
  ok(rr.fase === 'para_revisar' && /data-act="corregir-aqui"><svg[^]*?<span>Corregir aquí<\/span><span class="min-pill" id="min-vivo">0:00<\/span>/.test(h) && /data-act="aprobar"/.test(h),
    'para revisar: «Corregir aquí · 0:00» con el minuto en su pastilla, y «Aprobar»');
  ok(h.indexOf('id="btn-corr"') > h.indexOf('<video id="vv"') && (h.indexOf('class="vlinks bajo"') < 0 || h.indexOf('class="vlinks bajo"') > h.indexOf('id="btn-corr"')), 'el botón va justo debajo del vídeo, y los enlaces debajo del botón');
  await datos.corregir(r.id, [{ minuto: 7, texto: 'Quita la pausa' }]);
  ok(S.piezas && (await datos.pieza(r.id)).fase === 'editando', 'mandar correcciones la vuelve a «Editando»');
  // aprobada: «Editar», que la vuelve a «Para revisar»
  const a2 = await datos.pieza(r.id); await datos.listoParaRevisar(r.id).catch(() => {}); await datos.aprobar(r.id);
  p = await entra('u-moha'); h = await ver('#/pieza/' + r.id);
  ok(!/id="btn-corr"/.test(h) && /data-act="volver-editar" data-programada="0">[^]*?Editar<\/button><span class="help">Vuelve a revisión para marcar cambios\.<\/span>/.test(h), 'aprobada: sin «Corregir aquí», con «Editar» («Vuelve a revisión para marcar cambios»)');
  err = ''; try { await datos.corregir(r.id, [{ minuto: 1, texto: 'x' }]); } catch (e) { err = e.message; }
  ok(/pulsa «Editar»/.test(err), 'aprobada: ni corregir ni mandar a editar sin pasar por «Editar»');
  ok(/case 'volver-editar': \{\s*if \(!\(await preguntar\('Vuelve a revisión para marcar cambios\.' \+ \(b\.dataset\.programada === '1' \? ' Recuerda quitarla de lo programado en Meta\.'/.test(fuenteApp), '«Editar» pregunta «Vuelve a revisión para marcar cambios» (y, si estaba programada, recuerda quitarla de Meta)');
  await datos.volverAEditar(r.id);
  ok((await datos.pieza(r.id)).fase === 'para_revisar', '«Editar» la vuelve a «Para revisar»');
  // publicada: nada
  await datos.aprobar(r.id); await datos.actualizarPieza(r.id, { fase: 'publicado' }).catch(() => {});
  const pub = await datos.pieza(r.id);
  if (pub.fase === 'publicado') { p = await entra('u-moha'); h = await ver('#/pieza/' + r.id); ok(!/id="btn-corr"/.test(h) && !/volver-editar/.test(h), 'publicada: ni «Corregir aquí» ni «Editar»'); ok(!/data-act="subir-bruto"/.test(h) && !/Solo subir/.test(h), 'publicada: en «Bruto y editado a mano», ni «Cambiar» ni «Solo subir»'); }
  err = ''; try { await datos.volverAEditar(r.id); } catch (e) { err = e.message; }
  ok(pub.fase !== 'publicado' || /publicada/.test(err), 'publicada: no se vuelve a abrir');
  ok(!/indicar-aqui|Indicar aquí/.test(fuenteApp), '«Indicar aquí» (0.13.2) ya no está');
  ok(/caja\.insertAdjacentHTML\('beforeend', filaCorr/.test(fuenteApp) && /v\.readyState >= 1 \? Math\.floor\(v\.currentTime\) : null/.test(fuenteApp), 'añadir una corrección no vuelve a pintar la ficha (el vídeo no salta) y sin vídeo cargado no se coge el minuto');
  { // con un editor a mano y sin versión editada: «Guardar indicaciones», sin quitársela
    const ay = await nueva('grabado'); await datos.subirBruto(ay.id, 'https://drive.google.com/file/d/brutoAyman/view'); await datos.asignar(ay.id, 'u-ayman');
    localStorage.setItem('estudio-corr:' + ay.id, JSON.stringify([{ minuto: 3, texto: 'Quita la pausa' }, { minuto: 9, texto: '' }]));
    await entra('u-moha'); const hA = await ver('#/pieza/' + ay.id);
    ok(/data-act="mandar-corr" data-hay-editado="0">[^]*?<span class="corr-txt">Guardar indicaciones<\/span>/.test(hA) && /para Ayman/.test(hA), 'con Ayman a mano y sin versión editada: «Guardar indicaciones» (para Ayman), no «Mandar correcciones»');
    localStorage.removeItem('estudio-corr:' + ay.id);
  }
  { const r2 = await nueva('grabado'); await datos.subirEditado(r2.id, 'https://ejemplo.test/editado2.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(r2.id).catch(() => {});
    localStorage.setItem('estudio-corr:' + r2.id, JSON.stringify([{ minuto: 3, texto: 'Uno' }, { minuto: 9, texto: '  ' }]));
    await entra('u-moha'); const hR = await ver('#/pieza/' + r2.id);
    ok(/<span class="corr-txt">Mandar correcciones \(1\)<\/span>/.test(hR), '«Mandar correcciones (N)» cuenta solo las que tienen texto'); localStorage.removeItem('estudio-corr:' + r2.id); }
  { const l = fuenteApp.split('\n').find(x => x.startsWith('const sinMd')); const sinMd = new Function('return ' + l.replace(/^const sinMd = /, '').replace(/;$/, ''))();
    ok(sinMd('Para **enseñar algo** con _pruebas_ y [guía](https://x).') === 'Para enseñar algo con pruebas y guía.' && /esc\(sinMd\(e\.descripcion\)\)/.test(fuenteApp) && /const cuandoDe = e => sinMd\(/.test(fuenteApp),
      'la descripción y el «cuándo» de los estilos, sin markdown en crudo («**enseñar algo**» → «enseñar algo»)'); }
  await entra('u-sara'); h = await ver('#/pieza/' + g.id).catch(() => '');
  ok(!/btn-corr/.test(h), 'quien no es el dueño no ve «Corregir aquí»');
  await entra('u-moha');
}
// ---------- 0.13.5 · elegir el orden de la cola: «Adelantar / Atrasar / Que sea la siguiente» en la ficha y flechas en Editor
{
  let p = await entra('u-moha');
  const canal = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const libres = [await datos.crearPieza(S.esp.id, { canal_id: canal, titulo: 'Cola 1', fase: 'grabado', formato: 'reel' }), await datos.crearPieza(S.esp.id, { canal_id: canal, titulo: 'Cola 2', fase: 'grabado', formato: 'reel' })];
  for (const x of libres) await datos.mandarAEditar(x.id);
  p = await entra('u-moha');
  let h = await ver('#/pieza/' + libres[1].id);
  ok(/class="botonera mover-cola"/.test(h) && /data-act="cola-mover" data-id="[^"]+" data-a="antes"/.test(h) && /Que sea la siguiente/.test(h) && /de las que esperan el bruto/.test(h),
    'en la ficha: su puesto en la cola, con «Adelantar», «Atrasar» y «Que sea la siguiente»');
  h = await ver('#/editor');
  ok(/Esperando el bruto[^]*?data-act="cola-mover" data-id="[^"]+" data-a="despues"/.test(h), 'en Editor, las que esperan el bruto también se ordenan con flechas');
  await entra('u-sara');
  h = await ver('#/pieza/' + libres[1].id).catch(() => '');
  ok(!/mover-cola/.test(h), 'una colaboradora no ve los botones de mover');
  await entra('u-moha');
  for (const x of libres) await datos.cancelarEdicion(x.id);
}
// ---------- 0.13.0 · Ajustes → «Mi editor automático»: instalarlo con un código, los ordenadores y quitarlos
// ---------- 0.14.0 · Ajustes → «Mi editor automático»: instalarlo con un código, los ordenadores y quitarlos
{
  await entra('u-ayman');
  let h = await ver('#/ajustes');
  ok(/class="plegable ag-plegada mi-editor"/.test(h) && /Portátil de Ayman/.test(h) && /Windows · última señal hace 4 min/.test(h) && /data-act="editor-quitar"/.test(h), 'cada uno ve sus ordenadores, con su última señal y «Quitar este ordenador»');
  ok(/data-act="editor-instalar"[^>]*>[^]*?Conseguir código de instalación/.test(h) && !/próxima versión/.test(h) && /class="descargas-editor"/.test(h) && !/Instalar en este ordenador/.test(h), '«Conseguir código de instalación», y el instalador ya descargable');
  S.codigoEditor = await datos.editorCodigo();
  h = await ver('#/ajustes');
  ok(/<b class="codigo">[A-Z2-9]{5}-[A-Z2-9]{5}<\/b>/.test(h) && /Caduca en <b class="cuenta" data-cuenta="[^"]+">(9:5\d|10:00)<\/b>/.test(h), 'el código de un solo uso, con su cuenta atrás (10 minutos)');
  ok(/data-act="editor-copiar" data-codigo="[A-Z2-9-]{11}"/.test(h) && /data-act="editor-instalar"[^>]*>[^]*?Pedir otro/.test(h) && /en tu ordenador/.test(h), '«Copiar» y «Pedir otro»; y que se usa en tu ordenador');
  await datos.editorCodigo(); await datos.editorCodigo();
  let tope = ''; try { await datos.editorCodigo(); } catch (e) { tope = e.message; }
  ok(/^Ya tienes 3 códigos sin usar/.test(tope), 'como mucho 3 códigos vivos (y el aviso no dice «Sin permiso»)');
  const fuente0140 = (await import('node:fs')).readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  const otro = await datos.editorCodigo(true);
  ok(otro.codigo && !!(await datos.editorCodigo()), '«Pedir otro» anula los que no ha usado: luego se puede pedir más');
  ok(/data-act="editor-instalar" data-otro="1"/.test(h) && /case 'editor-instalar': \{[^]*?render\(true\)[^]*?scrollIntoView/.test(fuente0140), '«Conseguir código» y «Pedir otro» no saltan arriba y enseñan el código'); 
  S.codigoEditor = { codigo: 'AAAAA-BBBBB', caduca: new Date(Date.now() - 1000).toISOString() };
  ok(!/AAAAA-BBBBB/.test(await ver('#/ajustes')), 'un código caducado ya no se enseña');
  S.codigoEditor = null;
  const o = (await datos.misOrdenadores())[0];
  await datos.quitarOrdenador(o.id);
  h = await ver('#/ajustes');
  ok(/class="miembro ordenador quitado"/.test(h) && /<span class="pill">Quitado<\/span>/.test(h) && !/data-act="editor-quitar"/.test(h), 'al quitarlo, se queda como «Quitado» (deja de valer al momento)');
  await entra('u-moha');
  ok(S.editoresAuto.find(e => e.usuario_id === 'u-ayman').activo === false && /<option value="auto:u-ayman"[^>]*disabled>El editor automático de Ayman \(sin ordenador\)/.test(window.__estudio.opcionesEditor('')),
    'sin ningún ordenador, su editor sale «(sin ordenador)» y no se elige');
  let sinOrd = ''; try { await datos.asignar(S.piezas.find(x => !x.asignado_claude && x.editar !== 'editando' && x.fase !== 'publicado').id, 'auto:u-ayman'); } catch (e) { sinOrd = e.message; }
  ok(/ningún ordenador/.test(sinOrd), '… ni se le encarga nada');
  h = await ver('#/ajustes');
  ok(/Tu ordenador principal/.test(h) && /(Funcionando|Sin señal ahora) · última señal/.test(h) && !/Todavía no lo tienes instalado/.test(h) && !/con tu clave/.test(h), 'Moha ve «Tu ordenador principal», si funciona y su última señal');
  await entra('u-ayman');
  await entra('u-moha');
  ok(!/Portátil de Ayman/.test(await ver('#/ajustes')), 'los ordenadores de otro no se ven');
  let fallo = ''; try { await datos.quitarOrdenador(o.id); } catch (e) { fallo = e.message; }
  ok(/no es tuyo/.test(fallo), 'ni se quitan');
  await entra('u-sara');
  ok(!/ag-plegada mi-editor/.test(await ver('#/ajustes')), 'el colaborador no tiene editor automático');
  let colab = ''; try { await datos.editorCodigo(); } catch (e) { colab = e.message; }
  ok(/dueño o de un editor/.test(colab), '… ni puede pedir un código');
  await entra('u-moha');
}
// ---------- 0.13.5 · revisión de la 0.13.4: el diálogo se cierra al cambiar de pantalla; las indicaciones de Ayman, en Edición
{
  const fA = (await import('node:fs')).readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  const fC = (await import('node:fs')).readFileSync(new URL('../app/estilos.css', import.meta.url), 'utf8');
  ok(/window\.addEventListener\('hashchange', cerrar\)/.test(fA) && /\(\) => res\(r\)\)/.test(fA) && /\.sheet-bg\{[^}]*backdrop-filter:blur/.test(fC), 'el diálogo se cierra al cambiar de pantalla (como «Cancelar») y oscurece el fondo');
  await entra('u-moha');
  const canal = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const x = await datos.crearPieza(S.esp.id, { canal_id: canal, titulo: 'Para Ayman con indicaciones', fase: 'grabado', formato: 'reel' });
  await datos.asignar(x.id, 'u-ayman'); await datos.actualizarPieza(x.id, { indicaciones: '(0:03) Quita la pausa' });
  let h = await ver('#/pieza/' + x.id);
  const ed = h.slice(h.indexOf('data-panel="edicion"'));
  ok(/class="blk ind-persona"><div class="bhd"><h2>[^]*?Indicaciones para Ayman<\/h2>[^]*?data-campo="indicaciones"[^>]*>\(0:03\) Quita la pausa/.test(ed), 'el dueño ve (y cambia) en Edición las indicaciones para Ayman');
  await entra('u-ayman'); h = await ver('#/pieza/' + x.id);
  ok(/class="blk ind-persona"><div class="bhd"><h2>[^]*?Indicaciones para ti<\/h2>[^]*?\(0:03\) Quita la pausa/.test(h.slice(h.indexOf('data-panel="edicion"'))) && !/class="blk ind-persona"[^]*?data-campo="indicaciones"/.test(h), 'Ayman las ve en Edición, sin poder cambiarlas');
  await entra('u-moha');
  ok(/ico\(!hayEditado && aMano \? 'check' : 'send'\)/.test(fA), '«Guardar indicaciones» con su icono (no el de enviar)');
}
// ---------- 0.14.0 · Ajustes en grupos: Avisos · Este espacio · Tu editor automático · Tú, con filas plegadas
{
  await entra('u-moha');
  let h = await ver('#/ajustes');
  const pos = t => h.indexOf(t);
  ok(pos('Este espacio</h2>') > 0 && pos('Este espacio</h2>') < pos('ag-editor') && pos('ag-editor') < pos('>Tú</h2>') && /class="help ag-pie">ConteniOS \d/.test(h)
    && !/Tu editor automático<\/h2>/.test(h) && (h.match(/Mi editor automático/g) || []).length >= 1, 'Ajustes del dueño, en este orden: Este espacio, el editor automático (un solo título) y Tú; abajo, la versión');
  ok(/ag-plegada ia-instr"><summary class="fila">[^]*?<div class="s">(Sin instrucciones|[^<]+)<\/div>/.test(h) && !/ag-plegada ia-instr" open/.test(h), 'las instrucciones para la IA, plegadas, con su primera línea o «Sin instrucciones»');
  ok(/ag-plegada papelera"><summary[^]*?<div class="s">(Vacía|\d+ piezas?)<\/div>/.test(h), 'la papelera, plegada, con «N piezas»');
  ok(/ag-plegada mi-editor"><summary[^]*?<div class="s">(\d+ ordenador(es)? · última señal [^<]+|Sin instalar)<\/div>/.test(h), 'el editor automático, plegado: «N ordenadores · última señal…» o «Sin instalar»');
  ok(/data-act="tema"/.test(h.slice(pos('>Tú</h2>'))) && /data-act="cambiar-usuario"|data-act="salir"/.test(h.slice(pos('>Tú</h2>'))) && /ag-plegada ia-yo/.test(h.slice(pos('>Tú</h2>'))), 'en «Tú»: la cuenta, «Sobre mí para la IA» plegado, el aspecto y la sesión');
  ok(!/Avisos<\/h2>/.test(h) || (await datos.invitacionesPendientes()).length > 0, 'Avisos solo si hay algo (invitaciones)');
  await entra('u-ayman'); h = await ver('#/ajustes');
  ok(/Este espacio<\/h2>/.test(h) && !/ag-plegada papelera/.test(h) && !/href="#\/equipo"/.test(h), 'un editor ve «Este espacio» sin la papelera ni el equipo');
  await entra('u-sara'); h = await ver('#/ajustes');
  ok(!/Este espacio<\/h2>/.test(h) && !/Tu editor automático<\/h2>/.test(h) && />Tú<\/h2>/.test(h), 'una colaboradora solo ve «Tú» (y Avisos si los hay)');
  await entra('u-moha');
}
// ---------- 0.14.1 · «Título y miniatura» en los vídeos de YouTube
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id, ig = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const v = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Vídeo con packaging', fase: 'guion', formato: 'largo' });
  let h = await ver('#/pieza/' + v.id);
  ok(/class="blk plegable paquete"/.test(h) && /data-act="tit-add"/.test(h) && /data-act-change="mini-subir"/.test(h), 'en un vídeo de YouTube, el bloque «Título y miniatura» (vacío, para rellenar)');
  { const pan = k => (h.split(`data-panel="${k}"`)[1] || '').split('data-panel="')[0], R = pan('resumen'); ok(/data-pleg="paquete" open/.test(R) && !/paquete/.test(pan('guion')) && R.indexOf('data-pleg="paquete"') < R.indexOf('data-pleg="esencial"'), '0.22.1 · títulos y miniaturas, en «Resumen» (antes de «Lo esencial») y ya no en «Guion»'); }
  const { ruta } = await datos.subirMiniatura(v.id, new Blob(['png'], { type: 'image/png' }));
  await datos.actualizarPieza(v.id, { titulos: [{ texto: 'Cómo ganar masa muscular', elegido: false }, { texto: 'Masa muscular sin perder velocidad', elegido: true }],
    miniaturas: [{ id: 'a', nota: 'Antes y después', ruta, elegida: true }, { id: 'b', nota: 'Solo cara', url: 'https://drive.google.com/file/d/x/view', elegida: false }] });
  await entra('u-moha'); h = await ver('#/pieza/' + v.id);
  ok((h.match(/data-act-change="tit-texto"/g) || []).length === 2 && /Título final: <b>«Masa muscular sin perder velocidad»<\/b>/.test(h), 'los títulos, con el elegido como «título final»');
  ok(/class="mini elegida"><div class="mini-img"><img src="[^"]+"/.test(h) && /Ver en Drive/.test(h), 'las miniaturas: la imagen (enlace firmado) y la de Drive; la elegida, marcada');
  let err = ''; try { await datos.subirMiniatura(v.id, { size: 41 * 1024 * 1024, type: 'image/png' }); } catch (e) { err = e.message; } ok(/más de 40 MB/.test(err), 'solo se rechaza una imagen de más de 40 MB (0.22.0)');
  h = await ver('#/tablero');
  ok(/<a class="nc con-mini" href="#\/pieza\/[^"]+"><img class="nc-mini"/.test(h) || /con-mini/.test(await ver('#/tablero')), 'en el tablero, la miniatura elegida de portada');
  const r = await datos.crearPieza(S.esp.id, { canal_id: ig, titulo: 'Reel sin packaging', fase: 'guion', formato: 'reel' });
  ok(!/class="blk plegable paquete"/.test(await ver('#/pieza/' + r.id)), 'en un reel de Instagram, no sale');
  await entra('u-ayman'); h = await ver('#/pieza/' + v.id).catch(() => '');
  ok(/class="blk plegable paquete"/.test(h) && !/data-act="tit-add"/.test(h) && !/mini-subir/.test(h) && /class="elegido">Masa muscular sin perder velocidad/.test(h), 'un editor lo ve, sin poder cambiarlo');
  await entra('u-moha');
}
// ---------- 0.14.2 · «Sacar clips» de un vídeo largo: pedir, elegir de las propuestas, clips del vídeo y «Sale de»
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Vídeo largo con clips', fase: 'grabado', formato: 'largo' });
  let h = await ver('#/pieza/' + L.id);
  ok(!/data-act="clips-pedir"/.test(h), 'sin editar, no se sacan clips');
  await datos.subirEditado(L.id, 'https://ejemplo.test/largo.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {});
  await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(!/data-act="clips-pedir"/.test(h) && /Cuando lo apruebes podrás sacar sus clips/.test(h), 'sin aprobar, avisa en vez de «Sacar clips»');
  await datos.aprobar(L.id); await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(/class="blk sacar"/.test(h) && /data-act="clips-pedir"/.test(h), 'editado: «Sacar contenido» con «Sacar clips»');
  await datos.pedirClips(L.id); await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok((h.match(/data-clip-i="\d"/g) || []).length === 3 && (h.match(/data-act="clip-ver"/g) || []).length === 3 && /Hacer estos clips \(3\)/.test(h) && /data-act="clips-descartar"/.test(h),
    'las propuestas: marcadas, con su título, su tramo, «Ver» y «Hacer estos clips (N)»');
  const pet = await datos.peticionClips(L.id);
  await datos.elegirClips(pet.id, [0, 2], ['Mi título', '']);
  await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  const hijos = S.piezas.filter(x => x.pieza_madre === L.id);
  ok(hijos.length === 2 && hijos.every(x => x.formato === 'clip' && x.editar === 'pedido') && hijos.some(x => x.titulo === 'Mi título' && x.fase === 'editando' && x.clip_de.tramos.length === 3)
    && hijos.some(x => x.fase === 'por_grabar' && x.clip_de.graba) && /Clips de este vídeo/.test(h) && !/data-clip-i/.test(h),
    'elegir hace un clip por cada marcada (con sus tramos; el de «Graba este gancho», en «Por grabar»); en el vídeo, «Clips de este vídeo» (y las propuestas, fuera)');
  h = await ver('#/pieza/' + hijos[0].id);
  ok(/class="pm sale-de">[^]*?Sale de: <a[^>]*href="#\/pieza\/[^"]+"[^>]*>[^<]*Vídeo largo con clips/.test(h), 'en el clip, «Sale de: <vídeo largo>»');
  await entra('u-ayman'); h = await ver('#/pieza/' + L.id).catch(() => '');
  ok(!/data-act="clips-pedir"|data-act="clips-hacer"/.test(h), 'un editor no saca ni elige clips');
  await entra('u-moha');
}
// ---------- 0.22.0 · el formato de cada clip y las miniaturas que van a Drive
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id, K = 'estudio-demo-v4';
  const cambia = async f => { const db = JSON.parse(localStorage.getItem(K)); f(db); localStorage.setItem(K, JSON.stringify(db)); for (const [t, g] of globalThis.__oyentes || []) if (t === 'storage') g({ key: K }); };
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo de los formatos', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/f.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id); await datos.pedirClips(L.id);
  await cambia(db => { db.estilos = (db.estilos || []).filter(e => !/^clip-/.test(e.clave)); }); await entra('u-moha');
  let h = await ver('#/pieza/' + L.id); ok(!/data-clip-formato/.test(h), 'formatos: sin los estilos de clip en el espacio, no se ofrecen (como antes)');
  await cambia(db => { for (const [k, n] of [['clip-horizontal', 'Clip · Horizontal'], ['clip-vertical', 'Clip · Vertical'], ['clip-pizarra', 'Clip · Pizarra']]) db.estilos.push({ ...(db.estilos[0] || {}), id: 'e-' + k, espacio_id: S.esp.id, clave: k, nombre: n, formato: 'vertical', estado: 'activo', secciones: {}, n_reglas: 0 });
    db.clips_peticiones.find(x => x.pieza_id === L.id).propuestas[1].estilo = 'clip-pizarra'; });
  await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  const el = i => (h.match(new RegExp(`value="([a-z-]+)" data-clip-formato="${i}" checked`)) || [])[1];
  ok((h.match(/data-clip-formato="0"/g) || []).length === 3 && el(0) === 'clip-horizontal' && el(1) === 'clip-pizarra', 'formatos: tres por clip, marcado el que propone el editor (o el de siempre)');
  const { unirMiniaturas } = await import('../app/borradores.js');
  const b0 = [{ id: 'a', nota: '', ruta: 'r', alta: 'R' }, { id: 'c', nota: 'idea' }];
  const u = unirMiniaturas(b0, [{ id: 'a', nota: 'escribiendo', ruta: 'r', alta: 'R' }, { id: 'c', nota: 'idea' }], [{ id: 'a', nota: '', ruta: 'r', url: 'https://d' }, { id: 'c', nota: 'idea' }, { id: 'n', nota: '', ruta: 'q', url: 'https://e' }]);
  ok(u && u.length === 3 && u[0].nota === 'escribiendo' && u[0].url === 'https://d' && !u[0].alta && u[2].id === 'n', 'miniaturas: el enlace de Drive que pone el ordenador y la nota que se está escribiendo se juntan, sin preguntar');
  ok(unirMiniaturas(b0, b0, [{ id: 'a', nota: 'de otra persona', ruta: 'r' }, b0[1]]) === null && unirMiniaturas(b0, b0, [b0[0]]) === null, 'miniaturas: si otra persona cambió una nota o quitó una, se sigue preguntando');
  const ms = [{ id: 'a', nota: '', ruta: 'x/y/a.jpg', alta: 'x/y/a-alta.jpg', elegida: true }, { id: 'b', nota: '', ruta: 'x/y/b.jpg', url: 'https://drive.google.com/file/d/b/view' }];
  await cambia(db => { db.piezas.find(p => p.id === L.id).miniaturas = ms; }); await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(/Va a Drive con el ordenador encendido/.test(h) && /href="https:\/\/drive\.google\.com\/file\/d\/b\/view"[^>]*>[^]*?Abrir en Drive/.test(h), 'miniaturas: dice si está de camino a Drive o enlaza a su archivo');
}
// ---------- 0.21.0 · los reels y carruseles pedidos, en «Editor» (aparte de la cola)
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id, K = 'estudio-demo-v4';
  const cambia = async f => { const db = JSON.parse(localStorage.getItem(K)); f(db); localStorage.setItem(K, JSON.stringify(db)); for (const [t, g] of globalThis.__oyentes || []) if (t === 'storage') g({ key: K }); };
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo de las peticiones', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/pet.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  const trozo = h => (/<section class="ecard epet">[^]*?<\/section>/.exec(h) || [''])[0].split('<div class="qrow"').filter(x => x.includes(L.id));
  const mira = async (quien = 'u-moha') => { await entra(quien); const h = await ver('#/editor'); return { h, filas: trozo(h) }; };
  const nCola = h => (/<h3>En cola<\/h3><span class="cnt">(\d+)/.exec(h) || [])[1];
  const antes = await mira(); ok(!antes.filas.length, 'peticiones: sin pedir nada de ese vídeo, no sale');
  const pc = await datos.pedirClips(L.id), pk = await datos.pedirCarruseles(L.id);
  const pon = (tabla, id, x) => cambia(db => Object.assign(db[tabla].find(q => q.id === id), x));
  await pon('clips_peticiones', pc.id, { estado: 'trabajando' }); await pon('carruseles_peticiones', pk.id, { estado: 'pedida' });
  let r = await mira();
  ok(r.filas.length === 2 && /Largo de las peticiones/.test(r.filas[0]) && /Reels · pedido \d/.test(r.filas[0]) && /Buscando ideas/.test(r.filas[0]) && /Lleva/.test(r.filas[0]), 'peticiones: reels «Buscando ideas», con su vídeo, la hora y lo que lleva');
  ok(/Carruseles · pedido \d/.test(r.filas[1]) && /Esperando al ordenador/.test(r.filas[1]) && /hace una cada vez/.test(r.filas[1]) && !/data-act/.test(r.filas.join('')), 'peticiones: carruseles «Esperando al ordenador» y por qué; sin botones mientras');
  ok(nCola(r.h) === nCola(antes.h), 'peticiones: no cuentan en la cola de edición ni la cambian');
  await cambia(db => { Object.assign(db.editor_estado[0], { que: 'esperando', pieza_id: null }); db.piezas.filter(p => ['pedido', 'corregir'].includes(p.editar)).forEach(p => { p.editar = null; }); });
  r = await mira(); ok(/Buscando ideas · lleva/.test(r.h) && !/Nada que hacer ahora/.test(r.h), 'peticiones: arriba dice que está buscando ideas, no «Nada que hacer ahora»');
  await pon('clips_peticiones', pc.id, { estado: 'lista' }); await pon('carruseles_peticiones', pk.id, { estado: 'error', error: 'Se cortó: <b>prueba</b>' });
  r = await mira();
  ok(/Listo para elegir/.test(r.filas[0]) && /3 propuestas/.test(r.filas[0]) && /data-act="pet-elegir"/.test(r.filas[0]) && r.filas[0].includes('href="#/pieza/' + L.id), 'peticiones: «Listo para elegir», cuántas y el enlace a la ficha');
  ok(/No ha salido/.test(r.filas[1]) && /Se cortó: &lt;b&gt;/.test(r.filas[1]) && /data-act="pet-reintentar"/.test(r.filas[1]), 'peticiones: el error, con su motivo (sin HTML dentro) y «Reintentar»');
  const ay = await mira('u-ayman'); ok(ay.filas.length === 2 && !/data-act="pet-/.test(ay.h), 'peticiones: un editor las ve, sin «Elegir» ni «Reintentar»');
  // lo que encontró el revisor (24-12): quitar el aviso, vídeo sin aprobar, errores técnicos y propuestas todas descartadas
  await entra('u-moha'); await pon('carruseles_peticiones', pk.id, { error: 'No ha salido: HTTPError(500, /Users/x). Pulsa «Reintentar».' });
  r = await mira(); ok(/Algo falló al prepararlas/.test(r.filas[1]) && !/HTTPError|[Pp]ulsa/.test(r.filas[1]) && /data-act="pet-quitar"/.test(r.filas[1]), 'peticiones: el error técnico, en claro, y se puede «Quitar»');
  await pon('carruseles_peticiones', pk.id, { error: 'Límite de uso de Claude: se vuelve a pedir más tarde.' }); r = await mira(); ok(/inténtalo más tarde/.test(r.filas[1]) && !/se vuelve a pedir/.test(r.filas[1]), 'peticiones: el límite de uso no promete que se repite solo');
  await pon('piezas', L.id, { fase: 'editando' }); r = await mira(); ok(/Aprueba el vídeo para reintentar/.test(r.filas[1]) && !/pet-reintentar/.test(r.filas[1]), 'peticiones: con el vídeo sin aprobar, no ofrece «Reintentar»');
  await pon('piezas', L.id, { fase: 'listo' });
  const props = (await datos.peticionClips(L.id)).propuestas; await pon('clips_peticiones', pc.id, { propuestas: props.map(x => ({ ...x, rechazada: 'nada' })) });
  r = await mira(); ok(/Sin propuestas/.test(r.filas[0]) && /data-act="pet-otros"/.test(r.filas[0]) && !/pet-elegir/.test(r.filas[0]), 'peticiones: con todas descartadas, «Buscar otros» en vez de «Elegir»');
  await entra('u-moha'); await datos.pedirCarruseles(L.id);
  r = await mira(); ok(r.filas.length === 2 && !/No ha salido/.test(r.filas.join('')), 'peticiones: al reintentar, el fallo de antes deja de salir');
  const viejo = new Date(Date.now() - 8 * 864e5).toISOString();
  await pon('clips_peticiones', pc.id, { estado: 'error', error: 'x', creado: viejo, actualizado: viejo });
  r = await mira(); ok(r.filas.length === 1, 'peticiones: un fallo de hace más de 7 días ya no sale');
  await datos.descartarCarruseles((await datos.peticionCarruseles(L.id)).id);
  r = await mira(); ok(!r.filas.length, 'peticiones: lo elegido o descartado, fuera');
}
// ---------- 0.19.0 · arreglos de la revisión (A1-A3): descartar no bloquea «Hacer», lo retocado se conserva, «Graba este gancho»
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo de la revisión A', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/ra.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  // A1 · un carrusel marcado (los dos primeros lo están) que se descarta: no cuenta ni se envía
  let pc = await datos.pedirCarruseles(L.id);
  await datos.rechazarPropuesta('carrusel', pc.id, 0, 'nada', '');
  await entra('u-moha'); let h = await ver('#/pieza/' + L.id);
  ok(/Hacer estos carruseles \(1\)/.test(h) && !/data-carr-on="0"/.test(h), 'A1: un carrusel descartado no cuenta en «Hacer estos carruseles» ni se puede marcar');
  let err = ''; try { await datos.elegirCarruseles(pc.id, [{ i: 0, titulo: 'x', diapos: pc.propuestas[0].diapos, pie: '' }]); } catch (e) { err = e.message; }
  ok(/No me convence/.test(err), 'A1: y si se intenta hacer, la demo lo rechaza como el SQL');
  // A2 · lo retocado en las propuestas de clips (título, texto en pantalla, desmarcada) sobrevive a «No me convence»
  const pk = await datos.pedirClips(L.id);
  localStorage.setItem('estudio-clip:' + pk.id, JSON.stringify({ 0: { titulo: 'Mi título retocado', gp: 'Mi texto' }, 2: { on: false } }));
  await datos.rechazarPropuesta('clip', pk.id, 1, 'gancho', '');
  await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(/data-clip-tit="0"[^>]*>Mi título retocado<\/textarea>/.test(h) && /data-clip-gp="0" value="Mi texto"/.test(h) && /data-clip-i="2" aria-label/.test(h) && !/data-clip-i="2" checked/.test(h) && /Hacer estos clips \(1\)/.test(h),
    'A2: tras «No me convence», lo retocado y lo desmarcado se conservan (como en los carruseles)');
  // A3 · «Graba este gancho»: sale en «Te toca» y en «Sin fecha», con la frase, el nombre del archivo y la carpeta; sin pegar enlaces
  localStorage.removeItem('estudio-clip:' + pk.id);
  await datos.elegirClips(pk.id, [2]);   // la 3.ª de la demo es «Graba este gancho»
  await entra('u-moha');
  const g = S.piezas.find(x => x.pieza_madre === L.id && x.clip_de && x.clip_de.graba);
  h = await ver('#/');
  ok(g && new RegExp('Graba el gancho: «' + g.clip_de.graba.replace(/[?.()]/g, '\\$&')).test(h), 'A3: en «Te toca»: «Graba el gancho: …»');
  h = await ver('#/calendario');
  ok(/class="blk sin-fecha"/.test(h) && h.includes(g.titulo), 'A3: y en «Sin fecha»');
  h = await ver('#/pieza/' + g.id);
  ok(/Te toca: graba el gancho/.test(h) && !/En cola del editor automático/.test(h) && h.includes('Gancho - ' + g.titulo + '.mov') && /Abrir la carpeta/.test(h) && !/id="bruto"/.test(h),
    'A3: en la ficha, «Te toca: graba el gancho», la frase, el nombre del archivo y el botón de la carpeta; sin pegar el enlace a mano');
  ok(!/class="btn primary" data-act="mandar-editar"/.test(h) && !/Volver a mandar a editar/.test(h), '9: en un clip que espera el gancho, el botón principal no es «Volver a mandar a editar»');
  ok(/<div class="toca entero">/.test(h), '10: «Te toca» del gancho, sin cortar el nombre del archivo');
  h = await ver('#/pieza/' + g.id);
  await datos.cancelarEdicion(g.id);
  await entra('u-moha'); h = await ver('#/');
  ok(!(h.split('</section>')[0] || '').includes('#/pieza/' + g.id), '7: si lo quitas de la cola, ya no sale en «Te toca» (si lo graba igual, el editor lo recoge)');
}
// ---------- 0.19.0 · un carrusel parado (sin caras buenas) sin versión montada: «Hacerlo en texto negro» y «Volver a intentarlo»
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo del carrusel parado', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/cp.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  const pc = await datos.pedirCarruseles(L.id);
  await datos.elegirCarruseles(pc.id, [{ i: 0, titulo: 'Parado', diapos: pc.propuestas[0].diapos, pie: '' }]);
  const cambiaDemo = f => { const k = 'estudio-demo-v4'; const db = JSON.parse(localStorage.getItem(k)); f(db); localStorage.setItem(k, JSON.stringify(db)); for (const [t, g] of globalThis.__oyentes || []) if (t === 'storage') g({ key: k }); };
  let id = null;
  cambiaDemo(db => { const x = db.piezas.find(q => q.pieza_madre === L.id && q.formato === 'carrusel'); id = x.id; Object.assign(x, { fase: 'editando', editar: 'dudas', editor_dudas: 'No lo monto en pantalla dividida', version_actual: 0, carrusel: { ...x.carrusel, imagenes: [] } }); });
  await entra('u-moha'); let h = await ver('#/pieza/' + id);
  ok(/data-act="carr-rehacer" data-negro="1"/.test(h) && /Hacerlo en texto negro/.test(h) && /data-act="carr-rehacer">[^]*?Volver a intentarlo/.test(h), 'un carrusel parado sin versión: «Hacerlo en texto negro» y «Volver a intentarlo»');
  await entra('u-ayman'); h = await ver('#/pieza/' + id).catch(() => '');
  ok(!/data-act="carr-rehacer"/.test(h), 'solo el dueño');
  let err = ''; try { await datos.rehacerCarrusel(id, true); } catch (e) { err = e.message; } ok(/dueño/.test(err), 'y la demo lo rechaza para los demás, como el SQL');
  await entra('u-moha');
  const antes = pc.propuestas[0].diapos;
  await datos.rehacerCarrusel(id, true);
  await entra('u-moha'); const q = S.piezas.find(x => x.id === id);
  ok(q.carrusel.tipo === 'guardar' && q.editar === 'pedido' && !q.carrusel.fotos && q.carrusel.diapos.every((d, k) => d.titulo === antes[k].arriba && d.texto === antes[k].abajo),
    'en texto negro: lo de arriba, al título; lo de abajo, al texto (sin perder nada); a la cola, sin fotos');
}
// ---------- 0.19.0 · el método: problema, gancho, texto en pantalla, solución, tramos; «No me convence» y «Buscar otros»
{
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo del método', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/m.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  let pet = await datos.pedirClips(L.id); await entra('u-moha'); let h = await ver('#/pieza/' + L.id);
  ok(/Problema<\/span>Cree que para dar el peso/.test(h) && /Gancho<\/span>«Mucha gente cree/.test(h) && /data-clip-gp="0" value="¿Pasas hambre para dar el peso\?"/.test(h) && /Solución<\/span>/.test(h),
    'cada propuesta con su problema, su gancho, el texto en pantalla (editable) y la solución');
  ok((h.match(/<details class="clip-det" open>/g) || []).length === 3 && !/name="clip-det"|name="carr-det"/.test(h), 'en el ordenador, todas las propuestas enseñan problema, gancho y solución (el «una cada vez», solo en el móvil)');
  ok(/data-tramos="12-18,40-52,60-68"/.test(h) && /0:12–0:18 → 0:40–0:52 → 1:00–1:08 · 26\u00a0s · 3\u00a0tramos/.test(h), '«Ver» reproduce los tramos en el orden del montaje, y se ve la duración');
  ok(/Graba este gancho<\/span>«¿Te pesas y no sabes qué comer después\? Mira esto\.»/.test(h), '«Graba este gancho»: la frase que tendría que grabar');
  ok((h.match(/class="nmc"/g) || []).length === 3 && /value="gancho" checked>Gancho flojo/.test(h) && /No resuelve nada/.test(h) && /Ya lo he contado/.test(h) && /data-act="buscar-otros" data-tipo="clip"/.test(h),
    '«No me convence» en cada una (con su motivo) y «Buscar otros»');
  await datos.rechazarPropuesta('clip', pet.id, 1, 'contado', 'ya salió en un reel');
  await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(/Descartada: ya lo he contado/.test(h) && /data-clip-i="1" disabled/.test(h) && /Hacer estos clips \(2\)/.test(h), 'la descartada se queda apagada, sin contar');
  let err = ''; try { await datos.elegirClips(pet.id, [1]); } catch (e) { err = e.message; } ok(/No me convence/.test(err), 'y no se puede hacer');
  err = ''; try { await datos.rechazarPropuesta('clip', pet.id, 0, 'porque sí'); } catch (e) { err = e.message; } ok(/motivo/.test(err), '«No me convence» necesita un motivo de la lista');
  await datos.elegirClips(pet.id, [0], [''], null, ['Mi texto en pantalla']);
  const c = S.piezas.find(x => x.pieza_madre === L.id) || (await entra('u-moha'), S.piezas.find(x => x.pieza_madre === L.id));
  ok(c && c.clip_de.gancho_pantalla === 'Mi texto en pantalla' && /Texto en pantalla los 3 primeros segundos: «Mi texto en pantalla»/.test(c.indicaciones), 'el texto en pantalla corregido llega al clip');
  await entra('u-ayman'); h = await ver('#/pieza/' + L.id).catch(() => '');
  ok(!/data-act="prop-rechazar"|data-act="buscar-otros"/.test(h), 'un editor no descarta ni pide otros');
  await entra('u-moha');
  const L2 = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo viejo', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L2.id, 'https://ejemplo.test/v.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L2.id).catch(() => {}); await datos.aprobar(L2.id);
  const vieja = await datos.pedirClips(L2.id); vieja.propuestas = [{ desde: 3, hasta: 27, desde_txt: '0:03', hasta_txt: '0:27', duracion: 24, gancho: 'Esto nadie te lo cuenta', porque: 'x', estilo: '', titulo: 'Viejo' }];
  await entra('u-moha'); h = await ver('#/pieza/' + L2.id);
  ok(/del método anterior/.test(h) && /data-tramos="3-27"/.test(h), 'una petición del método anterior se sigue viendo, con un aviso para buscar otros');
  pet = await datos.pedirCarruseles(L.id); await entra('u-moha'); h = await ver('#/pieza/' + L.id);
  ok(/Problema<\/span>Cree que cortar peso es pasar hambre/.test(h) && /data-act="prop-rechazar" data-tipo="carrusel"/.test(h) && /data-act="buscar-otros" data-tipo="carrusel"/.test(h),
    'los carruseles, igual: problema, solución, «No me convence» y «Buscar otros»');
}
// ---------- 0.14.2 · revisión de la cadena: publicado de solo lectura, Ajustes, iconos, clips sin fecha, «Se corta solo»
{
  const { UI } = await import('../app/iconos.js');
  ok(UI.portada && UI.corto, 'los iconos de línea «portada» y «corto» existen');
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id;
  const pub = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Vídeo ya publicado', fase: 'guion', formato: 'largo' });
  await datos.actualizarPieza(pub.id, { titulos: [{ texto: 'Uno', elegido: true }] });
  await datos.actualizarPieza(pub.id, { fase: 'publicado' });
  let h = await ver('#/pieza/' + pub.id);
  ok(!/data-act="tit-add"/.test(h) && !/data-campo="guion_gancho"/.test(h) && !/mini-subir/.test(h) && /class="elegido">Uno/.test(h), 'publicada: títulos, miniaturas y guion de solo lectura');
  let err = ''; try { await datos.actualizarPieza(pub.id, { titulo: 'Otro' }); } catch (e) { err = e.message; } ok(/publicada/.test(err), '… y tampoco se cambian por los datos');
  ok(/class="titulo-final">[^]*?Título final: <b>«Uno»<\/b>/.test(h), 'el título elegido, en Resumen');
  const v = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Vídeo para títulos', fase: 'guion', formato: 'largo' });
  await datos.actualizarPieza(v.id, { titulos: [{ texto: '', elegido: false }] }); await entra('u-moha'); h = await ver('#/pieza/' + v.id);
  ok(!/Título final: <b>«»<\/b>/.test(h) && /<textarea class="inp crece" rows="1" data-act-change="tit-texto"/.test(h), '«Añadir título» deja un campo que crece, sin «Título final: «»»');
  await datos.actualizarPieza(v.id, { miniaturas: [{ id: 'a', nota: 'x', elegida: true }, { id: 'b', nota: 'y', elegida: false }] }); await entra('u-moha'); h = await ver('#/pieza/' + v.id);
  ok(/data-i="0" checked>Elegida<\/label>/.test(h) && /data-i="1" >Elegir<\/label>/.test(h), 'la miniatura sin elegir dice «Elegir»');
  // los clips: «Se corta solo…» y en Calendario, «Sin fecha»
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo para la revisión', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://ejemplo.test/l.mp4', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {}); await datos.aprobar(L.id);
  const pet = await datos.pedirClips(L.id);
  err = ''; try { await datos.elegirClips(pet.id, [0, 0]); } catch (e) { err = e.message; } ok(/dos veces/.test(err), 'elegir: sin repetir');
  err = ''; try { await datos.elegirClips(pet.id, [9]); } catch (e) { err = e.message; } ok(/no existe/.test(err), 'elegir: solo propuestas que existen');
  await datos.elegirClips(pet.id, [1]);
  await entra('u-moha'); const clip = S.piezas.find(x => x.pieza_madre === L.id);
  h = await ver('#/pieza/' + clip.id);
  ok(/Se corta solo del vídeo largo \(1:20–1:52\)/.test(h) && !/Falta el bruto: súbelo/.test(h), 'en el clip: «Se corta solo del vídeo largo (1:20–1:52)», no «Falta el bruto»');
  h = await ver('#/editor'); ok(/Se corta solo del vídeo largo/.test(h), 'en Editor, igual');
  h = await ver('#/calendario'); ok(/class="blk sin-fecha"[^]*?El \*error\* más común|class="blk sin-fecha"[^]*?error más común/.test(h) || (/class="blk sin-fecha"/.test(h) && h.includes(clip.titulo)), 'en Calendario, la bandeja «Sin fecha» con los clips nuevos');
  await entra('u-ayman'); h = await ver('#/ajustes');
  ok(!/<section class="sec ag ag-espacio">[^]*?<div class="lista ag-lista" hidden>/.test(h), 'Ajustes de un editor: sin el grupo «Este espacio» vacío');
  await entra('u-sara'); h = await ver('#/pieza/' + v.id).catch(() => ''); ok(!/JPG, PNG o WebP/.test(h), 'quien no sube imágenes no ve su ayuda');
  await entra('u-moha');
}
// ---------- 0.15.0 · el instalador del editor, descargable desde Ajustes → «Mi editor automático»
{
  const fs = await import('node:fs');
  await entra('u-ayman'); const h = await ver('#/ajustes');
  const bloque = (h.match(/class="descargas-editor"[^]*?<\/div>/) || [''])[0];
  const hrefs = [...bloque.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  ok(hrefs.length === 3 && hrefs.every(x => fs.existsSync(new URL('../app/' + x, import.meta.url))), 'Ajustes: «Para macOS», «Para Windows» y la guía, y los tres archivos existen · ' + hrefs.join(' '));
  ok(/href="\.\.\/instalador\/ConteniOS-editor-Mac\.zip" download/.test(h) && /href="\.\.\/instalador\/Instalar-editor-ConteniOS\.bat" download/.test(h), '… y se descargan (no se abren en la app)');
  await entra('u-sara'); ok(!/descargas-editor/.test(await ver('#/ajustes')), 'quien colabora no tiene editor automático: sin descargas');
  await entra('u-moha');
}
// ---------- 0.16.0 · un editor puede crear y mejorar estilos si el dueño le enciende «Crear y mejorar estilos» (parte 22)
{
  await entra('u-moha');
  const esp = S.esp.id, mA = S.miembros.find(m => m.usuario_id === 'u-ayman'), mS = S.miembros.find(m => m.usuario_id === 'u-sara');
  let h = await ver('#/equipo');
  const bloqueDe = m => (h.split(`data-id="${m.id}" data-k="ver_todas_las_piezas"`)[0].split('class="miembro"').pop() + h.split(`data-id="${m.id}" data-k="ver_todas_las_piezas"`)[1].split('class="miembro"')[0]);
  ok(/data-k="crear_estilos"/.test(bloqueDe(mA)) && /<b>Crear y mejorar estilos<\/b><span class="small muted">Pedir estilos nuevos/.test(h), 'Equipo: el editor tiene «Crear y mejorar estilos», con lo que permite a la vista');
  ok(!new RegExp(`data-id="${mS.id}" data-k="crear_estilos"`).test(h), '… el colaborador, no');
  ok(/<b>Ver todas las piezas y las métricas<\/b><span class="small muted">/.test(h) && /<b>Editar el calendario<\/b>/.test(h) && /<b>Asignar piezas<\/b>/.test(h), 'cada interruptor, con su nombre y su explicación (no solo al pasar el ratón)');
  ok(!new RegExp(`data-id="${mA.id}" data-k="crear_estilos" checked`).test(h), 'por defecto, apagado para el editor');
  // apagado: el editor ve los estilos pero no los pide
  await entra('u-ayman'); h = await ver('#/estilos');
  ok(!/data-act="estilo-crear"/.test(h) && !/data-act="estilo-mejorar"/.test(await ver('#/estilos/natural')), 'apagado: el editor no tiene «Crear estilo» ni «Mejorar»');
  let fallo = ''; try { await datos.pedirEstilo(esp, 'crear', null, { formato: 'vertical', nombre: 'De Ayman', videos: ['https://youtu.be/x1'] }); } catch (e) { fallo = e.message; }
  ok(/Crear y mejorar estilos/.test(fallo), '… y los datos tampoco le dejan');
  // encendido
  await entra('u-moha'); await datos.cambiarPermisos(esp, mA.id, { crear_estilos: true }); await entra('u-moha');
  ok(new RegExp(`data-id="${mA.id}" data-k="crear_estilos" checked`).test(await ver('#/equipo')), 'el dueño lo enciende en Equipo');
  await entra('u-ayman'); h = await ver('#/estilos');
  ok(/data-act="estilo-crear"/.test(h) && /quedan en borrador o como propuesta hasta que el dueño los apruebe/.test(h), 'encendido: «Crear estilo», y se le dice que queda en borrador');
  h = await ver('#/estilos/natural');
  ok(/data-act="estilo-mejorar"/.test(h) && !/data-act="estilo-(renombrar|editar|archivar|duplicar|usar)"/.test(h), 'en un estilo, solo «Mejorar con vídeos» (cambiar nombre, editar, archivar… son del dueño)');
  await datos.pedirEstilo(esp, 'crear', null, { formato: 'vertical', nombre: 'Ritmo de Ayman', videos: ['https://youtu.be/x1'] });
  await datos.pedirEstilo(esp, 'mejorar', 'lista', { videos: ['https://youtu.be/x2'] });
  for (const acc of ['renombrar', 'archivar', 'duplicar']) { fallo = ''; try { await datos.pedirEstilo(esp, acc, 'natural', { nombre: 'Otro' }); } catch (e) { fallo = e.message; } ok(/solo pide estilos nuevos o mejoras/.test(fallo), `el editor no puede «${acc}»`); }
  await entra('u-ayman'); h = await ver('#/estilos');
  ok(/<b>Crear estilo<\/b> «Ritmo de Ayman»/.test(h) && (S.peticiones || []).every(x => x.creado_por === 'u-ayman'), 've sus peticiones (y solo las suyas)');
  datos.hacerPeticionesDemo(); await entra('u-ayman');
  const nuevo = S.estilos.find(e => e.nombre === 'Ritmo de Ayman');
  h = await ver('#/estilos/' + nuevo.clave);
  ok(nuevo.estado === 'borrador' && /lo aprueba el dueño/.test(h) && !/data-act="estilo-aprobar"/.test(h), 'lo que crea queda en borrador, y no lo aprueba él');
  h = await ver('#/estilos/lista');
  ok(!/data-act="estilo-aceptar"/.test(h) && !/data-act="estilo-descartar"/.test(h) && (!/Propuesta de mejora/.test(h) || /La acepta o la descarta el dueño/.test(h)), 'la propuesta de mejora: la ve, pero la acepta o la descarta el dueño');
  // el dueño se entera
  await entra('u-moha'); h = await ver('#/');
  ok(/class="aviso info est-revisar" href="#\/estilos"/.test(h) && /Estilos por revisar/.test(h) && /lo ha pedido Ayman|lo han pedido/.test(h), 'el dueño, en «Te toca»: estilos por revisar, y quién lo pidió');
  h = await ver('#/estilos');
  ok(/class="aviso info est-revisar"/.test(h) && /<div class="pet-quien">Lo pidió Ayman<\/div>/.test(h), 'en Estilos, el aviso y «Lo pidió Ayman» en su línea (sin «·» suelto) en cada petición');
  ok(/\d+ por revisar/.test(await ver('#/ajustes')), 'y en Ajustes, la fila de Estilos dice cuántos hay por revisar');
  h = await ver('#/estilos/' + nuevo.clave);
  ok(/data-act="estilo-aprobar"/.test(h), 'el dueño lo aprueba desde la ficha');
  await datos.pedirEstilo(esp, 'aprobar', nuevo.clave, {}); datos.hacerPeticionesDemo();
  // el colaborador, nunca
  await entra('u-moha'); await datos.cambiarPermisos(esp, mS.id, { crear_estilos: true });
  await entra('u-sara'); fallo = ''; try { await datos.pedirEstilo(esp, 'crear', null, { formato: 'vertical', nombre: 'De Sara', videos: ['https://youtu.be/x3'] }); } catch (e) { fallo = e.message; }
  ok(/Crear y mejorar estilos/.test(fallo) && !(await datos.peticionesEstilos(esp)).length, 'el colaborador, aunque tuviera el interruptor, ni pide ni ve peticiones');
  // apagado otra vez
  await entra('u-moha'); await datos.cambiarPermisos(esp, mA.id, { crear_estilos: false }); await datos.cambiarPermisos(esp, mS.id, { crear_estilos: false });
  await entra('u-ayman'); ok(!/data-act="estilo-crear"/.test(await ver('#/estilos')) && !(await datos.peticionesEstilos(esp)).length, 'apagado otra vez: ni «Crear estilo» ni sus peticiones');
  await entra('u-moha');
}
// ---------- 0.16.0 (revisión) · propuesta por decidir, avisos que cuentan, carpetas, textos y borradores ajenos
{
  const fs = await import('node:fs'), fuente = fs.readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  await entra('u-moha'); const esp = S.esp.id, mA = S.miembros.find(m => m.usuario_id === 'u-ayman');
  await datos.cambiarPermisos(esp, mA.id, { crear_estilos: true });
  // la propuesta de «lista» que pidió Ayman sigue sin decidir: nadie pide otra
  await entra('u-moha');
  ok(!!(S.peticiones || []).find(x => x.accion === 'mejorar' && x.clave === 'lista' && x.estado === 'hecha' && (x.resultado || {}).propuesta && !x.resultado.decision), '(hay una propuesta de mejora sin decidir en «lista», de Ayman)');
  let h = await ver('#/estilos/lista');
  ok(/data-act="estilo-mejorar"[^>]*disabled/.test(h) && /Hay una propuesta por decidir/.test(h), 'con una propuesta por decidir, «Mejorar» desactivado y lo dice');
  ok(/<p class="pedido-por small muted">Lo pidió Ayman · 1 vídeo<\/p><div class="botonera"><button class="btn primary" data-act="estilo-aceptar"/.test(h), 'encima de «Aceptar»: «Lo pidió Ayman · 1 vídeo»');
  let fallo = ''; try { await datos.pedirEstilo(esp, 'mejorar', 'lista', { videos: ['https://youtu.be/otra'] }); } catch (e) { fallo = e.message; }
  ok(/propuesta por decidir/.test(fallo), '… y los datos no dejan pedir otra');
  // Te toca: los estilos por revisar cuentan en el número del menú y llevan flecha
  h = await ver('#/');
  const badge = +((h.match(/<span class="badge" aria-label="(\d+) cosas te tocan">/) || [])[1] || 0);
  ok(badge >= 1 && /class="aviso info est-revisar" href="#\/estilos">[^]*?<\/div><svg class="ui"/.test(h), 'en Te toca, «Estilos por revisar» con flecha, y cuenta en el número del menú (' + badge + ')');
  // Ajustes en el ordenador: la fila de Estilos se ve si hay algo por revisar
  ok(/class="fila ag-fila ajustes-estilos con-aviso"/.test(await ver('#/ajustes')), 'Ajustes: con algo por revisar, la fila de Estilos también en el ordenador');
  // a quien no es dueño
  await entra('u-ayman');
  await datos.pedirEstilo(esp, 'crear', null, { formato: 'largo', nombre: 'Borrador de Ayman', videos: ['https://drive.google.com/file/d/abc/view'] });
  await entra('u-ayman'); h = await ver('#/estilos');
  ok(/Lo prepara el editor automático de Moha; crear o mejorar con vídeos tarda unos minutos/.test(h) && !/cambia el archivo del estilo/.test(h), 'al editor: «Lo prepara el editor automático de Moha», sin «cambia el archivo del estilo»');
  ok(/Propuesta lista: la revisa el dueño/.test(h), '… y su propuesta: «Propuesta lista: la revisa el dueño»');
  fallo = ''; try { await datos.pedirEstilo(esp, 'crear', null, { formato: 'vertical', nombre: 'Con carpeta', carpeta: 'Mis refs' }); } catch (e) { fallo = e.message; }
  ok(/carpeta de referencias es del dueño/.test(fallo), 'el editor no usa la carpeta de referencias del dueño: solo enlaces (también de Drive)');
  ok(/Sale una propuesta de cambios sobre el estilo; el dueño ve qué cambia y la acepta o la descarta/.test(fuente) && !/EDITOR DE VIDEOS/.test(fuente), 'la ventana de mejorar, para quien no es dueño; y nada de «EDITOR DE VIDEOS» en la app');
  ok(/ag-espacio solo-movil/.test(await ver('#/ajustes')) || !/ag-espacio/.test(await ver('#/ajustes')), 'Ajustes del editor: si su única fila de «Este espacio» es Estilos, el grupo no se pinta en el ordenador');
  // un borrador que pidió él, y luego le apagan el interruptor: ni lo ve ni lo abre
  datos.hacerPeticionesDemo(); await entra('u-ayman');
  const suyo = S.estilos.find(e => e.nombre === 'Borrador de Ayman');
  h = suyo ? await ver('#/estilos/' + suyo.clave) : '';
  ok(suyo && suyo.estado === 'borrador' && /<p class="pedido-por small muted">Lo pidió tú · 1 vídeo<\/p>/.test(h), 'con el interruptor, ve el borrador que pidió, con «Lo pidió…»');
  await entra('u-moha'); await datos.cambiarPermisos(esp, mA.id, { crear_estilos: false });
  await entra('u-ayman');
  ok(!S.estilos.some(e => e.estado === 'borrador'), 'apagado: no ve ningún borrador');
  ok(/Ese estilo no está disponible|<h1>Estilos de edición/.test(await ver('#/estilos/' + suyo.clave)), '… y con el enlace, vuelve a la galería');
  // las carpetas: la del editor que la edita
  ok(!/súbelo a «1 · Brutos ESTUDIO» en Drive/.test(fuente) && /'«Estudio\/1 · Brutos»' : '«1 · Brutos ESTUDIO»'/.test(fuente), 'la carpeta de brutos, la del editor que la edita (instalado o el de siempre)');
  await entra('u-moha'); await datos.pedirEstilo(esp, 'descartar', 'lista', { peticion: (S.peticiones || []).find(x => x.accion === 'mejorar' && x.clave === 'lista' && x.estado === 'hecha' && !(x.resultado || {}).decision).id });
  datos.hacerPeticionesDemo(); await entra('u-moha');
}
// ---------- 0.17.0 · Edición: el vídeo arriba con «Corregir aquí» y las correcciones; lo demás debajo; «Sacar clips», al final
{
  await entra('u-moha');
  const L = S.piezas.find(x => x.formato === 'largo' && (x.version_actual > 0 || x.editado_url)) || S.piezas.find(x => x.formato === 'largo');
  const R = S.piezas.find(x => x.fase === 'para_revisar' && x.formato !== 'largo' && x.formato !== 'carrusel');
  for (const p of [L, R].filter(Boolean)) {
    localStorage.setItem('estudio-tab:' + p.id, JSON.stringify('edicion'));
    const h = await ver('#/pieza/' + p.id);
    const panel = (h.split('data-panel="edicion"')[1] || '').split('data-panel="chat"')[0];
    const pos = t => panel.indexOf(t);
    ok(!/fcol-video/.test(h) && !/ficha con-video/.test(h), `«${p.titulo}»: sin columna fija del vídeo`);
    if (/class="rev-zona/.test(panel)) ok(pos('class="rev-zona') < pos('Estilo de edición') || pos('Estilo de edición') < 0, `«${p.titulo}»: la zona de revisión, lo primero de Edición`);
    if (pos('clips-hijos') > 0 || pos('Sacar clips') > 0) ok(['Versiones', 'Bruto y editado a mano', 'Estilo de edición'].every(t => pos(t) < 0 || pos(t) < Math.max(pos('clips-hijos'), pos('Sacar clips'))), `«${p.titulo}»: «Sacar clips», al final`);
  }
  if (R) { const h = await ver('#/pieza/' + R.id); ok(/class="rev-zona[^"]*"><div class="rev-video">[^]*?id="btn-corr"/.test(h), '«Corregir aquí», debajo del vídeo, en la zona de revisión'); }
}
// ---------- 0.17.0 (revisión) · corregir mientras se ve el vídeo, carrusel en revisión, publicado y colaboradora
{
  const store_set = (k, v) => localStorage.setItem('estudio-' + k, JSON.stringify(v));
  await entra('u-moha');
  // la ficha en revisión con vídeo que lee el minuto y 3 correcciones (una hecha)
  const canalR = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const T = await datos.crearPieza(S.esp.id, { canal_id: canalR, titulo: 'Reel para corregir viendo el vídeo', fase: 'por_grabar', formato: 'reel' });
  await datos.asignar(T.id, 'u-ayman'); await datos.actualizarPieza(T.id, { fase: 'editando' });
  await datos.subirEditado(T.id, 'demo/muestra-vertical.mp4', 'v1'); await datos.listoParaRevisar(T.id);
  await datos.corregir(T.id, [{ minuto: 2, texto: 'Primera' }, { minuto: 4, texto: 'Segunda' }, { minuto: null, texto: 'Sin minuto' }]);
  await datos.subirEditado(T.id, 'demo/muestra-vertical.mp4', 'v2'); await datos.listoParaRevisar(T.id);
  await entra('u-moha'); const c0 = (await datos.pieza(T.id)).correcciones[0]; await datos.marcarCorreccion(c0.id, true);
  localStorage.setItem('estudio-tab:' + T.id, JSON.stringify('edicion'));
  store_set('corr:' + T.id, [{ minuto: 3, texto: 'Escribiendo' }]);
  let h = await ver('#/pieza/' + T.id);
  ok(/data-act="ir-min" data-s="4" aria-label="Llevar el vídeo a 0:04">0:04<\/button>/.test(h) && /<span class="min">—<\/span>/.test(h), 'el minuto de cada corrección, un botón que lleva el vídeo ahí (sin minuto, solo texto)');
  ok(/<details class="hechas"><summary>[^]*?<span class="nh">1 hecha<\/span>/.test(h) && /<ul class="clist pend">[^]*?Segunda/.test(h), 'las hechas, juntas en una línea plegada «1 hecha»');
  ok(/<textarea class="inp crece" rows="1" data-borr="0"/.test(h), 'cada caja de corrección crece con el texto');
  ok(!/overscroll-behavior:contain/.test(_rf(new URL('../app/estilos.css', import.meta.url), 'utf8').split('0.17.0 · Edición')[1] || ''), 'la lista de correcciones no se queda con la rueda (la página sigue bajando)');
  const fuente17 = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(/case 'corr-hecha': \{[^]*?return alMomento\(/.test(fuente17) && /hijos\(raiz, t\.content\)/.test(readFileSync(new URL('../app/repintar.js', import.meta.url), 'utf8')), 'marcar una corrección se ve al momento y se repinta por zonas (0.20.0: el vídeo, el foco y el scroll los mira fluidez_prueba.mjs)');
  store_set('corr:' + T.id, []);
  // carrusel en revisión: «Añadir corrección» (sin minuto) y «Aprobar»; la tarjeta no habla de minutos
  const K = S.piezas.find(x => x.formato === 'carrusel');
  await datos.actualizarPieza(K.id, { fase: 'editando' }).catch(() => {});
  await datos.subirEditado(K.id, 'https://drive.google.com/file/d/carrusel/view', 'v1'); await datos.listoParaRevisar(K.id);
  await entra('u-moha'); localStorage.setItem('estudio-tab:' + K.id, JSON.stringify('edicion'));
  h = await ver('#/pieza/' + K.id);
  ok(/Mira el diseño y apunta lo que cambiarías, o apruébalo\./.test(h) && !/en cada minuto/.test(h), 'carrusel en revisión: la tarjeta, sin minutos');
  ok(/class="blk corr-carr"[^]*?<span>Añadir corrección<\/span>[^]*?data-act="aprobar"/.test(h) && /id="borrador" data-sin-min="1"/.test(h), '… «Añadir corrección» (sin minuto) y «Aprobar»');
  ok(!/usar-muestra/.test(h), '… y sin «Usar el vídeo de muestra» (es un carrusel)');
  store_set('corr:' + K.id, [{ minuto: null, texto: 'Diapositiva 2: el título más grande' }]);
  h = await ver('#/pieza/' + K.id);
  ok(/<div class="corr sin-min"><textarea class="inp crece" rows="1" data-borr="0" placeholder="Qué cambiarías del diseño…">/.test(h), '… cada corrección del carrusel, sin minuto');
  await datos.corregir(K.id, [{ minuto: null, texto: 'Diapositiva 2: el título más grande' }]); store_set('corr:' + K.id, []);
  ok((await datos.pieza(K.id)).correcciones.length === 1, '… y se mandan como las de un vídeo');
  // la colaboradora, en un carrusel: sin «subir el bruto» y sin «El diseño» vacío
  await entra('u-sara'); h = await ver('#/pieza/' + K.id).catch(() => '');
  if (!/No se puede abrir/.test(h)) ok(!/subir el bruto/.test(h) && !/El diseño<\/h2>/.test(h), 'la colaboradora, en un carrusel: sin «Puedes subir el bruto» y sin «El diseño» vacío');
  // publicado: las indicaciones, solo texto; vacías, no salen
  await entra('u-moha');
  const P = S.piezas.find(x => x.fase === 'publicado');
  await datos.asignar(P.id, 'u-ayman').catch(() => {});
  await entra('u-moha'); localStorage.setItem('estudio-tab:' + P.id, JSON.stringify('edicion'));
  h = await ver('#/pieza/' + P.id);
  ok(!/data-campo="indicaciones"/.test(h.split('data-panel="edicion"')[1] || ''), 'publicada: las indicaciones no se dejan escribir');
  // la demo: el reel «Tier list» no dice «Estilo lista»
  ok(!/Estilo lista/.test(_rf(new URL('../app/datos.js', import.meta.url), 'utf8')), 'en la demo, las indicaciones del reel no contradicen su estilo');
  // abrir una pieza sin permiso: el aviso en la pantalla y nada en la consola
  await entra('u-sara');
  errores.length = 0; h = await ver('#/pieza/' + T.id);
  ok(/No se puede abrir/.test(h) && !errores.some(e => /SinPermiso|Sin permiso/.test(e)), 'abrir una pieza sin permiso: el aviso, sin error en la consola');
  await entra('u-moha');
}
// ---------- 0.19.0 · «Sacar carruseles» (parte 24): pedir, retocar el texto, elegir (también en un hueco) y ver las diapositivas
{
  const store_set = (k, v) => localStorage.setItem('estudio-' + k, JSON.stringify(v));
  await entra('u-moha');
  const yt = (S.canales.find(c => c.plataforma === 'youtube') || S.canales[0]).id, ig = (S.canales.find(c => c.plataforma === 'instagram') || S.canales[0]).id;
  const L = await datos.crearPieza(S.esp.id, { canal_id: yt, titulo: 'Largo para carruseles', fase: 'grabado', formato: 'largo' });
  await datos.subirEditado(L.id, 'https://drive.google.com/file/d/largo-carr/view', 'v1').catch(() => {}); await datos.listoParaRevisar(L.id).catch(() => {});
  localStorage.setItem('estudio-tab:' + L.id, JSON.stringify('edicion'));
  let h = await ver('#/pieza/' + L.id);
  ok(!/data-act="carr-pedir"/.test(h), 'sin aprobar, todavía no hay «Sacar carruseles»');
  await datos.aprobar(L.id); await entra('u-moha');
  h = await ver('#/pieza/' + L.id);
  ok(/data-act="clips-pedir"/.test(h) && /data-act="carr-pedir"[^>]*>[^]*?Sacar carruseles/.test(h) && /<h3>Clips<\/h3>[^]*?<h3>Carruseles<\/h3>/.test(h), 'aprobado: «Sacar clips» y, junto a él, «Sacar carruseles»');
  await entra('u-ayman'); ok(!/data-act="carr-pedir"/.test(await ver('#/pieza/' + L.id)), 'un editor no saca carruseles');
  let fallo = ''; try { await datos.pedirCarruseles(L.id); } catch (e) { fallo = e.message; } ok(/dueño/.test(fallo), '… ni por los datos');
  await entra('u-moha');
  const hueco = await datos.crearPieza(S.esp.id, { canal_id: ig, titulo: 'Carrusel de prueba 1', fase: 'idea', formato: 'carrusel', fecha: '2026-12-25' });
  await datos.pedirClips(L.id);   // los clips, en marcha a la vez (son independientes)
  const pet = await datos.pedirCarruseles(L.id); await entra('u-moha');
  h = await ver('#/pieza/' + L.id);
  ok(/<h3>Clips<\/h3>[^]*?<h3>Carruseles<\/h3>/.test(h) && (h.match(/class="carr-prop(?: on)?"/g) || []).length === 4, 'las dos peticiones a la vez; 4 propuestas de carrusel');
  ok((h.match(/data-carr-on="\d" checked/g) || []).length === 2 && /Hacer estos carruseles \(2\)/.test(h), 'marcados 2 por defecto (lo que saca Moha por vídeo)');
  ok(/Pantalla dividida/.test(h) && /Texto en negro/.test(h) && !/Dos fotogramas y frase|Para guardar|asteriscos/.test(h) && /data-c="arriba"[^>]*>Mucha gente cree<\/textarea>/.test(h) && /<span class="carr-dp-rol">Portada<\/span>/.test(h), 'los dos tipos, con el texto de cada diapositiva para corregir ahí mismo');
  ok(/class="carr-aviso"[^>]*>[^]*?Falta decir cuántos días antes/.test(h) && /El revisor ha marcado una cifra o comparación/.test(h), 'los avisos del revisor, junto a su diapositiva (0.19.0, diseño 2)');
  { const card = h.split('<div class="carr-prop').find(x => x.includes('Corte de peso en 4 pasos')) || ''; const antes = card.split('<details class="carr-det"')[0];
    ok(/El revisor ha marcado una cifra o comparación \(diapositiva 3\)/.test(antes), '8: el aviso del revisor se ve también con la propuesta plegada (fuera del desplegable)'); }
  ok(/data-act="ir-min" data-s="12">0:12</.test(h), 'cada frase, con su minuto (lleva el vídeo ahí)');
  ok(new RegExp(`<option value="${hueco.id}"[^>]*>Usar el hueco «Carrusel de prueba 1» · `).test(h), 'se puede usar un hueco ya previsto y vacío (que elige Moha)');
  // lo retocado (en este navegador) se ve y se usa al hacerlos
  store_set('carr:' + pet.id, { 0: { titulo: 'Bajar peso NO es pasar hambre', diapos: pet.propuestas[0].diapos.slice(0, 4).map((d, k) => k === 1 ? { ...d, abajo: 'es organizarte bien' } : d), hueco: hueco.id }, 2: { on: false } });
  h = await ver('#/pieza/' + L.id);
  ok(/data-c="titulo-pieza"[^>]*>Bajar peso NO es pasar hambre<\/textarea>/.test(h) && /4 diapositivas · retocado/.test(h) && /data-act="carr-restaurar"/.test(h), 'lo retocado se ve (y se puede volver al texto propuesto)');
  const fuente19 = _rf(new URL('../app/app.js', import.meta.url), 'utf8');
  ok(/case 'carr-hacer':[^]*?datos\.elegirCarruseles\(pet\.id, elegidas/.test(fuente19) && /hueco: c\.hueco/.test(fuente19), '«Hacer estos carruseles» manda el texto retocado y el hueco');
  const elegidas = [{ i: 0, titulo: 'Bajar peso NO es pasar hambre', diapos: pet.propuestas[0].diapos.slice(0, 4), pie: 'x', hueco: hueco.id }, { i: 1 }];
  fallo = ''; try { await datos.elegirCarruseles(pet.id, [{ i: 0, diapos: [{ arriba: 'solo una' }] }]); } catch (e) { fallo = e.message; } ok(/no es válido/.test(fallo), 'un carrusel con una sola diapositiva no vale');
  await datos.elegirCarruseles(pet.id, elegidas); await entra('u-moha');
  const H = S.piezas.find(x => x.id === hueco.id), N = S.piezas.find(x => x.pieza_madre === L.id && x.formato === 'carrusel' && x.id !== hueco.id);
  ok(H && H.titulo === 'Bajar peso NO es pasar hambre' && H.fecha === '2026-12-25' && H.pieza_madre === L.id && H.carrusel.diapos.length === 4, 'el hueco, rellenado con el texto retocado (y con su fecha)');
  ok(N && N.carrusel.tipo === 'guardar' && N.canal_id === ig, 'y el otro, una pieza nueva en Instagram');
  h = await ver('#/pieza/' + L.id);
  ok(/Carruseles de este vídeo[^]*?Bajar peso NO es pasar hambre/.test(h) && !/class="carr-prop/.test(h), 'en el vídeo, «Carruseles de este vídeo»; las propuestas, hechas');
  // la pieza carrusel: las diapositivas, descargarlas y el texto; y «Aprobar» y las correcciones sin minuto
  localStorage.setItem('estudio-tab:' + N.id, JSON.stringify('edicion'));
  h = await ver('#/pieza/' + N.id);
  const panelEd = (h.split('data-panel="edicion"')[1] || '').split('data-panel="chat"')[0];
  ok((panelEd.match(/class="carr-diapo"/g) || []).length === N.carrusel.diapos.length && /class="carr-diapo"/.test(h.split('data-panel="resumen"')[1] || '') && /download="Corte de peso en 4 pasos 1\.jpg"/.test(h) && /data-act="carr-mover" data-n="1"/.test(h), 'las diapositivas en la app (deslizando, con flechas) y cada una se descarga');
  ok(/Texto de las 6 diapositivas/.test(h) && /data-act="carr-copiar-pie"/.test(h), 'el texto de las diapositivas y el de la publicación (para copiarlo)');
  ok(/class="blk corr-carr"[^]*?Añadir corrección[^]*?data-act="aprobar"/.test(h), '«Aprobar» y las correcciones sin minuto, como en cualquier carrusel');
  await datos.corregir(N.id, [{ minuto: null, texto: 'En la portada, «sin sustos» en otra línea' }]); await entra('u-moha');
  h = await ver('#/pieza/' + N.id);
  ok(/Se monta solo con el texto aprobado/.test(h) && !/Falta el bruto/.test(h), 'corregido: vuelve a la cola y se monta solo (nada de «falta el bruto»)');
  ok(/class="carr-diapo"/.test(h) && /Se está corrigiendo[^<]*versión 1/.test(h), 'B14: mientras se corrige, se siguen viendo las diapositivas de ahora, y dice que se está corrigiendo');
  await entra('u-sara'); ok(!/data-act="carr-pedir"/.test(await ver('#/pieza/' + L.id).catch(() => '')), 'una colaboradora no saca carruseles');
  await entra('u-moha');
}
// ---------- comprobaciones de toda la app (0.5.2): enlaces, acciones, «undefined» y nombres internos
import { readFileSync } from 'node:fs';
const fuente = readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
const RUTAS = new Set(['', 'tablero', 'calendario', 'editor', 'claude', 'metricas', 'estilos', 'estilo', 'equipo', 'ajustes', 'pieza', 'mas']);
const ruta = h => h.replace(/^#\/?/, '').split(/[/?]/)[0];
// 1. Cada href="#/…" pintado y cada go('#/…') del código lleva a una vista que existe; y, para ese rol, no cae en el inicio
const enCodigo = [...fuente.matchAll(/go\('(#\/[^']*)'/g)].map(m => m[1]);
ok(enCodigo.every(h => RUTAS.has(ruta(h))), `go('#/…') del código, todos a vistas que existen (${[...new Set(enCodigo)].join(', ')})`);
const INICIO = /<h1>(Te toca|Mis piezas|Inicio)<\/h1>/;
for (const u of ['u-moha', 'u-ayman', 'u-sara']) {
  await datos.entrarComo(u);
  S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0];
  const [m, p, pe, c] = await Promise.all([datos.miembros(S.esp.id), datos.piezas(S.esp.id), datos.misPermisos(S.esp.id), datos.canales(S.esp.id)]);
  Object.assign(S, { miembros: m, piezas: p, perm: pe, canales: c, filtro: '', estilos: await datos.estilos(S.esp.id), peticiones: await datos.peticionesEstilos(S.esp.id) });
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
const cuerpoDe = f => fuente.slice(fuente.indexOf(f), fuente.indexOf('\n}\n', fuente.indexOf(f)));
const onChange = cuerpoDe('async function onChange(') + cuerpoDe('async function guardarPaquete(') + cuerpoDe('function enlazarApp(');   // 0.19.1: los de títulos y miniaturas, aparte
const sinChange = [...cambios].filter(a => !new RegExp(`(a|actChange) === '${a}'`).test(onChange));
ok(!sinChange.length, `cada data-act-change tiene su manejador (${cambios.size})${sinChange.length ? ' · faltan: ' + sinChange.join(', ') : ''}`);
// 3 y 4. Nada visible dice «undefined», «null», «NaN» ni nombres internos («Panel», «Mac»)
const visible = html => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]*?(?:title|placeholder|aria-label)="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
const raros = pintadas.filter(x => /\b(undefined|null|NaN)\b/.test(visible(x.html))).map(x => `${x.u} ${x.h}: «${visible(x.html).match(/.{0,30}\b(undefined|null|NaN)\b.{0,30}/)[0].trim()}»`);
ok(!raros.length, `ninguna vista pinta «undefined», «null» ni «NaN» (${pintadas.length} vistas)${raros.length ? ' · ' + raros.slice(0, 3).join(' | ') : ''}`);
const internos = pintadas.filter(x => /\bPanel\b|\bMac\b/.test(visible(x.html))).map(x => `${x.u} ${x.h}: «${visible(x.html).match(/.{0,30}\b(Panel|Mac)\b.{0,30}/)[0].trim()}»`);
ok(!internos.length, `ningún texto visible menciona «Panel» ni «Mac»${internos.length ? ' · ' + internos.slice(0, 3).join(' | ') : ''}`);
// 0.13.0 · ConteniOS: el nombre de antes ya no se ve (la dirección y los nombres internos sí siguen siendo «estudio»)
const viejo = pintadas.filter(x => /Estudio de contenido|\b(?:el|del|al|El|en el) Estudio\b/.test(visible(x.html))).map(x => `${x.u} ${x.h}: «${visible(x.html).match(/.{0,30}(Estudio de contenido|\b(?:el|del|al|El|en el) Estudio\b).{0,30}/)[0].trim()}»`);
ok(!viejo.length, `ningún texto visible dice «Estudio de contenido» ni «el Estudio»${viejo.length ? ' · ' + viejo.slice(0, 3).join(' | ') : ''}`);
ok(pintadas.some(x => /<div class="tb-brand"><a class="tb-logo" href="#\/" title="Ir al inicio" aria-label="ConteniOS, ir al inicio"><img class="logotipo claro" src="marca\/logotipo-claro\.svg" alt=""><img class="logotipo oscuro"/.test(x.html)) && pintadas.some(x => /ConteniOS \d+\.\d+\.\d+ · /.test(x.html)),
  'la barra lateral lleva el logotipo de ConteniOS (claro y oscuro) y Ajustes dice «ConteniOS <versión>»');

const nueva = fuente.slice(fuente.indexOf('function abrirNueva('), fuente.indexOf('\n}\n', fuente.indexOf('function abrirNueva(')));
ok(/id="n-fase">[^\n]*f\.id === 'idea' \? 'selected'/.test(nueva) && /hojaFija\(/.test(nueva) && /<details class="mas">/.test(nueva), '«Nueva pieza»: empieza en Idea, ventana con cuerpo propio y «Más opciones»');
ok(!pintadas.some(x => /<span>· /.test(x.html)), 'sin «·» suelto delante de la fecha en las filas');
console.log(`\nv${VERSION}: ${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

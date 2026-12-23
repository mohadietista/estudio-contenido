// 0.19.1 · Nada de lo escrito se pierde ni se guarda en otra pieza. En Chrome, con el motor de Supabase de verdad y la red simulada
// (pruebas/_banco.mjs). Uso: node pruebas/sin_perder_prueba.mjs [carpeta de otra app]   (con la 0.19.0 tienen que fallar)
// SIN_PARTE25=1: como si la parte 25 del SQL no estuviera pasada (guardar en dos pasos). Tiene que ir igual
import { abrirChrome, servir, datosBanco, hayChrome, espera, APP } from './_banco.mjs';
if (!hayChrome()) { console.log('Sin Chrome: esta prueba se salta (ESTUDIO_CHROME=<ruta>).'); process.exit(0); }
const dir = process.argv[2] || APP, solo = process.env.SOLO;
const base = await datosBanco(30); delete base.ficha;
// Dos piezas del dueño, escribibles, y una con vídeo para corregir
const A = 'pz-A', B = 'pz-B', C = 'pz-C', mod = base.piezas.find(p => p.formato === 'reel');
const nueva = (id, titulo, mas) => ({ ...mod, id, titulo, fase: 'guion', formato: 'largo', canal_id: base.canales[0].id, editar: null, idea: 'idea de ' + id, guion_gancho: 'gancho de ' + id, guion_desarrollo: '', guion_cta: '', indicaciones: 'ind de ' + id, titulos: [{ texto: 'uno ' + id, elegido: true }, { texto: 'dos ' + id, elegido: false }], miniaturas: [{ id: 'm1', nota: 'mini de ' + id, elegida: true }], asignado_a: null, asignado_claude: false, version_actual: 0, editado_url: null, bruto_url: null, publicado_url: null, fecha: null, ...mas });
base.piezas.push(nueva(A, 'Pieza A'), nueva(B, 'Pieza B'), nueva(C, 'Pieza C', { fase: 'para_revisar', formato: 'reel', editado_url: 'demo/muestra.mp4', version_actual: 1 }), nueva('pz-D', 'Pieza D', { fase: 'grabado', formato: 'reel', bruto_url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view', asignado_claude: true, asignado_a: null }));
const s = await servir(dir), chrome = await abrirChrome(), res = [];
const FILA = id => `__red.db.piezas.find(p => p.id === '${id}')`;
const otraVez = [];   // lo que falla se repite solo, sin nada a la vez
async function caso(nombre, f, opc = {}, segunda = false) {
  if (solo && !nombre.startsWith(solo)) return;
  const p = await chrome.pagina({ ancho: 1280, alto: 900, banco: { db: base, yo: 'u-moha', espera: 40, sinParte25: !!process.env.SIN_PARTE25, ...opc } });
  if (process.env.CPU) await p.cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU });   // como con el ordenador cargado
  const fallos = [], ok = (c, m) => { if (!c) fallos.push(m); };
  const x = { p, ok,
    async abrir(h, sel) { await p.ir(s.url + '/' + h); await p.hasta(`!!document.querySelector(${JSON.stringify(sel || '#app h1')})`, 8000); await p.calma(250); },
    ficha: (id, tab = 'guion') => p.js(`localStorage.setItem('estudio-tab:${id}', JSON.stringify('${tab}'))`),
    async irA(h, tit) { await p.js(`location.hash = ${JSON.stringify(h)}`); if (tit) await p.hasta(`(document.querySelector('#app h1')||{}).textContent === ${JSON.stringify(tit)} && !document.querySelector('.esq')`, 12000); await p.calma(200, true); },
    // se pone el cursor al final del campo y se escribe con el teclado (sin salir de él)
    async escribe(sel, t, borra) { await p.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('no está ' + ${JSON.stringify(sel)}); for (let d = e.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; e.focus(); if (e.isContentEditable) { const r = document.createRange(); r.selectNodeContents(e); ${borra ? '' : 'r.collapse(false);'} getSelection().removeAllRanges(); getSelection().addRange(r); } else if (${!!borra}) e.select(); else e.selectionStart = e.selectionEnd = e.value.length; })()`); await p.cdp('Input.insertText', { text: t }); },
    val: sel => p.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? (e.isContentEditable ? e.textContent : e.value) : null; })()`),
    bd: (id, c) => p.js(`JSON.stringify(${FILA(id)}['${c}'])`).then(t => JSON.parse(t)), salir: () => p.js('document.activeElement.blur()'), red: m => p.js(`__red.modo = '${m}'`),
    texto: () => p.js(`document.querySelector('#app').innerText`), toast: () => p.js(`(document.querySelector('.toast')||{}).textContent || ''`) };
  try { await Promise.race([f(x), espera(60000).then(() => { throw new Error('más de 60 s'); })]); } catch (e) { fallos.push('se para: ' + String(e.message).split('\n')[0].slice(0, 160)); }
  const err = p.errores.filter(e => !/Failed to fetch|net::|play\(\)/.test(e)); if (err.length) fallos.push('error en la consola: ' + err[0].slice(0, 160));
  await Promise.race([p.cerrar(), espera(1000)]); if (fallos.length && !segunda) return void otraVez.push(() => caso(nombre, f, opc, true)); res.push([nombre + (segunda && !fallos.length ? '  (a la segunda)' : ''), fallos]);
}
// De A a B con «atrás» y el cursor dentro del campo: lo escrito va a A, y B no cambia
const atras = (campo, sel, mira, tab) => caso(`R1 · ${campo}: con el cursor dentro y «atrás», va a su pieza`, async x => {
  await x.abrir('#/', '.fila'); await x.ficha(A, tab); await x.ficha(B, tab); await x.irA('#/pieza/' + B, 'Pieza B'); await x.irA('#/pieza/' + A, 'Pieza A');
  const antesB = await x.p.js(`JSON.stringify(${FILA(B)})`); await x.escribe(sel, ' MARCA'); await x.p.js('history.back()'); await x.p.hasta(`document.querySelector('#app h1').textContent === 'Pieza B'`, 6000); await x.p.calma(700);
  x.ok(await x.p.js(`JSON.stringify(${FILA(B)})`) === antesB, 'la pieza B ha cambiado'); await mira(x);
});
const enA = c => async x => x.ok(JSON.stringify(await x.bd(A, c)).includes('MARCA'), `no está en la pieza A (${c})`);
const tareas = [
  () => atras('la idea', '[data-campo=idea]', enA('idea'), 'guion'),
  () => atras('el gancho', '[data-campo=guion_gancho]', enA('guion_gancho'), 'guion'),
  () => atras('el título', '[data-titulo]', enA('titulo'), 'guion'),
  () => atras('una opción de título', '[data-act-change=tit-texto]', enA('titulos'), 'guion'),
  () => atras('la nota de una miniatura', '[data-act-change=mini-nota]', enA('miniaturas'), 'guion'),
  () => atras('el chat', '#chtx', async x => { x.ok(!(await x.val('#chtx')).includes('MARCA'), 'sale en el chat de B'); await x.irA('#/pieza/' + A, 'Pieza A'); x.ok((await x.val('#chtx')).includes('MARCA'), 'no está al volver a A'); }, 'chat'),
  () => atras('el editado y su nota', '#editado', async x => { x.ok(!(await x.val('#editado')), 'sale en B'); await x.irA('#/pieza/' + A, 'Pieza A'); x.ok((await x.val('#editado') || '').includes('MARCA'), 'no está al volver a A'); }, 'edicion'),
  () => caso('R1 · una corrección a medias se queda en su pieza', async x => {
    await x.abrir('#/', '.fila'); await x.ficha(C, 'edicion'); await x.irA('#/pieza/' + B, 'Pieza B'); await x.irA('#/pieza/' + C, 'Pieza C'); await x.p.js(`document.querySelector('#btn-corr').click()`); await x.escribe('[data-borr]', 'MARCA');
    await x.p.js('history.back()'); await x.p.calma(600); x.ok(!(await x.p.js(`localStorage.getItem('estudio-corr:${B}')`)), 'se ha apuntado en B'); await x.irA('#/pieza/' + C, 'Pieza C'); x.ok(await x.val('[data-borr]') === 'MARCA', 'no está al volver'); }),
  () => caso('P1 · sin red, al salir del campo el texto se queda y se puede reintentar', async x => {
    await x.abrir('#/pieza/' + A); await x.red('cortada'); await x.escribe('[data-campo=idea]', ' MARCA'); await x.salir(); await x.p.calma(600);
    x.ok((await x.val('[data-campo=idea]') || '').includes('MARCA'), 'se ha borrado lo escrito'); x.ok(/Sin guardar/.test(await x.texto()), 'no dice «Sin guardar»');
    await x.red('ok'); await x.p.js(`(document.querySelector('[data-act=campo-reintentar]')||{click(){}}).click()`); await x.p.calma(500); x.ok((await x.bd(A, 'idea')).includes('MARCA'), '«Reintentar» no lo guarda'); x.ok(!/Sin guardar/.test(await x.texto()), 'sigue diciendo «Sin guardar»'); }),
  () => caso('P2 · al recargar, lo escrito sigue ahí', async x => {
    await x.abrir('#/pieza/' + A); await x.escribe('[data-campo=idea]', ' MARCA'); await x.p.js('__red.modo = "cortada"; 1'); await x.p.cdp('Page.reload'); await x.p.calma(300); await x.p.hasta(`!!document.querySelector('[data-campo=idea]')`, 8000); await x.p.calma(300);
    x.ok((await x.val('[data-campo=idea]') || '').includes('MARCA'), 'se ha perdido'); x.ok(/Sin guardar/.test(await x.texto()), 'no avisa de que está sin guardar'); }),
  () => caso('P2 · si en el servidor hay algo más nuevo, enseña los dos y elige la persona', async x => {
    for (const q of ['mio', 'servidor']) { await x.abrir('#/pieza/' + A); await x.escribe('[data-campo=idea]', ` MARCA-${q}`); await x.p.js(`${FILA(A)}.idea = 'LO NUEVO ${q}'; __red.guardar()`); await x.salir(); await x.p.calma(500);
      x.ok(await x.bd(A, 'idea') === `LO NUEVO ${q}`, 'ha pisado lo del servidor'); const t = await x.texto(); x.ok(t.includes(`LO NUEVO ${q}`) && /Lo tuyo/.test(t), 'no enseña los dos');
      await x.p.js(`document.querySelector('[data-act=campo-elegir][data-q=${q}]').click()`); await x.p.calma(600); x.ok((await x.bd(A, 'idea')).includes(q === 'mio' ? 'MARCA-mio' : 'LO NUEVO servidor'), 'no queda lo elegido: ' + q); x.ok((await x.val('[data-campo=idea]')).includes(q === 'mio' ? 'MARCA-mio' : 'LO NUEVO servidor'), 'en pantalla no queda lo elegido: ' + q); } }),
  () => caso('P3 · dos títulos seguidos con la red lenta: se guardan los dos', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 400'); await x.escribe('[data-act-change=tit-texto][data-i="0"]', ' PRIMERO'); await x.escribe('[data-act-change=tit-texto][data-i="1"]', ' SEGUNDO'); await x.salir(); await x.p.calma(3000);
    const t = JSON.stringify(await x.bd(A, 'titulos')); x.ok(t.includes('PRIMERO') && t.includes('SEGUNDO'), 'falta uno: ' + t); }),
  () => caso('P3 · añadir, escribir y quitar títulos deprisa: queda lo que se ve', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 250'); await x.escribe('[data-act-change=tit-texto][data-i="1"]', ' DOS'); await x.p.js(`document.querySelector('[data-act=tit-quitar][data-i="0"]').click()`); await x.p.calma(60, true); await x.p.js(`document.querySelector('[data-act=tit-add]').click()`); await x.p.calma(2600);
    const ve = await x.p.js(`JSON.stringify([...document.querySelectorAll('[data-act-change=tit-texto]')].map(e => e.value))`), hay = JSON.stringify((await x.bd(A, 'titulos')).map(t => t.texto)); x.ok(ve === hay && hay === JSON.stringify([`dos ${A} DOS`, '']), `en pantalla ${ve}, guardado ${hay}`); }),
  () => caso('P4 · un aviso en tiempo real no borra el editado ni la nota', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js(`document.querySelector('[data-act=tab][data-t=edicion]').click()`); await x.escribe('#editado', 'https://drive.google.com/x'); await x.escribe('#nota-ed', 'mi nota'); await x.salir(); await x.p.calma(600);
    await x.p.js(`__red.avisar('piezas', 'UPDATE', ${FILA(B)})`); await x.p.calma(700); x.ok(await x.val('#editado') === 'https://drive.google.com/x' && await x.val('#nota-ed') === 'mi nota', 'se han borrado con el aviso');
    x.ok(await x.p.js(`document.querySelector('#editado').offsetParent !== null`), 'están, pero el bloque se ha cerrado'); }),
  () => caso('P4 · volver de otra app no borra el editado ni las instrucciones de la IA', async x => {
    const vuelve = `(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); } })()`;
    await x.abrir('#/pieza/' + A); await x.p.js(`document.querySelector('[data-act=tab][data-t=edicion]').click()`); await x.escribe('#editado', 'MARCA'); await x.salir(); await x.p.calma(500); await x.p.js(vuelve); await x.p.calma(700); x.ok(await x.val('#editado') === 'MARCA', 'el editado se ha borrado');
    await x.irA('#/ajustes', 'Ajustes'); await x.escribe('#ia-espacio', 'NORMAS'); await x.escribe('#ia-yo', 'SOBRE MI'); await x.salir(); await x.p.calma(500); await x.p.js(vuelve); await x.p.calma(900); x.ok((await x.val('#ia-espacio')).includes('NORMAS') && (await x.val('#ia-yo')).includes('SOBRE MI'), 'las instrucciones se han borrado'); }),
  () => caso('P5 · «Nueva pieza» con algo escrito pregunta antes de cerrarse', async x => {
    await x.abrir('#/', '[data-act=nueva]'); await x.p.js(`document.querySelector('[data-act=nueva]').click()`); await x.escribe('#n-titulo', 'MARCA'); await x.p.js(`document.querySelector('.sheet-bg').click()`); await x.p.calma(200);
    x.ok(await x.val('#n-titulo') === 'MARCA', 'se ha cerrado y perdido'); x.ok(await x.p.js(`document.querySelectorAll('.sheet-bg').length`) === 2, 'no pregunta');
    await x.p.js(`(document.querySelector('.pregunta [data-r="0"]')||{click(){}}).click()`); await x.p.calma(100, true); x.ok(await x.val('#n-titulo') === 'MARCA', '«Cancelar» no la deja abierta');
    await x.p.js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await x.p.calma(100, true); await x.p.js(`(document.querySelector('.pregunta [data-r="1"]')||{click(){}}).click()`); await x.p.calma(100, true); x.ok(await x.p.js(`document.querySelectorAll('.sheet-bg').length`) === 0, 'al decir que sí no se cierra');
    await x.p.js(`document.querySelector('[data-act=nueva]').click()`); x.ok(await x.val('#n-titulo') === '', 'lo descartado vuelve'); await x.p.js(`document.querySelector('.sheet-bg').click()`); await x.p.calma(100, true); x.ok(await x.p.js(`document.querySelectorAll('.sheet-bg').length`) === 0, 'vacía, también pregunta'); }),
  () => caso('P6 · con la red lenta, no repinta encima de lo que se está escribiendo', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 500'); await x.p.js(`__red.avisar('piezas', 'UPDATE', ${FILA(B)})`); await x.p.calma(300);   // el repintado ya está pidiendo sus datos
    await x.escribe('[data-campo=idea]', ' MARCA'); await x.p.calma(3500);
    x.ok((await x.val('[data-campo=idea]')).includes('MARCA'), 'se ha borrado mientras se escribía'); x.ok(await x.p.js(`document.activeElement.dataset.campo === 'idea'`), 'ha perdido el cursor'); await x.p.cdp('Input.insertText', { text: '!' }); await x.salir(); await x.p.calma(2500); x.ok((await x.bd(A, 'idea')).endsWith('MARCA!'), 'no se guarda al salir'); }),
  () => caso('P6 · lo que se escribe mientras se guarda lo anterior también se guarda', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 400'); await x.escribe('[data-campo=idea]', ' UNO'); await x.salir(); await x.p.calma(200); await x.escribe('[data-campo=idea]', ' DOS'); await x.p.calma(1200); await x.salir(); await x.p.calma(3500);
    x.ok(await x.bd(A, 'idea') === `idea de ${A} UNO DOS`, 'guardado: ' + await x.bd(A, 'idea')); x.ok(await x.val('[data-campo=idea]') === `idea de ${A} UNO DOS`, 'en pantalla: ' + await x.val('[data-campo=idea]')); x.ok(!/Sin guardar|Ha cambiado/.test(await x.texto()), 'dice que falta algo por guardar'); }),
  () => caso('P1 · una red que no contesta también acaba en «Sin guardar»', async x => {
    await x.abrir('#/pieza/' + A); await x.red('colgada'); await x.escribe('[data-campo=idea]', ' MARCA'); await x.salir(); await x.p.calma(15800); x.ok((await x.val('[data-campo=idea]')).includes('MARCA') && /Sin guardar/.test(await x.texto()), 'no lo dice'); }),
  () => caso('P2 · en Ajustes, las instrucciones de la IA cambiadas por otro no se pisan', async x => {
    await x.abrir('#/ajustes', '#ia-espacio'); await x.escribe('#ia-espacio', 'MIAS'); await x.p.js(`__red.db.espacios[0].instrucciones_ia = 'DE OTRO'; __red.guardar(); document.querySelector('[data-act=guardar-instr-ia]').click()`); await x.p.calma(900);
    x.ok(await x.p.js('__red.db.espacios[0].instrucciones_ia') === 'DE OTRO', 'las ha pisado'); x.ok(await x.val('#ia-espacio') === 'MIAS' && await x.p.js(`!!document.querySelector('.est-campo.choque')`), 'no enseña las dos'); }),
  () => caso('P5 · «Nueva pieza» cerrada con «atrás»: al abrirla otra vez, sigue lo escrito', async x => {
    await x.abrir('#/', '[data-act=nueva]'); await x.irA('#/tablero', 'Tablero'); await x.p.js(`document.querySelector('[data-act=nueva]').click()`); await x.escribe('#n-titulo', 'MARCA'); await x.p.js('history.back()'); await x.p.calma(500); await x.p.js(`document.querySelector('[data-act=nueva]').click()`); x.ok(await x.val('#n-titulo') === 'MARCA', 'se ha perdido'); }),
  () => caso('P2 · cerrar sesión con algo sin guardar pregunta antes', async x => {
    await x.abrir('#/pieza/' + A); await x.red('cortada'); await x.escribe('[data-campo=idea]', ' MARCA'); await x.salir(); await x.p.calma(400); await x.irA('#/ajustes', 'Ajustes'); await x.p.js(`document.querySelector('[data-act=salir]').click()`); await x.p.calma(300);
    x.ok(await x.p.js(`!!document.querySelector('.pregunta')`), 'no pregunta'); }),
  () => caso('R3 · si no se puede cargar el otro espacio, se queda en el de antes y lo dice', async x => {
    await x.abrir('#/ajustes', '[data-act-change=espacio]'); const n = await x.p.js('__estudio.S.esp.nombre'); await x.red('cortada'); await x.p.js(`(() => { const e = document.querySelector('[data-act-change=espacio]'); e.value = 'esp-otro'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await x.p.calma(700);
    x.ok(await x.p.js('__estudio.S.esp.nombre') === n && await x.p.js(`__estudio.S.piezas.every(p => p.espacio_id === __estudio.S.esp.id)`), 'se ha quedado a medias'); x.ok(/sigues en/i.test(await x.toast()), 'no lo dice'); x.ok(await x.p.js(`(document.querySelector('[data-act-change=espacio]')||{}).value`) !== 'esp-otro', 'el selector dice el otro');
    x.ok(await x.p.js(`localStorage.getItem('estudio-espacio')`) !== '"esp-otro"', 'al volver a abrir se iría al otro'); }),
  () => caso('R3 · «atrás» no abre una pieza de otro espacio', async x => {
    await x.abrir('#/', '.fila'); await x.irA('#/pieza/' + A, 'Pieza A'); await x.irA('#/ajustes', 'Ajustes'); await x.p.js(`(() => { const e = document.querySelector('[data-act-change=espacio]'); e.value = 'esp-otro'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await x.p.hasta(`__estudio.S.esp.id === 'esp-otro' && __estudio.S.piezas.length === 1`); await x.p.calma(300);
    await x.p.js('history.back()'); await x.p.calma(700); const t = await x.texto(); x.ok(!t.includes('idea de ' + A) && !/Lo esencial/.test(t), 'abre la pieza del otro espacio'); x.ok(/otro espacio/i.test(t), 'no lo explica'); }),
  () => caso('Minuto · quitar una corrección no esconde el minuto de las demás', async x => {
    await x.abrir('#/', '.fila'); await x.ficha(C, 'edicion'); await x.irA('#/pieza/' + C, 'Pieza C'); for (let i = 0; i < 3; i++) await x.p.js(`document.querySelector('#btn-corr').click()`); await x.p.js(`document.querySelector('[data-act=borr-quitar]').click()`); await x.p.calma(100, true);
    x.ok(await x.p.js(`document.querySelectorAll('[data-borr-min]').length`) === 2, 'quedan ' + await x.p.js(`document.querySelectorAll('[data-borr-min]').length`) + ' minutos de 2'); }),
  () => caso('Envío · si el chat falla, el mensaje vuelve a la caja', async x => {
    await x.abrir('#/', '.fila'); await x.ficha(A, 'chat'); await x.irA('#/pieza/' + A, 'Pieza A'); await x.escribe('#chtx', 'MARCA'); await x.red('cortada'); await x.p.js(`document.querySelector('.chin [data-act=enviar]:not([data-claude])').click()`); await x.p.calma(500); x.ok(await x.val('#chtx') === 'MARCA', 'se ha perdido'); }),
  // Segunda vuelta de la revisión (23-12-2026)
  () => caso('Título · borrarlo letra a letra y salir lo deja como estaba, sin borrador', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js(`document.querySelector('[data-titulo]').focus()`); for (const t of ['Pie', 'P', '']) await x.p.js(`(() => { const e = document.querySelector('[data-titulo]'); e.textContent = '${t}'; e.dispatchEvent(new InputEvent('input', { bubbles: true })); })()`);
    await x.salir(); await x.p.calma(300); await x.irA('#/pieza/' + B, 'Pieza B'); await x.irA('#/pieza/' + A); await x.p.calma(500); x.ok(await x.val('[data-titulo]') === 'Pieza A' && await x.bd(A, 'titulo') === 'Pieza A', 'queda: ' + await x.val('[data-titulo]')); }),
  ...[100, 600].map(ms => () => caso(`Deshacer lo escrito mientras se guarda (${ms} ms): queda deshecho`, async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = ' + ms); await x.escribe('[data-campo=idea]', ' ALGO'); await x.salir(); await x.p.calma(30, true); await x.escribe('[data-campo=idea]', `idea de ${A}`, true); await x.salir(); await espera(ms * 7 + 600);
    x.ok(await x.bd(A, 'idea') === `idea de ${A}`, 'guardado: ' + await x.bd(A, 'idea')); x.ok(await x.val('[data-campo=idea]') === `idea de ${A}`, 'en pantalla: ' + await x.val('[data-campo=idea]')); x.ok(!/Sin guardar|Ha cambiado/.test(await x.texto()), 'dice que falta algo por guardar'); })),
  () => caso('Mandar · «Corregir aquí» lleva las indicaciones recién escritas', async x => {
    await x.abrir('#/', '.fila'); await x.ficha('pz-D', 'edicion'); await x.irA('#/pieza/pz-D', 'Pieza D'); await x.escribe('#ind-ed', ' NUEVAS'); await x.p.js(`document.querySelector('#btn-corr').click()`); await x.escribe('[data-borr]', 'CORRIGE'); await x.p.js(`document.querySelector('[data-act=mandar-corr]').click()`); await x.p.calma(1500);
    const m = String(await x.p.js('__red.mandada')); x.ok(m.includes('NUEVAS') && m.includes('CORRIGE'), 'se ha mandado: ' + m); }),
  () => caso('Mandar · si otra persona ha cambiado las indicaciones, no las pisa', async x => {
    await x.abrir('#/', '.fila'); await x.ficha('pz-D', 'edicion'); await x.irA('#/pieza/pz-D', 'Pieza D'); await x.escribe('#ind-ed', ' MIAS'); await x.p.js(`${FILA('pz-D')}.indicaciones = 'DE OTRO'; __red.guardar(); document.querySelector('[data-act=mandar-editar]').click()`); await x.p.calma(1200);
    x.ok(await x.p.js('__red.mandada === undefined') && await x.bd('pz-D', 'indicaciones') === 'DE OTRO', 'las ha pisado'); x.ok(/Lo tuyo/.test(await x.texto()), 'no enseña las dos'); }),
  () => caso('Mandar · con un guardado atascado, abrir otra pieza no mezcla las indicaciones', async x => {
    await x.abrir('#/', '.fila'); await x.ficha(A, 'edicion'); await x.ficha('pz-D', 'edicion'); await x.irA('#/pieza/pz-D', 'Pieza D'); await x.red('colgada'); await x.escribe('#ind-ed', ' DE-D'); await x.p.js(`document.querySelector('[data-act=mandar-editar]').click()`); await x.p.calma(300);
    await x.red('ok'); await x.irA('#/pieza/' + A, 'Pieza A'); await x.p.calma(17000); const m = await x.p.js('__red.mandada === undefined ? null : __red.mandada'), d = await x.bd('pz-D', 'indicaciones'); x.ok((m === null || m === 'ind de pz-D DE-D') && !String(d).includes('pz-A'), `mandado: ${m}; en D: ${d} (no contesta)`); }),
  () => caso('Mandar · si llegó pero se perdió la respuesta, al repetir no se duplica la corrección', async x => {
    await x.abrir('#/', '.fila'); await x.ficha('pz-D', 'edicion'); await x.irA('#/pieza/pz-D', 'Pieza D'); await x.p.js(`${FILA('pz-D')}.indicaciones = 'ind de pz-D\\nCORRIGE'; __red.guardar(); document.querySelector('#btn-corr').click()`); await x.escribe('[data-borr]', 'CORRIGE'); await x.p.js(`document.querySelector('[data-act=mandar-corr]').click()`); await x.p.calma(1500);
    const m = String(await x.p.js('__red.mandada')); x.ok(m.split('CORRIGE').length === 2, 'mandado: ' + m); }),
  () => caso('Fecha · un cambio que no contesta no bloquea lo que se escribe después', async x => {
    await x.abrir('#/pieza/' + A); await x.red('colgada'); await x.p.js(`(() => { const e = document.querySelector('[data-campo=fecha]'); e.value = '2027-01-15'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await x.p.calma(200); await x.red('ok'); await x.escribe('[data-campo=idea]', ' MARCA'); await x.salir(); await x.p.calma(16500);
    x.ok((await x.bd(A, 'idea')).includes('MARCA'), 'el texto no se guarda'); }),
  // 0.20.0 · lo que quedaba apuntado de la revisión
  () => caso('Red colgada · tres textos: avisa pronto, no espera 15 s por cada uno y salir no se queda parado', async x => {   // (no contesta)
    await x.abrir('#/pieza/' + A); await x.red('colgada'); const t0 = Date.now(); for (const [c, t] of [['idea', ' UNO'], ['guion_gancho', ' DOS'], ['guion_desarrollo', 'TRES']]) await x.escribe(`[data-campo=${c}]`, t); await x.salir();
    await x.p.calma(5000); x.ok((await x.texto()).split('Sin guardar').length === 4, 'a los 5 s no avisa en los tres'); await x.p.hasta(`document.querySelectorAll('[data-act=campo-reintentar]').length === 3`, 14000); x.ok(Date.now() - t0 < 19000, `tarda ${Date.now() - t0} ms en darse por enterada`);
    await x.escribe('[data-campo=idea]', '!'); await x.salir(); await x.p.js(`location.hash = '#/ajustes'`); await x.p.hasta(`!!document.querySelector('[data-act=salir]')`); const t1 = Date.now(); await x.p.js(`document.querySelector('[data-act=salir]').click()`); await x.p.hasta(`!!document.querySelector('.pregunta')`, 6000); x.ok(Date.now() - t1 < 4000, `salir tarda ${Date.now() - t1} ms en preguntar`); }),
  () => caso('Otras piezas · lo que quedó sin guardar sale en «Te toca» y se guarda solo al volver la red', async x => {
    await x.abrir('#/pieza/' + B); await x.irA('#/pieza/' + A, 'Pieza A'); await x.red('cortada'); await x.escribe('[data-campo=idea]', ' DE-A'); await x.salir(); await x.p.calma(300); await x.irA('#/pieza/' + B); await x.escribe('[data-campo=guion_gancho]', ' DE-B'); await x.salir(); await x.p.calma(300); await x.irA('#/', 'Te toca');
    const t = await x.p.js(`(document.querySelector('.sin-guardar')||{}).innerText || ''`); x.ok(/Pieza A/.test(t) && /Pieza B/.test(t) && /Idea/.test(t) && /Gancho/.test(t), 'no salen: ' + t); await x.red('ok'); await x.p.js(`dispatchEvent(new Event('online'))`); await x.p.calma(1500);
    x.ok((await x.bd(A, 'idea')).includes('DE-A') && (await x.bd(B, 'guion_gancho')).includes('DE-B'), 'no se guardan solos'); x.ok(!(await x.p.js(`!!document.querySelector('.sin-guardar')`)), 'siguen saliendo'); }),
  () => caso('Falso aviso · deshacer sin red no dice «Sin guardar»', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 300'); await x.escribe('[data-campo=idea]', ' ALGO'); await x.salir(); await x.p.calma(30, true); await x.escribe('[data-campo=idea]', `idea de ${A}`, true); await x.red('cortada'); await x.salir(); await x.p.calma(1500); x.ok(!/Sin guardar/.test(await x.p.js(`document.querySelector('[data-panel=guion]').innerText`)), 'lo dice'); x.ok(await x.val('[data-campo=idea]') === `idea de ${A}`, 'en pantalla: ' + await x.val('[data-campo=idea]')); }),
  () => caso('Falso aviso · tocar dos veces el título mientras se guarda otro campo', async x => {
    await x.abrir('#/pieza/' + A); await x.p.js('__red.espera = 900'); await x.escribe('[data-campo=idea]', ' ALGO'); await x.salir(); for (let i = 0; i < 2; i++) { await x.p.js(`document.querySelector('[data-titulo]').focus()`); await x.p.calma(60, true); await x.salir(); await x.p.calma(60, true); } x.ok(!(await x.p.js(`Object.keys(localStorage).some(k => k.endsWith(':titulo'))`)), 'apunta un título que no ha cambiado'); await x.p.calma(400); x.ok(!/Sin guardar/.test(await x.texto()), 'lo dice mientras se guarda'); await x.p.calma(5000); x.ok(!/Sin guardar/.test(await x.texto()), 'lo dice después'); x.ok(!(await x.p.js(`Object.keys(localStorage).some(k => k.endsWith(':titulo'))`)), 'queda un borrador del título'); }),
  () => caso('Duda · se corta la red al mandar un texto que sí llegó: no se toma por el cambio de otra persona', async x => {
    await x.abrir('#/pieza/' + A); await x.escribe('[data-campo=idea]', ' UNO'); await x.p.js('__red.perdida = /PATCH|guardar_campo/'); await x.salir(); await x.p.calma(500); await x.escribe('[data-campo=idea]', ' DOS'); await x.p.js('__red.perdida = null'); await x.salir(); await x.p.calma(900); x.ok(!/Ha cambiado/.test(await x.texto()), 'dice que lo ha cambiado otra persona'); x.ok(await x.bd(A, 'idea') === `idea de ${A} UNO DOS`, 'guardado: ' + await x.bd(A, 'idea')); }),
  () => caso('Nueva pieza · al recuperarla, también quién edita, las redes y el estilo', async x => {
    await x.abrir('#/', '[data-act=nueva]'); await x.irA('#/tablero', 'Tablero'); const cambia = (q, v) => x.p.js(`(() => { const e = document.querySelector('${q}'); ${v == null ? 'e.click()' : `e.value = '${v}'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }))`}; })()`);
    await x.p.js(`document.querySelector('[data-act=nueva]').click()`); await x.escribe('#n-titulo', 'MARCA'); await cambia('#n-asig', 'u-ayman'); await cambia('.sheet .redes input[value=tiktok]'); await cambia('#estilo-n', 'lista'); await x.p.js('history.back()'); await x.p.calma(500); await x.p.js(`document.querySelector('[data-act=nueva]').click()`); await x.p.calma(100, true);
    x.ok(await x.p.js(`[document.querySelector('#n-titulo').value, document.querySelector('#n-asig').value, document.querySelector('#estilo-n').value, document.querySelector('.sheet .redes input[value=tiktok]').checked].join()`) === 'MARCA,u-ayman,lista,true', await x.p.js(`[document.querySelector('#n-titulo').value, document.querySelector('#n-asig').value, document.querySelector('#estilo-n').value, document.querySelector('.sheet .redes input[value=tiktok]').checked].join()`)); }),
  () => caso('Nueva pieza · irse mientras se crea no falla ni pierde quién edita', async x => {
    await x.abrir('#/', '[data-act=nueva]'); await x.irA('#/tablero', 'Tablero'); await x.p.js(`document.querySelector('[data-act=nueva]').click(); (() => { const c = document.querySelector('#n-canal'); if (c) c.value = c.options[c.options.length - 1].value; document.querySelector('#n-titulo').value = 'Me voy'; const a = document.querySelector('#n-asig'); a.value = [...a.options].find(o => o.value.startsWith('auto:')).value; window.__q = null; __estudio.datos.crearPieza = () => new Promise(r => setTimeout(() => r({ id: '${B}' }), 400)); const f = __estudio.datos.asignar; __estudio.datos.asignar = (i, q) => { __q = q; return Promise.resolve(); }; document.querySelector('#n-crear').click(); })()`); await x.p.calma(100, true); await x.p.js('history.back()'); await x.p.calma(1200);
    x.ok(String(await x.p.js('__q')).startsWith('auto:'), 'no pone quién edita: ' + await x.p.js('__q')); x.ok(await x.p.js('location.hash') === '#/', 'le lleva a otra pantalla: ' + await x.p.js('location.hash')); }),
  () => caso('Ventanas · «Cambiar canal» y las de estilos conservan lo escrito con «atrás»', async x => {
    await x.abrir('#/', '.fila'); await x.irA('#/equipo', 'Equipo y canales'); await x.p.js(`document.querySelector('[data-act=canal-editar]').click()`); await x.escribe('#c-estilo', 'MARCA'); await x.p.js('history.back()'); await x.p.calma(500); await x.irA('#/equipo', 'Equipo y canales'); await x.p.js(`document.querySelector('[data-act=canal-editar]').click()`); x.ok((await x.val('#c-estilo') || '').endsWith('MARCA'), 'el canal pierde: ' + await x.val('#c-estilo')); await x.p.js(`document.querySelector('#c-no').click()`); await x.p.calma(300); await x.p.js(`document.querySelector('[data-act=canal-editar]').click()`); x.ok(!(await x.val('#c-estilo')).includes('MARCA'), 'lo cancelado vuelve'); await x.p.js(`document.querySelector('#c-no').click()`); await x.p.calma(250);
    await x.irA('#/estilos', 'Estilos de edición'); await x.p.js(`document.querySelector('[data-act=estilo-crear]').click(); document.querySelector('.tipo.l').click()`); await x.escribe('#ge-nombre', 'Mi estilo'); await x.p.js(`document.querySelector('[data-ref-mas]').click()`); await x.p.js(`document.querySelectorAll('[data-ref]')[1].focus()`); await x.p.cdp('Input.insertText', { text: 'https://youtu.be/x' }); await x.p.js('history.back()'); await x.p.calma(500); await x.irA('#/estilos', 'Estilos de edición'); await x.p.js(`document.querySelector('[data-act=estilo-crear]').click()`);
    const v = await x.p.js(`[document.querySelector('#ge-nombre').value, document.querySelector('.tipo[aria-pressed="true"]').dataset.f, ...[...document.querySelectorAll('[data-ref]')].map(e => e.value)].join('|')`); x.ok(v === 'Mi estilo|largo||https://youtu.be/x', 'el estilo queda: ' + v); }),
  () => caso('Salir · avisa si hay correcciones o un mensaje a medias, y son de cada persona', async x => {
    await x.abrir('#/', '.fila'); await x.ficha(A, 'chat'); await x.irA('#/pieza/' + A, 'Pieza A'); await x.escribe('#chtx', 'A MEDIAS'); await x.salir(); x.ok(await x.p.js(`Object.keys(localStorage).some(k => k.startsWith('estudio-chat:u-moha:'))`), 'el mensaje no es de la persona'); await x.irA('#/ajustes', 'Ajustes'); await x.p.js(`document.querySelector('[data-act=salir]').click()`); await x.p.calma(300); x.ok(await x.p.js(`!!document.querySelector('.pregunta')`), 'no avisa'); }),
];
// de seis en seis: páginas independientes, sin cargar el ordenador
const lentas = tareas.filter(f => /no contesta/.test(String(f))); lentas.forEach(f => tareas.splice(tareas.indexOf(f), 1)); const larga = Promise.all(lentas.map(f => f()));
for (let i = 0; i < tareas.length; i += 6) await Promise.all(tareas.slice(i, i + 6).map(f => f()));
await larga; for (const f of otraVez) await f();
chrome.cerrar(); s.cerrar();
for (const [n, f] of res) { console.log(f.length ? '  FALLA' : '  ok   ', n); f.forEach(t => console.log('          ·', t)); }
const mal = res.filter(r => r[1].length).length; console.log(`\n${res.length} casos, ${mal} con fallo`); process.exit(mal ? 1 : 0);

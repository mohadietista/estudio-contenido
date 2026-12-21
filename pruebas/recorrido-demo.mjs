// Prueba del motor demo (sin navegador): recorrido completo de la fase 1 y permisos por rol y por miembro.
// Uso: node pruebas/recorrido-demo.mjs
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
const { crearDatos, teToca, hoyIso, lunesDe, sumarDias } = await import('../app/datos.js');
const d = crearDatos();
let fallos = 0, n = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const prohibido = async (f, m) => { try { await f(); ok(false, m + ' (debía dar error)'); } catch (e) { ok(e.name === 'SinPermiso' || /permiso|solo|no puedes|primero|al menos|elige el canal|archivado/i.test(e.message), m + ' → «' + e.message + '»'); } };
const como = async id => { await d.entrarComo(id); return (await d.espacios())[0].id; };

console.log('Recorrido: Moha crea y asigna a Ayman');
let E = await como('u-moha');
const lunes = sumarDias(lunesDe(hoyIso()), 7);
const canales = await d.canales(E);
const IG = canales.find(c => c.plataforma === 'instagram').id, ZOURI = canales.find(c => c.nombre === 'Moha Zouri').id;
const p = await d.crearPieza(E, { canal_id: IG, titulo: 'Prueba recorrido', formato: 'reel', fase: 'grabado', fecha: lunes, hora: '20:00', bruto_url: 'https://drive.google.com/file/d/bruto/view', asignado_a: 'u-ayman', indicaciones: 'Estilo natural' });
ok(p.asignado_a === 'u-ayman' && p.fase === 'grabado' && p.canal_id === IG, 'pieza creada en el Instagram, en Grabado y asignada a Ayman');

console.log('Ayman ve, sube el editado y lo marca listo');
E = await como('u-ayman');
ok(teToca(await d.piezas(E), 'editor', 'u-ayman').some(t => t.pieza.id === p.id && t.tipo === 'editar'), '«Te toca» editar para Ayman');
await prohibido(() => d.listoParaRevisar(p.id), 'no puede marcar listo sin editado');
await d.subirEditado(p.id, 'demo/muestra.mp4', 'primera');
await d.listoParaRevisar(p.id);
ok((await d.pieza(p.id)).fase === 'para_revisar', 'pasa a Para revisar (v1)');
await prohibido(() => d.aprobar(p.id), 'Ayman no aprueba');
await prohibido(() => d.corregir(p.id, [{ minuto: 3, texto: 'x' }]), 'Ayman no manda correcciones');

console.log('Moha corrige con el minuto');
E = await como('u-moha');
ok(teToca(await d.piezas(E), 'dueno', 'u-moha').some(t => t.pieza.id === p.id && t.tipo === 'revisar'), '«Te toca» revisar para Moha');
await d.corregir(p.id, [{ minuto: 12, texto: 'Sube los subtítulos' }, { minuto: 75, texto: 'Corta la pausa' }]);
let x = await d.pieza(p.id);
ok(x.fase === 'editando' && x.correcciones.length === 2 && x.correcciones[0].minuto === 12 && x.correcciones[0].version === 1, 'vuelve a Editando con 2 correcciones de la v1 (0:12 y 1:15)');

console.log('Ayman corrige');
E = await como('u-ayman');
ok(teToca(await d.piezas(E), 'editor', 'u-ayman').some(t => t.pieza.id === p.id && t.tipo === 'corregir'), '«Te toca» corregir para Ayman');
for (const c of x.correcciones) await d.marcarCorreccion(c.id, true);
await d.subirEditado(p.id, 'demo/muestra.mp4', 'corregido');
await d.listoParaRevisar(p.id);
x = await d.pieza(p.id);
ok(x.fase === 'para_revisar' && x.version_actual === 2 && x.correcciones_abiertas === 0, 'v2 Para revisar, correcciones cerradas');

console.log('Moha aprueba → Listo y en el calendario');
E = await como('u-moha');
await d.aprobar(p.id);
const cal = await d.calendario(E, lunes, lunes);
ok((await d.pieza(p.id)).fase === 'listo' && cal.some(e => e.id === p.id && e.fase === 'listo' && e.asignado_a === 'u-ayman'), 'Listo y en el calendario con Ayman');

console.log('Permisos de Ayman (editor: ve todo y mueve el calendario; no asigna ni aprueba)');
E = await como('u-ayman');
const todas = (await d.piezas(E)).length;
await d.entrarComo('u-moha'); const todasMoha = (await d.piezas(E)).length; await d.entrarComo('u-ayman');
ok(todas === todasMoha, `Ayman ve todas las piezas (${todas}/${todasMoha})`);
const ajena = (await d.piezas(E)).find(q => q.asignado_claude);
await d.moverPieza(ajena.id, sumarDias(lunes, 2), '18:00');
ok((await d.pieza(ajena.id)).fecha === sumarDias(lunes, 2), 'Ayman mueve en el calendario una pieza que no es suya');
await prohibido(() => d.asignar(ajena.id, 'u-ayman'), 'Ayman no asigna (asignar_piezas apagado)');
await prohibido(() => d.actualizarPieza(ajena.id, { titulo: 'otro' }), 'Ayman no cambia el título de una pieza');
await prohibido(() => d.subirEditado(ajena.id, 'https://x.test/v.mp4'), 'Ayman no sube editado a una pieza no asignada');
await prohibido(() => d.crearPieza(E, { titulo: 'x' }), 'Ayman no crea piezas');

console.log('Si el dueño le apaga «ver todas las piezas», Ayman solo ve lo suyo');
E = await como('u-moha');
const mAy = (await d.miembros(E)).find(m => m.usuario_id === 'u-ayman');
await d.cambiarPermisos(E, mAy.id, { ver_todas_las_piezas: false, editar_calendario: false });
E = await como('u-ayman');
ok((await d.piezas(E)).every(q => q.asignado_a === 'u-ayman' || q.creado_por === 'u-ayman'), 'solo sus piezas');
await prohibido(() => d.pieza(ajena.id), 'no abre una pieza ajena');
const calA = await d.calendario(E, sumarDias(lunes, -14), sumarDias(lunes, 14));
ok(calA.some(e => e.id === ajena.id && !e.puede_abrir && !e.puede_mover), 'la ve en el calendario, cerrada y sin mover');
await prohibido(() => d.moverPieza(ajena.id, lunes), 'sin «editar calendario» no mueve');
E = await como('u-moha'); await d.cambiarPermisos(E, mAy.id, { ver_todas_las_piezas: true, editar_calendario: true });

console.log('Colaboradora (Sara): crea ideas y sube brutos; no mueve, no aprueba, no asigna');
E = await como('u-sara');
const idea = await d.crearPieza(E, { canal_id: IG, titulo: 'Idea de Sara', fase: 'listo', asignado_a: 'u-sara' });
ok(idea.fase === 'idea' && !idea.asignado_a, 'su idea queda en «Idea» y sin asignar aunque pida otra cosa');
await d.actualizarPieza(idea.id, { idea: 'más detalle' });
ok((await d.pieza(idea.id)).idea === 'más detalle', 'puede completar su idea');
await d.subirBruto(idea.id, 'https://drive.google.com/file/d/bruto-sara/view');
ok((await d.pieza(idea.id)).fase === 'grabado', 'sube el bruto y la idea pasa a Grabado');
await prohibido(() => d.moverPieza(ajena.id, lunes), 'Sara no mueve el calendario');
await prohibido(() => d.moverPieza(idea.id, lunes), 'Sara no mueve ni su propia pieza');
await prohibido(() => d.aprobar(p.id), 'Sara no aprueba');
await prohibido(() => d.asignar(idea.id, 'u-ayman'), 'Sara no asigna');
await prohibido(() => d.pieza(ajena.id), 'Sara no abre piezas ajenas (ver todas apagado)');
ok((await d.calendario(E, sumarDias(lunes, -14), sumarDias(lunes, 14))).length > 0, 'Sara ve el calendario');
await prohibido(() => d.invitar(E, 'a@b.test', 'editor'), 'Sara no invita');

console.log('Equipo: invitar, cambiar rol (vuelven los permisos del rol) y quitar');
E = await como('u-moha');
await d.invitar(E, 'nuevo@demo.test', 'colaborador', 'Nuevo');
let nuevo = (await d.miembros(E)).find(m => m.email === 'nuevo@demo.test');
ok(nuevo.pendiente && nuevo.permisos.editar_calendario === false, 'invitación pendiente con permisos de colaborador');
await d.cambiarRol(E, nuevo.id, 'editor');
nuevo = (await d.miembros(E)).find(m => m.email === 'nuevo@demo.test');
ok(nuevo.permisos.ver_todas_las_piezas && nuevo.permisos.editar_calendario && !nuevo.permisos.asignar_piezas, 'al pasar a editor toma los permisos de editor');
await d.quitarMiembro(E, nuevo.id);
ok(!(await d.miembros(E)).some(m => m.email === 'nuevo@demo.test'), 'acceso quitado');
const yoMoha = (await d.miembros(E)).find(m => m.usuario_id === 'u-moha');
await prohibido(() => d.quitarMiembro(E, yoMoha.id), 'no se queda el espacio sin dueño');

console.log('Canales: el espacio de Moha tiene 3; solo el dueño los cambia');
ok(canales.length === 3 && canales.filter(c => c.plataforma === 'youtube').length === 2, '3 canales: 2 de YouTube (@mohadietista y Moha Zouri) y el Instagram');
await prohibido(() => d.crearPieza(E, { titulo: 'Sin canal' }), 'con canales, una pieza sin canal no se crea');
const tik = await d.crearCanal(E, { plataforma: 'tiktok', nombre: 'TikTok de prueba', cuenta: '@prueba', color: '#111827' });
ok((await d.canales(E)).length === 4 && tik.activo, 'Moha añade un canal');
await d.guardarCanal(tik.id, { nombre: 'TikTok renombrado' });
ok((await d.canales(E)).find(c => c.id === tik.id).nombre === 'TikTok renombrado', 'Moha renombra el canal');
await prohibido(() => d.guardarCanal(tik.id, { reparto: { 2: { tipo: 'persona', usuario_id: 'u-sara' } } }), 'el reparto no asigna a una colaboradora (al menos)');
await d.archivarCanal(tik.id, false);
await prohibido(() => d.crearPieza(E, { titulo: 'x', canal_id: tik.id }), 'canal archivado: no admite piezas nuevas (no puedes)');
ok((await d.canales(E)).find(c => c.id === tik.id).activo === false, 'el canal archivado sigue en la lista');
const pz = await d.crearPieza(E, { titulo: 'Vídeo de Moha Zouri', canal_id: ZOURI, formato: 'largo' });
await d.actualizarPieza(pz.id, { canal_id: IG });
ok((await d.pieza(pz.id)).canal_id === IG, 'Moha cambia el canal de una pieza');
await prohibido(() => d.actualizarPieza(pz.id, { canal_id: 'canal-de-otro-espacio' }), 'no se pone un canal de otro espacio (no puedes)');
E = await como('u-ayman');
ok((await d.canales(E)).length === 4, 'Ayman ve los canales');
await prohibido(() => d.crearCanal(E, { plataforma: 'instagram', nombre: 'Otro' }), 'Ayman no crea canales');
await prohibido(() => d.guardarCanal(IG, { nombre: 'Mío' }), 'Ayman no cambia canales');
await prohibido(() => d.archivarCanal(IG, false), 'Ayman no archiva canales');
await prohibido(() => d.actualizarPieza(pz.id, { canal_id: ZOURI }), 'Ayman no cambia el canal de una pieza');
ok((await d.calendario(E, sumarDias(lunes, -14), sumarDias(lunes, 14))).every(e => 'canal_id' in e), 'el calendario lleva el canal de cada pieza');
E = await como('u-sara');
await prohibido(() => d.crearCanal(E, { plataforma: 'instagram', nombre: 'Otro' }), 'Sara no crea canales');
E = await como('u-moha');

console.log('Reparto por canal: el Instagram tiene L, X, V → Ayman y el resto → Claude; los de YouTube, nada');
const sig = sumarDias(lunes, 14);
const creadas = await d.rellenarSemana(E, sig);
const sem = await d.calendario(E, sig, sumarDias(sig, 6));
ok(creadas === 7 && sem.every(e => e.canal_id === IG) && [0, 2, 4].every(i => sem.find(e => e.fecha === sumarDias(sig, i)).asignado_a === 'u-ayman') && [1, 3, 5, 6].every(i => sem.find(e => e.fecha === sumarDias(sig, i)).asignado_claude), '7 piezas en el Instagram: L/X/V Ayman, el resto Claude');
ok(await d.rellenarSemana(E, sig) === 0, 'rellenar otra vez no duplica');
await d.guardarCanal(ZOURI, { reparto: { 2: { tipo: 'persona', usuario_id: 'u-ayman' } } });
ok(await d.rellenarSemana(E, sig, ZOURI) === 1 && (await d.calendario(E, sig, sumarDias(sig, 6))).some(e => e.canal_id === ZOURI && e.fecha === sumarDias(sig, 1) && e.asignado_a === 'u-ayman'), 'Moha Zouri con reparto del martes: 1 pieza, en su canal y para Ayman, aunque el Instagram ya tenga pieza ese día');

console.log('Editor del Mac (fase 2a): lo leen los miembros; la app no tiene cómo escribirlo');
E = await como('u-moha');
let ed = await d.editorEstado(E);
const enCurso = ed.estado && ed.ediciones.find(x => x.pieza_id === ed.estado.pieza_id);
ok(ed.estado && ed.estado.que === 'editando' && enCurso && enCurso.pasos.length > 1 && !enCurso.terminado, 'Moha ve qué edita el Mac y sus pasos');
ok(Date.now() - Date.parse(ed.estado.latido) < 60000, 'en el modo de prueba el Mac está encendido');
ok((await d.edicion(enCurso.pieza_id)).previa === 'demo/muestra.mp4' && (await d.previaUrl('demo/muestra.mp4')) === 'demo/muestra.mp4', 'la ficha tiene su edición y la vista previa');
ok((await d.previaUrl('otro-espacio/x.mp4')) === null && (await d.previaUrl(null)) === null, 'en el modo de prueba solo hay previas de prueba');
ok(ed.ediciones.every(x => Date.now() - Date.parse(x.actualizado) < 7 * 864e5), 'solo las ediciones de los últimos 7 días');
E = await como('u-ayman');
ok((await d.editorEstado(E)).estado.que === 'editando', 'Ayman también lo ve');
E = await como('u-sara');
ok((await d.editorEstado(E)).estado !== null, 'la colaboradora es miembro: lo puede leer (la pestaña no se le enseña)');
ok(!['guardarEditor', 'pasoEdicion', 'subirPrevia'].some(f => typeof d[f] === 'function'), 'la app no tiene funciones para escribir el estado del editor');
E = await como('u-moha');
await d.borrarPieza(enCurso.pieza_id);
ok(!(await d.editorEstado(E)).ediciones.some(x => x.pieza_id === enCurso.pieza_id), 'al borrar una pieza se va su edición');

console.log('Mandar a editar (fase 2b): solo el dueño; la cola la ordena quien puede editar el calendario');
E = await como('u-moha');
const pm = await d.crearPieza(E, { canal_id: IG, titulo: 'Para el Mac', fase: 'por_grabar', fecha: sumarDias(lunes, 3) });
await d.mandarAEditar(pm.id, { estilo: 'lista', indicaciones: 'Subtítulos grandes' });
let q = await d.pieza(pm.id);
ok(q.editar === 'pedido' && q.asignado_claude && !q.asignado_a && q.estilo === 'lista' && q.indicaciones === 'Subtítulos grandes' && q.fase === 'por_grabar', 'en cola del Mac, para Claude, con estilo e indicaciones (sin bruto sigue Por grabar)');
const { ordenCola } = await import('../app/datos.js');
let cola_ = ordenCola(await d.piezas(E));
ok(cola_.some(x => x.id === pm.id), 'sale en la cola');
E = await como('u-ayman');
await prohibido(() => d.mandarAEditar(pm.id), 'Ayman no manda a editar');
await d.ordenarCola(E, [pm.id]);
ok((await d.pieza(pm.id)).orden_edicion === 1 && ordenCola(await d.piezas(E))[0].id === pm.id, 'Ayman ordena la cola (editar calendario) y la pieza pasa la primera');
E = await como('u-sara');
await prohibido(() => d.ordenarCola(E, [pm.id]), 'Sara no ordena la cola (no puedes)');
await prohibido(() => d.mandarAEditar(idea.id), 'Sara no manda a editar');
E = await como('u-moha');
await d.cancelarEdicion(pm.id);
ok((await d.pieza(pm.id)).editar === null, 'el dueño la quita de la cola');
await d.mandarAEditar(pm.id);
// lo que haría el trabajador del Mac al terminar (en Supabase lo escribe él con su clave)
{ const k = 'estudio-demo-v4'; const db = JSON.parse(localStorage.getItem(k)); const x = db.piezas.find(z => z.id === pm.id);
  Object.assign(x, { editar: 'hecho', fase: 'para_revisar', version_actual: 1, editado_url: 'demo/muestra.mp4' }); localStorage.setItem(k, JSON.stringify(db)); }
const d2 = (await import('../app/datos.js')).crearDatos(); await d2.entrarComo('u-moha');
await d2.corregir(pm.id, [{ minuto: 4, texto: 'Gancho más corto' }]);
q = await d2.pieza(pm.id);
ok(q.editar === 'corregir' && q.fase === 'editando', 'corregir una pieza del Mac la vuelve a poner en la cola como corrección');
await d2.mandarAEditar(pm.id);
ok((await d2.pieza(pm.id)).editar === 'corregir', 'volver a mandarla no la convierte en edición nueva');
{ const pz = (await d2.piezas(E)).find(x => x.asignado_claude && !x.editar && x.fase !== 'para_revisar');
  const k = 'estudio-demo-v4'; const db = JSON.parse(localStorage.getItem(k)); Object.assign(db.piezas.find(z => z.id === pz.id), { fase: 'para_revisar', version_actual: 1, editado_url: 'demo/muestra.mp4' }); localStorage.setItem(k, JSON.stringify(db));
  const d3 = (await import('../app/datos.js')).crearDatos(); await d3.entrarComo('u-moha'); await d3.corregir(pz.id, [{ minuto: 1, texto: 'x' }]);
  ok((await d3.pieza(pz.id)).editar == null, 'corregir algo que no se pidió en el Estudio (lo de la Panel) no lo mete en la cola del Mac'); }
ok(teToca([{ ...q, editar: 'dudas' }], 'dueno', 'u-moha').some(t => t.tipo === 'dudas'), '«Te toca» avisa al dueño si el editor tiene dudas');
ok(teToca([{ ...q, fase: 'grabado', fecha: null, editar: null, asignado_claude: false, asignado_a: null, bruto_ruta: '/x' }], 'dueno', 'u-moha').some(t => t.tipo === 'mandar'), '«Te toca» enseña al dueño una pieza sin fecha con bruto del Mac');
ok(!teToca([{ ...q, fase: 'grabado', editar: 'pedido', bruto_ruta: '/x' }], 'dueno', 'u-moha').some(t => t.tipo === 'mandar'), '…pero no si ya está pedida');

console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

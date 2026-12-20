// Prueba del motor demo (sin navegador): recorrido completo de la fase 1 y permisos por rol y por miembro.
// Uso: node pruebas/recorrido-demo.mjs
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
const { crearDatos, teToca, hoyIso, lunesDe, sumarDias } = await import('../app/datos.js');
const d = crearDatos();
let fallos = 0, n = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const prohibido = async (f, m) => { try { await f(); ok(false, m + ' (debía dar error)'); } catch (e) { ok(e.name === 'SinPermiso' || /permiso|solo|no puedes|primero|al menos/i.test(e.message), m + ' → «' + e.message + '»'); } };
const como = async id => { await d.entrarComo(id); return (await d.espacios())[0].id; };

console.log('Recorrido: Moha crea y asigna a Ayman');
let E = await como('u-moha');
const lunes = sumarDias(lunesDe(hoyIso()), 7);
const p = await d.crearPieza(E, { titulo: 'Prueba recorrido', formato: 'reel', fase: 'grabado', fecha: lunes, hora: '20:00', bruto_url: 'https://drive.google.com/file/d/bruto/view', asignado_a: 'u-ayman', indicaciones: 'Estilo natural' });
ok(p.asignado_a === 'u-ayman' && p.fase === 'grabado', 'pieza creada, en Grabado y asignada a Ayman');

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
const idea = await d.crearPieza(E, { titulo: 'Idea de Sara', fase: 'listo', asignado_a: 'u-sara' });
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

console.log('Reparto: rellenar la semana (L, X, V → Ayman; el resto → Claude)');
const sig = sumarDias(lunes, 14);
const creadas = await d.rellenarSemana(E, sig);
const sem = await d.calendario(E, sig, sumarDias(sig, 6));
ok(creadas === 7 && [0, 2, 4].every(i => sem.find(e => e.fecha === sumarDias(sig, i)).asignado_a === 'u-ayman') && [1, 3, 5, 6].every(i => sem.find(e => e.fecha === sumarDias(sig, i)).asignado_claude), '7 piezas: L/X/V Ayman, el resto Claude');

console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

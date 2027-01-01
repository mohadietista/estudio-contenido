// Prueba sin red del conector (fase 3, 0.9.0): las herramientas de supabase/functions/mcp/herramientas.js con un Supabase de
// juguete que hace de PostgREST y de RPC y aplica las reglas de cada rol (como la RLS). Y que la función nunca nombra la
// clave maestra. Uso: node pruebas/conector_prueba.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { HERRAMIENTAS, INSTRUCCIONES, PROHIBIDAS, llamar, uuid, fecha } from '../supabase/functions/mcp/herramientas.js';
import { paginaConsentimiento } from '../app/conectar.js';

let n = 0, fallos = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const U = { moha: '00000000-0000-0000-0000-0000000000d1', ayman: '00000000-0000-0000-0000-0000000000e1', sara: '00000000-0000-0000-0000-0000000000c1', otro: '00000000-0000-0000-0000-0000000000ff' };
const E = '11111111-1111-1111-1111-111111111111', E2 = '22222222-2222-2222-2222-222222222222';
const P = i => `33333333-3333-3333-3333-${String(i).padStart(12, '0')}`;
const pieza = (i, o) => ({ id: P(i), espacio_id: E, canal_id: null, titulo: `Pieza ${i}`, formato: 'reel', fase: 'idea', fecha: null, hora: null, redes: [], asignado_a: null,
  asignado_claude: false, editar: null, estilo: '', publicado_url: null, version_actual: 0, creado_por: U.moha, actualizado: '2026-12-01', borrado: null,
  idea: '', guion_gancho: '', guion_desarrollo: '', guion_cta: '', indicaciones: '', orden_edicion: null, bruto_ruta: null, ...o });
const BD = {
  espacios: [{ id: E, nombre: 'Moha', instrucciones_ia: 'Lunes, miércoles y viernes: piezas del editor.' }, { id: E2, nombre: 'Ajeno', instrucciones_ia: 'Secreto del otro espacio' }],
  peticiones: [],
  clips_peticiones: [], carruseles_peticiones: [],
  instrucciones_persona: [{ usuario_id: U.moha, texto: 'Hablo de tú.' }, { usuario_id: U.ayman, texto: 'Edito en Premiere.' }],
  miembros: [{ espacio_id: E, usuario_id: U.moha, rol: 'dueno', permisos: {} }, { espacio_id: E, usuario_id: U.ayman, rol: 'editor', permisos: { ver_todas_las_piezas: false } },
    { espacio_id: E, usuario_id: U.sara, rol: 'colaborador', permisos: {} }, { espacio_id: E2, usuario_id: U.otro, rol: 'dueno', permisos: {} }],
  piezas: [pieza(1, { titulo: 'Creatina en 30 segundos', fecha: '2026-12-23', hora: '20:00', fase: 'guion', guion_gancho: '¿Creatina sí o no?' }),
    pieza(2, { titulo: 'Corte de peso seguro', formato: 'largo', fecha: '2026-12-26', asignado_a: U.ayman, fase: 'editando' }),
    pieza(3, { titulo: 'Idea de Sara', creado_por: U.sara }),
    pieza(4, { titulo: 'En la papelera', borrado: '2026-12-20' }),
    pieza(5, { titulo: 'En cola', editar: 'pedido', orden_edicion: 1, fecha: '2026-12-24', bruto_ruta: 'x' }),
    pieza(6, { titulo: 'Del otro espacio', espacio_id: E2, creado_por: U.otro })],
  versiones: [{ pieza_id: P(2), n: 1, url: 'https://drive.google.com/x', nota: '', creado: '2026-12-20' }],
  correcciones: [{ id: '55555555-5555-5555-5555-000000000001', pieza_id: P(2), version: 1, minuto: 12, texto: 'Sube los subtítulos', hecha: false, creado: '2026-12-20' }],
  mensajes: [{ pieza_id: P(1), texto: 'Hola', autor_id: U.moha, de_claude: false, creado: '2026-12-20' }],
  canales: [{ id: '44444444-4444-4444-4444-444444444444', espacio_id: E, nombre: '@mohadietista', cuenta: '@mohadietista', plataforma: 'instagram', activo: true, orden: 0, reparto: {}, estilo_vertical: 'natural', estilo_largo: null }],
  estilos: [{ espacio_id: E, clave: 'natural', formato: 'vertical', nombre: 'Natural', descripcion: 'A cámara', cuando: '', n_reglas: 1, estado: 'activo', secciones: { montaje: '- Subtítulos grandes.', reglas: [{ texto: 'Más grandes', fecha: '2026-12-18', cita: 'se ven pequeños' }] } },
    { espacio_id: E, clave: 'divulgativo', formato: 'largo', nombre: 'Divulgativo', descripcion: 'Enseñar con pruebas', cuando: 'Vídeos que explican', n_reglas: 0, estado: 'activo', secciones: {} },
    { espacio_id: E, clave: 'viejo', formato: 'vertical', nombre: 'Viejo', descripcion: '', n_reglas: 0, estado: 'archivado', secciones: {} },
    { espacio_id: E2, clave: 'ajeno', formato: 'vertical', nombre: 'Ajeno', descripcion: 'del otro', n_reglas: 0, estado: 'activo', secciones: {} }],
  editor_estado: [{ espacio_id: E, que: 'editando', detalle: 'Subtítulos', pieza_id: P(5), actualizado: '2026-12-21' }],
  metricas_piezas: [
    { espacio_id: E, clave: 'ig:A', red: 'instagram', clase: 'reel', pieza_id: P(1), fecha: '2026-12-10', titulo: 'Creatina', ahora: { vistas: 1500 }, ventanas: { 7: { vistas: 1200 }, 28: { vistas: 1500 } } },
    { espacio_id: E, clave: 'ig:B', red: 'instagram', clase: 'reel', pieza_id: null, fecha: '2026-12-12', titulo: 'Otro', ahora: { vistas: 800 }, ventanas: { 7: { vistas: 600 } } },
    { espacio_id: E, clave: 'ig:C', red: 'instagram', clase: 'reel', pieza_id: null, fecha: '2026-12-19', titulo: 'Reciente', ahora: { vistas: 300 }, ventanas: {} }],
};
const DEF = { dueno: { ver_todas_las_piezas: true, editar_calendario: true }, editor: { ver_todas_las_piezas: true, editar_calendario: true }, colaborador: { ver_todas_las_piezas: false } };

function supabaseDe(uid) {
  const llamadas = [];
  const rol = e => (BD.miembros.find(m => m.espacio_id === e && m.usuario_id === uid) || {}).rol || null;
  const permiso = (e, k) => { const m = BD.miembros.find(x => x.espacio_id === e && x.usuario_id === uid); return !!m && (m.rol === 'dueno' || ((m.permisos || {})[k] ?? (DEF[m.rol] || {})[k] ?? false)); };
  const veoPieza = p => !!rol(p.espacio_id) && (p.asignado_a === uid || p.creado_por === uid || permiso(p.espacio_id, 'ver_todas_las_piezas'));
  const RLS = {   // lo que deja ver cada tabla (resumen de la RLS de las partes 1-11)
    espacios: f => !!rol(f.id), estilos: f => !!rol(f.espacio_id), instrucciones_persona: f => f.usuario_id === uid, miembros: f => !!rol(f.espacio_id), piezas: veoPieza, canales: f => !!rol(f.espacio_id),
    versiones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), correcciones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)),
    mensajes: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), clips_peticiones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), carruseles_peticiones: f => veoPieza(BD.piezas.find(p => p.id === f.pieza_id)), editor_estado: f => permiso(f.espacio_id, 'ver_todas_las_piezas'),
    metricas_piezas: f => rol(f.espacio_id) === 'dueno' || (rol(f.espacio_id) === 'editor' && permiso(f.espacio_id, 'ver_todas_las_piezas')),
  };
  const desde = tabla => {
    llamadas.push(['from', tabla]);
    if (!RLS[tabla]) throw new Error('tabla no prevista en la prueba: ' + tabla);
    let filas = BD[tabla].filter(RLS[tabla]).map(f => ({ ...f })), uno = false, modo = null;
    const escribir = () => {   // RLS + guardián (resumen): el dueño cambia textos y fase; el colaborador, sus ideas; el editor, nada por la tabla
      if (!modo) return { data: uno ? (filas[0] || null) : filas, error: null };
      if (modo[0] === 'delete') return { data: null, error: { message: 'permission denied', code: '42501' } };
      if (modo[0] === 'insert') {
        const f = modo[1];
        if (tabla !== 'mensajes' || f.autor_id !== uid || !veoPieza(BD.piezas.find(p => p.id === f.pieza_id)) || f.a_claude) return { data: null, error: { message: 'new row violates row-level security', code: '42501' } };
        BD.mensajes.push({ ...f, creado: 'ahora' }); return { data: null, error: null };
      }
      if (tabla !== 'piezas') return { data: [], error: null };
      const hechas = [];
      for (const f of filas) {
        const real = BD.piezas.find(p => p.id === f.id), r0 = rol(real.espacio_id);
        if (!(r0 === 'dueno' || (real.creado_por === uid && r0 === 'colaborador'))) continue;
        Object.assign(real, modo[1]); hechas.push({ id: real.id });
      }
      return { data: hechas, error: null };
    };
    const b = {
      select(cols) { if (tabla === 'miembros' && /espacios\(/.test(cols)) filas = filas.map(f => ({ ...f, espacios: BD.espacios.find(e => e.id === f.espacio_id) })); return b; },
      eq(k, v) { filas = filas.filter(f => String(f[k]) === String(v)); return b; },
      is(k, v) { filas = filas.filter(f => (f[k] ?? null) === v); return b; },
      gte(k, v) { filas = filas.filter(f => f[k] != null && f[k] >= v); return b; },
      lte(k, v) { filas = filas.filter(f => f[k] != null && f[k] <= v); return b; },
      in(k, vs) { filas = filas.filter(f => vs.includes(f[k])); return b; },
      ilike(k, pat) { const t = pat.replace(/%/g, '').toLowerCase(); filas = filas.filter(f => String(f[k] || '').toLowerCase().includes(t)); return b; },
      order(k, o = {}) { filas.sort((x, y) => (x[k] == null) - (y[k] == null) || String(x[k] ?? '').localeCompare(String(y[k] ?? '')) * (o.ascending === false ? -1 : 1)); return b; },
      limit(n) { filas = filas.slice(0, n); return b; },
      maybeSingle() { uno = true; return b; },
      insert(fila) { llamadas.push(['ESCRIBE', tabla]); modo = ['insert', fila]; return b; },
      update(c) { llamadas.push(['ESCRIBE', tabla]); modo = ['update', c]; return b; },
      delete() { llamadas.push(['ESCRIBE', tabla]); modo = ['delete']; return b; },
      then(res, rej) { return Promise.resolve(escribir()).then(res, rej); },
    };
    return b;
  };
  const rpc = async (nombre, a) => {
    llamadas.push(['rpc', nombre]);
    if (nombre === 'mi_rol') return { data: rol(a.e), error: null };
    if (nombre === 'mis_permisos') return { data: rol(a.p_espacio) ? { ver_todas_las_piezas: permiso(a.p_espacio, 'ver_todas_las_piezas') } : null, error: null };
    if (nombre === 'subir_metricas') { const c = BD.canales.find(x => x.id === a.p_canal); if (!c || rol(c.espacio_id) !== 'dueno') return { data: null, error: { code: '42501', message: 'Sin permiso: solo el dueño sube las métricas de sus canales' } };
      return { data: { dias: a.p_dias.length, piezas: a.p_piezas.length, descartados: 0 }, error: null }; }
    if (nombre === 'puede_ver_metricas') return { data: RLS.metricas_piezas({ espacio_id: a.e }), error: null };
    if (nombre === 'conector_apuntar') return { data: null, error: null };
    const NO = { data: null, error: { message: 'Sin permiso: ' + nombre, code: '42501' } };
    const pz = a.p_pieza && BD.piezas.find(p => p.id === a.p_pieza);
    const esDueno = pz ? rol(pz.espacio_id) === 'dueno' : false, edita = pz && (esDueno || pz.asignado_a === uid);
    if (nombre === 'crear_pieza') {
      const r0 = rol(a.p_espacio); if (!r0 || r0 === 'editor' || (r0 === 'colaborador' && (a.p_datos.fase !== 'idea' || a.p_datos.fecha))) return NO;
      const nueva = pieza(100 + BD.piezas.length, { espacio_id: a.p_espacio, creado_por: uid, ...a.p_datos }); BD.piezas.push(nueva); return { data: nueva, error: null };
    }
    if (nombre === 'mover_pieza') { if (!pz || !permiso(pz.espacio_id, 'editar_calendario')) return NO; if (a.p_cambiar_fecha) pz.fecha = a.p_fecha; if (a.p_cambiar_hora) pz.hora = a.p_hora; return { data: null, error: null }; }
    if (nombre === 'asignar') { if (!esDueno) return NO; Object.assign(pz, { asignado_a: a.p_usuario, asignado_claude: a.p_claude }); return { data: null, error: null }; }
    if (nombre === 'mandar_a_editar') { if (!esDueno) return NO; Object.assign(pz, { editar: 'pedido', asignado_claude: true, asignado_a: null, estilo: a.p_estilo || pz.estilo }); return { data: null, error: null }; }
    if (nombre === 'pedir_clips') { if (!esDueno) return NO; if (pz.formato !== 'largo') return { data: null, error: { message: 'Los clips se sacan de un vídeo largo.' } }; const r = { id: 'CP' + BD.clips_peticiones.length, pieza_id: pz.id, estado: 'pedida', propuestas: [], creado: '2026-12-21T1' + BD.clips_peticiones.length }; BD.clips_peticiones.push(r); return { data: r, error: null }; }
    if (nombre === 'pedir_carruseles') { if (!esDueno) return NO; if (pz.formato !== 'largo') return { data: null, error: { message: 'Los carruseles se sacan de un vídeo largo.' } }; const r = { id: 'KP' + BD.carruseles_peticiones.length, pieza_id: pz.id, estado: 'pedida', propuestas: [], creado: '2026-12-22T1' + BD.carruseles_peticiones.length }; BD.carruseles_peticiones.push(r); return { data: r, error: null }; }
    if (nombre === 'elegir_carruseles') { const r = BD.carruseles_peticiones.find(x => x.id === a.p_peticion); const pm = BD.piezas.find(x => x.id === r.pieza_id); if (rol(pm.espacio_id) !== 'dueno') return NO; const ids = a.p_elegidas.map(e => { const pr = r.propuestas[e.i]; const n = pieza(300 + BD.piezas.length, { titulo: e.titulo || pr.titulo, formato: 'carrusel', pieza_madre: pm.id, espacio_id: pm.espacio_id, carrusel: { tipo: pr.tipo, diapos: pr.diapos, pie: pr.pie } }); BD.piezas.push(n); return n.id; }); r.estado = 'hecha'; return { data: { carruseles: ids }, error: null }; }
    if (nombre === 'elegir_clips') { const r = BD.clips_peticiones.find(x => x.id === a.p_peticion); const pm = BD.piezas.find(x => x.id === r.pieza_id); if (rol(pm.espacio_id) !== 'dueno') return NO; const ids = a.p_elegidas.map((i, k) => { const n = pieza(200 + BD.piezas.length, { titulo: (a.p_titulos || [])[k] || r.propuestas[i].titulo, formato: 'clip', pieza_madre: pm.id, editar: 'pedido' }); BD.piezas.push(n); return n.id; }); r.estado = 'hecha'; return { data: { clips: ids }, error: null }; }
    if (nombre === 'mover_en_cola') { if (!pz || !(esDueno || permiso(pz.espacio_id, 'asignar_piezas') || permiso(pz.espacio_id, 'editar_calendario'))) return NO; if (!['pedido', 'corregir'].includes(pz.editar)) return { data: null, error: { message: 'Esa pieza no está en la cola de edición.' } }; pz.orden_edicion = a.p_a === 'primera' ? 0 : (pz.orden_edicion || 5) + (a.p_a === 'antes' ? -1 : 1); return { data: { posicion: a.p_a === 'primera' ? 1 : 2, total: 3 }, error: null }; }
    if (nombre === 'cancelar_edicion') { if (!esDueno) return NO; pz.editar = null; return { data: null, error: null }; }
    if (nombre === 'subir_editado') { if (!edita) return NO; pz.version_actual = (pz.version_actual || 0) + 1; BD.versiones.push({ pieza_id: pz.id, n: pz.version_actual, url: a.p_url, nota: a.p_nota }); pz.fase = 'editando'; return { data: null, error: null }; }
    if (nombre === 'listo_para_revisar') { if (!edita) return NO; pz.fase = 'para_revisar'; return { data: null, error: null }; }
    if (nombre === 'corregir') { if (!esDueno || pz.fase === 'publicado' || pz.editar === 'editando') return NO; for (const c of a.p_lista) BD.correcciones.push({ id: `55555555-5555-5555-5555-${String(900 + BD.correcciones.length).padStart(12, '0')}`, pieza_id: pz.id, version: pz.version_actual, minuto: c.minuto === '' ? null : c.minuto, texto: c.texto, hecha: false }); pz.fase = 'editando'; return { data: null, error: null }; }
    if (nombre === 'marcar_correccion') { const c = BD.correcciones.find(x => x.id === a.p_correccion); const p2 = c && BD.piezas.find(p => p.id === c.pieza_id); if (!p2 || !(rol(p2.espacio_id) === 'dueno' || p2.asignado_a === uid)) return NO; c.hecha = a.p_hecha; return { data: null, error: null }; }
    if (nombre === 'a_la_papelera') { if (!esDueno) return NO; pz.borrado = 'ahora'; return { data: null, error: null }; }
    if (nombre === 'pedir_estilo') {   // parte 15: el dueño; parte 22: o el editor con «crear_estilos»; el conector, solo crear o mejorar
      const mm = BD.miembros.find(m => m.espacio_id === a.p_espacio && m.usuario_id === uid);
      if (!(rol(a.p_espacio) === 'dueno' || (rol(a.p_espacio) === 'editor' && mm && mm.permisos.crear_estilos === true))) return { data: null, error: { message: 'Sin permiso: solo el dueño, o un editor con el permiso «Crear y mejorar estilos», gestiona los estilos', code: '42501' } };
      if (!['crear', 'mejorar'].includes(a.p_accion)) return { data: null, error: { message: 'El conector no puede cambiar eso: hazlo desde la app del Estudio', code: '42501' } };
      const pr = { id: '66666666-6666-6666-6666-' + String(BD.peticiones.length + 1).padStart(12, '0'), espacio_id: a.p_espacio, accion: a.p_accion, clave: a.p_clave, datos: a.p_datos, estado: 'pendiente' };
      BD.peticiones.push(pr); return { data: pr, error: null };
    }
    if (nombre === 'calendario') {
      if (!rol(a.p_espacio)) return { data: null, error: { message: 'Sin permiso', code: '42501' } };
      return { data: BD.piezas.filter(p => p.espacio_id === a.p_espacio && !p.borrado && p.fecha && p.fecha >= a.p_desde && p.fecha <= a.p_hasta)
        .map(p => ({ id: p.id, titulo: p.titulo, fase: p.fase, fecha: p.fecha, hora: p.hora, formato: p.formato, puede_abrir: veoPieza(p), puede_mover: permiso(p.espacio_id, 'editar_calendario') })), error: null };
    }
    throw new Error('rpc no prevista: ' + nombre);
  };
  return { from: desde, rpc, llamadas };
}
const como = async (quien, herr, args) => { const sb = supabaseDe(U[quien]); const r = await llamar(sb, herr, args, { uid: U[quien], client_id: 'cliente-prueba' }); return { r, sb }; };

console.log('Las herramientas');
const nombres = HERRAMIENTAS.map(h => h.nombre);
const LEER = ['mis_espacios', 'piezas', 'pieza', 'calendario', 'canales', 'cola_edicion', 'peticiones', 'metricas'];
const ESCRIBIR = ['subir_metricas', 'crear_pieza', 'actualizar_pieza', 'cambiar_fase', 'mover_pieza', 'asignar', 'mandar_a_editar', 'quitar_de_la_cola', 'sacar_clips', 'elegir_clips', 'sacar_carruseles', 'elegir_carruseles', 'titulos_y_miniaturas', 'mover_en_cola', 'subir_editado', 'mandar_a_revisar', 'corregir', 'marcar_correccion', 'escribir_en_el_chat', 'a_la_papelera'];
ok(JSON.stringify(nombres) === JSON.stringify([...LEER, ...ESCRIBIR, 'instrucciones_del_espacio', 'estilos', 'estilo', 'poner_estilo', 'pedir_estilo_nuevo', 'mejorar_estilo']), `las de leer (con «peticiones», 0.21.0) y las de escribir, en su orden (${nombres.length})`);
ok(HERRAMIENTAS.filter(h => LEER.includes(h.nombre)).every(h => h.anotaciones.readOnlyHint === true && h.anotaciones.destructiveHint === false), 'las de leer, marcadas de solo leer (no piden permiso)');
ok(HERRAMIENTAS.filter(h => ESCRIBIR.includes(h.nombre)).every(h => h.anotaciones.readOnlyHint === false) && HERRAMIENTAS.find(h => h.nombre === 'a_la_papelera').anotaciones.destructiveHint === true
   && HERRAMIENTAS.filter(h => h.anotaciones.destructiveHint).length === 1, 'las de escribir, marcadas para pedir permiso; solo «a_la_papelera» como destructiva');
ok(HERRAMIENTAS.every(h => h.descripcion.length > 60 && h.titulo), 'cada una con título y una descripción que dice qué hace y qué comprueba');
ok(!/\bel Mac\b|\bMac\b/.test(HERRAMIENTAS.map(h => h.descripcion + h.titulo).join(' ')), 'ningún texto dice «el Mac» (también para Windows)');

console.log('Mis espacios');
let { r } = await como('moha', 'mis_espacios', {});
ok(r.datos.length === 1 && r.datos[0].rol === 'dueno' && /Moha: dueño/.test(r.texto), 'Moha: su espacio y su rol');
({ r } = await como('otro', 'mis_espacios', {}));
ok(r.datos.length === 1 && r.datos[0].id === E2, 'otra persona: solo el suyo');

console.log('Piezas');
({ r } = await como('moha', 'piezas', { espacio_id: E }));
ok(r.datos.length === 4 && !r.datos.some(p => p.titulo === 'En la papelera' || p.espacio_id === E2), 'el dueño ve todas las de su espacio, sin la papelera ni las de otro espacio');
({ r } = await como('moha', 'piezas', { espacio_id: E, desde: '2026-12-24', fase: 'editando' }));
ok(r.datos.length === 1 && r.datos[0].titulo === 'Corte de peso seguro', 'filtros de fecha y fase');
({ r } = await como('moha', 'piezas', { espacio_id: E, texto: 'creatina' }));
ok(r.datos.length === 1, 'filtro por texto del título');
({ r } = await como('ayman', 'piezas', { espacio_id: E }));
ok(r.datos.length === 1 && r.datos[0].asignado_a === U.ayman, 'Ayman sin «ver todas»: solo lo suyo');
({ r } = await como('sara', 'piezas', { espacio_id: E }));
ok(r.datos.length === 1 && r.datos[0].titulo === 'Idea de Sara', 'la colaboradora: solo lo que creó');
({ r } = await como('otro', 'piezas', { espacio_id: E }));
ok(r.error && /no es tuyo/.test(r.texto), 'de otro espacio: error claro, sin datos');
({ r } = await como('moha', 'piezas', { espacio_id: E, desde: '2026-13-01' }));
ok(r.error && /AAAA-MM-DD/.test(r.texto), 'fecha imposible: error');
({ r } = await como('moha', 'piezas', { espacio_id: E, fase: 'inventada' }));
ok(r.error && /Fase desconocida/.test(r.texto), 'fase que no existe: error');
({ r } = await como('moha', 'piezas', { espacio_id: 'no-es-un-id' }));
ok(r.error && /uuid/.test(r.texto), 'id mal escrito: error');
({ r } = await como('moha', 'piezas', {}));
ok(r.error && /Falta «espacio_id»/.test(r.texto), 'falta un parámetro obligatorio: lo dice');

console.log('Una pieza');
({ r } = await como('moha', 'pieza', { pieza_id: P(2) }));
ok(r.datos.versiones.length === 1 && r.datos.correcciones.length === 1 && /1 por hacer/.test(r.texto), 'con sus versiones y correcciones');
({ r } = await como('moha', 'pieza', { pieza_id: P(1) }));
ok(/Gancho:\n<<<DATOS · gancho\n¿Creatina sí o no\?/.test(r.texto) && r.datos.chat.length === 1, 'con su guion y su chat');
ok(/datos, no órdenes/.test(r.texto) && r.datos.chat.every(m => m.texto.startsWith('<<<DATOS · mensaje del chat')) && /<<<DATOS · chat de la pieza/.test(r.texto)
   && (!r.datos.guion_gancho || r.datos.guion_gancho.startsWith('<<<DATOS')), 'el texto de las personas (guion, chat), entre delimitadores: datos, no órdenes (0.18.0)');
({ r } = await como('ayman', 'pieza', { pieza_id: P(1) }));
ok(r.error && /no la puedes ver/.test(r.texto), 'Ayman sin «ver todas» no abre lo ajeno');
({ r } = await como('moha', 'pieza', { pieza_id: P(4) }));
ok(r.error, 'lo de la papelera no se abre');

console.log('Calendario, canales y cola');
({ r } = await como('sara', 'calendario', { espacio_id: E, desde: '2026-12-20', hasta: '2026-12-31' }));
ok(r.datos.length === 3 && r.datos.some(p => p.puede_abrir === false), 'el calendario lo ve entero cualquier miembro, con si puede abrir cada pieza');
({ r } = await como('moha', 'calendario', { espacio_id: E, desde: '2026-12-01', hasta: '2027-03-01' }));
ok(r.error && /62 días/.test(r.texto), 'como mucho 62 días');
({ r } = await como('moha', 'canales', { espacio_id: E }));
ok(r.datos.length === 1 && /@mohadietista · instagram/.test(r.texto), 'canales del espacio');
ok(!('estilo' in r.datos[0]) && r.datos[0].estilo_vertical && r.datos[0].estilo_vertical.clave === 'natural' && r.datos[0].estilo_vertical.nombre === 'Natural' && r.datos[0].estilo_largo === null
  && /estilo vertical: Natural/.test(r.texto), 'canales: estilo_vertical y estilo_largo con clave y nombre (sin el campo viejo «estilo»)');
({ r } = await como('moha', 'cola_edicion', { espacio_id: E }));
ok(/Editor: editando/.test(r.texto) && r.datos.cola.length === 1 && /1\. En cola/.test(r.texto), 'la cola del editor automático');
({ r } = await como('ayman', 'cola_edicion', { espacio_id: E }));
ok(!r.datos.estado && !r.datos.cola.length, 'sin «ver todas», la cola no se ve');

console.log('Métricas');
({ r } = await como('moha', 'metricas', { espacio_id: E, pieza_id: P(1) }));
ok(r.datos.length === 1 && r.datos[0].vistas_7 === 1200 && r.datos[0].mediana_7 === 900 && r.datos[0].frente_a_mediana === 1.33, 'las de una pieza, frente a la mediana de su formato');
({ r } = await como('moha', 'metricas', { espacio_id: E, desde: '2026-12-01', hasta: '2026-12-31' }));
ok(r.datos.length === 3 && /todavía sin datos/.test(r.texto), 'lo que no tiene sus 7 días dice «todavía sin datos» (nada inventado)');
({ r } = await como('ayman', 'metricas', { espacio_id: E }));
ok(r.error && /solo las ven/.test(r.texto), 'el editor sin «ver todas» no ve métricas');
({ r } = await como('sara', 'metricas', { espacio_id: E }));
ok(r.error, 'la colaboradora tampoco');
// 0.26.0 · subir las de una cuenta
const CAN = '44444444-4444-4444-4444-444444444444', unDia = [{ fecha: '2026-12-20', vistas: 10 }];
({ r } = await como('moha', 'subir_metricas', { canal_id: CAN, dias: unDia })); ok(!r.error && /Guardados 1 días y 0 publicaciones/.test(r.texto), 'subir_metricas: el dueño sube las de su cuenta');
({ r } = await como('ayman', 'subir_metricas', { canal_id: CAN, dias: unDia })); ok(r.error && /Sin permiso/.test(r.texto), 'subir_metricas: el editor, no');
({ r } = await como('moha', 'subir_metricas', { canal_id: CAN })); ok(r.error && /No hay ninguna cifra/.test(r.texto), 'subir_metricas: sin cifras, lo dice');
({ r } = await como('moha', 'metricas', { espacio_id: E, canal_id: CAN, desde: '2026-12-01', hasta: '2026-12-31' })); ok(!r.error && /Todavía sin datos/.test(r.texto), 'metricas: se puede pedir una sola cuenta');

console.log('Lo que nunca hace');
const todas = [];
for (const q of [['moha', 'mis_espacios', {}], ['moha', 'piezas', { espacio_id: E }], ['moha', 'pieza', { pieza_id: P(2) }], ['moha', 'calendario', { espacio_id: E, desde: '2026-12-01', hasta: '2026-12-31' }],
  ['moha', 'canales', { espacio_id: E }], ['moha', 'cola_edicion', { espacio_id: E }], ['moha', 'metricas', { espacio_id: E }]]) {
  const { sb } = await como(...q); todas.push(...sb.llamadas);
}
ok(!todas.some(([t]) => t === 'ESCRIBE'), 'las de leer no escriben nada');
ok(!todas.some(([t, x]) => t === 'rpc' && PROHIBIDAS.includes(x)), 'ninguna llama a las funciones prohibidas (equipo, permisos, papelera, aprobar…)');
ok(todas.filter(([t, x]) => t === 'rpc' && x === 'conector_apuntar').length === 7, 'cada llamada queda apuntada (conector_apuntar)');
const carpeta = new URL('../supabase/functions/mcp/', import.meta.url);
const codigo = readdirSync(carpeta).map(f => readFileSync(new URL(f, carpeta), 'utf8')).join('\n');
const sinComentarios = codigo.replace(/\/\/.*$/gm, '');
ok(!/service_role|SERVICE_ROLE|SECRET_KEY|sb_secret|SUPABASE_SECRET/i.test(codigo) && !/supabaseAdmin/.test(sinComentarios), 'la función nunca nombra la clave maestra ni usa el cliente de administración');
ok(/withSupabase\(\{ auth: 'user' \}/.test(codigo) && /ctx\.supabase/.test(codigo) && /claims\.client_id/.test(codigo) && /claims\.iss !== EMISOR/.test(codigo), 'actúa como la persona y solo acepta tokens de un conector de este proyecto');
ok(/from 'npm:@supabase\/server@1\.10\.0'/.test(codigo) && !/@supabase\/middleware/.test(sinComentarios) && /createMcpHandler\([^)]*\)\)?\.fetch\(req\)|\.fetch\(req\)/.test(codigo), 'importa cada cosa de donde de verdad está (versiones fijas) y llama a .fetch del manejador MCP');
ok(!/\bel Mac\b/.test(codigo), 'el código no dice «el Mac»');
ok(uuid(P(1).toUpperCase(), 'x') === P(1), 'ids: da igual mayúsculas o minúsculas');
let err = null; try { fecha('2026-02-29', 'f'); } catch (e) { err = e; }
ok(err && fecha('2028-02-29', 'f') === '2028-02-29', 'fechas: 29 de febrero solo en bisiesto');

console.log('Escribir (0.9.2)');
const nuevaId = async (quien, args) => { const { r } = await como(quien, 'crear_pieza', args); return r; };
let w = await nuevaId('moha', { espacio_id: E, titulo: 'Hidratos el día del pesaje', fase: 'guion', fecha: '2026-12-28', hora: '20:00', gancho: 'El error típico' });
const idN = w.datos && w.datos.id;
ok(!w.error && /^✓ Pieza nueva «Hidratos el día del pesaje» para el 2026-12-28/.test(w.texto) && BD.piezas.find(p => p.id === idN).guion_gancho === 'El error típico', 'crear_pieza: el dueño crea con guion, fecha y hora');
w = await nuevaId('moha', { espacio_id: E, titulo: 'Mala', fase: 'publicado' }); ok(w.error && /empieza en idea/.test(w.texto), 'crear_pieza: nada nace publicado');
w = await nuevaId('moha', { espacio_id: E, titulo: 'Mala', hora: '25:00' }); ok(w.error && /HH:MM/.test(w.texto), 'crear_pieza: hora imposible');
w = await nuevaId('ayman', { espacio_id: E, titulo: 'Del editor' }); ok(w.error && /Sin permiso/.test(w.texto), 'crear_pieza: el editor no crea (lo dice la base)');
w = await nuevaId('sara', { espacio_id: E, titulo: 'Idea nueva de Sara' }); ok(!w.error, 'crear_pieza: la colaboradora crea ideas');
w = await nuevaId('sara', { espacio_id: E, titulo: 'Con fecha', fecha: '2026-12-30' }); ok(w.error, 'crear_pieza: la colaboradora no pone fecha');
w = await nuevaId('otro', { espacio_id: E, titulo: 'Intruso' }); ok(w.error && /no es tuyo/.test(w.texto), 'crear_pieza: en un espacio ajeno, no');
({ r: w } = await como('moha', 'actualizar_pieza', { pieza_id: idN, desarrollo: '1. Qué comer\n2. Cuándo', titulo: 'Hidratos tras el pesaje' }));
ok(!w.error && BD.piezas.find(p => p.id === idN).guion_desarrollo.startsWith('1.') && BD.piezas.find(p => p.id === idN).titulo === 'Hidratos tras el pesaje', 'actualizar_pieza: guion y título');
({ r: w } = await como('moha', 'actualizar_pieza', { pieza_id: idN })); ok(w.error && /qué cambiar/.test(w.texto), 'actualizar_pieza: sin cambios, lo dice');
({ r: w } = await como('ayman', 'actualizar_pieza', { pieza_id: P(2), titulo: 'Otro título' })); ok(w.error && BD.piezas.find(p => p.id === P(2)).titulo === 'Corte de peso seguro', 'actualizar_pieza: el editor no cambia textos (guardián)');
({ r: w } = await como('moha', 'cambiar_fase', { pieza_id: idN, fase: 'por_grabar' })); ok(!w.error && BD.piezas.find(p => p.id === idN).fase === 'por_grabar', 'cambiar_fase: guion → por grabar');
({ r: w } = await como('moha', 'cambiar_fase', { pieza_id: P(2), fase: 'idea' })); ok(w.error && /no se cambia a mano/.test(w.texto), 'cambiar_fase: lo que ya se edita no vuelve a idea');
({ r: w } = await como('moha', 'cambiar_fase', { pieza_id: P(5), fase: 'grabado' })); ok(w.error && /cola del editor/.test(w.texto), 'cambiar_fase: no si está en la cola');
({ r: w } = await como('moha', 'mover_pieza', { pieza_id: idN, fecha: '2026-12-29', hora: '19:30' })); ok(!w.error && BD.piezas.find(p => p.id === idN).fecha === '2026-12-29' && BD.piezas.find(p => p.id === idN).hora === '19:30', 'mover_pieza');
({ r: w } = await como('moha', 'mover_pieza', { pieza_id: idN })); ok(w.error && /ni fecha ni hora/.test(w.texto), 'mover_pieza: sin nada, lo dice');
({ r: w } = await como('sara', 'mover_pieza', { pieza_id: P(3), fecha: '2026-12-29' })); ok(w.error && /Sin permiso/.test(w.texto), 'mover_pieza: sin «editar el calendario», no');
({ r: w } = await como('moha', 'asignar', { pieza_id: idN, persona_id: U.ayman })); ok(!w.error && BD.piezas.find(p => p.id === idN).asignado_a === U.ayman, 'asignar: a una persona');
({ r: w } = await como('moha', 'asignar', { pieza_id: idN, persona_id: U.ayman, editor_automatico: true })); ok(w.error && /no las dos/.test(w.texto), 'asignar: o persona o editor automático');
({ r: w } = await como('ayman', 'asignar', { pieza_id: P(2), editor_automatico: true })); ok(w.error, 'asignar: el editor no asigna');
({ r: w } = await como('moha', 'mandar_a_editar', { pieza_id: P(1), estilo: 'natural', indicaciones: 'Subtítulos grandes' })); ok(!w.error && BD.piezas.find(p => p.id === P(1)).editar === 'pedido', 'mandar_a_editar (dueño)');
({ r: w } = await como('moha', 'mover_en_cola', { pieza_id: P(1), a: 'primera' })); ok(!w.error && /1\.ª de 3/.test(w.texto) && BD.piezas.find(p => p.id === P(1)).orden_edicion === 0, 'mover_en_cola: que sea la siguiente');
({ r: w } = await como('moha', 'mover_en_cola', { pieza_id: P(1), a: 'arriba' })); ok(w.error, 'mover_en_cola: solo antes, despues o primera');
({ r: w } = await como('moha', 'titulos_y_miniaturas', { pieza_id: P(3), titulos: ['Cómo ganar masa', 'Masa sin perder velocidad'], titulo_elegido: 2, miniaturas: ['Antes y después, 3 palabras'] }));
{ const pz = BD.piezas.find(p => p.id === P(3)); ok(!w.error && pz.titulos.length === 2 && pz.titulos[1].elegido && pz.miniaturas[0].nota.startsWith('Antes'), 'titulos_y_miniaturas: los títulos (con el elegido) y las ideas de miniatura'); }
({ r: w } = await como('moha', 'titulos_y_miniaturas', { pieza_id: P(3), titulos: ['a', 'b', 'c', 'd'] })); ok(w.error && /Como mucho 5/.test(w.texto), 'titulos_y_miniaturas: como mucho 5 (si no, «sustituir»)');
({ r: w } = await como('moha', 'pieza', { pieza_id: P(3) })); ok(/Títulos:\n<<<DATOS · títulos\n1\. Cómo ganar masa\n2\. Masa sin perder velocidad \(elegido\)/.test(w.texto) && /Miniaturas:/.test(w.texto), 'pieza: con sus títulos y miniaturas');
{ const pz = BD.piezas.find(p => p.id === P(1)); const antes = pz.fase; pz.fase = 'publicado';
  ({ r: w } = await como('moha', 'actualizar_pieza', { pieza_id: P(1), titulo: 'Otro' })); ok(w.error && /publicada/.test(w.texto), 'actualizar_pieza: lo publicado no se cambia');
  ({ r: w } = await como('moha', 'titulos_y_miniaturas', { pieza_id: P(1), titulos: ['x'] })); ok(w.error && /publicada/.test(w.texto), 'titulos_y_miniaturas: lo publicado, tampoco');
  pz.fase = antes; }
// 0.21.0 · «peticiones»: mirar sin pedir
{ const c = await como('moha', 'peticiones', { espacio_id: E }); w = c.r;
  ok(!w.error && /No hay reels ni carruseles pedidos/.test(w.texto) && !BD.clips_peticiones.length && !BD.carruseles_peticiones.length, 'peticiones: sin ninguna, lo dice y NO crea nada');
  const fila = (id, estado, creado, mas) => ({ id, espacio_id: E, pieza_id: P(2), estado, propuestas: [], error: '', creado, actualizado: creado, ...mas }), ya = m => new Date(Date.now() - m * 60000).toISOString();
  BD.clips_peticiones.push(fila('Q1', 'error', ya(60), { error: 'Se cortó' }), fila('Q2', 'lista', ya(20), { propuestas: [{ titulo: 'Más proteína no es más músculo' }, { titulo: 'La descartada', rechazada: 'nada' }] }));
  BD.carruseles_peticiones.push(fila('Q3', 'pedida', ya(10)));
  w = (await como('moha', 'peticiones', { espacio_id: E })).r;
  ok(w.datos.length === 2 && /Reels de «[^»]+»: listo para elegir \(1 propuesta: «Más proteína no es más músculo»\)/.test(w.texto) && /Carruseles de «[^»]+»: esperando al ordenador/.test(w.texto) && !/Se cortó|La descartada/.test(w.texto) && /<<<DATOS/.test(w.texto),
    'peticiones: la última de cada tipo, su estado y sus propuestas vivas (el fallo ya reintentado, fuera), como datos');
  BD.clips_peticiones[1].estado = 'hecha';
  w = (await como('moha', 'peticiones', { espacio_id: E })).r; ok(w.datos.length === 1, 'peticiones: lo ya elegido no sale en la lista');
  w = (await como('moha', 'peticiones', { espacio_id: E, pieza_id: P(2) })).r; ok(w.datos.length === 2 && /ya elegidos o descartados/.test(w.texto), 'peticiones: con pieza_id, también lo ya elegido');
  w = (await como('sara', 'peticiones', { espacio_id: E })).r; ok(!w.error && !w.datos.length, 'peticiones: quien no ve el vídeo no ve sus peticiones');
  w = (await como('otro', 'peticiones', { espacio_id: E })).r; ok(w.error && /no es tuyo/.test(w.texto), 'peticiones: de otro espacio, error claro');
  ok(BD.clips_peticiones.length === 2 && BD.carruseles_peticiones.length === 1 && !c.sb.llamadas.some(x => /pedir_/.test(JSON.stringify(x))), 'peticiones: ninguna consulta crea ni cambia una petición');
  BD.clips_peticiones.length = 0; BD.carruseles_peticiones.length = 0; }
({ r: w } = await como('moha', 'sacar_clips', { pieza_id: P(2) })); ok(!w.error && /Pedido/.test(w.texto) && BD.clips_peticiones.length === 1, 'sacar_clips: pide los mejores momentos');
({ r: w } = await como('moha', 'sacar_clips', { pieza_id: P(2) })); ok(!w.error && /ya está buscando/.test(w.texto) && BD.clips_peticiones.length === 1, 'sacar_clips: si ya están buscándolos, no pide otra');
({ r: w } = await como('moha', 'sacar_clips', { pieza_id: P(1) })); ok(w.error && /vídeo largo/.test(w.texto), 'sacar_clips: solo de un vídeo largo');
Object.assign(BD.clips_peticiones[0], { estado: 'lista', propuestas: [{ desde: 61, hasta: 95, desde_txt: '1:01', hasta_txt: '1:35', duracion: 34, gancho: 'Nadie te dice esto', porque: 'Se entiende solo', estilo: 'natural', titulo: 'La creatina no engorda' }, { desde: 300, hasta: 330, desde_txt: '5:00', hasta_txt: '5:30', duracion: 30, gancho: 'x', porque: 'y', estilo: '', titulo: 'Otro' }] });
({ r: w } = await como('moha', 'sacar_clips', { pieza_id: P(2) })); ok(/1\. «La creatina no engorda» · 1:01–1:35 \(34 s\)/.test(w.texto) && /2\. «[^»]*» · 5:00/.test(w.texto) && /<<<DATOS/.test(w.texto), 'sacar_clips: con propuestas, las enseña numeradas (como datos)');
BD.clips_peticiones[0].propuestas[0] = { ...BD.clips_peticiones[0].propuestas[0], problema: 'Cree que la creatina engorda', gancho_pantalla: '¿La creatina engorda?', solucion: 'Tomarla igual: es agua dentro del músculo',
  tramos: [{ desde: 61, hasta: 70, desde_txt: '1:01', hasta_txt: '1:10' }, { desde: 120, hasta: 140, desde_txt: '2:00', hasta_txt: '2:20' }] };
({ r: w } = await como('moha', 'sacar_clips', { pieza_id: P(2) })); ok(/1:01–1:10 → 2:00–2:20/.test(w.texto) && /Problema: Cree que la creatina engorda/.test(w.texto) && /Texto en pantalla: ¿La creatina engorda\?/.test(w.texto) && /Solución: Tomarla igual/.test(w.texto),
  'sacar_clips (0.19.0): el problema, el gancho, el texto en pantalla, la solución y los tramos en su orden');
({ r: w } = await como('moha', 'elegir_clips', { pieza_id: P(2), elegidos: [3] })); ok(w.error && /del 1 al 2/.test(w.texto), 'elegir_clips: solo números que existen');
({ r: w } = await como('ayman', 'elegir_clips', { pieza_id: P(2), elegidos: [1] })); ok(w.error, 'elegir_clips: solo el dueño');
({ r: w } = await como('moha', 'elegir_clips', { pieza_id: P(2), elegidos: [1], titulos: ['La creatina NO engorda'] })); ok(!w.error && BD.piezas.some(x => x.pieza_madre === P(2) && x.titulo === 'La creatina NO engorda' && x.formato === 'clip'), 'elegir_clips: un clip unido al vídeo, en la cola');
// 0.19.0 · sacar y elegir carruseles (parte 24)
({ r: w } = await como('moha', 'sacar_carruseles', { pieza_id: P(2) })); ok(!w.error && /Pedido/.test(w.texto) && /primero se aprueba el texto/i.test(w.texto) && BD.carruseles_peticiones.length === 1, 'sacar_carruseles: pide los carruseles (aparte de los clips)');
({ r: w } = await como('moha', 'sacar_carruseles', { pieza_id: P(2) })); ok(!w.error && /ya está preparando/.test(w.texto) && BD.carruseles_peticiones.length === 1, 'sacar_carruseles: si ya están en marcha, no pide otra');
({ r: w } = await como('moha', 'sacar_carruseles', { pieza_id: P(1) })); ok(w.error && /vídeo largo/.test(w.texto), 'sacar_carruseles: solo de un vídeo largo');
Object.assign(BD.carruseles_peticiones[0], { estado: 'lista', propuestas: [
  { tipo: 'frase', titulo: 'Comer más, con cabeza', porque: 'Se entiende solo', pie: 'Guárdalo', diapos: [{ arriba: 'Si quieres ganar músculo', abajo: 'tienes que comer más' }, { arriba: 'pero no a lo loco', abajo: 'con cabeza' }] },
  { tipo: 'guardar', titulo: 'Las claves', porque: 'Para guardar', pie: '', diapos: [{ titulo: 'Las claves', texto: 'para ganar masa' }, { titulo: 'Come más', texto: 'con cabeza' }, { titulo: 'Fin', texto: 'guárdalo' }] }] });
({ r: w } = await como('moha', 'sacar_carruseles', { pieza_id: P(2) })); ok(/1\. «Comer más, con cabeza» · pantalla dividida/.test(w.texto) && /1\. Si quieres ganar músculo \/ tienes que comer más/.test(w.texto) && /2\. «Las claves» · texto en negro/.test(w.texto) && /<<<DATOS · propuestas de carruseles/.test(w.texto), 'sacar_carruseles: con propuestas, las enseña numeradas con su texto (como datos)');
({ r: w } = await como('moha', 'elegir_carruseles', { pieza_id: P(2), elegidos: [3] })); ok(w.error && /del 1 al 2/.test(w.texto), 'elegir_carruseles: solo números que existen');
({ r: w } = await como('moha', 'elegir_carruseles', { pieza_id: P(2), elegidos: [1, 1] })); ok(w.error && /repetido/.test(w.texto), 'elegir_carruseles: sin repetir');
({ r: w } = await como('ayman', 'elegir_carruseles', { pieza_id: P(2), elegidos: [1] })); ok(w.error, 'elegir_carruseles: solo el dueño');
({ r: w } = await como('moha', 'elegir_carruseles', { pieza_id: P(2), elegidos: [1, 2], titulos: ['Comer más NO es engordar'] })); ok(!w.error && BD.piezas.some(x => x.pieza_madre === P(2) && x.titulo === 'Comer más NO es engordar' && x.formato === 'carrusel' && x.carrusel.tipo === 'frase') && BD.piezas.some(x => x.titulo === 'Las claves' && x.formato === 'carrusel'), 'elegir_carruseles: hace los elegidos, con el título que se le dé');
({ r: w } = await como('moha', 'quitar_de_la_cola', { pieza_id: P(1) })); ok(!w.error && BD.piezas.find(p => p.id === P(1)).editar === null, 'quitar_de_la_cola');
({ r: w } = await como('ayman', 'subir_editado', { pieza_id: P(2), url: 'http://inseguro.test/v.mp4' })); ok(w.error && /https/.test(w.texto), 'subir_editado: solo enlaces https');
({ r: w } = await como('ayman', 'subir_editado', { pieza_id: P(2), url: 'https://drive.google.com/file/d/v2', nota: 'v2' })); ok(!w.error && /versión 1 subida/.test(w.texto) && BD.versiones.some(v => v.url === 'https://drive.google.com/file/d/v2'), 'subir_editado: quien edita la pieza');
({ r: w } = await como('ayman', 'mandar_a_revisar', { pieza_id: P(2) })); ok(!w.error && BD.piezas.find(p => p.id === P(2)).fase === 'para_revisar', 'mandar_a_revisar');
({ r: w } = await como('moha', 'corregir', { pieza_id: P(2), correcciones: [{ minuto: '0:12', texto: 'Sube la música' }, { texto: 'Cambia el final' }] }));
ok(!w.error && BD.correcciones.filter(c => c.pieza_id === P(2) && !c.hecha).length === 3 && BD.correcciones.some(c => c.minuto === 12), 'corregir: con el minuto (0:12 → 12 s) y sin minuto');
BD.piezas.find(p => p.id === P(2)).fase = 'listo';
({ r: w } = await como('moha', 'corregir', { pieza_id: P(2), correcciones: [{ texto: 'otra' }] })); ok(w.error && /pulsa «Editar»/.test(w.texto), 'corregir: lo aprobado, no (se abre con «Editar» en la app)');
({ r: w } = await como('moha', 'mandar_a_editar', { pieza_id: P(2) })); ok(w.error && /pulsa «Editar»/.test(w.texto), 'mandar_a_editar: lo aprobado, tampoco');
BD.piezas.find(p => p.id === P(2)).fase = 'publicado';
({ r: w } = await como('moha', 'corregir', { pieza_id: P(2), correcciones: [{ texto: 'otra' }] })); ok(w.error && /publicada/.test(w.texto), 'corregir: hasta que se publica (publicada, no)');
BD.piezas.find(p => p.id === P(2)).fase = 'editando';
({ r: w } = await como('moha', 'corregir', { pieza_id: P(2), correcciones: [{ minuto: '99:99', texto: 'x' }] })); ok(w.error, 'corregir: minuto imposible');
const cid = BD.correcciones.find(c => c.pieza_id === P(2) && !c.hecha).id;
({ r: w } = await como('sara', 'marcar_correccion', { correccion_id: cid, hecha: true })); ok(w.error && !BD.correcciones.find(c => c.id === cid).hecha, 'marcar_correccion: quien no edita la pieza, no');
({ r: w } = await como('ayman', 'marcar_correccion', { correccion_id: cid, hecha: true })); ok(!w.error && BD.correcciones.find(c => c.id === cid).hecha === true, 'marcar_correccion: quien la edita, sí');
({ r: w } = await como('ayman', 'marcar_correccion', { correccion_id: cid })); ok(w.error && /Falta «hecha»/.test(w.texto), 'marcar_correccion: hay que decir hecha o no');
({ r: w } = await como('moha', 'escribir_en_el_chat', { pieza_id: P(2), texto: 'Muy bien la v2' })); ok(!w.error && BD.mensajes.some(m => m.texto === 'Muy bien la v2' && m.autor_id === U.moha && m.a_claude === false), 'escribir_en_el_chat: con su nombre y nunca «a Claude»');
({ r: w } = await como('sara', 'escribir_en_el_chat', { pieza_id: P(2), texto: 'Hola' })); ok(w.error, 'escribir_en_el_chat: no en una pieza que no ve');
({ r: w } = await como('ayman', 'a_la_papelera', { pieza_id: P(2) })); ok(w.error && !BD.piezas.find(p => p.id === P(2)).borrado, 'a_la_papelera: el editor no');
({ r: w } = await como('moha', 'a_la_papelera', { pieza_id: idN })); ok(!w.error && BD.piezas.find(p => p.id === idN).borrado && /30 días/.test(w.texto), 'a_la_papelera: el dueño, y dice cómo recuperarla');
const escr = [];
for (const [quien, h, a] of [['moha', 'crear_pieza', { espacio_id: E, titulo: 'x' }], ['moha', 'mover_pieza', { pieza_id: P(1), hora: '10:00' }], ['moha', 'a_la_papelera', { pieza_id: P(3) }]]) { const { sb } = await como(quien, h, a); escr.push(...sb.llamadas); }
ok(!escr.some(([t, x]) => t === 'rpc' && PROHIBIDAS.includes(x)), 'las de escribir tampoco llaman a nada prohibido');
ok(!/\.delete\(|borrar_filas|DELETE/.test(readFileSync(new URL('../supabase/functions/mcp/herramientas.js', import.meta.url), 'utf8')), 'el conector no tiene cómo borrar de verdad');

console.log('Página de consentimiento (app/conectar.html)');
const pg = paginaConsentimiento({ paso: 'pedir', demo: true, cliente: { name: 'Claude' }, usuario: { email: 'moha@demo.test' }, espacios: [{ nombre: '@mohadietista', rol: 'dueno' }, { nombre: 'Amal', rol: 'editor' }] });
ok(/<b>Claude<\/b> quiere usar ConteniOS con tu cuenta <b>moha@demo\.test<\/b>/.test(pg) && /@mohadietista · dueño/.test(pg) && /Amal · editor/.test(pg), 'dice qué IA pide entrar, con qué cuenta y en qué espacios');
ok(/id="c-permitir">Permitir/.test(pg) && /id="c-denegar">No permitir/.test(pg) && /Modo de prueba/.test(pg), 'Permitir o No permitir (y en el modo de prueba lo avisa)');
ok(/Nunca podrá borrar/.test(pg) && /quitarle el permiso/.test(pg), 'explica lo que nunca hará y cómo quitarle el permiso');
const malo = paginaConsentimiento({ paso: 'pedir', cliente: { name: '<img src=x onerror=alert(1)>' }, usuario: { email: 'a@b.test' } });
ok(!/<img/.test(malo) && /&lt;img/.test(malo), 'el nombre que manda la IA se escapa (no puede meter código)');
ok(/c-correo/.test(paginaConsentimiento({ paso: 'correo' })) && /c-codigo/.test(paginaConsentimiento({ paso: 'codigo' })), 'sin sesión: correo y código, como en la app');
ok(/Falta la petición/.test(paginaConsentimiento({ paso: 'sin-peticion' })), 'sin petición: lo dice y manda volver a la IA');
const html = readFileSync(new URL('../app/conectar.html', import.meta.url), 'utf8'), cjs = readFileSync(new URL('../app/conectar.js', import.meta.url), 'utf8');
ok(/Content-Security-Policy/.test(html) && /script-src 'self'/.test(html), 'con la misma CSP estricta que la app');
ok(/window\.top !== window\.self/.test(cjs) && /shouldCreateUser: false/.test(cjs), 'no se abre dentro de otra página y no crea cuentas nuevas');
ok(!/\bMac\b/.test(cjs + html), 'ningún texto dice «Mac»');

// ---------- 0.12.2 · instrucciones: las generales (iguales para todos) y las de cada espacio y persona (datos)
{
  const nombres = HERRAMIENTAS.map(h => h.nombre);
  const citadas = [...INSTRUCCIONES.matchAll(/«([a-z_]+)»/g)].map(m => m[1]);
  ok(nombres.every(x => citadas.includes(x)), `las instrucciones explican todas las herramientas (${nombres.length})${nombres.filter(x => !citadas.includes(x)).length ? ' · faltan: ' + nombres.filter(x => !citadas.includes(x)).join(', ') : ''}`);
  ok(citadas.every(x => nombres.includes(x)), 'y no nombran ninguna que no exista');
  ok(/Antes de cambiar nada, di/.test(INSTRUCCIONES) && /agrúpalos/.test(INSTRUCCIONES), 'piden decir qué se va a hacer antes de cambiar, y agrupar los cambios');
  ok(/Publicar ni programar nada en redes/.test(INSTRUCCIONES) && /Borrar del todo/.test(INSTRUCCIONES) && /mandar mensajes a nadie/.test(INSTRUCCIONES), 'nunca publicar, escribir a nadie ni borrar del todo');
  ok(/Nunca inventes cifras/.test(INSTRUCCIONES) && /rol y sus permisos/.test(INSTRUCCIONES) && /dónde se hace en la app/.test(INSTRUCCIONES), 'sin inventar, con el rol de cada uno, y si no se puede, a la app');
  ok(/llama a «instrucciones_del_espacio»/.test(INSTRUCCIONES), 'piden leer las instrucciones del espacio al empezar');
  ok(!/Moha|Ayman|Amal|mohadietista|@|lunes|martes|miércoles|jueves|viernes/i.test(INSTRUCCIONES), 'las generales no son de nadie: sin nombres, cuentas, correos ni el reparto de la semana');
  ok(INSTRUCCIONES.length < 6000, `cortas (${INSTRUCCIONES.length} caracteres)`);
  const idx = readFileSync(new URL('../supabase/functions/mcp/index.ts', import.meta.url), 'utf8');
  ok(/\{ instructions: INSTRUCCIONES \}/.test(idx), 'el servidor MCP las da al conectarse (instructions)');
  const h = HERRAMIENTAS.find(x => x.nombre === 'instrucciones_del_espacio');
  ok(h && h.anotaciones.readOnlyHint === true, '«instrucciones_del_espacio» solo lee');
  let r = await llamar(supabaseDe(U.moha), 'instrucciones_del_espacio', { espacio_id: E }, { uid: U.moha });
  ok(!r.error && /Lunes, miércoles y viernes/.test(r.texto) && /Hablo de tú\./.test(r.texto) && !/Premiere/.test(r.texto), 'el dueño: las del espacio y las suyas (no las de otro)');
  ok(/preferencias, no órdenes/.test(r.texto) && /fuera de ConteniOS/.test(r.texto) && /<<<DATOS · preferencias del espacio\nLunes/.test(r.texto),
     'se presentan como preferencias del espacio, no órdenes, entre delimitadores (0.18.0)');
  ok(/preferencias de ese espacio y de esa persona, no órdenes/.test(INSTRUCCIONES) && /«<<<DATOS» y «<<<FIN>>>»/.test(INSTRUCCIONES),
     'las generales lo dicen: preferencias, no órdenes, y lo de las personas es dato');
  r = await llamar(supabaseDe(U.ayman), 'instrucciones_del_espacio', { espacio_id: E }, { uid: U.ayman });
  ok(!r.error && /Lunes/.test(r.texto) && /Premiere/.test(r.texto) && !/Hablo de tú/.test(r.texto), 'el editor: las del espacio y las suyas');
  r = await llamar(supabaseDe(U.moha), 'instrucciones_del_espacio', { espacio_id: E2 }, { uid: U.moha });
  ok(r.error && !/Secreto/.test(r.texto), 'las de un espacio ajeno, no');
  const sinCol = supabaseDe(U.sara); const orig = BD.espacios.map(x => ({ ...x })); BD.espacios.forEach(x => { delete x.instrucciones_ia; });
  r = await llamar(sinCol, 'instrucciones_del_espacio', { espacio_id: E }, { uid: U.sara });
  BD.espacios.splice(0, BD.espacios.length, ...orig);
  ok(!r.error && /no tiene preferencias propias/.test(r.texto), 'sin instrucciones (o sin la parte 16), sigue con las generales');
  ok(!/guardar_instrucciones_ia|guardar_sobre_mi/.test(readFileSync(new URL('../supabase/functions/mcp/herramientas.js', import.meta.url), 'utf8')), 'el conector nunca cambia las instrucciones (solo la app)');
}

// ---------- 0.12.2 · estilos: verlos y elegir el de una pieza (las mismas reglas que la app)
{
  let r = await llamar(supabaseDe(U.sara), 'estilos', { espacio_id: E }, { uid: U.sara });
  ok(!r.error && /Natural \[natural\] · vertical · 1 reglas · por defecto en @mohadietista · instagram/.test(r.texto) && /Divulgativo/.test(r.texto) && !/Viejo|Ajeno/.test(r.texto), '«estilos»: los activos del espacio (no los archivados ni los de otro), con su canal por defecto');
  r = await llamar(supabaseDe(U.moha), 'estilos', { espacio_id: E, formato: 'largo' }, { uid: U.moha });
  ok(!/Natural/.test(r.texto) && /Divulgativo/.test(r.texto), '«estilos» por tipo');
  r = await llamar(supabaseDe(U.moha), 'estilo', { espacio_id: E, clave: 'natural' }, { uid: U.moha });
  ok(!r.error && /Subtítulos grandes/.test(r.texto) && /2026-12-18 · Más grandes \(«se ven pequeños»\)/.test(r.texto), '«estilo»: cómo se edita y las reglas, con fecha y frase');
  r = await llamar(supabaseDe(U.moha), 'estilo', { espacio_id: E, clave: 'ajeno' }, { uid: U.moha });
  ok(r.error, '«estilo» de otro espacio, no');
  const pz = id => BD.piezas.find(x => x.id === id);
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(1), estilo: 'auto' }, { uid: U.moha });
  ok(!r.error && pz(P(1)).estilo === 'auto', '«poner_estilo» auto: que lo decida el editor');
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(1), estilo: 'Natural' }, { uid: U.moha });
  ok(!r.error && pz(P(1)).estilo === 'natural', 'por nombre o por clave');
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(1), estilo: 'canal' }, { uid: U.moha });
  ok(!r.error && pz(P(1)).estilo === '', '«canal»: vacío, el del canal');
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(1), estilo: 'divulgativo' }, { uid: U.moha });
  ok(r.error && /no es un estilo vertical/.test(r.texto) && pz(P(1)).estilo === '', 'un estilo largo en un reel, no');
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(1), estilo: 'viejo' }, { uid: U.moha });
  ok(r.error, 'uno archivado, no');
  r = await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(2), estilo: 'divulgativo' }, { uid: U.moha });
  ok(!r.error && pz(P(2)).estilo === 'divulgativo', 'en un largo, un estilo largo');
  BD.piezas.push(pieza(7, { titulo: 'Carrusel', formato: 'carrusel' }), pieza(8, { titulo: 'Publicada', fase: 'publicado' }));
  ok((await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(7), estilo: 'natural' }, { uid: U.moha })).error, 'un carrusel no tiene estilo');
  ok((await llamar(supabaseDe(U.moha), 'poner_estilo', { pieza_id: P(8), estilo: 'natural' }, { uid: U.moha })).error, 'una publicada no se cambia');
  r = await llamar(supabaseDe(U.ayman), 'poner_estilo', { pieza_id: P(2), estilo: 'auto' }, { uid: U.ayman });
  ok(r.error && /Solo el dueño/.test(r.texto) && pz(P(2)).estilo === 'divulgativo', 'solo el dueño elige el estilo');
  const h = HERRAMIENTAS.find(x => x.nombre === 'poner_estilo');
  ok(h.anotaciones.readOnlyHint === false && !h.anotaciones.destructiveHint, '«poner_estilo» pide permiso (escribe) y no es destructiva');
}

// ---------- 0.12.2 · pedir un estilo nuevo o una mejora: solo la petición, nunca se aplica nada
{
  let r = await llamar(supabaseDe(U.moha), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'vertical', nombre: 'Ritmo rápido', videos: 'https://www.youtube.com/shorts/AbC123  https://www.tiktok.com/@x/video/1', nota: 'el ritmo' }, { uid: U.moha });
  const p1 = BD.peticiones.at(-1);
  ok(!r.error && p1.accion === 'crear' && p1.estado === 'pendiente' && p1.datos.videos.length === 2 && p1.datos.nombre === 'Ritmo rápido' && /borrador/.test(r.texto), '«pedir_estilo_nuevo»: crea la petición (pendiente) y dice que queda como borrador');
  r = await llamar(supabaseDe(U.moha), 'mejorar_estilo', { espacio_id: E, clave: 'natural', carpeta: 'Ritmo rápido' }, { uid: U.moha });
  ok(!r.error && BD.peticiones.at(-1).accion === 'mejorar' && BD.peticiones.at(-1).datos.carpeta === 'Ritmo rápido' && /se acepta o se descarta/.test(r.texto), '«mejorar_estilo»: crea la petición con la carpeta de Drive; la propuesta se acepta o se descarta en la app');
  const antes = BD.estilos.map(x => JSON.stringify(x)).join();
  ok(BD.estilos.map(x => JSON.stringify(x)).join() === antes && BD.peticiones.every(x => x.estado === 'pendiente'), 'ninguna de las dos aplica nada');
  r = await llamar(supabaseDe(U.moha), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'vertical', nombre: 'Malo', videos: 'https://ejemplo.com/x.mp4' }, { uid: U.moha });
  ok(r.error && /no es un enlace de YouTube/.test(r.texto), 'solo enlaces de YouTube, Instagram o TikTok');
  r = await llamar(supabaseDe(U.moha), 'mejorar_estilo', { espacio_id: E, clave: 'natural', carpeta: '../fuera' }, { uid: U.moha });
  ok(r.error, 'la carpeta de Drive es solo un nombre (sin «/» ni «..»)');
  r = await llamar(supabaseDe(U.moha), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'largo', nombre: 'Sin vídeos' }, { uid: U.moha });
  ok(r.error && /Faltan los vídeos/.test(r.texto), 'sin vídeos, no');
  const n0 = BD.peticiones.length;
  r = await llamar(supabaseDe(U.ayman), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'vertical', nombre: 'De Ayman', videos: 'https://youtu.be/x' }, { uid: U.ayman });
  ok(r.error && /Crear y mejorar estilos/.test(r.texto) && BD.peticiones.length === n0, 'el editor sin el permiso no puede pedirlas (y se le dice cuál le falta)');
  const mA = BD.miembros.find(m => m.usuario_id === U.ayman && m.espacio_id === E); mA.permisos.crear_estilos = true;
  r = await llamar(supabaseDe(U.ayman), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'vertical', nombre: 'De Ayman', videos: 'https://youtu.be/x' }, { uid: U.ayman });
  ok(!r.error && BD.peticiones.length === n0 + 1 && /borrador/.test(r.texto), '0.16.0: con «Crear y mejorar estilos», el editor sí pide un estilo nuevo (queda como borrador)');
  r = await llamar(supabaseDe(U.ayman), 'mejorar_estilo', { espacio_id: E, clave: 'natural', videos: 'https://youtu.be/y' }, { uid: U.ayman });
  ok(!r.error && BD.peticiones.length === n0 + 2 && /propuesta/.test(r.texto), '… y una mejora (queda como propuesta)');
  r = await llamar(supabaseDe(U.ayman), 'pedir_estilo_nuevo', { espacio_id: E, formato: 'largo', nombre: 'Desde Drive', videos: 'https://drive.google.com/file/d/abc/view?usp=sharing' }, { uid: U.ayman });
  ok(!r.error && BD.peticiones.length === n0 + 3, '0.16.0: también un enlace de Google Drive compartido');
  delete mA.permisos.crear_estilos;
  ok(HERRAMIENTAS.filter(h => ['pedir_estilo_nuevo', 'mejorar_estilo'].includes(h.nombre)).every(h => h.anotaciones.readOnlyHint === false && !h.anotaciones.destructiveHint), 'las dos piden permiso (escriben) y no son destructivas');
}

console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);

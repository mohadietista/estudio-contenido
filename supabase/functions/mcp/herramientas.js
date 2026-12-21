// Conector del Estudio (fase 3, 0.9.0): las herramientas que ve la IA de cada persona.
// JavaScript sin nada de Deno: lo usa index.ts (Edge Function) y lo prueba Node (pruebas/conector_prueba.mjs).
// Cada herramienta recibe `sb`, un cliente de Supabase QUE ACTÚA COMO LA PERSONA (su token): todo pasa por la RLS y por las
// funciones de siempre. Aquí no hay ninguna clave: ni la pública ni, sobre todo, la maestra.
// 0.9.0: solo lectura. Escribir llega en la 0.9.1 (ver docs/CONECTOR.md §5.2).

export const VERSION_CONECTOR = '0.9.0';

const FASES = ['idea', 'guion', 'por_grabar', 'grabado', 'editando', 'para_revisar', 'listo', 'programado', 'publicado'];
const FASE_TXT = { idea: 'Idea', guion: 'Guion', por_grabar: 'Por grabar', grabado: 'Grabado', editando: 'Editando', para_revisar: 'Para revisar',
  listo: 'Listo', programado: 'Programado', publicado: 'Publicado' };
const ROL_TXT = { dueno: 'dueño', editor: 'editor', colaborador: 'colaborador' };
const CAMPOS_PIEZA = 'id,espacio_id,canal_id,titulo,formato,fase,fecha,hora,redes,asignado_a,asignado_claude,editar,estilo,publicado_url,version_actual,creado_por,actualizado';
const RELANZ = '2026-09-24';   // etapa actual del canal (la misma regla de mediana que la app)

export class ErrorHerramienta extends Error {}
const mal = m => { throw new ErrorHerramienta(m); };

// ---------- validaciones
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(v, nombre) { if (!UUID.test(String(v || ''))) mal(`«${nombre}» tiene que ser un id (uuid).`); return String(v).toLowerCase(); }
export function fecha(v, nombre) {
  if (v == null || v === '') return null;
  const s = String(v); const d = new Date(s + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) mal(`«${nombre}» tiene que ser una fecha AAAA-MM-DD.`);
  return s;
}
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const sumar = (s, n) => new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const hoy = () => new Date().toISOString().slice(0, 10);
const mediana = a => { a = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

async function q(promesa) {   // { data, error } de supabase-js → datos o error claro (sin detalles internos)
  const { data, error } = await promesa;
  if (error) {
    const m = String(error.message || error);
    if (/permission|sin permiso|42501|row-level/i.test(m) || error.code === '42501') mal('Sin permiso para eso con tu cuenta.');
    mal('No se ha podido leer: ' + m.slice(0, 200));
  }
  return data;
}
async function espacioMio(sb, esp) {
  const e = uuid(esp, 'espacio_id');
  const r = await q(sb.rpc('mi_rol', { e }));
  if (!r) mal('Ese espacio no es tuyo (o no existe).');
  return { id: e, rol: r };
}
const lineaPieza = p => `${p.fecha || 'sin fecha'}${p.hora ? ' ' + p.hora : ''} · ${FASE_TXT[p.fase] || p.fase} · ${p.formato || ''} · ${p.titulo}`
  + (p.asignado_claude ? ' · edita el editor automático' : p.asignado_a ? ' · la edita una persona' : '') + ` (id ${p.id})`;

// ---------- las herramientas
// Cada una: nombre, título, descripción (lo que hace y lo que comprueba), parámetros (forma sencilla que index.ts pasa a zod),
// anotaciones MCP y `ejecutar(sb, args, ctx)` → { texto, datos }.
const LEER = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const HERRAMIENTAS = [
  {
    nombre: 'mis_espacios', titulo: 'Mis espacios',
    descripcion: 'Los espacios del Estudio a los que perteneces, tu rol en cada uno (dueño, editor o colaborador) y tus permisos. Empieza por aquí: las demás herramientas piden el id del espacio.',
    parametros: {}, anotaciones: LEER,
    async ejecutar(sb, _a, ctx) {
      const filas = await q(sb.from('miembros').select('rol, espacios(id, nombre)').eq('usuario_id', ctx.uid));
      const out = [];
      for (const f of filas || []) {
        if (!f.espacios) continue;
        const permisos = await q(sb.rpc('mis_permisos', { p_espacio: f.espacios.id }));
        out.push({ id: f.espacios.id, nombre: f.espacios.nombre, rol: f.rol, permisos: permisos || {} });
      }
      return { texto: out.length ? out.map(e => `${e.nombre}: ${ROL_TXT[e.rol] || e.rol} (id ${e.id})`).join('\n') : 'No perteneces a ningún espacio todavía.', datos: out };
    },
  },
  {
    nombre: 'piezas', titulo: 'Piezas de un espacio',
    descripcion: 'Lista las piezas (vídeos, reels, carruseles) de un espacio, por fecha. Filtros: desde, hasta (AAAA-MM-DD), fase, canal_id y texto en el título. Solo salen las que puedes ver con tu rol; las de la papelera, no.',
    parametros: { espacio_id: { tipo: 'uuid' }, desde: { tipo: 'fecha', opcional: true }, hasta: { tipo: 'fecha', opcional: true },
      fase: { tipo: 'enum', valores: FASES, opcional: true }, canal_id: { tipo: 'uuid', opcional: true }, texto: { tipo: 'texto', opcional: true, max: 80 },
      limite: { tipo: 'entero', opcional: true, min: 1, max: 200 } },
    anotaciones: LEER,
    async ejecutar(sb, a) {
      const e = await espacioMio(sb, a.espacio_id);
      const desde = fecha(a.desde, 'desde'), hasta = fecha(a.hasta, 'hasta');
      if (desde && hasta && desde > hasta) mal('«desde» es posterior a «hasta».');
      if (a.fase && !FASES.includes(a.fase)) mal(`Fase desconocida: ${a.fase}.`);
      let c = sb.from('piezas').select(CAMPOS_PIEZA).eq('espacio_id', e.id).is('borrado', null);
      if (desde) c = c.gte('fecha', desde);
      if (hasta) c = c.lte('fecha', hasta);
      if (a.fase) c = c.eq('fase', a.fase);
      if (a.canal_id) c = c.eq('canal_id', uuid(a.canal_id, 'canal_id'));
      if (a.texto) c = c.ilike('titulo', `%${String(a.texto).replace(/[%_\\]/g, '').slice(0, 80)}%`);
      const lim = Math.min(200, Math.max(1, +a.limite || 100));
      const ps = await q(c.order('fecha', { ascending: true, nullsFirst: false }).limit(lim));
      return { texto: (ps || []).length ? ps.map(lineaPieza).join('\n') : 'Ninguna pieza con esos filtros.', datos: ps || [] };
    },
  },
  {
    nombre: 'pieza', titulo: 'Una pieza entera',
    descripcion: 'Todo de una pieza: datos, idea, guion (gancho, desarrollo, CTA), indicaciones, versiones subidas, correcciones y el chat de la pieza. Solo si la puedes ver con tu rol.',
    parametros: { pieza_id: { tipo: 'uuid' } }, anotaciones: LEER,
    async ejecutar(sb, a) {
      const id = uuid(a.pieza_id, 'pieza_id');
      const p = await q(sb.from('piezas').select('*').eq('id', id).is('borrado', null).maybeSingle());
      if (!p) mal('No existe esa pieza o no la puedes ver con tu rol.');
      const [vs, cs, ms] = await Promise.all([
        q(sb.from('versiones').select('n, url, nota, creado').eq('pieza_id', id).order('n')),
        q(sb.from('correcciones').select('id, version, minuto, texto, hecha, creado').eq('pieza_id', id).order('version').order('minuto')),
        q(sb.from('mensajes').select('texto, autor_id, de_claude, creado').eq('pieza_id', id).order('creado').limit(100)),
      ]);
      const t = [lineaPieza(p)];
      for (const [k, n] of [['idea', 'Idea'], ['guion_gancho', 'Gancho'], ['guion_desarrollo', 'Desarrollo'], ['guion_cta', 'CTA'], ['indicaciones', 'Indicaciones']]) {
        if ((p[k] || '').trim()) t.push(`\n${n}:\n${p[k].trim()}`);
      }
      if ((vs || []).length) t.push(`\nVersiones: ${vs.map(v => 'v' + v.n).join(', ')}`);
      const abiertas = (cs || []).filter(c => !c.hecha);
      if ((cs || []).length) t.push(`\nCorrecciones: ${abiertas.length} por hacer de ${cs.length}`);
      return { texto: t.join('\n'), datos: { ...p, versiones: vs || [], correcciones: cs || [], chat: ms || [] } };
    },
  },
  {
    nombre: 'calendario', titulo: 'Calendario',
    descripcion: 'Las piezas con fecha entre «desde» y «hasta» (como mucho 62 días), con quién las edita y si tú las puedes abrir o mover. Cualquier miembro del espacio ve el calendario entero.',
    parametros: { espacio_id: { tipo: 'uuid' }, desde: { tipo: 'fecha' }, hasta: { tipo: 'fecha' } }, anotaciones: LEER,
    async ejecutar(sb, a) {
      const e = await espacioMio(sb, a.espacio_id);
      const desde = fecha(a.desde, 'desde') || mal('Falta «desde».'), hasta = fecha(a.hasta, 'hasta') || mal('Falta «hasta».');
      if (desde > hasta) mal('«desde» es posterior a «hasta».');
      if (dias(desde, hasta) > 62) mal('Como mucho 62 días de una vez.');
      const evs = await q(sb.rpc('calendario', { p_espacio: e.id, p_desde: desde, p_hasta: hasta }));
      return { texto: (evs || []).length ? evs.map(lineaPieza).join('\n') : 'Nada con fecha en esos días.', datos: evs || [] };
    },
  },
  {
    nombre: 'canales', titulo: 'Canales del espacio',
    descripcion: 'Los canales y cuentas del espacio (YouTube, Instagram…), con su estilo y su reparto de la semana (quién edita cada día).',
    parametros: { espacio_id: { tipo: 'uuid' } }, anotaciones: LEER,
    async ejecutar(sb, a) {
      const e = await espacioMio(sb, a.espacio_id);
      const cs = await q(sb.from('canales').select('id, nombre, cuenta, plataforma, color, estilo, reparto, activo, orden').eq('espacio_id', e.id).order('orden'));
      return { texto: (cs || []).length ? cs.map(c => `${c.nombre} · ${c.plataforma}${c.activo === false ? ' (archivado)' : ''} (id ${c.id})`).join('\n') : 'El espacio no tiene canales.', datos: cs || [] };
    },
  },
  {
    nombre: 'cola_edicion', titulo: 'Cola del editor automático',
    descripcion: 'Qué está haciendo el editor automático del espacio y qué piezas esperan en su cola. Solo con el permiso «ver todas las piezas».',
    parametros: { espacio_id: { tipo: 'uuid' } }, anotaciones: LEER,
    async ejecutar(sb, a) {
      const e = await espacioMio(sb, a.espacio_id);
      const [est, cola] = await Promise.all([
        q(sb.from('editor_estado').select('que, detalle, pieza_id, actualizado').eq('espacio_id', e.id).maybeSingle()),
        q(sb.from('piezas').select('id, titulo, fase, editar, orden_edicion, bruto_ruta').eq('espacio_id', e.id).is('borrado', null).in('editar', ['pedido', 'corregir', 'editando']).order('orden_edicion', { ascending: true, nullsFirst: false })),
      ]);
      if (!est && !(cola || []).length) return { texto: 'Sin datos del editor automático (o no tienes el permiso «ver todas las piezas»).', datos: { estado: null, cola: [] } };
      const t = [est ? `Editor: ${est.que || 'sin datos'}${est.detalle ? ' · ' + est.detalle : ''}` : 'Editor: sin datos'];
      (cola || []).forEach((p, i) => t.push(`${i + 1}. ${p.titulo} · ${p.editar}${p.bruto_ruta ? '' : ' · esperando el bruto'} (id ${p.id})`));
      return { texto: t.join('\n'), datos: { estado: est, cola: cola || [] } };
    },
  },
  {
    nombre: 'metricas', titulo: 'Métricas',
    descripcion: 'Resultados de lo publicado: con pieza_id, los de esa pieza; si no, lo publicado entre «desde» y «hasta» (por defecto, los últimos 28 días). Cada publicación, a 7 y 28 días, frente a la mediana de su formato. Solo para el dueño y el editor con «ver todas las piezas». Si falta un dato, lo dice; nunca inventa cifras.',
    parametros: { espacio_id: { tipo: 'uuid' }, pieza_id: { tipo: 'uuid', opcional: true }, desde: { tipo: 'fecha', opcional: true }, hasta: { tipo: 'fecha', opcional: true } },
    anotaciones: LEER,
    async ejecutar(sb, a) {
      const e = await espacioMio(sb, a.espacio_id);
      const puede = await q(sb.rpc('puede_ver_metricas', { e: e.id }));
      if (!puede) mal('Las métricas solo las ven el dueño y el editor con «ver todas las piezas».');
      const todas = await q(sb.from('metricas_piezas').select('clave, red, clase, pieza_id, fecha, hora, titulo, url, ahora, ventanas').eq('espacio_id', e.id).order('fecha', { ascending: false }).limit(2000));
      const med = {};
      for (const cl of new Set((todas || []).map(x => x.clase))) {
        med[cl] = mediana((todas || []).filter(x => x.clase === cl && (!['largo', 'short'].includes(cl) || x.fecha >= RELANZ)).map(x => ((x.ventanas || {})[7] || {}).vistas));
      }
      let xs;
      if (a.pieza_id) xs = (todas || []).filter(x => x.pieza_id === uuid(a.pieza_id, 'pieza_id'));
      else {
        const hasta = fecha(a.hasta, 'hasta') || hoy(), desde = fecha(a.desde, 'desde') || sumar(hasta, -27);
        if (desde > hasta) mal('«desde» es posterior a «hasta».');
        xs = (todas || []).filter(x => x.fecha >= desde && x.fecha <= hasta);
      }
      const fila = x => { const v7 = ((x.ventanas || {})[7] || {}).vistas, v28 = ((x.ventanas || {})[28] || {}).vistas, m = med[x.clase];
        return { ...x, vistas_7: v7 ?? null, vistas_28: v28 ?? null, mediana_7: m, frente_a_mediana: v7 != null && m ? Math.round(100 * v7 / m) / 100 : null }; };
      const out = xs.map(fila);
      const txt = out.map(x => `${x.fecha} · ${x.red} ${x.clase} · ${x.titulo || ''}: ` + (x.vistas_7 == null ? 'a 7 días, todavía sin datos'
        : `${x.vistas_7} vistas a 7 días${x.frente_a_mediana != null ? ` (×${x.frente_a_mediana} su mediana)` : ''}`) + (x.vistas_28 == null ? '' : `, ${x.vistas_28} a 28`));
      return { texto: txt.length ? txt.join('\n') : 'Todavía sin datos para eso.', datos: out };
    },
  },
];

// Lo que el conector nunca llama (también lo bloquea la parte 12 si el token es de un conector). Una prueba lo comprueba.
export const PROHIBIDAS = ['invitar', 'cambiar_rol', 'cambiar_permisos', 'quitar_miembro', 'crear_espacio', 'guardar_espacio', 'crear_canal', 'guardar_canal',
  'archivar_canal', 'sacar_de_papelera', 'reintentar_claude', 'aceptar_invitacion', 'rechazar_invitacion', 'aprobar', 'rellenar_semana', 'ordenar_cola', 'metricas_limpiar'];

// Ejecuta una herramienta: valida, la llama y apunta el uso (sin que un fallo al apuntar rompa la respuesta).
export async function llamar(sb, nombre, args, ctx) {
  const h = HERRAMIENTAS.find(x => x.nombre === nombre);
  if (!h) return { error: true, texto: `No existe la herramienta «${nombre}».` };
  let r, ok = true;
  try {
    for (const [k, p] of Object.entries(h.parametros)) if (!p.opcional && (args || {})[k] == null) mal(`Falta «${k}».`);
    r = await h.ejecutar(sb, args || {}, ctx || {});
  } catch (e) {
    ok = false;
    r = { error: true, texto: e instanceof ErrorHerramienta ? e.message : 'Algo ha fallado al leer el Estudio.' };
  }
  try { await sb.rpc('conector_apuntar', { p_herramienta: nombre, p_ok: ok }); } catch (e) { /* apuntar nunca rompe */ }
  return r;
}

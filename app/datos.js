// ConteniOS 0.20.0 · capa de datos.
// Dos motores con el MISMO contrato (mismas funciones, mismos datos, mismos permisos):
//   - «demo»: todo en este navegador (localStorage), con usuarios de prueba. Por defecto mientras config.js esté vacío.
//   - «supabase»: el proyecto de Supabase del Estudio (UE). Los permisos los garantiza la base de datos (RLS, supabase/*.sql);
//     el motor demo copia esas mismas reglas para poder probar los roles sin servidor.
//
// Roles por espacio: «dueno» (todo), «editor» y «colaborador», con interruptores por persona (PERMISOS, abajo).
// Cada espacio tiene sus canales (0.2.0): cada pieza va a un canal; el reparto de la semana es por canal.

export const FASES = [
  { id: 'idea', nombre: 'Idea' }, { id: 'guion', nombre: 'Guion' }, { id: 'por_grabar', nombre: 'Por grabar' },
  { id: 'grabado', nombre: 'Grabado' }, { id: 'editando', nombre: 'Editando' }, { id: 'para_revisar', nombre: 'Para revisar' },
  { id: 'listo', nombre: 'Listo' }, { id: 'programado', nombre: 'Programado' }, { id: 'publicado', nombre: 'Publicado' },
];
export const FORMATOS = [
  { id: 'reel', nombre: 'Reel' }, { id: 'largo', nombre: 'Vídeo largo' }, { id: 'carrusel', nombre: 'Carrusel' }, { id: 'clip', nombre: 'Clip' },
];
export const REDES = [
  { id: 'instagram', nombre: 'Instagram' }, { id: 'youtube', nombre: 'YouTube' }, { id: 'shorts', nombre: 'Shorts' }, { id: 'tiktok', nombre: 'TikTok' },
];
// Canales y cuentas de cada espacio (fase 1.1, 20-12-2026): «elegir entre mis dos canales de YouTube o […] otra cuenta de Instagram»
export const PLATAFORMAS = [
  { id: 'youtube', nombre: 'YouTube' }, { id: 'instagram', nombre: 'Instagram' }, { id: 'tiktok', nombre: 'TikTok' }, { id: 'otra', nombre: 'Otra' },
];
export const COLORES_CANAL = ['#A895DB', '#E1306C', '#FF0000', '#7C3AED', '#0F9D58', '#F59E0B', '#111827'];
// Estilos de edición de los reels (skill editar-reel); los largos usan el del perfil del canal
export const ESTILOS = [['', 'Que lo decida el editor'], ['natural', 'Natural'], ['lista', 'Lista'], ['clon', 'Clon'], ['testimonio', 'Testimonio'], ['pizarra', 'Pizarra']];
// Orden de la cola del editor (como el trabajador del Mac): flechas del dueño, luego fecha de salida y orden de pedido
export const ordenCola = ps => ps.filter(p => ['pedido', 'corregir'].includes(p.editar))
  .sort((a, b) => ((a.orden_edicion == null) - (b.orden_edicion == null)) || ((a.orden_edicion || 0) - (b.orden_edicion || 0))
    || String(a.fecha || '9999').localeCompare(String(b.fecha || '9999')) || String(a.editar_pedido || '').localeCompare(String(b.editar_pedido || '')));
// 0.25.0 (parte 27) · en qué redes falta. Publicada sin ninguna apuntada es de antes de las casillas: no falta nada
export const faltaEn = p => ((p.subido || []).length ? (p.redes || []).filter(r => !p.subido.includes(r)) : []);
export const ROLES = { dueno: 'Dueño', editor: 'Editor', colaborador: 'Colaborador' };
// Permisos por miembro (decisión de Moha, 20-12-2026): el rol pone los valores por defecto y el dueño enciende o apaga
// cada interruptor en Equipo. Para añadir uno: ponerlo aquí, en PERMISOS_DEFECTO y en supabase/parte2_permisos.sql (tiene_permiso).
// El dueño los tiene todos siempre. Aprobar y pedir correcciones es SOLO del dueño (no hay interruptor).
export const PERMISOS = [
  { id: 'ver_todas_las_piezas', nombre: 'Ver todas las piezas y las métricas', ayuda: 'Si está apagado, solo abre las piezas que tiene asignadas o que ha creado (el calendario lo ve entero, en lectura) y no ve la pestaña Métricas.' },
  { id: 'editar_calendario', nombre: 'Editar el calendario', ayuda: 'Cambiar fecha y hora de cualquier pieza, moverlas de día.' },
  { id: 'asignar_piezas', nombre: 'Asignar piezas', ayuda: 'Decidir quién edita cada pieza.' },
  // 0.16.0 (parte 22) · Moha: «al menos déjame elegir los permisos que darle». Solo para editores.
  { id: 'crear_estilos', nombre: 'Crear y mejorar estilos', ayuda: 'Pedir estilos nuevos y mejoras con vídeos. Quedan en borrador o como propuesta hasta que el dueño los apruebe; cambiar el nombre, editar, archivar y recuperar siguen siendo del dueño.', roles: ['editor'] },
];
export const PERMISOS_DEFECTO = {
  dueno: { ver_todas_las_piezas: true, editar_calendario: true, asignar_piezas: true, crear_estilos: true },
  editor: { ver_todas_las_piezas: true, editar_calendario: true, asignar_piezas: false, crear_estilos: false },
  colaborador: { ver_todas_las_piezas: false, editar_calendario: false, asignar_piezas: false, crear_estilos: false },
};
const ORDEN_FASE = Object.fromEntries(FASES.map((f, i) => [f.id, i]));
export const faseAntes = (a, b) => ORDEN_FASE[a] < ORDEN_FASE[b];

// Campos de una pieza que puede cambiar el dueño directamente (lo demás va por acciones: subir, corregir, aprobar…)
const CAMPOS_DUENO = ['titulos', 'miniaturas', 'titulo', 'formato', 'canal_id', 'fase', 'fecha', 'hora', 'redes', 'subido', 'idea', 'guion_gancho', 'guion_desarrollo', 'guion_cta', 'indicaciones', 'bruto_url', 'publicado_url', 'estilo'];   // publicado_url: como en Supabase (el dueño puede; lo pone también el trabajador)
// Lo que puede cambiar un colaborador en una idea suya mientras sigue en «Idea»
const MINI_DEMO = {};   // 0.14.1: las miniaturas del modo de prueba, solo en memoria
const CAMPOS_IDEA = ['titulos', 'miniaturas', 'titulo', 'formato', 'canal_id', 'redes', 'idea', 'guion_gancho', 'guion_desarrollo', 'guion_cta'];

// 0.20.0 · no hay conexión, o el servidor no contesta a tiempo (no es lo mismo que «no se puede»)
export class SinRed extends Error { constructor(m) { super(m || 'Sin conexión con el servidor.'); this.name = 'SinRed'; } }
export class SinPermiso extends Error { constructor(m) { super(m || 'No tienes permiso para esto.'); this.name = 'SinPermiso'; } }

const iso = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
export const hoyIso = () => iso(new Date());
export const sumarDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const lunesDe = s => { const d = new Date(s + 'T12:00:00'); const w = (d.getDay() + 6) % 7; return sumarDias(s, -w); };
const ahora = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const limpiarUrl = u => { u = String(u || '').trim(); if (!u) return null; if (!/^https?:\/\//i.test(u) && !/^demo\//.test(u)) throw new Error('El enlace tiene que empezar por https://'); return u; };

// ------------------------------------------------------------------ «Te toca»: avisos dentro de la app, por rol
// Se calcula igual con los dos motores a partir de las piezas que ve cada uno.
// 0.19.0 · un clip con «Graba este gancho» que aún no tiene la grabación: le toca a Moha grabarlo (y no está «en cola»)
export const esperaGancho = p => !!(p && p.formato === 'clip' && p.clip_de && p.clip_de.graba && !p.bruto_ruta && !p.borrado && ['pedido', 'corregir'].includes(p.editar));
export const tituloGancho = t => String(t || 'clip').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();   // igual que nombre_gancho() del trabajador
export const archivoGancho = p => `Gancho - ${tituloGancho(p && p.titulo)}.mov`;
// 0.28.3 · recién recogida de Drive: el editor aún le está poniendo el nombre y la vista previa. Pasada media hora, se dice lo de siempre
export const preparandose = (p, t = Date.now()) => /^(Reel|Vídeo largo) sin título · /.test(p.titulo || '') && t - Date.parse(p.actualizado || 0) < 30 * 60e3;
export function teToca(piezas, rol, yo) {
  const out = [];
  for (const p of piezas) {
    const mia = p.asignado_a === yo;
    if (rol === 'dueno' && esperaGancho(p)) { out.push({ pieza: p, tipo: 'gancho', texto: 'Graba el gancho: «' + String(p.clip_de.graba).slice(0, 80) + '»' }); continue; }
    if (rol === 'dueno') {
      if (p.fase === 'para_revisar') out.push({ pieza: p, tipo: 'revisar', texto: 'Revisar el editado' + (p.version_actual > 1 ? ` (versión ${p.version_actual})` : '') });
      else if (['grabado', 'por_grabar'].includes(p.fase) && !p.asignado_a && !p.asignado_claude && p.fecha) out.push({ pieza: p, tipo: 'asignar', texto: 'Asignar quién la edita' });
    }
    if ((rol === 'editor' || rol === 'dueno') && mia) {
      if (p.correcciones_abiertas > 0 && p.fase === 'editando') out.push({ pieza: p, tipo: 'corregir', texto: `${p.correcciones_abiertas} ${p.correcciones_abiertas === 1 ? 'corrección' : 'correcciones'} por hacer` });
      else if (['grabado', 'editando'].includes(p.fase)) out.push({ pieza: p, tipo: 'editar', texto: p.bruto_url ? (p.editado_url ? 'Terminar: «Subir y mandar a revisar»' : 'Editar y subir el editado') : 'Editar (falta el bruto)' });
    }
    // Bruto recogido por el Mac (a menudo en una pieza nueva, sin fecha ni editor): que no se quede escondida (21-12-2026)
    if (rol === 'dueno' && p.bruto_ruta && !p.editar && faseAntes(p.fase, 'para_revisar')) out.push({ pieza: p, tipo: 'mandar', texto: preparandose(p) ? 'Preparando la vista previa y el nombre (unos minutos)…' : 'Tiene el bruto: mándala a editar' });
    if (rol === 'dueno' && ['dudas', 'error'].includes(p.editar)) out.push({ pieza: p, tipo: 'dudas', texto: p.editar === 'dudas' ? 'El editor automático tiene dudas' : 'La edición automática no terminó' });
    if (rol === 'dueno' && p.fase === 'idea' && p.creado_por && p.creado_por !== yo) out.push({ pieza: p, tipo: 'idea', texto: 'Nueva idea' });
    if (rol === 'colaborador' && p.fase === 'por_grabar' && !p.bruto_url) out.push({ pieza: p, tipo: 'bruto', texto: 'Subir el bruto cuando esté grabado' });
  }
  const peso = { revisar: 0, dudas: 1, gancho: 2, mandar: 2, corregir: 3, editar: 4, asignar: 5, idea: 6, bruto: 7 };
  return out.sort((a, b) => (peso[a.tipo] - peso[b.tipo]) || String(a.pieza.fecha || '9').localeCompare(String(b.pieza.fecha || '9')));
}

// Tablas que se escuchan en tiempo real (todas llevan espacio_id desde la parte 10: filtro por espacio en el servidor)
// 0.21.0 · las peticiones de clips y carruseles para la pestaña «Editor»: de cada vídeo y tipo, solo la última (al reintentar se crea
// otra y la que falló deja de contar). Las que están en marcha o por elegir, siempre; las que fallaron, las de los últimos 7 días.
const ORDEN_PET = ['trabajando', 'pedida', 'lista', 'error'];
export function ultimasPeticiones(filas) {
  const ult = new Map(), limite = Date.now() - 7 * 864e5;
  for (const x of filas) { const k = x.tipo + ':' + x.pieza_id, y = ult.get(k); if (!y || Date.parse(x.creado) > Date.parse(y.creado)) ult.set(k, x); }
  return [...ult.values()].filter(x => ORDEN_PET.includes(x.estado) && (x.estado !== 'error' || Date.parse(x.actualizado || x.creado) >= limite))
    .sort((a, b) => ORDEN_PET.indexOf(a.estado) - ORDEN_PET.indexOf(b.estado) || Date.parse(a.creado) - Date.parse(b.creado));
}
const porElegir = xs => (xs || []).filter(x => !x.rechazada).length;
// 0.22.0 · una miniatura, tal como sale del diseño (hasta 40 MB): aquí, en el navegador, se hacen dos JPEG. La ligera es la que se ve en
// ConteniOS; la buena va a su carpeta de Drive y no pasa de 1,9 MB (YouTube tampoco pide más). Así no hay límite que estorbe ni se
// gasta tráfico enseñando la grande.
export async function prepararMiniatura(archivo) {
  if (archivo.size > 40 * 1024 * 1024) throw new Error('Esa imagen pesa más de 40 MB: expórtala más ligera.');
  if (typeof document === 'undefined' || !document.createElement('canvas').getContext) return { ligera: archivo, alta: archivo };
  const url = URL.createObjectURL(archivo), img = new Image();
  try {
    img.src = url; try { await img.decode(); } catch (e) { throw new Error('No se ha podido abrir esa imagen: prueba con JPG o PNG.'); }
    const hacer = (ancho, calidad) => new Promise((ok, mal) => {
      const k = Math.min(1, ancho / img.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? ok(b) : mal(new Error('No se ha podido preparar la imagen.')), 'image/jpeg', calidad);
    });
    let alta = null; for (const [a, q] of [[2560, .94], [2560, .88], [1920, .92], [1920, .85], [1280, .9], [1280, .75]]) { alta = await hacer(a, q); if (alta.size <= 1.9 * 1024 * 1024) break; }
    return { alta, ligera: await hacer(960, .8) };
  } finally { URL.revokeObjectURL(url); }
}
// 0.22.1 · los enlaces firmados se guardan en el dispositivo y se reutilizan 11 horas (valen 12): con el mismo enlace, el navegador aprovecha
// lo que ya se bajó. Antes cambiaban cada vez que se abría la app y se volvía a bajar todo. Son de la persona: al salir, se borran.
const DURA_FIRMA = 12 * 3600, CLAVE_FIRMAS = 'estudio-firmas';
export function crearFirmas() {
  let de = null, m = {};
  const guarda = () => { try { localStorage.setItem(CLAVE_FIRMAS, JSON.stringify({ de, m })); } catch (e) { /* sin sitio: solo mientras la app esté abierta */ } };
  const abre = yo => { if (de === yo) return; de = yo; m = {}; try { const x = JSON.parse(localStorage.getItem(CLAVE_FIRMAS)); if (x && x.de === yo) m = x.m || {}; } catch (e) { /* nada */ } };
  return {
    // las que ya hay (de esa persona) y las que faltan; `firma(faltan)` devuelve { ruta: enlace }
    async lee(yo, cubo, rutas, firma) {
      if (!yo) return firma(rutas); abre(yo); const ya = Date.now(), k = r => cubo + ':' + r, faltan = rutas.filter(r => !(m[k(r)] && m[k(r)].h > ya));
      if (faltan.length) {
        const o = await firma(faltan); if (de !== yo) return o;   // entre medias ha salido
        for (const r of faltan) if (o[r]) m[k(r)] = { u: o[r], h: ya + (DURA_FIRMA - 3600) * 1000 };
        for (const x of Object.keys(m)) if (m[x].h <= ya) delete m[x]; const ks = Object.keys(m); if (ks.length > 400) ks.slice(0, ks.length - 400).forEach(x => delete m[x]); guarda();
      }
      return Object.fromEntries(rutas.filter(r => m[k(r)]).map(r => [r, m[k(r)].u]));
    },
    quita(rutas) { for (const x of Object.keys(m)) if (rutas.some(r => x.endsWith(':' + r))) delete m[x]; guarda(); },
    vacia() { m = {}; de = null; try { localStorage.removeItem(CLAVE_FIRMAS); } catch (e) { /* nada */ } },
  };
}
const TABLAS_VIVO = ['piezas', 'versiones', 'correcciones', 'mensajes', 'miembros', 'canales', 'editor_estado', 'ediciones', 'clips_peticiones', 'carruseles_peticiones'];   // 0.14.2: las propuestas de clips llegan solas; 0.19.0: y las de carruseles
// Al salir no queda nada de esta persona en el navegador (borradores, correo, espacio, filtros…), salvo el tema (L5)
export function borrarLocal(guardar = []) {
  try {
    const ks = []; for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i));
    ks.filter(k => k && k.startsWith('estudio-') && k !== 'estudio-tema' && !guardar.some(g => k.startsWith(g))).forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}

const PIEZA_NO_ESTA = 'Esta pieza ya no está: puede que se haya borrado, o que ya no la tengas asignada.';
const vacioEs = v => v == null || v === '' || (Array.isArray(v) && !v.length) ? null : v;
const mismo = (a, b) => JSON.stringify(vacioEs(a)) === JSON.stringify(vacioEs(b));
// ================================================================== motor DEMO
const CLAVE = 'estudio-demo-v4'; // v3: con canales (0.2.0); v4: editor del Mac (0.4.0)
const CLAVE_SESION = 'estudio-demo-sesion';
export const USUARIOS_DEMO = [
  { id: 'u-moha', nombre: 'Moha', email: 'moha@demo.test', descripcion: 'Dueño del espacio' },
  { id: 'u-ayman', nombre: 'Ayman', email: 'ayman@demo.test', descripcion: 'Editor' },
  { id: 'u-sara', nombre: 'Sara', email: 'sara@demo.test', descripcion: 'Colabora (persona de prueba)' },
];

// Editor del Mac de prueba (fase 2a): lo que en Supabase escribe el trabajador (trabajador/estudio_trabajador.py)
function editorDemo(E, piezas) {
  const hace = min => new Date(Date.now() - min * 60000).toISOString();
  Object.assign(piezas[1], { fase: 'editando', editar: 'editando', estilo: 'natural', editar_pedido: hace(30), bruto_ruta: 'demo/bruto' });
  Object.assign(piezas[5], { editar: 'pedido', editar_pedido: hace(20), asignado_claude: true });
  const pasos = (...xs) => xs.map(([m, paso]) => ({ hora: hace(m), paso }));
  return {
    editor_estado: [{
      espacio_id: E, que: 'editando', detalle: 'Subtítulos', pieza_id: piezas[1].id, desde: hace(14), latido: hace(0), actualizado: hace(1),
      en_drive: [{ nombre: 'IMG_2001.MOV', archivos: 1, motivo: 'subiendo', tipo: 'reel' }], en_cola: [],
      pedidos: [{ pieza_id: piezas[5].id, titulo: piezas[5].titulo, tipo: 'edición' }],
      hecho: [{ hora: hace(14), texto: `Empieza «${piezas[1].titulo}»`, pieza_id: piezas[1].id }, { hora: hace(16), texto: 'Recogido IMG_1999.MOV → «' + piezas[1].titulo + '»', pieza_id: piezas[1].id },
        { hora: hace(60 * 26), texto: `Editado «${piezas[0].titulo}» (v1)`, pieza_id: piezas[0].id }],
    }],
    ediciones: [
      { pieza_id: piezas[1].id, espacio_id: E, inicio: hace(14), version: 'v1', terminado: false, resultado: null, actualizado: hace(1),
        pasos: pasos([14, 'Empieza la edición'], [13, 'Plan del director'], [11, 'Revisando el bruto'], [6, 'Corte hecho'], [5, 'Ya puedes ver el corte (sin acabar)'], [1, 'Subtítulos']),
        previa: 'demo/muestra.mp4', previa_tipo: 'corte', previa_hora: hace(5), previa_seg: 30 },
      { pieza_id: piezas[0].id, espacio_id: E, inicio: hace(60 * 27), version: 'v1', terminado: true, resultado: 'hecho', actualizado: hace(60 * 26),
        pasos: pasos([60 * 27, 'Empieza la edición'], [60 * 26.5, 'Exportado'], [60 * 26, 'Mandado a revisar']),
        previa: 'demo/muestra.mp4', previa_tipo: 'final', previa_hora: hace(60 * 26), previa_seg: 30 },
    ],
  };
}

function semillaDemo() {
  // Todo inventado: ninguna pieza ni persona real salvo los nombres de Moha y Ayman como usuarios de prueba.
  const hoy = hoyIso(), L = lunesDe(hoy), E = 'esp-moha';
  // Tres canales de prueba en el espacio de Moha. El reparto L/X/V para Ayman va en el Instagram.
  const C_YT = 'can-yt-mohadietista', C_ZOURI = 'can-yt-moha-zouri', C_IG = 'can-ig-mohadietista';
  const canal = (o) => ({ espacio_id: E, cuenta: '', color: '#A895DB', estilo: '', reparto: {}, activo: true, creado: ahora(), ...o });
  const canales = [
    canal({ id: C_YT, plataforma: 'youtube', nombre: '@mohadietista', cuenta: '@mohadietista', color: '#FF0000', orden: 0, estilo: 'Divulgativo: cortes y cambios de plano, poco texto, un gráfico cada minuto o minuto y medio.' }),
    canal({ id: C_ZOURI, plataforma: 'youtube', nombre: 'Moha Zouri', cuenta: '@mohazouri', color: '#7C3AED', orden: 1 }),
    canal({ id: C_IG, plataforma: 'instagram', nombre: '@mohadietista', cuenta: '@mohadietista', color: '#E1306C', orden: 2, estilo: 'Reels: natural, subtítulos grandes.',
      reparto: { 1: { tipo: 'persona', usuario_id: 'u-ayman' }, 3: { tipo: 'persona', usuario_id: 'u-ayman' }, 5: { tipo: 'persona', usuario_id: 'u-ayman' }, defecto: { tipo: 'claude' } } }),
  ];
  const p = (o) => ({
    id: uid(), espacio_id: E, canal_id: C_IG, pieza_madre: null, titulo: '', formato: 'reel', fase: 'idea', fecha: null, hora: null, redes: ['instagram', 'shorts'], subido: [],
    idea: '', guion_gancho: '', guion_desarrollo: '', guion_cta: '', indicaciones: '', asignado_a: null, asignado_claude: false,
    bruto_url: null, editado_url: null, version_actual: 0, creado_por: 'u-moha', creado: ahora(), actualizado: ahora(), ...o,
  });
  const piezas = [
    p({ titulo: 'Qué como el día antes de competir', fase: 'publicado', fecha: sumarDias(L, -5), hora: '20:00', asignado_a: 'u-ayman', bruto_url: 'https://drive.google.com/drive/folders/ejemplo-bruto', editado_url: 'demo/muestra.mp4', version_actual: 1 }),
    p({ titulo: 'Creatina: lo que nadie te cuenta', fase: 'grabado', fecha: sumarDias(L, 1), hora: '20:00', asignado_claude: true, bruto_url: 'https://drive.google.com/drive/folders/ejemplo-bruto-2', indicaciones: 'Estilo natural, subtítulos grandes.' }),
    p({ titulo: 'Vídeo largo: cómo hacer un corte de peso seguro', formato: 'largo', canal_id: C_YT, redes: ['youtube'], fase: 'guion', fecha: sumarDias(L, 3), hora: '20:00', idea: 'Paso a paso de la semana del pesaje, con lo que dice la evidencia.' }),
    p({ titulo: 'Tier list de desayunos para entrenar', fase: 'editando', fecha: sumarDias(L, 4), hora: '20:00', asignado_a: 'u-ayman', bruto_url: 'https://drive.google.com/drive/folders/ejemplo-bruto-3', indicaciones: 'Fotos redondas al nombrar cada desayuno. Música suave.' }),
    p({ titulo: 'Carrusel: 5 errores al volver de vacaciones', formato: 'carrusel', redes: ['instagram'], fase: 'idea', creado_por: 'u-sara', idea: 'Ideas sueltas que salieron hablando con atletas del gimnasio.' }),
    p({ titulo: 'Clip del vídeo de creatina', formato: 'clip', canal_id: C_ZOURI, redes: ['youtube'], fase: 'por_grabar', fecha: sumarDias(L, 6), hora: '15:00' }),
  ];
  const v0 = { id: uid(), pieza_id: piezas[0].id, n: 1, url: 'demo/muestra.mp4', nota: 'Primera versión', subida_por: 'u-ayman', creado: ahora() };
  return {
    usuarios: USUARIOS_DEMO.map(({ id, nombre, email }) => ({ id, nombre, email })),
    canales,
    espacios: [{
      id: E, nombre: '@mohadietista',
      drive_brutos: 'https://drive.google.com/drive/folders/carpeta-para-editar-ejemplo',
      drive_editados: 'https://drive.google.com/drive/folders/carpeta-editados-ejemplo',
      reparto: { 1: { tipo: 'persona', usuario_id: 'u-ayman' }, 3: { tipo: 'persona', usuario_id: 'u-ayman' }, 5: { tipo: 'persona', usuario_id: 'u-ayman' }, defecto: { tipo: 'claude' } },
    }],
    miembros: [
      { id: uid(), espacio_id: E, usuario_id: 'u-moha', email: 'moha@demo.test', nombre: 'Moha', rol: 'dueno', permisos: { ...PERMISOS_DEFECTO.dueno }, creado: ahora() },
      { id: uid(), espacio_id: E, usuario_id: 'u-ayman', email: 'ayman@demo.test', nombre: 'Ayman', rol: 'editor', permisos: { ...PERMISOS_DEFECTO.editor }, creado: ahora() },
      { id: uid(), espacio_id: E, usuario_id: 'u-sara', email: 'sara@demo.test', nombre: 'Sara', rol: 'colaborador', permisos: { ...PERMISOS_DEFECTO.colaborador }, creado: ahora() },
    ],
    piezas, versiones: [v0], correcciones: [],
    ...editorDemo(E, piezas),
    mensajes: [{ id: uid(), espacio_id: E, pieza_id: piezas[3].id, de_claude: false, a_claude: false, claude_estado: null, autor_id: 'u-moha', texto: 'Ayman, este es para el viernes. Si te falta algo del bruto, dímelo por aquí.', creado: ahora() }],
  };
}

// En el modo de prueba no hay Mac: Claude «contesta» solo para poder probar el chat (pendiente → pensando → respuesta).
// Si la pregunta lleva la palabra «falla», sale el error (para probar «Reintentar»); al reintentar, contesta.
// Métricas de prueba (fase 2d): inventadas con una semilla fija; la forma es la de Metricas.json y Estadisticas.json
function metricasDemo(esp, piezas, canales) {
  let s = 7; const az = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const hoy = hoyIso(), canal = pl => (canales.find(c => c.espacio_id === esp && c.plataforma === pl) || {}).id || null;
  const diaria = []; let subs = 150, seg = 1900;
  for (let i = 119; i >= 0; i--) {
    const f = sumarDias(hoy, -i), yt = i >= 3, ig = i >= 1;   // YouTube va unos días por detrás
    const g = Math.round(az() * 3), nIg = Math.round(az() * 5) - 1; subs += g; seg += nIg;
    const shorts = Math.round(900 + az() * 700 + (119 - i) * 4), largos = Math.round(8 + az() * 25);
    diaria.push({ fecha: f, yt: yt ? { largos, shorts, vistas: largos + shorts, horas: Math.round(10 * (2 + az() * 3)) / 10, subs: g, ganados: g, perdidos: 0, suscriptores: subs } : null,
      ig: ig ? { vistas: Math.round(2200 + az() * 2600), alcance: Math.round(900 + az() * 1200), netos: nIg, seguidores: seg } : { vistas: null } });
  }
  const filas = [], edad = f => Math.round((Date.parse(hoy + 'T12:00') - Date.parse(f + 'T12:00')) / 864e5);
  const ventanas = (f, base, ig) => { const v = {}; for (const n of [7, 28]) if (edad(f) >= n) v[n] = ig
      ? { vistas: Math.round(base * (n === 7 ? .8 : 1)), alcance: Math.round(base * .6), guardados: Math.round(base * (.002 + az() * .01)), compartidos: Math.round(base * az() * .006), pct_mas_3s: Math.round(40 + az() * 25), tiempo_medio_seg: Math.round(60 + az() * 80) / 10, dias_reales: n }
      : { vistas: Math.round(base * (n === 7 ? .85 : 1)), porcentaje_visto: Math.round(10 * (30 + az() * 25)) / 10, subs: Math.round(az() * 4), horas: Math.round(10 * base / 160) / 10, dias_reales: n };
    return v; };
  const TIT = ['Lo que como antes de entrenar', 'El error del corte de peso', 'Tres desayunos para competir', 'Hidratos el día del pesaje', 'Ni dieta ni barra libre',
    'Creatina en 30 segundos', 'Qué beber en un torneo', 'Cómo recuperar tras el pesaje', 'La merienda del luchador', 'Proteína: cuánta de verdad', 'Dormir mejor la semana del torneo', 'Cafeína antes de competir'];
  const pub = piezas.find(p => p.espacio_id === esp && p.fase === 'publicado');
  for (let i = 0; i < 24; i++) {
    const f = i === 0 && pub ? pub.fecha : sumarDias(hoy, -(2 + i * 2 + Math.round(az()))); const t = TIT[i % TIT.length] + (i >= TIT.length ? ' (2)' : '');
    const code = 'DEMO' + String(i).padStart(4, '0'), sid = 'demoShort' + String(i).padStart(2, '0');
    const bi = Math.round(400 + az() * 2400), by = Math.round(300 + az() * 1100);
    const pid = i === 0 && pub ? pub.id : null;
    filas.push({ espacio_id: esp, clave: 'ig:' + code, red: 'instagram', clase: i % 4 === 3 ? 'clip_ig' : 'reel', canal_id: canal('instagram'), pieza_id: pid, fecha: f, hora: '20:00', titulo: t,
      url: `https://www.instagram.com/reel/${code}/`, pareja: sid, seg: null, ahora: { vistas: bi, alcance: Math.round(bi * .6), guardados: Math.round(bi * .006), compartidos: Math.round(bi * .002) },
      ventanas: ventanas(f, bi, true), extra: {} });
    filas.push({ espacio_id: esp, clave: sid, red: 'youtube', clase: 'short', canal_id: canal('youtube'), pieza_id: pid, fecha: f, hora: '20:05', titulo: t,
      url: `https://www.youtube.com/shorts/${sid}`, pareja: 'ig:' + code, seg: 30 + Math.round(az() * 40), ahora: { vistas: by, likes: Math.round(by * .01) }, ventanas: ventanas(f, by, false), extra: {} });
    if (i % 3 === 1) { const lid = 'demoLargo' + String(i).padStart(2, '0'), bl = Math.round(40 + az() * 120);
      filas.push({ espacio_id: esp, clave: lid, red: 'youtube', clase: 'largo', canal_id: canal('youtube'), pieza_id: null, fecha: sumarDias(f, -1), hora: '20:00', titulo: 'Vídeo largo: ' + t.toLowerCase(),
        url: `https://youtu.be/${lid}`, pareja: null, seg: 600 + Math.round(az() * 600), ahora: { vistas: bl, comentarios: Math.round(az() * 4) }, ventanas: ventanas(sumarDias(f, -1), bl, false),
        extra: { alcance: { impresiones: bl * 14, ctr: Math.round(10 * (2 + az() * 4)) / 10 } } }); }
  }
  const sem = diaria.slice(-7), suma = (xs, r, k) => xs.reduce((a, x) => a + ((x[r] || {})[k] || 0), 0);
  const cuenta = { espacio_id: esp, generado: new Date(Date.parse(hoy + 'T09:16:00')).toISOString(), youtube_hasta: sumarDias(hoy, -3), actualizado: ahora(), cuenta_ig: {},
    estadisticas: { diaria, desde: { youtube: diaria[0].fecha, instagram: diaria[0].fecha }, youtube: { suscriptores: subs, semana: { vistas: suma(sem, 'yt', 'vistas') } },
      instagram: { semana: { vistas: suma(sem, 'ig', 'vistas'), seguidores: seg } } } };
  return { metricas_piezas: filas, metricas_cuenta: [cuenta] };
}

// Estilos de prueba (0.11.0): INVENTADOS (los de verdad son archivos de la bóveda y no van a este repositorio, que es público)
function estilosDemo(esp) {
  const FICHAS = { natural: { linea: 'A cámara, con una edición que casi no se nota.', rasgos: ['Plano fijo', 'Subtítulos limpios', 'Comenta + palabra'] },
    lista: { linea: 'La pantalla lleva la cuenta de la lista.', cuando: 'Rankings y comparaciones.', rasgos: ['Título fijo', 'Números', 'Imagen al nombrar'] },
    divulgativo: { linea: 'Enseñar con pruebas en pantalla.', rasgos: ['Cortinilla por bloque', 'Estudio en pantalla', 'Gráficos sencillos'] } };
  const e = (clave, formato, nombre, descripcion, cuando, montaje, reglas) => ({ id: 'est-' + clave, espacio_id: esp, clave, formato, nombre, descripcion, cuando, ficha: FICHAS[clave] || {},
    contenido_md: '', secciones: { montaje, reglas }, n_reglas: reglas.length, hash: clave, origen_ruta: '', estado: 'activo', origen: 'boveda', compartido: false, actualizado: new Date().toISOString() });
  const regla = (texto, fecha, origen, cita) => ({ texto, fecha, origen, cita });
  return [
    e('natural', 'vertical', 'Natural', 'Hablar a cámara con una edición que casi no se nota: subtítulos limpios, algún texto clave y la llamada a la acción.', '',
      '- **Subtítulos:** pequeños, blancos, con sombra suave y sin caja.\n- **Gancho:** una frase escrita solo si refuerza lo que se dice.\n- **Cortes:** se quitan los silencios largos, sin comerse palabras.\n\n### Cierre\nLa llamada a la acción, abajo y discreta.',
      [regla('Subtítulos un poco más grandes, sin tapar la cara.', '2026-12-18', 'Reel de prueba, 18-12-2026', 'se ven demasiado pequeños'), regla('La música por debajo de la voz.', '2026-12-20', 'Reel de prueba, 20-12-2026', null)]),
    e('lista', 'vertical', 'Lista', 'Una lista o una comparación en la que la pantalla lleva la cuenta: título fijo arriba y cada punto con su imagen.', '', '- Título fijo arriba.\n- Cada punto entra cuando se nombra.\n- Imagen grande del punto durante un segundo.', [regla('Los números siempre visibles.', '2026-12-10', 'Reel de prueba', null)]),
    e('clon', 'vertical', 'Clon', 'Dos tomas de la misma persona haciendo de dos personajes que conversan en un solo plano.', '', '1. Grabar las dos tomas con el móvil quieto.\n2. Unirlas con la línea de corte difuminada.', []),
    e('testimonio', 'vertical', 'Testimonio', 'Un caso contado de cerca, con lo que cuenta en pantalla.', '', '- Selfie cerca de la cámara.\n- Lo que se cuenta, en pantalla.', []),
    e('pizarra', 'vertical', 'Pizarra', 'Una clase corta delante de una pizarra: el dibujo hace de gráfico.', '', '- Planos fijos.\n- Zoom suave al señalar.', []),
    e('divulgativo', 'largo', 'Cuaderno de dietista', 'Enseñar algo con pruebas: estudios en pantalla, recursos que apoyan y cortinillas entre bloques.', 'Vídeos que explican, comparan o recomiendan con evidencia.',
      '### Ritmo\n- Cambio de plano cada pocos segundos.\n- Una cortinilla al empezar cada bloque.\n\n### Recursos\n- El estudio en pantalla cuando se cita.\n- Gráficos sencillos, uno cada minuto o minuto y medio.',
      [regla('La intro, con un solo texto.', null, 'V03', null), regla('Los recursos, en un lado y cortos.', '2026-11-12', 'V06, 12-11-2026', 'me quitaba el vídeo')]),
    e('documental', 'largo', 'Documental', 'Contar una historia con planos de recurso, música y voz en off.', 'Vlogs y historias.', '- Planos de recurso entre las frases.\n- Música que acompaña.', []),
  ];
}

// 0.12.0 · las mismas comprobaciones que `pedir_estilo` (parte 15)
// 0.19.0 · una diapositiva de carrusel dibujada (solo el modo de prueba: en la app de verdad son las imágenes del montaje)
const xmlEsc = t => String(t || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function lineasSvg(t, max) { const out = []; let l = ''; for (const w of String(t || '').replace(/\*/g, '').split(/\s+/)) { if ((l + ' ' + w).trim().length > max && l) { out.push(l); l = w; } else l = (l + ' ' + w).trim(); } if (l) out.push(l); return out.slice(0, 4); }
function svgDiapo(car, k) {
  const d = (car.diapos || [])[k] || {}, n = (car.diapos || []).length;
  let cuerpo;
  if (car.tipo === 'frase') {
    const mitad = (y, t, c) => `<rect y="${y}" width="1080" height="675" fill="${c}"/><g font-family="Arial" font-weight="900" font-size="58" fill="#fff" stroke="#000" stroke-width="10" paint-order="stroke" text-anchor="middle">${lineasSvg(t, 26).map((l, i, a) => `<text x="540" y="${y + 640 - (a.length - 1 - i) * 66}">${xmlEsc(l)}</text>`).join('')}</g>`;
    cuerpo = mitad(0, d.arriba, '#3a4a5c') + mitad(675, d.abajo, '#2d3a48');
  } else {
    const tl = lineasSvg(d.titulo, 16), xl = lineasSvg(d.texto, 30), alto = tl.length * 118 + (xl.length ? 40 + xl.length * 66 : 0), y0 = Math.max(200, (1350 - alto) / 2);   // texto en negro
    cuerpo = `<rect width="1080" height="1350" fill="#000"/>`
      + tl.map((l, i) => `<text x="96" y="${y0 + 100 + i * 118}" font-family="Arial" font-weight="900" font-size="104" fill="#fff">${xmlEsc(l)}</text>`).join('')
      + xl.map((l, i) => `<text x="96" y="${y0 + tl.length * 118 + 80 + i * 66}" font-family="Arial" font-weight="700" font-size="52" fill="#fff">${xmlEsc(l)}</text>`).join('')
      + `<text x="96" y="1250" font-family="Arial" font-weight="700" font-size="30" fill="#fff" opacity=".6">@mohadietista</text>`;
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350">${cuerpo}</svg>`);
}
const URL_REF = /^https:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|drive\.google\.com)\/\S*$/;   // 0.16.0: también Drive compartido
const ACCIONES_ESTILO = ['crear', 'mejorar', 'renombrar', 'editar', 'archivar', 'recuperar', 'duplicar', 'aprobar', 'aceptar', 'descartar'];
function videosOk(d) {
  const v = d.videos || [];
  return Array.isArray(v) && v.length <= 5 && v.every(x => typeof x === 'string' && x.length <= 500 && URL_REF.test(x))
    && (!d.carpeta || /^[^/\\.][^/\\]{0,79}$/.test(d.carpeta)) && (v.length > 0 || !!d.carpeta) && String(d.nota || '').length <= 2000;
}
const ESPERA_CLAUDE = { pensar: 500, contestar: 1200 };
export const esperaClaudeDemo = ESPERA_CLAUDE;

function motorDemo() {
  const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { return null; } };
  let db = leer() || semillaDemo();
  if (!db.canales) db.canales = []; // datos de una versión anterior
  db.mensajes.forEach(m => { if (!m.espacio_id) m.espacio_id = (db.piezas.find(p => p.id === m.pieza_id) || {}).espacio_id; }); // 0.5.0: chat general
  if (!db.editor_estado) { const e = editorDemo((db.espacios[0] || {}).id, db.piezas.filter(p => p.espacio_id === (db.espacios[0] || {}).id)); if (db.piezas.length >= 6) Object.assign(db, e); else Object.assign(db, { editor_estado: [], ediciones: [] }); }
  if (!db.metricas_piezas) Object.assign(db, metricasDemo((db.espacios[0] || {}).id, db.piezas, db.canales));   // 0.7.0
  const oyentes = new Set();
  // 0.10.0: quién tiene editor automático (uno por persona) y de quién es el que edita cada pieza (como la parte 13)
  const completarEstilos = () => {   // 0.11.0
    if (!db.estilos) db.estilos = estilosDemo((db.espacios[0] || {}).id);
    if (!db.estilos_peticiones) db.estilos_peticiones = [];   // 0.12.0
    if (!db.editor_tokens) db.editor_tokens = [{ id: uid(), usuario_id: 'u-ayman', nombre: 'Portátil de Ayman', sistema: 'windows', creado: new Date(Date.now() - 3 * 864e5).toISOString(), ultimo_uso: new Date(Date.now() - 4 * 60e3).toISOString(), revocado: null }];   // 0.14.0
    if (!db._estiloPublicada) { const pub = (db.piezas || []).find(p => p.fase === 'publicado' && ['reel', 'clip'].includes(p.formato)); if (pub && !pub.estilo) pub.estilo = 'lista'; db._estiloPublicada = true; }   // para ver el estilo de una publicada, de solo lectura
    (db.canales || []).forEach(c => { if (c.plataforma === 'instagram' && c.estilo_vertical === undefined) c.estilo_vertical = 'natural'; if (c.plataforma === 'youtube' && c.nombre === '@mohadietista' && c.estilo_largo === undefined) c.estilo_largo = 'divulgativo'; });
  };
  completarEstilos();
  if (!db.editores_auto) db.editores_auto = [{ usuario_id: 'u-moha', nombre: 'Editor automático', activo: true, de_siempre: true }];
  db.editores_auto.forEach(e => { if (e.usuario_id === 'u-moha' && e.de_siempre === undefined) e.de_siempre = true; });   // 0.14.0
  if ((db.editor_tokens || []).some(t => t.usuario_id === 'u-ayman' && !t.revocado) && !db.editores_auto.some(e => e.usuario_id === 'u-ayman'))
    db.editores_auto.push({ usuario_id: 'u-ayman', nombre: 'Editor automático', activo: true, de_siempre: false });
  const puedeTenerEditor = u => db.miembros.some(m => m.usuario_id === u && ['dueno', 'editor'].includes(m.rol));
  const editorPorDefecto = esp => (db.miembros.filter(m => m.espacio_id === esp && m.rol === 'dueno' && db.editores_auto.some(e => e.usuario_id === m.usuario_id && e.activo))[0] || {}).usuario_id || null;
  const normalizarEditores = () => db.piezas.forEach(p => { if (!p.asignado_claude) p.editor_auto_de = null; else if (!p.editor_auto_de) p.editor_auto_de = editorPorDefecto(p.espacio_id); });
  const guardar = () => { normalizarEditores(); try { localStorage.setItem(CLAVE, JSON.stringify(db)); } catch (e) {} oyentes.forEach(f => f()); };
  function validarPeticionEstilo(esp, accion, clave, d) {
    const n = String(d.nombre || '').trim();
    if (!ACCIONES_ESTILO.includes(accion)) throw new Error('No conozco esa acción.');
    if (accion === 'crear') {
      if (!['vertical', 'largo'].includes(d.formato)) throw new Error('Elige el tipo: vertical o largo.');
      if (n.length < 2 || n.length > 60) throw new Error('Ponle un nombre (de 2 a 60 letras).');
      if (!videosOk(d)) throw new Error('Pon de 1 a 5 enlaces de YouTube, Instagram, TikTok o Google Drive (compartido), o la carpeta de Drive.');
      if (db.estilos_peticiones.filter(x => x.espacio_id === esp && x.accion === 'crear' && ['pendiente', 'en_marcha'].includes(x.estado)).length >= 3) throw new Error('Ya hay 3 estilos creándose: espera a que acabe alguno.');
      return { formato: d.formato, nombre: n, videos: d.videos || [], ...(d.carpeta ? { carpeta: d.carpeta } : {}), ...(d.nota ? { nota: d.nota } : {}) };
    }
    const e = db.estilos.find(x => x.espacio_id === esp && x.clave === clave);
    if (!e) throw new Error('Ese estilo no existe.');
    if (['mejorar', 'renombrar', 'editar', 'archivar', 'duplicar'].includes(accion) && e.estado === 'archivado') throw new Error('Ese estilo está archivado: recupéralo antes.');
    if (accion === 'recuperar' && e.estado !== 'archivado') throw new Error('Ese estilo no está archivado.');
    if (accion === 'aprobar' && e.estado !== 'borrador') throw new Error('Ese estilo no es un borrador.');
    if (accion === 'mejorar' && !videosOk(d)) throw new Error('Pon de 1 a 5 enlaces de YouTube, Instagram, TikTok o Google Drive (compartido), o la carpeta de Drive.');
    if (accion === 'mejorar' && db.estilos_peticiones.some(x => x.espacio_id === esp && x.clave === clave && x.accion === 'mejorar' && x.estado === 'hecha' && (x.resultado || {}).propuesta && !x.resultado.decision))
      throw new Error('Hay una propuesta por decidir en este estilo: el dueño la acepta o la descarta antes de pedir otra.');
    if (['renombrar', 'duplicar'].includes(accion) && (n.length < 2 || n.length > 60)) throw new Error('Ponle un nombre (de 2 a 60 letras).');
    if (accion === 'editar' && (!String(d.descripcion || '').trim() || !String(d.montaje || '').trim() || d.descripcion.length > 2000 || d.montaje.length > 30000)) throw new Error('La descripción y «Cómo se edita» no pueden quedar vacíos.');
    if (['aceptar', 'descartar'].includes(accion)) {
      const o = db.estilos_peticiones.find(x => x.id === d.peticion && x.espacio_id === esp);
      if (!o || o.accion !== 'mejorar' || o.clave !== clave || o.estado !== 'hecha' || !(o.resultado || {}).propuesta) throw new Error('No hay propuesta que aceptar o descartar.');
      if (o.resultado.decision) throw new Error('Esa propuesta ya está decidida.');
    }
    if (db.estilos_peticiones.some(x => x.espacio_id === esp && x.clave === clave && ['pendiente', 'en_marcha'].includes(x.estado))) throw new Error('Ya hay un cambio en marcha en este estilo: espera a que acabe.');
    return { mejorar: { videos: d.videos || [], ...(d.carpeta ? { carpeta: d.carpeta } : {}), ...(d.nota ? { nota: d.nota } : {}) }, renombrar: { nombre: n }, duplicar: { nombre: n },
      editar: { descripcion: d.descripcion, montaje: d.montaje }, aceptar: { peticion: d.peticion }, descartar: { peticion: d.peticion } }[accion] || {};
  }
  // Lo que haría el ordenador, inventado: las rápidas en 1,5 s y las de vídeos en 5 s (con sus pasos)
  function avanzarPeticionesDemo(forzar) {
    if (!db || !db.estilos_peticiones) return;
    const ahora = Date.now(); let cambio = false;
    const paso = (x, t) => { x.pasos.push({ t: new Date().toISOString(), texto: t }); };
    const claveDe = nombre => { let b = nombre.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34) || 'estilo', c = b, i = 2;
      while (db.estilos.some(e => e.clave === c)) c = `${b}-${i++}`; return c; };
    for (const x of db.estilos_peticiones.filter(x => ['pendiente', 'en_marcha'].includes(x.estado))) {
      const lento = ['crear', 'mejorar'].includes(x.accion), edad = ahora - (x._t || 0);
      if (!forzar && edad < (lento ? 5000 : 1500)) { if (lento && x.estado === 'pendiente' && edad > 800) { x.estado = 'en_marcha'; paso(x, 'Bajando los vídeos de referencia'); paso(x, 'Fotogramas y hojas de contacto'); cambio = true; } continue; }
      const e = db.estilos.find(y => y.espacio_id === x.espacio_id && y.clave === x.clave), d = x.datos || {};
      if (x.accion === 'crear') {
        const clave = claveDe(d.nombre);
        db.estilos.push({ id: uid(), espacio_id: x.espacio_id, clave, formato: d.formato, nombre: d.nombre, descripcion: 'Estilo de prueba sacado de los vídeos de referencia (inventado en el modo de prueba).', cuando: '',
          contenido_md: '', secciones: { montaje: '### Ritmo\n- Un corte cada segundo y medio.\n\n### Subtítulos\n- Palabra a palabra, centrados.', reglas: [] }, n_reglas: 0, hash: clave, origen_ruta: '', estado: 'borrador', actualizado: new Date().toISOString() });
        paso(x, 'Claude está analizando los vídeos (unos minutos)'); paso(x, `Borrador creado: ${d.nombre}`); x.resultado = { clave };
      } else if (x.accion === 'mejorar') {
        const antes = (e.secciones || {}).montaje || '';
        paso(x, 'Claude está analizando los vídeos (unos minutos)'); paso(x, 'Propuesta lista: acéptala o descártala');
        x.resultado = { antes: `## Montaje\n${antes}`, propuesta: `## Montaje\n${antes}\n- Zoom suave en cada idea clave (de los vídeos nuevos).`, resumen: '- Añade un zoom suave en cada idea clave.' };
      } else if (x.accion === 'aceptar' || x.accion === 'descartar') {
        const o = db.estilos_peticiones.find(y => y.id === d.peticion);
        o.resultado.decision = x.accion === 'aceptar' ? 'aceptada' : 'descartada';
        if (x.accion === 'aceptar') e.secciones = { ...e.secciones, montaje: o.resultado.propuesta.replace(/^## Montaje\n/, '') };
        paso(x, x.accion === 'aceptar' ? 'Propuesta aceptada (copia de antes guardada)' : 'Propuesta descartada');
      } else if (x.accion === 'renombrar') { e.nombre = d.nombre; paso(x, 'Hecho (copia de antes guardada)'); }
      else if (x.accion === 'editar') { e.descripcion = d.descripcion; e.secciones = { ...e.secciones, montaje: d.montaje }; paso(x, 'Hecho (copia de antes guardada)'); }
      else if (x.accion === 'archivar') { const q = []; e.estado = 'archivado';
        db.canales.forEach(c => { if (c.espacio_id !== x.espacio_id) return; for (const campo of ['estilo_vertical', 'estilo_largo']) if (c[campo] === e.clave) { q.push({ id: c.id, campo }); c[campo] = null; } });
        x.resultado = { canales: q }; paso(x, 'Archivado: se puede recuperar'); }
      else if (x.accion === 'recuperar' || x.accion === 'aprobar') { e.estado = 'activo';
        if (x.accion === 'recuperar') { const ult = db.estilos_peticiones.filter(y => y.espacio_id === x.espacio_id && y.clave === e.clave && y.accion === 'archivar' && y.estado === 'hecha').pop();
          for (const k of ((ult || {}).resultado || {}).canales || []) { const c = db.canales.find(y => y.id === k.id); if (c && !c[k.campo]) c[k.campo] = e.clave; } }
        paso(x, x.accion === 'aprobar' ? 'Aprobado: ya se puede elegir' : 'Recuperado'); }
      else if (x.accion === 'duplicar') { const clave = claveDe(d.nombre); db.estilos.push({ ...JSON.parse(JSON.stringify(e)), id: uid(), clave, nombre: d.nombre, estado: 'activo' }); paso(x, `Copia creada: ${d.nombre}`); x.resultado = { clave }; }
      x.estado = 'hecha'; cambio = true;
    }
    if (cambio) guardar();
  }
  normalizarEditores();
  if (!leer()) guardar();
  // Otra pestaña (por ejemplo, Ayman en una y Moha en otra) cambia los datos: se recargan y se avisa a la vista
  window.addEventListener('storage', e => { if (e.key === CLAVE) { db = leer() || db; oyentes.forEach(f => f()); } });

  const yo = () => localStorage.getItem(CLAVE_SESION);
  const simularClaude = id => {
    setTimeout(() => { const m = db.mensajes.find(x => x.id === id); if (!m || m.claude_estado !== 'pendiente') return; m.claude_estado = 'pensando'; guardar(); }, ESPERA_CLAUDE.pensar);
    setTimeout(() => {
      const m = db.mensajes.find(x => x.id === id); if (!m || m.claude_estado !== 'pensando') return;
      if (/falla/i.test(m.texto) && !m.reintento) { m.claude_estado = 'error'; guardar(); return; }
      const p = m.pieza_id && db.piezas.find(x => x.id === m.pieza_id);
      db.mensajes.push({ id: uid(), espacio_id: m.espacio_id, pieza_id: m.pieza_id, autor_id: null, de_claude: true, a_claude: false, claude_estado: null, creado: ahora(),
        texto: `Modo de prueba: aquí te contestaría Claude desde tu ordenador${p ? `, con la ficha de «${p.titulo}»` : ''}, la cola y el calendario delante. `
          + `Puede actuar: correcciones con minuto, indicaciones, mandar a editar, mover fechas, ordenar la cola o crear piezas.\n\nMe has escrito: «${m.texto.slice(0, 200)}»` });
      m.claude_estado = 'hecho'; guardar();
    }, ESPERA_CLAUDE.pensar + ESPERA_CLAUDE.contestar);
  };
  const yoEn = esp => db.miembros.find(m => m.espacio_id === esp && m.usuario_id === yo());
  const rolEn = esp => { const m = yoEn(esp); return m ? m.rol : null; };
  // Igual que tiene_permiso() en el SQL: el dueño todo; los demás, su interruptor
  const permiso = (esp, k) => { const m = yoEn(esp); return !!m && (m.rol === 'dueno' || !!(m.permisos || {})[k]); };
  const pieza = id => { const p = db.piezas.find(p => p.id === id); if (!p) throw new Error('Esa pieza ya no existe.'); return p; };
  const puedeVer = p => !p.borrado && !!rolEn(p.espacio_id) && (p.asignado_a === yo() || p.creado_por === yo() || permiso(p.espacio_id, 'ver_todas_las_piezas'));
  const funciona = esp => ({ editor: !!editorPorDefecto(esp) || db.miembros.some(m => m.espacio_id === esp && m.rol === 'editor' && db.editores_auto.some(e => e.usuario_id === m.usuario_id && e.activo)),
    claude: db.editor_estado.some(x => x.espacio_id === esp), metricas: db.metricas_cuenta.some(x => x.espacio_id === esp) || db.metricas_piezas.some(x => x.espacio_id === esp) });
  const NO_ATENDIDO = 'Eso lo hace el ordenador principal, y este espacio no tiene uno conectado.', SIN_EDITOR = 'En este espacio no hay editor automático: instálalo en Ajustes → «Mi editor automático», o elige a una persona.';
  const exigir = (cond, msg) => { if (!cond) throw new SinPermiso(msg); };
  const conResumen = p => ({ ...p, correcciones_abiertas: db.correcciones.filter(c => c.pieza_id === p.id && !c.hecha).length });
  const tocar = p => { p.actualizado = ahora(); };
  const esAsignado = p => p.asignado_a === yo();
  const canalesActivos = esp => db.canales.filter(c => c.espacio_id === esp && c.activo);
  // Igual que _reparto_limpio() en el SQL: días 1-7 y «defecto»; personas, solo editores o dueños del espacio
  const repartoLimpio = (esp, rep) => {
    const out = {}; if (!rep || typeof rep !== 'object') return out;
    for (const [k, v] of Object.entries(rep)) {
      if (!/^([1-7]|defecto)$/.test(k) || !v || typeof v !== 'object') continue;
      if (v.tipo === 'claude' || v.tipo === 'nadie') out[k] = { tipo: v.tipo };
      else if (v.tipo === 'persona') {
        if (!db.miembros.some(m => m.espacio_id === esp && m.usuario_id === v.usuario_id && m.rol !== 'colaborador')) throw new Error('El reparto solo puede asignar a un editor o al dueño del espacio.');
        out[k] = { tipo: 'persona', usuario_id: v.usuario_id };
      }
    }
    return out;
  };
  const datosCanal = (d, c) => {
    if ('nombre' in d) { const n = String(d.nombre || '').trim(); if (!n) throw new Error('Ponle nombre al canal.'); if (n.length > 60) throw new Error('Nombre demasiado largo.'); c.nombre = n; }
    if ('plataforma' in d) { if (!PLATAFORMAS.some(x => x.id === d.plataforma)) throw new Error('Plataforma desconocida.'); c.plataforma = d.plataforma; }
    if ('cuenta' in d) c.cuenta = String(d.cuenta || '').trim().slice(0, 80);
    if ('color' in d) { if (!/^#[0-9a-f]{6}$/i.test(d.color || '')) throw new Error('Color no válido.'); c.color = d.color; }
    if ('estilo' in d) c.estilo = String(d.estilo || '').slice(0, 4000);
    if ('reparto' in d) c.reparto = repartoLimpio(c.espacio_id, d.reparto);
    if ('orden' in d) c.orden = Number(d.orden) || 0;
  };
  const comprobarCanal = (esp, canalId, nuevo) => {
    if (!canalId) { if (nuevo && canalesActivos(esp).length) throw new Error('Elige el canal de la pieza.'); return null; }
    const c = db.canales.find(c => c.id === canalId && c.espacio_id === esp);
    if (!c || (nuevo && !c.activo)) throw new Error('Ese canal no es de este espacio o está archivado.');
    return canalId;
  };

  return {
    modo: 'demo',
    async sesion() { const id = yo(); const u = db.usuarios.find(u => u.id === id); return u ? { ...u } : null; },
    usuariosDemo: () => USUARIOS_DEMO,
    async entrarComo(id) { if (!db.usuarios.some(u => u.id === id)) throw new Error('Usuario de prueba desconocido'); localStorage.setItem(CLAVE_SESION, id); },
    async entrar() { throw new Error('En el modo de prueba se entra eligiendo un usuario.'); },
    async verificarCodigo() { throw new Error('En el modo de prueba se entra eligiendo un usuario.'); },
    async salir() { localStorage.removeItem(CLAVE_SESION); borrarLocal(['estudio-demo-']); },   // los datos de prueba se quedan
    async invitacionesPendientes() { return []; },   // en el modo de prueba no hay invitaciones de verdad
    async aceptarInvitacion() { throw new Error('En el modo de prueba no hay invitaciones.'); },
    async rechazarInvitacion() { throw new Error('En el modo de prueba no hay invitaciones.'); },
    reiniciarDemo() { db = semillaDemo(); Object.assign(db, metricasDemo((db.espacios[0] || {}).id, db.piezas, db.canales)); completarEstilos(); guardar(); },
    escuchar(_esp, f) { oyentes.add(f); return () => oyentes.delete(f); },

    async espacios() {
      return db.miembros.filter(m => m.usuario_id === yo()).map(m => ({ ...db.espacios.find(e => e.id === m.espacio_id), rol: m.rol }));
    },
    // 0.12.2 · instrucciones para la IA (parte 16): las del espacio (escribe el dueño) y las de cada persona (solo ella)
    async guardarInstruccionesIA(esp, texto) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño escribe las instrucciones del espacio.');
      if (String(texto || '').length > 8000) throw new Error('Como mucho, 8.000 caracteres.');
      db.espacios.find(e => e.id === esp).instrucciones_ia = String(texto || '').trim(); guardar();
    },
    async sobreMi() { return ((db.instrucciones_persona || {})[yo()] || ''); },
    // 0.14.0 · «Mi editor automático» (parte 17): el código de alta, mis ordenadores y quitarlos. En la prueba, inventados.
    async editorCodigo(anular = false) {   // anular: «Pedir otro» (los que no ha usado dejan de valer)
      exigir(puedeTenerEditor(yo()), 'el editor automático es del dueño o de un editor del espacio.');
      const vivos = anular ? [] : (db.editor_codigos || []).filter(c => c.usuario_id === yo() && Date.parse(c.caduca) > Date.now());
      if (vivos.length >= 3) throw new Error('Ya tienes 3 códigos sin usar: espera unos minutos o usa uno de ellos.');
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 10; i++) c += abc[Math.floor(Math.random() * 32)];
      const r = { codigo: c.slice(0, 5) + '-' + c.slice(5), caduca: new Date(Date.now() + 10 * 60e3).toISOString() };
      db.editor_codigos = [...vivos, { usuario_id: yo(), caduca: r.caduca }]; guardar(); return r;
    },
    async misOrdenadores() { return JSON.parse(JSON.stringify((db.editor_tokens || []).filter(t => t.usuario_id === yo()).sort((a, b) => b.creado.localeCompare(a.creado)))).map(({ usuario_id, ...t }) => t); },
    async quitarOrdenador(id) {
      const t = (db.editor_tokens || []).find(x => x.id === id && x.usuario_id === yo()); exigir(t, 'Ese ordenador no es tuyo.');
      t.revocado = t.revocado || new Date().toISOString();
      const e = db.editores_auto.find(x => x.usuario_id === yo());   // sin ningún ordenador, «sin ordenador» (salvo el de siempre)
      if (e && !e.de_siempre && !db.editor_tokens.some(x => x.usuario_id === yo() && !x.revocado)) e.activo = false;
      guardar();
    },
    async miEditorDeSiempre() {
      const e = db.editores_auto.find(x => x.usuario_id === yo() && x.de_siempre); if (!e) return null;
      const esp = db.miembros.filter(m => m.usuario_id === yo() && m.rol === 'dueno').map(m => m.espacio_id);
      return { nombre: e.nombre, latido: db.editor_estado.some(x => esp.includes(x.espacio_id)) ? ahora() : null };
    },
    async guardarSobreMi(texto) {
      if (String(texto || '').length > 4000) throw new Error('Como mucho, 4.000 caracteres.');
      db.instrucciones_persona = { ...(db.instrucciones_persona || {}), [yo()]: String(texto || '').trim() }; guardar();
    },
    async crearEspacio(nombre) {
      const e = { id: uid(), nombre: String(nombre || '').trim() || 'Mi espacio', drive_brutos: null, drive_editados: null, reparto: { defecto: { tipo: 'nadie' } } };
      const u = db.usuarios.find(u => u.id === yo());
      db.espacios.push(e); db.miembros.push({ id: uid(), espacio_id: e.id, usuario_id: yo(), email: u.email, nombre: u.nombre, rol: 'dueno', permisos: { ...PERMISOS_DEFECTO.dueno }, creado: ahora() }); guardar(); return e;
    },
    // 0.20.0 (parte 25) · qué puede funcionar en un espacio: el editor automático, lo del ordenador principal (Claude, clips, estilos) y las métricas
    async queFunciona(esp) { exigir(rolEn(esp), 'No eres de este espacio.'); return funciona(esp); },
    async puedoCrearEspacio() { return db.miembros.some(m => m.usuario_id === yo() && m.rol === 'dueno'); },
    async cambiarNombre(nombre) {
      const n = String(nombre || '').trim().slice(0, 80); if (!n) throw new Error('Escribe tu nombre.');
      const u = db.usuarios.find(x => x.id === yo()); if (u) u.nombre = n; db.miembros.forEach(m => { if (m.usuario_id === yo()) m.nombre = n; }); guardar(); return n;
    },
    async guardarEspacio(esp, cambios) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño cambia el espacio.');
      const e = db.espacios.find(e => e.id === esp);
      for (const k of ['nombre', 'drive_brutos', 'drive_editados', 'reparto']) if (k in cambios) e[k] = k.startsWith('drive') ? limpiarUrl(cambios[k]) : cambios[k];
      guardar(); return { ...e };
    },
    async miembros(esp) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      return db.miembros.filter(m => m.espacio_id === esp).map(m => ({ ...m, pendiente: !m.usuario_id }));
    },
    async invitar(esp, email, rol, nombre) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño invita.');
      email = String(email || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Ese correo no parece válido.');
      if (!ROLES[rol]) throw new Error('Rol desconocido.');
      if (db.miembros.some(m => m.espacio_id === esp && m.email === email)) throw new Error('Esa persona ya está en el espacio.');
      const u = db.usuarios.find(u => u.email === email);
      db.miembros.push({ id: uid(), espacio_id: esp, usuario_id: u ? u.id : null, email, nombre: (nombre || '').trim() || (u ? u.nombre : email.split('@')[0]), rol, permisos: { ...PERMISOS_DEFECTO[rol] }, creado: ahora() }); guardar();
    },
    async cambiarRol(esp, miembroId, rol) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño cambia los roles.');
      const m = db.miembros.find(m => m.id === miembroId && m.espacio_id === esp); if (!m) throw new Error('No existe.');
      if (m.rol === 'dueno' && rol !== 'dueno' && db.miembros.filter(x => x.espacio_id === esp && x.rol === 'dueno').length < 2) throw new Error('El espacio tiene que tener al menos un dueño.');
      m.rol = rol; m.permisos = { ...PERMISOS_DEFECTO[rol] };   // al cambiar de rol vuelven sus permisos por defecto
      if (rol === 'colaborador' && m.usuario_id) db.piezas.filter(p => p.espacio_id === esp && p.editor_auto_de === m.usuario_id).forEach(p => {   // como la parte 17
        p.asignado_claude = false; p.editor_auto_de = null; if (p.editar !== 'hecho') p.editar = null; });
      guardar();
    },
    async cambiarPermisos(esp, miembroId, permisos) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño cambia los permisos.');
      const m = db.miembros.find(m => m.id === miembroId && m.espacio_id === esp); if (!m) throw new Error('No existe.');
      const ok = {}; for (const x of PERMISOS) ok[x.id] = x.id in permisos ? !!permisos[x.id] : !!(m.permisos || {})[x.id];
      m.permisos = ok; guardar();
    },
    async misPermisos(esp) { const m = yoEn(esp); if (!m) return {}; return m.rol === 'dueno' ? { ...PERMISOS_DEFECTO.dueno } : { ...PERMISOS_DEFECTO[m.rol], ...(m.permisos || {}) }; },
    // Editor del Mac (fase 2a): lo leen los miembros del espacio; lo escribe solo el trabajador del Mac (aquí, la semilla).
    // En el modo de prueba el Mac está siempre «encendido» (el latido es ahora).
    async estilos(esp) {
      const r = rolEn(esp); if (!r) return [];
      const loPedi = clave => { const c = db.estilos_peticiones.filter(x => x.espacio_id === esp && x.accion === 'crear' && x.estado === 'hecha' && (x.resultado || {}).clave === clave).pop(); return !!c && c.creado_por === yo(); };
      const veo = e => e.estado !== 'borrador' || r === 'dueno' || (r === 'editor' && permiso(esp, 'crear_estilos') && loPedi(e.clave));   // como la RLS de la parte 22
      return JSON.parse(JSON.stringify(db.estilos.filter(e => e.espacio_id === esp && veo(e))));
    },
    // 0.12.0 · gestionar estilos: cada acción es una petición; aquí (modo de prueba) se «hace» sola al rato, sin ordenador
    // 0.16.0 (parte 22): el editor con «crear_estilos» ve las suyas; el dueño, todas
    async referenciasEstilos(esp) {   // 0.23.0 · los enlaces y la nota de cada estilo: las ve quien ve las peticiones
      const r = rolEn(esp), suyas = r === 'editor' && permiso(esp, 'crear_estilos');
      if (r !== 'dueno' && !suyas) return [];
      return JSON.parse(JSON.stringify(db.estilos_peticiones.filter(x => x.espacio_id === esp && ['crear', 'mejorar'].includes(x.accion) && x.estado === 'hecha' && (r === 'dueno' || x.creado_por === yo()))
        .map(x => ({ id: x.id, accion: x.accion, clave: x.clave, datos: x.datos, creado: x.creado, creado_por: x.creado_por, resultado: { clave: (x.resultado || {}).clave } }))));
    },
    async peticionesEstilos(esp) {
      const r = rolEn(esp), suyas = r === 'editor' && permiso(esp, 'crear_estilos');
      if (r !== 'dueno' && !suyas) return [];
      avanzarPeticionesDemo(false);
      return JSON.parse(JSON.stringify(db.estilos_peticiones.filter(x => x.espacio_id === esp && (r === 'dueno' || x.creado_por === yo())).slice(-40).reverse()));
    },
    async pedirEstilo(esp, accion, clave, datos) {
      const r = rolEn(esp);
      exigir(r === 'dueno' || (r === 'editor' && permiso(esp, 'crear_estilos')), 'Solo el dueño, o un editor con el permiso «Crear y mejorar estilos», gestiona los estilos.');
      if (!funciona(esp).claude) throw new Error(NO_ATENDIDO);
      exigir(r === 'dueno' || ['crear', 'mejorar'].includes(accion), 'Un editor solo pide estilos nuevos o mejoras; lo demás lo hace el dueño.');
      if (r !== 'dueno' && datos && datos.carpeta) throw new Error('Pon enlaces de YouTube, Instagram, TikTok o de Google Drive compartidos (la carpeta de referencias es del dueño).');
      const d = validarPeticionEstilo(esp, accion, clave, datos || {});
      const pr = { id: uid(), espacio_id: esp, accion, clave: accion === 'crear' ? null : clave, datos: d, estado: 'pendiente', pasos: [], resultado: {}, error: '', creado: new Date().toISOString(), creado_por: yo(), _t: Date.now() };
      const est = db.estilos.find(x => x.espacio_id === esp && x.clave === clave);
      if (est && est.origen === 'estudio' && !['crear', 'mejorar'].includes(accion)) pr._t = -Infinity;   // del Estudio: al momento, sobre la fila (como pedir_estilo)
      db.estilos_peticiones.push(pr); if (pr._t < 0) avanzarPeticionesDemo(false); guardar(); return JSON.parse(JSON.stringify(pr));
    },
    hacerPeticionesDemo() { avanzarPeticionesDemo(true); },
    async ejemplosEstilos(esp) {   // 0.12.0: los de verdad son de Moha y no van al repositorio; aquí, dos clips inventados (un degradado) en tres estilos
      if (!rolEn(esp)) return {};
      const v = { url: 'demo/muestra-vertical.mp4', poster: 'demo/muestra-vertical.jpg' }, l = { url: 'demo/muestra-largo.mp4', poster: 'demo/muestra-largo.jpg' };
      return { natural: [{ ...v, titulo: 'Pieza de prueba', detalle: 'clip inventado' }, { ...v, titulo: '', detalle: 'otro clip' }],
        lista: [{ ...v, titulo: 'Lista de prueba', detalle: 'clip inventado' }], divulgativo: [{ ...l, titulo: 'Vídeo largo de prueba', detalle: 'clip inventado' }] };
    },
    async estiloPorDefecto(canalId, formato, clave) {
      const c = db.canales.find(x => x.id === canalId); exigir(c && rolEn(c.espacio_id) === 'dueno', 'Solo el dueño elige el estilo por defecto de un canal.');
      if (clave) exigir(db.estilos.some(e => e.espacio_id === c.espacio_id && e.clave === clave && e.formato === formato && e.estado === 'activo'), 'Ese estilo no existe en el espacio (o no es de ese formato).');
      c[formato === 'largo' ? 'estilo_largo' : 'estilo_vertical'] = clave || null; guardar();
    },
    async editoresAuto(esp) {   // los editores automáticos que se pueden elegir en un espacio
      if (!rolEn(esp)) return [];
      return db.editores_auto.filter(e => (e.activo || (db.editor_tokens || []).some(t => t.usuario_id === e.usuario_id)) && db.miembros.some(m => m.espacio_id === esp && m.usuario_id === e.usuario_id && m.rol !== 'colaborador'))
        .map(e => ({ usuario_id: e.usuario_id, nombre: e.nombre, activo: !!e.activo, persona: (db.miembros.find(m => m.espacio_id === esp && m.usuario_id === e.usuario_id) || {}).nombre,
          instalado: (db.editor_tokens || []).some(t => t.usuario_id === e.usuario_id && !t.revocado) }));
    },
    async editorEstado(esp) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      const e = db.editor_estado.find(x => x.espacio_id === esp);
      const limite = new Date(Date.now() - 7 * 864e5).toISOString();
      return { estado: e ? { ...e, latido: ahora() } : null, ediciones: db.ediciones.filter(x => x.espacio_id === esp && x.actualizado >= limite).sort((a, b) => b.actualizado.localeCompare(a.actualizado)).map(x => ({ ...x })) };
    },
    // Métricas (fase 2d): el dueño y el editor con «ver todas»; a los demás, nada (como la RLS de la parte 11)
    async metricas(esp) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      if (!(rolEn(esp) === 'dueno' || (rolEn(esp) === 'editor' && permiso(esp, 'ver_todas_las_piezas')))) return { cuenta: null, piezas: [], cuentas: [] };
      return { cuentas: JSON.parse(JSON.stringify((db.metricas_canal || []).filter(x => x.espacio_id === esp))), cuenta: JSON.parse(JSON.stringify(db.metricas_cuenta.find(x => x.espacio_id === esp) || null)), piezas: JSON.parse(JSON.stringify(db.metricas_piezas.filter(x => x.espacio_id === esp))) };
    },
    async edicion(piezaId) { const p = pieza(piezaId); exigir(rolEn(p.espacio_id), 'No eres de este espacio.'); const e = db.ediciones.find(x => x.pieza_id === piezaId); return e ? { ...e } : null; },
    async previaUrl(ruta) { return ruta && /^demo\//.test(ruta) ? ruta : null; },
    // 0.14.1 · miniaturas (parte 20): en el modo de prueba, la imagen solo vive en esta pestaña
    async subirMiniatura(piezaId, archivo) {
      const p = pieza(piezaId); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño sube miniaturas.');
      const { ligera } = await prepararMiniatura(archivo), ruta = `${p.espacio_id}/${p.id}/${uid()}.jpg`;
      MINI_DEMO[ruta] = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(ligera) : 'data:,';
      return { ruta };   // en la prueba no hay ordenador que la lleve a Drive
    },
    async peticiones(esp) {   // 0.21.0 · las de los vídeos que puede ver (como la RLS de las partes 21 y 24)
      exigir(rolEn(esp), 'No eres de este espacio.');
      const de = (tabla, tipo) => (db[tabla] || []).filter(x => { const p = db.piezas.find(q => q.id === x.pieza_id); return x.espacio_id === esp && p && !p.borrado && puedeVer(p); })
        .map(({ id, pieza_id, estado, error, creado, actualizado, propuestas }) => ({ id, tipo, pieza_id, estado, error: error || '', creado, actualizado, n: estado === 'lista' ? porElegir(propuestas) : 0 }));
      return ultimasPeticiones([...de('clips_peticiones', 'clip'), ...de('carruseles_peticiones', 'carrusel')]);
    },
    async peticionClips(piezaId) { return (db.clips_peticiones || []).filter(x => x.pieza_id === piezaId).sort((x, y) => y.creado.localeCompare(x.creado))[0] || null; },
    async pedirClips(piezaId) {
      const p = pieza(piezaId); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño saca clips');
      if (!funciona(p.espacio_id).claude) throw new Error(NO_ATENDIDO);
      if (p.formato !== 'largo') throw new Error('Los clips se sacan de un vídeo largo.');
      if (!(p.version_actual > 0) && !p.editado_url) throw new Error('Todavía no está editado: los clips se sacan del editado.');
      if (faseAntes(p.fase, 'listo')) throw new Error('Apruébalo antes: los clips se sacan del vídeo ya aprobado.');
      db.clips_peticiones = db.clips_peticiones || [];
      const viva = db.clips_peticiones.find(x => x.pieza_id === piezaId && ['pedida', 'trabajando', 'lista'].includes(x.estado)); if (viva) return viva;
      // 0.19.0: cada propuesta con su problema, su gancho, el texto en pantalla, la solución y de 1 a 4 tramos en el orden del montaje (inventadas)
      const mm = x => `${Math.floor(x / 60)}:${String(Math.round(x) % 60).padStart(2, '0')}`;
      const m = (titulo, problema, gancho, gancho_pantalla, solucion, tramos, extra) => { const ts = tramos.map(([d, h]) => ({ desde: d, hasta: h, desde_txt: mm(d), hasta_txt: mm(h) }));
        return { titulo, problema, gancho, gancho_pantalla, solucion, tramos: ts, duracion: ts.reduce((a, t) => a + t.hasta - t.desde, 0) + (extra && extra.graba ? 4 : 0),
          desde: ts[0].desde, hasta: ts[0].hasta, desde_txt: ts[0].desde_txt, hasta_txt: ts[0].hasta_txt, estilo: '', ...(extra || {}) }; };
      const r = { id: uid(), espacio_id: p.espacio_id, pieza_id: piezaId, estado: 'lista', error: '', creado: ahora(), actualizado: ahora(),   // en la prueba, al momento (inventadas)
        propuestas: [m('Cortar peso no es pasar hambre', 'Cree que para dar el peso tiene que pasar hambre', 'Mucha gente cree que cortar peso es pasar hambre.', '¿Pasas hambre para dar el peso?', 'Organizar el residuo y el agua con tiempo', [[12, 18], [40, 52], [60, 68]]),
          m('El error del último día', 'Lo deja todo para la última semana', 'El error más común es dejarlo todo para el final.', 'Siempre llegas justo al pesaje', 'Empezar con tiempo y bajar poco cada semana', [[80, 112]]),
          m('Tras el pesaje, bebe primero', 'No sabe qué comer después de pesarse', '', 'Te pesas y no sabes qué comer', 'Líquidos primero y carbohidratos que ya conoces', [[130, 158]], { graba: '¿Te pesas y no sabes qué comer después? Mira esto.' })] };
      db.clips_peticiones.push(r); guardar(); return r;
    },
    async elegirClips(peticionId, indices, titulos, canalId, ganchos) {
      const r = (db.clips_peticiones || []).find(x => x.id === peticionId); exigir(r, 'No existe esa petición de clips.');
      const p = pieza(r.pieza_id); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño elige los clips');
      if (r.estado !== 'lista') throw new Error('Esa petición no tiene propuestas por elegir.');
      if (!(indices || []).length) throw new Error('Marca al menos un clip.');
      if (indices.some(i => !Number.isInteger(i) || i < 0 || i >= r.propuestas.length)) throw new Error('Esa propuesta no existe.');
      if (new Set(indices).size !== indices.length) throw new Error('Has marcado una propuesta dos veces.');
      const c = canalId || (db.canales.find(x => x.espacio_id === p.espacio_id && x.plataforma === 'instagram' && x.activo !== false) || {}).id || p.canal_id;
      if (indices.some(i => r.propuestas[i] && r.propuestas[i].rechazada)) throw new Error('Esa propuesta la descartaste («No me convence»).');
      const nuevas = indices.map((i, k) => { const pr = r.propuestas[i]; if (!pr) throw new Error(`No hay la propuesta ${i + 1}.`);
        const tramos = (pr.tramos && pr.tramos.length ? pr.tramos : [{ desde: pr.desde, hasta: pr.hasta }]).map(t => ({ desde: t.desde, hasta: t.hasta }));
        const mm = x => `${Math.floor(x / 60)}:${String(Math.round(x) % 60).padStart(2, '0')}`, donde = tramos.map(t => `del ${mm(t.desde)} al ${mm(t.hasta)}`).join(', luego ');
        const gp = String(ganchos && ganchos[k] != null ? ganchos[k] : pr.gancho_pantalla || '').trim().slice(0, 90), graba = String(pr.graba || '').trim().slice(0, 200);
        const n = { id: uid(), espacio_id: p.espacio_id, canal_id: c, titulo: ((titulos || [])[k] || pr.titulo || 'Clip de ' + p.titulo).slice(0, 200), formato: 'clip', fase: graba ? 'por_grabar' : 'editando', redes: ['instagram', 'shorts'],
          idea: [pr.problema, pr.porque].filter(Boolean).join(' '), indicaciones: `Clip del vídeo largo «${p.titulo}»: ${donde}.${graba ? ` Antes, el gancho que tienes que grabar (3-5 s, a cámara): «${graba}».` : ''}${gp ? ` Texto en pantalla los 3 primeros segundos: «${gp}».` : ''} En vertical, con subtítulos grandes.`, estilo: pr.estilo || '', creado_por: yo(), pieza_madre: p.id,
          clip_de: { desde: tramos[0].desde, hasta: tramos[0].hasta, tramos, gancho: pr.gancho, ...(gp ? { gancho_pantalla: gp } : {}), ...(graba ? { graba } : {}) }, asignado_claude: true, asignado_a: null, editor_auto_de: editorPorDefecto(p.espacio_id), editar: 'pedido', editar_pedido: ahora(),
          fecha: null, hora: null, version_actual: 0, correcciones_abiertas: 0, creado: ahora(), actualizado: ahora(), titulos: [], miniaturas: [] };
        db.piezas.push(n); return n.id; });
      r.estado = 'hecha'; r.actualizado = ahora(); guardar(); return { clips: nuevas };
    },
    async rechazarPropuesta(tipo, peticionId, i, motivo, nota) {   // 0.19.0 · «No me convence»: se guarda y se tiene en cuenta la próxima vez
      const r = ((tipo === 'clip' ? db.clips_peticiones : db.carruseles_peticiones) || []).find(x => x.id === peticionId); exigir(r && rolEn(r.espacio_id) === 'dueno', 'solo el dueño descarta propuestas');
      if (r.estado !== 'lista') throw new Error('Esa petición no tiene propuestas por elegir.');
      if (!r.propuestas[i]) throw new Error('Esa propuesta no existe.');
      if (!['gancho', 'nada', 'contado', 'otro'].includes(motivo)) throw new Error('Elige un motivo.');
      db.propuestas_rechazos = db.propuestas_rechazos || [];
      db.propuestas_rechazos.push({ id: uid(), espacio_id: r.espacio_id, pieza_id: r.pieza_id, tipo, resumen: [r.propuestas[i].titulo, r.propuestas[i].gancho, r.propuestas[i].problema].filter(Boolean).join(' · ').slice(0, 600), motivo, nota: String(nota || '').slice(0, 500), creado: ahora() });
      r.propuestas[i] = { ...r.propuestas[i], rechazada: motivo }; r.actualizado = ahora(); guardar();
    },
    async descartarClips(peticionId) { const r = (db.clips_peticiones || []).find(x => x.id === peticionId); exigir(r && rolEn(r.espacio_id) === 'dueno', 'solo el dueño descarta los clips'); r.estado = 'hecha'; guardar(); },
    // 0.19.0 · «Sacar carruseles» (parte 24): en el modo de prueba, propuestas inventadas al momento y el «montaje» con
    // diapositivas dibujadas (SVG) a partir del texto, sin ordenador
    async peticionCarruseles(piezaId) { return (db.carruseles_peticiones || []).filter(x => x.pieza_id === piezaId).sort((x, y) => y.creado.localeCompare(x.creado))[0] || null; },
    async pedirCarruseles(piezaId) {
      const p = pieza(piezaId); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño saca carruseles');
      if (!funciona(p.espacio_id).claude) throw new Error(NO_ATENDIDO);
      if (p.formato !== 'largo') throw new Error('Los carruseles se sacan de un vídeo largo.');
      if (!(p.version_actual > 0) && !p.editado_url) throw new Error('Todavía no está editado: los carruseles se sacan del editado.');
      if (faseAntes(p.fase, 'listo')) throw new Error('Apruébalo antes: los carruseles se sacan del vídeo ya aprobado.');
      db.carruseles_peticiones = db.carruseles_peticiones || [];
      const viva = db.carruseles_peticiones.find(x => x.pieza_id === piezaId && ['pedida', 'trabajando', 'lista'].includes(x.estado)); if (viva) return viva;
      const r = { id: uid(), espacio_id: p.espacio_id, pieza_id: piezaId, estado: 'lista', error: '', creado: ahora(), actualizado: ahora(), propuestas: [   // inventadas (modo de prueba)
        { tipo: 'frase', titulo: 'Bajar peso no es pasar hambre', problema: 'Cree que cortar peso es pasar hambre', solucion: 'Organizarse con tiempo: residuo y agua', porque: 'Un fragmento que se entiende solo: gancho, giro y cierre.', pie: 'Lo que nadie te cuenta del corte de peso. Guárdalo para tu próxima competición.', diapos: [
          { arriba: 'Mucha gente cree', abajo: 'que cortar peso es pasar hambre', t_arriba: 12, t_abajo: 14 }, { arriba: 'Y no es así:', abajo: 'es organizarse bien', t_arriba: 16, t_abajo: 18 },
          { arriba: 'Primero el residuo', abajo: 'y después el agua', t_arriba: 40, t_abajo: 43 }, { arriba: 'con tiempo', abajo: 'y sin sustos', t_arriba: 45, t_abajo: 47 },
          { arriba: 'Si lo haces así', abajo: 'llegas fuerte al pesaje', t_arriba: 60, t_abajo: 62 }] },
        { tipo: 'guardar', avisos: [{ diapo: 3, aviso: 'Falta decir cuántos días antes: «los últimos días» no dice cuántos.' }], titulo: 'Corte de peso en 4 pasos', problema: 'No sabe por dónde empezar el corte', solucion: 'Cuatro pasos en orden, con tiempo', porque: 'La lista del vídeo, para guardarla.', pie: 'Los pasos del corte, en un sitio. Guárdalo y compártelo con tu compañero de equipo.', diapos: [
          { titulo: 'Corte de peso sin sustos', texto: 'Los pasos que sigo con mis atletas' }, { titulo: 'Empieza con tiempo', texto: 'Nada de dejarlo para la última semana.' },
          { titulo: 'Primero, el residuo', texto: 'Menos fibra los últimos días.' }, { titulo: 'Después, el agua', texto: 'Con un plan, nunca a ojo.' },
          { titulo: 'Recupera tras el pesaje', texto: 'Líquidos y carbohidratos, poco a poco.' }, { titulo: 'Guárdalo para tu próximo corte', texto: 'Y compártelo con quien compite contigo.' }] },
        { tipo: 'frase', titulo: 'El error del último día', problema: 'Lo deja todo para la última semana', solucion: 'Organizarse antes para competir mejor', porque: 'Choca y se entiende solo.', pie: '¿Te ha pasado? Cuéntamelo.', diapos: [
          { arriba: 'El error más común', abajo: 'es dejarlo todo para el final', t_arriba: 80, t_abajo: 82 }, { arriba: 'Y el último día', abajo: 'quieres bajar tres kilos', t_arriba: 84, t_abajo: 86 },
          { arriba: 'Así no', abajo: 'llegas sin fuerza', t_arriba: 88, t_abajo: 90 }, { arriba: 'Organízate antes', abajo: 'y compites mejor', t_arriba: 92, t_abajo: 94 }] },
        { tipo: 'guardar', titulo: 'Qué comer tras el pesaje', problema: 'No sabe qué comer después de pesarse', solucion: 'Beber primero y carbohidratos que ya conoce', porque: 'La regla del vídeo, para guardar.', pie: 'Guárdalo para el día de la competición.', diapos: [
          { titulo: 'Qué comer tras el pesaje', texto: 'Para llegar fuerte al combate' }, { titulo: 'Bebe primero', texto: 'Poco a poco, no todo de golpe.' },
          { titulo: 'Carbohidratos fáciles', texto: 'Lo que te siente bien de siempre.' }, { titulo: 'Nada nuevo ese día', texto: 'Lo probado en los entrenos.' },
          { titulo: 'Guárdalo', texto: 'Para tu próxima competición.' }] }] };
      db.carruseles_peticiones.push(r); guardar(); return r;
    },
    async elegirCarruseles(peticionId, elegidas, canalId) {
      const r = (db.carruseles_peticiones || []).find(x => x.id === peticionId); exigir(r, 'No existe esa petición de carruseles.');
      const p = pieza(r.pieza_id); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño elige los carruseles');
      if (r.estado !== 'lista') throw new Error('Esa petición no tiene propuestas por elegir.');
      if (!(elegidas || []).length) throw new Error('Marca al menos un carrusel.');
      const is = elegidas.map(e => e.i);
      if (is.some(i => !Number.isInteger(i) || i < 0 || i >= r.propuestas.length)) throw new Error('Esa propuesta no existe.');
      if (new Set(is).size !== is.length) throw new Error('Has marcado una propuesta dos veces.');
      const huecos = elegidas.map(e => e.hueco).filter(Boolean); if (new Set(huecos).size !== huecos.length) throw new Error('Has elegido el mismo hueco para dos carruseles.');
      if (is.some(i => r.propuestas[i].rechazada)) throw new Error('Esa propuesta la descartaste («No me convence»).');
      const c = canalId || (db.canales.find(x => x.espacio_id === p.espacio_id && x.plataforma === 'instagram' && x.activo !== false) || {}).id || p.canal_id;
      const nuevas = elegidas.map(e => {
        const pr = r.propuestas[e.i], diapos = e.diapos || pr.diapos;
        if (diapos.length < 2 || diapos.length > 10 || diapos.some(d => pr.tipo === 'frase' ? !(String(d.arriba || '').trim() || String(d.abajo || '').trim()) : !(String(d.titulo || '').trim() || String(d.texto || '').trim())))
          throw new Error(`El carrusel «${e.titulo || pr.titulo}» no es válido: de 2 a 10 diapositivas, cada una con su texto (y no muy largo).`);
        const car = { tipo: pr.tipo, diapos, pie: (e.pie != null ? e.pie : pr.pie || '').slice(0, 2200), de: { peticion: r.id, propuesta: e.i } };
        const titulo = (e.titulo || pr.titulo || 'Carrusel de ' + p.titulo).slice(0, 200);
        let n = e.hueco ? db.piezas.find(x => x.id === e.hueco) : null;
        if (e.hueco && !(n && n.espacio_id === p.espacio_id && n.formato === 'carrusel' && !n.borrado && !n.pieza_madre && ['idea', 'guion'].includes(n.fase) && !(n.version_actual > 0) && !n.carrusel))
          throw new Error('Ese hueco ya no está libre (tiene que ser un carrusel previsto y vacío).');
        if (!n) { n = { id: uid(), espacio_id: p.espacio_id, canal_id: c, formato: 'carrusel', redes: ['instagram'], creado_por: yo(), fecha: null, hora: null, correcciones_abiertas: 0, creado: ahora(), titulos: [], miniaturas: [], idea: pr.porque || '' }; db.piezas.push(n); }
        // en la prueba se «monta» al momento: la versión 1, «Para revisar»
        Object.assign(n, { titulo, carrusel: { ...car, imagenes: diapos.map((_, k) => `demo-carrusel/${n.id}/${k + 1}`), version: 1, drive: '' }, pieza_madre: p.id, fase: 'para_revisar', asignado_claude: true, asignado_a: null,
          editor_auto_de: editorPorDefecto(p.espacio_id), editar: 'hecho', editar_pedido: ahora(), version_actual: 1, actualizado: ahora() });
        return n.id;
      });
      r.estado = 'hecha'; r.actualizado = ahora(); guardar(); return { carruseles: nuevas };
    },
    async rehacerCarrusel(piezaId, negro) {   // 0.19.0 · como rehacer_carrusel (parte 24)
      const p = pieza(piezaId); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño rehace un carrusel');
      if (p.formato !== 'carrusel' || !p.carrusel) throw new Error('Esta pieza no es un carrusel sacado de un vídeo.');
      if (!['dudas', 'error'].includes(p.editar)) throw new Error('Este carrusel no está parado: no hace falta rehacerlo.');
      if (negro && p.carrusel.tipo === 'frase') {
        const diapos = p.carrusel.diapos.map(d => { const a = String(d.arriba || ''), b = String(d.abajo || ''); const t = d.t_arriba != null ? { t: d.t_arriba } : {};
          return a && a.length <= 160 ? { titulo: a, texto: b, ...t } : { titulo: '', texto: [a, b].filter(Boolean).join(' '), ...t }; });
        const { fotos, ...resto } = p.carrusel; p.carrusel = { ...resto, tipo: 'guardar', diapos };
      }
      const abierta = (p.version_actual || 0) > 0 && (db.correcciones || []).some(c => c.pieza_id === p.id && !c.hecha);   // se paró corrigiendo: se reintenta la corrección
      Object.assign(p, { editar: abierta ? 'corregir' : 'pedido', editar_pedido: ahora(), editor_dudas: '', fase: 'editando', asignado_claude: true, actualizado: ahora() }); guardar();
    },
    async descartarCarruseles(peticionId) { const r = (db.carruseles_peticiones || []).find(x => x.id === peticionId); exigir(r && rolEn(r.espacio_id) === 'dueno', 'solo el dueño descarta los carruseles'); r.estado = 'hecha'; guardar(); },
    async urlsCarrusel(rutas) {   // {ruta: {ver, bajar}}: aquí, la diapositiva dibujada con su texto
      const o = {};
      for (const ruta of rutas || []) {
        const m = /^demo-carrusel\/([^/]+)\/(\d+)$/.exec(ruta); if (!m) continue;
        const pz = db.piezas.find(x => x.id === m[1]); if (!pz || !rolEn(pz.espacio_id) || !pz.carrusel) continue;
        const url = svgDiapo(pz.carrusel, +m[2] - 1); o[ruta] = { ver: url, bajar: url };
      }
      return o;
    },
    async urlsMiniaturas(rutas) { const o = {}; (rutas || []).forEach(r => { if (MINI_DEMO[r]) o[r] = MINI_DEMO[r]; }); return o; },
    async borrarMiniatura(ruta) { delete MINI_DEMO[ruta]; },
    // Canales: los ven todos los miembros (también los archivados, para enseñar las piezas viejas); solo el dueño los cambia
    async canales(esp) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      return db.canales.filter(c => c.espacio_id === esp).sort((a, b) => a.orden - b.orden).map(c => ({ ...c }));
    },
    async crearCanal(esp, datos) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño crea canales.');
      const c = { id: uid(), espacio_id: esp, plataforma: 'otra', nombre: '', cuenta: '', color: '#A895DB', estilo: '', reparto: {}, activo: true, creado: ahora(),
        orden: Math.max(-1, ...db.canales.filter(c => c.espacio_id === esp).map(c => c.orden)) + 1 };
      datosCanal({ nombre: '', ...datos }, c); db.canales.push(c); guardar(); return { ...c };
    },
    async guardarCanal(canalId, datos) {
      const c = db.canales.find(c => c.id === canalId); if (!c) throw new Error('Ese canal ya no existe.');
      exigir(rolEn(c.espacio_id) === 'dueno', 'Solo el dueño cambia los canales.');
      const copia = { ...c }; datosCanal(datos, copia); Object.assign(c, copia); guardar(); return { ...c };
    },
    async archivarCanal(canalId, activo = false) {
      const c = db.canales.find(c => c.id === canalId); if (!c) throw new Error('Ese canal ya no existe.');
      exigir(rolEn(c.espacio_id) === 'dueno', 'Solo el dueño archiva canales.');
      c.activo = !!activo; guardar();
    },
    async quitarMiembro(esp, miembroId) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño quita accesos.');
      const m = db.miembros.find(m => m.id === miembroId && m.espacio_id === esp); if (!m) return;
      if (m.rol === 'dueno' && db.miembros.filter(x => x.espacio_id === esp && x.rol === 'dueno').length < 2) throw new Error('El espacio tiene que tener al menos un dueño.');
      db.miembros = db.miembros.filter(x => x !== m);
      // Sus piezas asignadas se quedan sin asignar (como «on delete set null» en Supabase)
      db.piezas.forEach(p => { if (p.espacio_id === esp && p.asignado_a === m.usuario_id) p.asignado_a = null; });
      guardar();
    },

    async piezas(esp) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      return db.piezas.filter(p => p.espacio_id === esp && puedeVer(p)).map(conResumen);
    },
    // El calendario lo ven todos los miembros, con lo justo de cada pieza (sin guion, enlaces ni chat)
    async calendario(esp, desde, hasta) {
      exigir(rolEn(esp), 'No eres de este espacio.');
      return db.piezas.filter(p => p.espacio_id === esp && !p.borrado && p.fecha && p.fecha >= desde && p.fecha <= hasta)
        .map(p => ({ id: p.id, titulo: p.titulo, formato: p.formato, fase: p.fase, fecha: p.fecha, hora: p.hora, redes: p.redes, asignado_a: p.asignado_a, asignado_claude: p.asignado_claude, canal_id: p.canal_id || null, puede_abrir: puedeVer(p), puede_mover: permiso(esp, 'editar_calendario') }));
    },
    async pieza(id) {
      const p = db.piezas.find(x => x.id === id); if (!p || (p.borrado && rolEn(p.espacio_id) !== 'dueno')) throw new SinPermiso(PIEZA_NO_ESTA);
      if (!p.borrado) exigir(puedeVer(p), 'Esta pieza no está asignada a ti.');
      return {
        ...conResumen(p),
        versiones: db.versiones.filter(v => v.pieza_id === id).sort((a, b) => a.n - b.n),
        correcciones: db.correcciones.filter(c => c.pieza_id === id).sort((a, b) => (a.version - b.version) || ((a.minuto ?? -1) - (b.minuto ?? -1)) || a.creado.localeCompare(b.creado)),
        mensajes: db.mensajes.filter(m => m.pieza_id === id).sort((a, b) => a.creado.localeCompare(b.creado)),
      };
    },
    async crearPieza(esp, datos) {
      const r = rolEn(esp); exigir(r === 'dueno' || r === 'colaborador', 'Los editores no crean piezas.');
      const canal_id = comprobarCanal(esp, datos.canal_id, true);
      const p = {
        id: uid(), espacio_id: esp, canal_id, pieza_madre: null, titulo: String(datos.titulo || '').trim() || 'Sin título', formato: datos.formato || 'reel', fase: 'idea', fecha: null, hora: null,
        redes: Array.isArray(datos.redes) ? datos.redes : [], idea: datos.idea || '', guion_gancho: '', guion_desarrollo: '', guion_cta: '', indicaciones: '',
        asignado_a: null, asignado_claude: false, bruto_url: null, editado_url: null, version_actual: 0, creado_por: yo(), creado: ahora(), actualizado: ahora(),
      };
      if (r === 'dueno') {
        for (const k of CAMPOS_DUENO) if (k in datos && k !== 'titulo' && k !== 'canal_id') p[k] = k === 'bruto_url' ? limpiarUrl(datos[k]) : datos[k];
        if (datos.asignado_claude) p.asignado_claude = true; else if (datos.asignado_a) { exigir(db.miembros.some(m => m.espacio_id === esp && m.usuario_id === datos.asignado_a), 'Solo se asigna a miembros del espacio.'); p.asignado_a = datos.asignado_a; }
      }
      db.piezas.push(p); guardar(); return { ...p };
    },
    async leerCampo(id, campo) { const p = pieza(id); exigir(puedeVer(p), 'Esta pieza ya no está o ya no la puedes ver.'); return p[campo] ?? null; },   // 0.19.1
    async guardarCampoTexto(id, campo, bases, valor) {   // 0.20.0 (parte 25): comprueba y guarda en la misma orden
      const p = pieza(id); exigir(puedeVer(p), 'Esta pieza ya no está o ya no la puedes ver.'); const hay = p[campo] ?? null;
      if (mismo(hay, valor)) return { ok: true }; if (!bases.some(b => mismo(b, hay))) return { choque: hay };
      await this.actualizarPieza(id, { [campo]: valor }); return { ok: true };
    },
    async actualizarPieza(id, cambios) {
      const p = pieza(id); const r = rolEn(p.espacio_id);
      const permitidos = r === 'dueno' ? CAMPOS_DUENO : [
        ...((r === 'colaborador' && p.creado_por === yo() && p.fase === 'idea') ? CAMPOS_IDEA : []),
        ...(permiso(p.espacio_id, 'editar_calendario') ? ['fecha', 'hora'] : [])];
      exigir(permitidos.length, 'No puedes cambiar esta ficha.');
      const QUIETOS = ['titulo', 'titulos', 'miniaturas', 'idea', 'guion_gancho', 'guion_desarrollo', 'guion_cta', 'indicaciones', 'formato'];   // 0.14.2: como la parte 21
      if (p.fase === 'publicado' && Object.keys(cambios).some(k => QUIETOS.includes(k))) throw new SinPermiso('ya está publicada: no se cambia');
      for (const [k, v] of Object.entries(cambios)) {
        exigir(permitidos.includes(k), `No puedes cambiar «${k}».`);
        p[k] = k === 'bruto_url' ? limpiarUrl(v) : k === 'canal_id' ? comprobarCanal(p.espacio_id, v, false) : v;
      }
      tocar(p); guardar(); return { ...p };
    },
    // Mover una pieza en el calendario (fecha y hora): dueño o quien tenga «editar_calendario»
    async moverPieza(id, fecha, hora) {
      const p = pieza(id); exigir(permiso(p.espacio_id, 'editar_calendario'), 'No puedes cambiar el calendario.');
      if (fecha !== undefined) p.fecha = fecha || null; if (hora !== undefined) p.hora = hora || null; tocar(p); guardar();
    },
    async asignar(id, quien) { // quien: id de usuario (a mano), 'auto:<usuario>' (su editor automático), 'claude' (el de siempre) o null
      const p = pieza(id); exigir(permiso(p.espacio_id, 'asignar_piezas'), 'No puedes elegir quién edita.');
      if (p.editar === 'editando') throw new Error('Se está editando ahora mismo: espera a que termine para cambiar quién la edita.');
      // 13b: a una persona o a nadie → fuera de la cola del editor automático (en la misma acción)
      const sacar = () => { if (['pedido', 'corregir', 'espera', 'dudas', 'error'].includes(p.editar)) p.editar = null; };
      if (String(quien || '').startsWith('auto:')) {
        const u = quien.slice(5);
        exigir(db.miembros.some(m => m.espacio_id === p.espacio_id && m.usuario_id === u), 'Ese editor automático es de alguien que no está en el espacio.');
        exigir(db.miembros.some(m => m.espacio_id === p.espacio_id && m.usuario_id === u && m.rol !== 'colaborador'), 'Solo el dueño o un editor del espacio tienen editor automático.');
        exigir(db.editores_auto.some(e => e.usuario_id === u && e.activo), 'Ese editor automático no tiene ningún ordenador: tiene que instalarlo antes.');
        p.asignado_claude = true; p.asignado_a = null; p.editor_auto_de = u;
      } else if (quien === 'claude') { p.asignado_claude = true; p.asignado_a = null; p.editor_auto_de = null; }
      else { if (quien) exigir(db.miembros.some(m => m.espacio_id === p.espacio_id && m.usuario_id === quien && m.rol !== 'colaborador'), 'Solo se asigna a un editor o al dueño.'); p.asignado_a = quien || null; p.asignado_claude = false; sacar(); }
      tocar(p); guardar();
    },
    // Borrar es mandar a la papelera (0.6.0, H4): 30 días para recuperarla; luego la purga el trabajador
    async borrarPieza(id) {
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño borra.');
      if (p.borrado) throw new Error('Esa pieza está en la papelera: sácala primero.');
      p.borrado = ahora(); tocar(p); guardar();
    },
    async papelera(esp) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño ve la papelera.');
      return db.piezas.filter(p => p.espacio_id === esp && p.borrado).sort((a, b) => b.borrado.localeCompare(a.borrado)).map(p => ({ ...p }));
    },
    async sacarDePapelera(id) {
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño recupera piezas.');
      p.borrado = null; tocar(p); guardar();
    },
    async subirBruto(id, url) {
      const p = pieza(id); const r = rolEn(p.espacio_id);
      exigir(r === 'dueno' || (p.fase !== 'publicado' && ((r === 'colaborador' && puedeVer(p)) || (r === 'editor' && esAsignado(p)))), 'No puedes subir el bruto de esta pieza.');
      p.bruto_url = limpiarUrl(url); if (p.bruto_url && faseAntes(p.fase, 'grabado')) p.fase = 'grabado'; tocar(p); guardar();
    },
    async subirEditado(id, url, nota) {
      const p = pieza(id); const r = rolEn(p.espacio_id);
      exigir(r === 'dueno' || (r === 'editor' && esAsignado(p)), 'Solo quien edita la pieza sube el editado.');
      exigir(!faseAntes(p.fase, 'grabado') || p.bruto_url || r === 'dueno', 'Todavía no hay bruto.');
      exigir(faseAntes(p.fase, 'para_revisar') || r === 'dueno', 'Está en revisión: espera a que Moha la corrija o la apruebe.');
      url = limpiarUrl(url); if (!url) throw new Error('Pega el enlace del editado.');
      p.version_actual += 1; p.editado_url = url; if (faseAntes(p.fase, 'editando')) p.fase = 'editando';
      db.versiones.push({ id: uid(), pieza_id: id, n: p.version_actual, url, nota: String(nota || '').trim(), subida_por: yo(), creado: ahora() });
      tocar(p); guardar();
    },
    async listoParaRevisar(id) {
      const p = pieza(id); const r = rolEn(p.espacio_id);
      exigir(r === 'dueno' || (r === 'editor' && esAsignado(p)), 'Solo quien edita la pieza la marca lista.');
      if (!p.editado_url) throw new Error('Sube primero el editado.');
      exigir(['grabado', 'editando'].includes(p.fase), 'Esta pieza no está en edición.');
      p.fase = 'para_revisar'; tocar(p); guardar();
    },
    async corregir(id, lista) { // lista: [{minuto (segundos o null), texto}]
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño manda correcciones.');
      if (p.fase === 'publicado') throw new Error('Ya está publicada: no se corrige.');   // 0.13.4 (parte 18): hasta que se publica
      if (['listo', 'programado'].includes(p.fase)) throw new Error('Está aprobada: pulsa «Editar» en la app para volver a revisión.');
      if (p.editar === 'editando') throw new Error('Se está editando ahora mismo: espera a que termine.');
      if (!(p.version_actual > 0) && !p.editado_url) throw new Error('Todavía no hay ninguna versión editada: escribe las indicaciones y mándala a editar.');
      if (faseAntes(p.fase, 'grabado')) throw new Error('Todavía no está grabada.');
      const ok = (lista || []).map(c => ({ minuto: Number.isFinite(c.minuto) ? Math.max(0, Math.round(c.minuto)) : null, texto: String(c.texto || '').trim() })).filter(c => c.texto);
      if (!ok.length) throw new Error('Escribe al menos una corrección.');
      ok.forEach(c => db.correcciones.push({ id: uid(), pieza_id: id, version: p.version_actual, minuto: c.minuto, texto: c.texto, autor_id: yo(), hecha: false, hecha_por: null, hecha_en: null, creado: ahora() }));
      p.fase = 'editando';
      if (p.asignado_claude && p.editar) { p.editar = 'corregir'; p.editar_pedido = ahora(); } // si la editó el Mac desde el Estudio, vuelve a su cola
      tocar(p); guardar();
    },
    async marcarCorreccion(corrId, hecha) {
      const c = db.correcciones.find(c => c.id === corrId); if (!c) throw new Error('No existe.');
      const p = pieza(c.pieza_id); const r = rolEn(p.espacio_id);
      exigir(r === 'dueno' || (r === 'editor' && esAsignado(p)), 'Solo quien edita la pieza cierra correcciones.');
      c.hecha = !!hecha; c.hecha_por = hecha ? yo() : null; c.hecha_en = hecha ? ahora() : null; tocar(p); guardar();
    },
    async aprobar(id) {
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño aprueba.');
      exigir(p.fase === 'para_revisar', 'Solo se aprueba lo que está «Para revisar».');
      p.fase = 'listo'; if (p.editar) p.editar = 'aprobado';
      // Lo que quedaba sin marcar se cierra al aprobar («no hizo falta»), con su fecha
      db.correcciones.filter(c => c.pieza_id === id && !c.hecha).forEach(c => { c.hecha = true; c.hecha_por = yo(); c.hecha_en = ahora(); });
      tocar(p); guardar();
    },
    async volverAEditar(id) {   // «Editar» en una pieza aprobada (parte 18): vuelve a «Para revisar»
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'solo el dueño vuelve a editar una pieza aprobada');
      if (p.fase === 'publicado') throw new Error('Ya está publicada: no se vuelve a editar.');
      if (!['listo', 'programado'].includes(p.fase)) throw new Error('Solo se vuelve a editar lo que ya está aprobado («Listo» o «Programado»).');
      p.fase = 'para_revisar'; if (p.editar === 'aprobado') p.editar = 'hecho'; tocar(p); guardar();
    },
    // «Mandar a editar» (fase 2b): solo el dueño; la pieza pasa a Claude y entra en la cola del Mac
    async mandarAEditar(id, { estilo, indicaciones } = {}) {
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño manda a editar.');
      if (!(p.asignado_claude && p.editor_auto_de) && !editorPorDefecto(p.espacio_id)) throw new Error(SIN_EDITOR);   // parte 25
      if (p.editar === 'editando') throw new Error('Ya se está editando.');
      if (p.fase === 'publicado') throw new Error('Ya está publicada: no se vuelve a editar.');   // 0.13.4 (parte 18)
      if (['listo', 'programado'].includes(p.fase)) throw new Error('Está aprobada: pulsa «Editar» en la app para volver a revisión.');
      if (!faseAntes(p.fase, 'para_revisar')) p.fase = 'editando';   // ya editada: vuelve a edición
      Object.assign(p, { editar: p.editar === 'corregir' ? 'corregir' : 'pedido', editar_pedido: ahora(), editor_dudas: '', asignado_claude: true, asignado_a: null });
      if (estilo != null && String(estilo).trim()) p.estilo = String(estilo).trim();
      if (indicaciones != null) p.indicaciones = indicaciones;
      if ((p.bruto_ruta || p.bruto_url) && faseAntes(p.fase, 'grabado')) p.fase = 'grabado';
      tocar(p); guardar();
    },
    async cancelarEdicion(id) {
      const p = pieza(id); exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño quita de la cola.');
      if (!['pedido', 'corregir', 'espera', 'dudas', 'error', 'editando'].includes(p.editar)) throw new Error('No hay ninguna edición en cola.');
      if (p.editar === 'editando') {   // parte 34: también la que ya ha empezado
        p.fase = p.version_actual > 0 ? 'para_revisar' : 'grabado'; p.editor_dudas = '';
        const e = (db.ediciones || []).find(x => x.pieza_id === id); if (e) Object.assign(e, { terminado: true, resultado: 'cancelada', actualizado: ahora() });
      }
      p.editar = null; tocar(p); guardar();
    },
    async moverEnCola(id, a) {   // como mover_en_cola (parte 19): entre las de su grupo (con bruto o esperándolo)
      const p = pieza(id); exigir(permiso(p.espacio_id, 'asignar_piezas') || permiso(p.espacio_id, 'editar_calendario'), 'no puedes ordenar la cola');
      if (p.editar === 'editando') throw new Error('Se está editando ahora mismo: ya no está en la cola.');
      if (!['pedido', 'corregir'].includes(p.editar)) throw new Error('Esa pieza no está en la cola de edición.');
      if (!['antes', 'despues', 'primera'].includes(a)) throw new Error('Dónde: antes, despues o primera.');
      const todo = ordenCola(db.piezas.filter(x => x.espacio_id === p.espacio_id && !x.borrado)), mio = x => !!x.bruto_ruta === !!p.bruto_ruta;
      const g = todo.filter(mio); const i = g.indexOf(p);
      if (a === 'primera') { g.splice(i, 1); g.unshift(p); } else { const j = a === 'antes' ? Math.max(i - 1, 0) : Math.min(i + 1, g.length - 1); [g[i], g[j]] = [g[j], g[i]]; }
      let k = 0; const nuevo = todo.map(x => (mio(x) ? g[k++] : x));
      db.piezas.forEach(x => { if (x.espacio_id === p.espacio_id && (x.orden_edicion != null || nuevo.includes(x))) x.orden_edicion = nuevo.includes(x) ? nuevo.indexOf(x) + 1 : null; });
      guardar(); return { posicion: g.indexOf(p) + 1, total: g.length };
    },
    async ordenarCola(esp, ids) {
      exigir(permiso(esp, 'asignar_piezas') || permiso(esp, 'editar_calendario'), 'No puedes ordenar la cola.');
      db.piezas.forEach(p => { if (p.espacio_id === esp && (p.orden_edicion != null || ids.includes(p.id))) p.orden_edicion = ids.includes(p.id) ? ids.indexOf(p.id) + 1 : null; });
      guardar();
    },
    // Chat (0.5.0): en una pieza, quien la ve; preguntar a Claude, solo el dueño (como la RLS de la parte 9)
    async enviarMensaje(id, texto, { aClaude = false, clave } = {}) {
      if (clave && db.mensajes.some(m => m.id === clave)) return;
      const p = pieza(id); exigir(puedeVer(p), 'No puedes escribir en esta pieza.');
      if (aClaude) { exigir(rolEn(p.espacio_id) === 'dueno', 'Solo el dueño habla con Claude.'); if (!funciona(p.espacio_id).claude) throw new Error(NO_ATENDIDO); }
      texto = String(texto || '').trim(); if (!texto) return; if (texto.length > 4000) throw new Error('Mensaje demasiado largo.');
      const m = { id: clave || uid(), espacio_id: p.espacio_id, pieza_id: id, autor_id: yo(), texto, de_claude: false, a_claude: !!aClaude, claude_estado: aClaude ? 'pendiente' : null, creado: ahora() };
      db.mensajes.push(m); tocar(p); guardar(); if (aClaude) simularClaude(m.id);
    },
    // Chat general del espacio (pestaña Claude): solo los dueños
    async chatGeneral(esp) {
      exigir(rolEn(esp) === 'dueno', 'El chat general es solo del dueño.');
      return db.mensajes.filter(m => m.espacio_id === esp && !m.pieza_id).sort((a, b) => a.creado.localeCompare(b.creado)).map(m => ({ ...m }));
    },
    async enviarGeneral(esp, texto, { aClaude = true, clave } = {}) {
      if (clave && db.mensajes.some(m => m.id === clave)) return;
      exigir(rolEn(esp) === 'dueno', 'El chat general es solo del dueño.'); if (aClaude && !funciona(esp).claude) throw new Error(NO_ATENDIDO);
      texto = String(texto || '').trim(); if (!texto) return; if (texto.length > 4000) throw new Error('Mensaje demasiado largo.');
      const m = { id: clave || uid(), espacio_id: esp, pieza_id: null, autor_id: yo(), texto, de_claude: false, a_claude: !!aClaude, claude_estado: aClaude ? 'pendiente' : null, creado: ahora() };
      db.mensajes.push(m); guardar(); if (aClaude) simularClaude(m.id);
    },
    async reintentarClaude(msgId) {
      const m = db.mensajes.find(x => x.id === msgId); if (!m) throw new Error('Ese mensaje ya no existe.');
      exigir(rolEn(m.espacio_id) === 'dueno', 'Solo el dueño habla con Claude.');
      if (!(m.a_claude && m.claude_estado === 'error')) throw new Error('Solo se reintenta una pregunta a Claude que falló.');
      m.claude_estado = 'pendiente'; m.reintento = true; guardar(); simularClaude(m.id);
    },
    // Plantilla del reparto, por canal (0.2.0): en cada canal activo (o solo en «canal»), crea la pieza principal (20:00) de cada día
    // que según su reparto toque y que aún no tenga pieza en ese canal. Sin canales, usa el reparto del espacio (como en la 0.1.0).
    async rellenarSemana(esp, lunes, canal = null) {
      exigir(rolEn(esp) === 'dueno', 'Solo el dueño rellena la semana.');
      if (canal) comprobarCanal(esp, canal, true);
      const e = db.espacios.find(e => e.id === esp); let n = 0;
      const nombres = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
      const activos = canalesActivos(esp).filter(c => !canal || c.id === canal);
      const fuentes = activos.length ? activos : (canal ? [] : [{ id: null, nombre: null, plataforma: null, reparto: e.reparto || {} }]);
      const redes = { youtube: ['youtube'], instagram: ['instagram'], tiktok: ['tiktok'], otra: [] };
      for (const c of fuentes) {
        const rep = c.reparto || {};
        for (let i = 0; i < 7; i++) {
          const f = sumarDias(lunes, i); if (f < hoyIso()) continue;   // parte 25: nunca hacia atrás
          const regla = rep[i + 1] || rep.defecto; if (!regla) continue;
          if (db.piezas.some(p => p.espacio_id === esp && p.fecha === f && (p.canal_id || null) === c.id)) continue;
          const valido = regla.tipo === 'persona' && db.miembros.some(m => m.espacio_id === esp && m.usuario_id === regla.usuario_id);
          db.piezas.push({ id: uid(), espacio_id: esp, canal_id: c.id, pieza_madre: null, titulo: `Pieza principal del ${nombres[i]}` + (c.nombre ? ` · ${c.nombre}` : ''),
            formato: c.plataforma === 'youtube' ? 'largo' : 'reel', fase: 'idea', fecha: f, hora: '20:00', redes: c.plataforma ? [...redes[c.plataforma]] : ['instagram', 'shorts'],
            idea: '', guion_gancho: '', guion_desarrollo: '', guion_cta: '', indicaciones: '', asignado_a: valido ? regla.usuario_id : null, asignado_claude: regla.tipo === 'claude' && !!editorPorDefecto(esp),
            bruto_url: null, editado_url: null, version_actual: 0, creado_por: yo(), creado: ahora(), actualizado: ahora() });
          n++;
        }
      }
      guardar(); return n;
    },
  };
}

// ================================================================== motor SUPABASE
// Mismo contrato. Las acciones con reglas (subir, marcar listo, corregir, aprobar…) son funciones de la base de datos
// (supabase/parte3_acciones.sql) que comprueban el rol: aunque alguien manipule la app, la base de datos dice que no.
function motorSupabase(cfg) {
  // 0.20.0 · cada petición tiene un tiempo máximo (15 s; subir una imagen, 90 s) y dice si hay red (alRed)
  const pedir = async (url, opc = {}) => {
    const c = new AbortController(), fuera = opc.signal; if (fuera) { if (fuera.aborted) c.abort(); else fuera.addEventListener('abort', () => c.abort(), { once: true }); }
    const dir = String(url && url.url || url), escribe = !/^(GET|HEAD)$/i.test(opc.method || 'GET');
    const t = setTimeout(() => c.abort(), /\/storage\/v1\/object\/(?!sign|list)/.test(dir) ? 90000 : /\/auth\/v1\/logout/.test(dir) ? 3000 : 15000);   // salir no espera a una red colgada
    if (escribe) motor.mandando++;
    try { const r = await fetch(url, { ...opc, signal: c.signal }); if (motor.alRed) motor.alRed(true); return r; }
    catch (e) { if (motor.alRed) motor.alRed(false); throw e; } finally { clearTimeout(t); if (escribe) motor.mandando--; }
  };
  const sb = window.supabase.createClient(cfg.url, cfg.clave_publica, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }, global: { fetch: pedir } });
  const ok = ({ data, error }) => { if (error) throw traducir(error); return data; };
  const unaVez = (clave, r) => clave && r.error && r.error.code === '23505' ? null : ok(r);   // ya estaba: había llegado
  // 0.13.0 · los textos de la base aún dicen «el Estudio» (cambiarlos pide pasar SQL): aquí ya dicen ConteniOS
  const nombreNuevo = m => m.replace(/la app del Estudio/g, 'la app de ConteniOS').replace(/Este Estudio/g, 'ConteniOS').replace(/\bdel Estudio\b/g, 'de ConteniOS').replace(/\ben el Estudio\b/g, 'en ConteniOS');
  const deRed = e => /failed to fetch|load failed|networkerror|network request|fetch failed|abort/i.test(`${(e && e.name) || ''} ${(e && e.message) || e}`);
  const suave = (error, valor, def) => { if (error && deRed(error)) throw new SinRed(); return error ? def : valor; };   // «esa parte aún no está» no es lo mismo que «no hay red»: sin red, se queda lo que se sabía
  const traducir = e => { if (deRed(e)) return new SinRed(); const m = nombreNuevo(String(e.message || e)); if (/permission|policy|42501|sin permiso/i.test(m)) return new SinPermiso(m.replace(/^.*sin permiso:?\s*/i, '') || undefined); return new Error(m); };
  const contar = (piezas, abiertas) => { const n = {}; abiertas.forEach(c => { n[c.pieza_id] = (n[c.pieza_id] || 0) + 1; }); return piezas.map(p => ({ ...p, correcciones_abiertas: n[p.id] || 0 })); };
  let yoId = null, salida = 0; const firmadas = crearFirmas(), SESION = `sb-${new URL(cfg.url).hostname.split('.')[0]}-auth-token`, SALIDA = 'contenios-salida';
  const quitarSesion = () => { try { for (const k of [SESION, SESION + '-code-verifier', SESION + '-user']) localStorage.removeItem(k); } catch (e) { /* da igual */ } };
  // 0.20.0 · lo que pasa en otra pestaña: si allí se cierra la sesión (o entra otra persona), aquí también
  window.addEventListener('storage', e => {
    if (e.key === SALIDA && e.newValue && yoId) { yoId = null; if (motor.alSalirFuera) motor.alSalirFuera(); }
    else if (e.key === SESION && e.newValue && yoId) { let u; try { u = JSON.parse(e.newValue).user; } catch (x) { return; } if (u && u.id !== yoId) { yoId = null; if (motor.alSalirFuera) motor.alSalirFuera(true); } }
  });
  const sesionActual = async () => { const { data, error } = await sb.auth.getSession(); const u = data && data.session && data.session.user; if (!u && error && (deRed(error) || /retryable/i.test(error.name || ''))) throw new SinRed(); if (u) yoId = u.id; return u || null; };   // sin red no es «sin sesión»
  const motor = {
    modo: 'supabase', cliente: sb, mandando: 0,   // cuántas peticiones que cambian algo van de camino
    // 0.20.0 · quién es, sin pedir nada (la sesión está en el navegador), y si hay una guardada
    async quien() { const u = await sesionActual(); return u ? { id: u.id, email: u.email } : null; },
    haySesion() { try { return !!localStorage.getItem(SESION); } catch (e) { return false; } },
    async sesion() {
      const u = await sesionActual(); if (!u) return null;
      const perfil = ok(await sb.from('perfiles').select('id,nombre,email').eq('id', u.id).maybeSingle());
      return perfil || { id: u.id, nombre: u.email.split('@')[0], email: u.email };
    },
    async entrar(email) { ok(await sb.auth.signInWithOtp({ email: String(email).trim().toLowerCase(), options: { emailRedirectTo: location.origin + location.pathname } })); },
    // 0.2.1: entrar con el código del correo, dentro de la app (en el iPhone, el enlace abre Safari y la app de la pantalla
    // de inicio guarda su sesión aparte). Como en la app de clientes de Nutri OS.
    async verificarCodigo(email, codigo) { salida++; ok(await sb.auth.verifyOtp({ email: String(email).trim().toLowerCase(), token: String(codigo).replace(/\D/g, ''), type: 'email' })); },
    // Se sale siempre en este dispositivo, también sin red (la biblioteca, si no puede avisar al servidor, dejaría la sesión guardada)
    async salir() {
      const mia = ++salida; motor.saliendo = true;
      const fin = sb.auth.signOut().catch(() => {}).then(() => { if (salida === mia) quitarSesion(); });   // si termina tarde, la sesión no vuelve
      await Promise.race([fin, new Promise(r => setTimeout(r, 4000))]);
      yoId = null; firmadas.vacia(); quitarSesion(); borrarLocal(); try { localStorage.setItem(SALIDA, String(Date.now())); } catch (e) { /* da igual */ } motor.saliendo = false;
    },
    olvidarFirmas() { firmadas.vacia(); },
    // 0.6.0 (H3/L3): cada tabla, solo lo de este espacio (filtro en el servidor), y el aviso dice qué tabla cambió y la fila
    // (la app la aplica sin recargarlo todo). Con la pestaña oculta, el canal se cierra; al volver, se recarga una vez.
    escuchar(esp, f) {
      let ch = null;
      const abrir = () => {
        ch = sb.channel('estudio-' + esp);
        for (const t of TABLAS_VIVO) ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `espacio_id=eq.${esp}` }, pl => f(t, pl));
        ch.subscribe();
      };
      const cerrar = () => { if (ch) { sb.removeChannel(ch); ch = null; } };
      const vis = () => { if (document.visibilityState === 'hidden') cerrar(); else if (!ch) { abrir(); f(); } };
      abrir(); document.addEventListener('visibilitychange', vis);
      return () => { document.removeEventListener('visibilitychange', vis); cerrar(); };
    },
    async invitacionesPendientes() { return ok(await sb.rpc('invitaciones_pendientes')) || []; },
    async aceptarInvitacion(id) { ok(await sb.rpc('aceptar_invitacion', { p_miembro: id })); },
    async rechazarInvitacion(id) { ok(await sb.rpc('rechazar_invitacion', { p_miembro: id })); },
    async espacios() {
      const filas = ok(await sb.from('miembros').select('rol, espacios(*)').eq('usuario_id', yoId));
      return filas.filter(f => f.espacios).map(f => ({ ...f.espacios, rol: f.rol }));
    },
    async crearEspacio(nombre) { return ok(await sb.rpc('crear_espacio', { p_nombre: nombre })); },
    // Parte 25; si aún no está, null: la app lo enseña todo, como antes
    async queFunciona(esp) { const { data, error } = await sb.rpc('que_funciona', { p_espacio: esp }); return suave(error, data, null) || null; },
    async puedoCrearEspacio() { const { data, error } = await sb.rpc('puedo_crear_espacio'); return error ? (suave(error, null, null), true) : data !== false; },
    async cambiarNombre(nombre) { return ok(await sb.rpc('cambiar_mi_nombre', { p_nombre: nombre })); },
    async guardarInstruccionesIA(esp, texto) { ok(await sb.rpc('guardar_instrucciones_ia', { p_espacio: esp, p_texto: texto || '' })); },
    async sobreMi() {   // parte 16; si aún no está, vacío
      const { data, error } = await sb.from('instrucciones_persona').select('texto').eq('usuario_id', yoId).maybeSingle();
      return suave(error, data && data.texto, '') || '';
    },
    async guardarSobreMi(texto) { ok(await sb.rpc('guardar_sobre_mi', { p_texto: texto || '' })); },
    async editorCodigo(anular = false) { return ok(await sb.rpc('editor_codigo_nuevo', { p_anular: !!anular })); },   // parte 17
    async misOrdenadores() {
      const { data, error } = await sb.from('editor_tokens').select('id, nombre, sistema, creado, ultimo_uso, revocado').order('creado', { ascending: false });
      return suave(error, data, []) || [];
    },
    async quitarOrdenador(id) { ok(await sb.rpc('editor_quitar', { p_id: id })); },
    async miEditorDeSiempre() { const { data, error } = await sb.rpc('mi_editor_de_siempre'); return suave(error, data, null) || null; },
    async guardarEspacio(esp, cambios) {
      const c = {}; for (const k of ['nombre', 'drive_brutos', 'drive_editados', 'reparto']) if (k in cambios) c[k] = k.startsWith('drive') ? limpiarUrl(cambios[k]) : cambios[k];
      return ok(await sb.from('espacios').update(c).eq('id', esp).select().single());
    },
    async miembros(esp) { return ok(await sb.from('miembros').select('*').eq('espacio_id', esp).order('creado')).map(m => ({ ...m, pendiente: !m.usuario_id })); },
    async invitar(esp, email, rol, nombre) { ok(await sb.rpc('invitar', { p_espacio: esp, p_email: email, p_rol: rol, p_nombre: nombre || null })); },
    async cambiarRol(esp, miembroId, rol) { ok(await sb.rpc('cambiar_rol', { p_miembro: miembroId, p_rol: rol })); },
    async cambiarPermisos(esp, miembroId, permisos) { ok(await sb.rpc('cambiar_permisos', { p_miembro: miembroId, p_permisos: permisos })); },
    async misPermisos(esp) { return ok(await sb.rpc('mis_permisos', { p_espacio: esp })) || {}; },
    async editorEstado(esp) {
      const limite = new Date(Date.now() - 7 * 864e5).toISOString();
      const [estado, ediciones, lat] = await Promise.all([
        sb.from('editor_estado').select('*').eq('espacio_id', esp).maybeSingle(),
        sb.from('ediciones').select('*').eq('espacio_id', esp).gte('actualizado', limite).order('actualizado', { ascending: false }),
        sb.from('editor_latido').select('latido').eq('espacio_id', esp).maybeSingle(),
      ].map(q => q.then(ok)));
      // el latido va en su tabla (0.6.0); si aún no hay, el de antes en editor_estado
      return { estado: estado ? { ...estado, latido: (lat && lat.latido) || estado.latido || null } : null, ediciones: ediciones || [] };
    },
    async metricas(esp) {
      const [cuenta, piezas, cuentas] = await Promise.all([
        sb.from('metricas_cuenta').select('*').eq('espacio_id', esp).maybeSingle(),
        sb.from('metricas_piezas').select('*').eq('espacio_id', esp).order('fecha', { ascending: false }).limit(2000),
      ].map(q => q.then(ok)).concat(sb.from('metricas_canal').select('canal_id, red, dias, actualizado').eq('espacio_id', esp).then(r => r.data || [], () => [])));   // sin la parte 28, como antes
      return { cuenta: cuenta || null, piezas: piezas || [], cuentas: cuentas || [] };
    },
    async edicion(piezaId) { return ok(await sb.from('ediciones').select('*').eq('pieza_id', piezaId).maybeSingle()); },
    // Vista previa del cubo privado «previas»: enlace firmado de 1 h (solo lo consigue quien es miembro del espacio)
    async subirMiniatura(piezaId, archivo) {   // 0.14.1 (parte 20): al cubo privado, en <espacio>/<pieza>/<archivo>
      const { ligera, alta } = await prepararMiniatura(archivo);
      const p = ok(await sb.from('piezas').select('id, espacio_id').eq('id', piezaId).single());
      const base = `${p.espacio_id}/${p.id}/${crypto.randomUUID()}`, sube = (r, b) => sb.storage.from('miniaturas').upload(r, b, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }).then(ok);
      await sube(base + '.jpg', ligera);
      try { await sube(base + '-alta.jpg', alta); } catch (e) { await sb.storage.from('miniaturas').remove([base + '.jpg']).catch(() => {}); throw e; }
      return { ruta: base + '.jpg', alta: base + '-alta.jpg' };   // `alta` se quita sola cuando el ordenador la guarda en Drive
    },
    async urlsMiniaturas(rutas) {   // enlaces firmados, de una vez
      const rs = [...new Set((rutas || []).filter(Boolean))]; if (!rs.length) return {};
      return firmadas.lee(yoId, 'miniaturas', rs, async f => { const { data } = await sb.storage.from('miniaturas').createSignedUrls(f, DURA_FIRMA); const o = {}; (data || []).forEach(x => { if (x.signedUrl) o[x.path] = x.signedUrl; }); return o; });
    },
    async borrarMiniatura(ruta) { if (ruta) firmadas.quita([ruta]); if (ruta) await sb.storage.from('miniaturas').remove([ruta]); },
    // 0.14.2 · «Sacar clips» (parte 21)
    // 0.21.0 · todas las del espacio (la RLS deja ver solo las de los vídeos de uno). Las propuestas pesan: solo se piden las de «lista»
    async peticiones(esp) {
      const de = async (tabla, tipo) => {
        const [a, b] = await Promise.all([
          sb.from(tabla).select('id,pieza_id,estado,error,creado,actualizado').eq('espacio_id', esp).order('creado', { ascending: false }).limit(200),
          sb.from(tabla).select('id,propuestas').eq('espacio_id', esp).eq('estado', 'lista'),
        ]);
        const filas = suave(a.error, a.data, []) || [], n = new Map((suave(b.error, b.data, []) || []).map(x => [x.id, porElegir(x.propuestas)]));
        return filas.map(x => ({ ...x, tipo, n: n.get(x.id) || 0 }));
      };
      return ultimasPeticiones((await Promise.all([de('clips_peticiones', 'clip'), de('carruseles_peticiones', 'carrusel')])).flat());
    },
    async peticionClips(piezaId) { const { data, error } = await sb.from('clips_peticiones').select('*').eq('pieza_id', piezaId).order('creado', { ascending: false }).limit(1); return suave(error, (data || [])[0], null) || null; },
    async pedirClips(piezaId) { return ok(await sb.rpc('pedir_clips', { p_pieza: piezaId })); },
    async elegirClips(peticionId, indices, titulos, canalId, ganchos) { return ok(await sb.rpc('elegir_clips', { p_peticion: peticionId, p_elegidas: indices, p_titulos: titulos, p_canal: canalId || null, ...(ganchos ? { p_ganchos: ganchos } : {}) })); },
    async descartarClips(peticionId) { ok(await sb.rpc('descartar_clips', { p_peticion: peticionId })); },
    async rechazarPropuesta(tipo, peticionId, i, motivo, nota) { ok(await sb.rpc('rechazar_propuesta', { p_tipo: tipo, p_peticion: peticionId, p_i: i, p_motivo: motivo, p_nota: nota || '' })); },
    // 0.19.0 · «Sacar carruseles» (parte 24)
    async peticionCarruseles(piezaId) { const { data, error } = await sb.from('carruseles_peticiones').select('*').eq('pieza_id', piezaId).order('creado', { ascending: false }).limit(1); return suave(error, (data || [])[0], null) || null; },
    async pedirCarruseles(piezaId) { return ok(await sb.rpc('pedir_carruseles', { p_pieza: piezaId })); },
    async elegirCarruseles(peticionId, elegidas, canalId) { return ok(await sb.rpc('elegir_carruseles', { p_peticion: peticionId, p_elegidas: elegidas, p_canal: canalId || null })); },
    async descartarCarruseles(peticionId) { ok(await sb.rpc('descartar_carruseles', { p_peticion: peticionId })); },
    async rehacerCarrusel(piezaId, negro) { ok(await sb.rpc('rehacer_carrusel', { p_pieza: piezaId, p_negro: !!negro })); },
    async urlsCarrusel(rutas) {   // enlaces firmados para ver y para descargar, de una vez
      const rs = [...new Set((rutas || []).filter(Boolean))]; if (!rs.length) return {};
      return firmadas.lee(yoId, 'carruseles', rs, async f => {
        const [v, b] = await Promise.all([sb.storage.from('carruseles').createSignedUrls(f, DURA_FIRMA), sb.storage.from('carruseles').createSignedUrls(f, DURA_FIRMA, { download: true })]);
        const o = {}; ((v && v.data) || []).forEach(x => { if (x.signedUrl) o[x.path] = { ver: x.signedUrl, bajar: x.signedUrl }; });
        ((b && b.data) || []).forEach(x => { if (x.signedUrl && o[x.path]) o[x.path].bajar = x.signedUrl; }); return o;
      });
    },

    async previaUrl(ruta) {
      if (!ruta) return null;
      const o = await firmadas.lee(yoId, 'previas', [ruta], async () => { const d = ok(await sb.storage.from('previas').createSignedUrl(ruta, DURA_FIRMA)); return d && d.signedUrl ? { [ruta]: d.signedUrl } : {}; });
      return o[ruta] || null;
    },
    async moverPieza(id, fecha, hora, senal) { let q = sb.rpc('mover_pieza', { p_pieza: id, p_fecha: fecha === undefined ? null : (fecha || null), p_hora: hora === undefined ? null : (hora || null), p_cambiar_fecha: fecha !== undefined, p_cambiar_hora: hora !== undefined }); if (senal && q.abortSignal) q = q.abortSignal(senal); ok(await q); },
    async quitarMiembro(esp, miembroId) { ok(await sb.rpc('quitar_miembro', { p_miembro: miembroId })); },
    async canales(esp) { return ok(await sb.from('canales').select('*').eq('espacio_id', esp).order('orden')); },
    async crearCanal(esp, datos) { return ok(await sb.rpc('crear_canal', { p_espacio: esp, p_datos: datos })); },
    async guardarCanal(canalId, datos) { return ok(await sb.rpc('guardar_canal', { p_canal: canalId, p_datos: datos })); },
    async archivarCanal(canalId, activo = false) { ok(await sb.rpc('archivar_canal', { p_canal: canalId, p_activo: !!activo })); },
    async piezas(esp) {   // 0.20.0: las piezas y sus correcciones abiertas, a la vez (y sin una dirección con cientos de identificadores)
      const [ps, cs] = await Promise.all([sb.from('piezas').select('*').eq('espacio_id', esp).is('borrado', null), sb.from('correcciones').select('pieza_id').eq('espacio_id', esp).eq('hecha', false)].map(q => q.then(ok)));
      return contar(ps, cs);
    },
    async papelera(esp) { return ok(await sb.from('piezas').select('*').eq('espacio_id', esp).not('borrado', 'is', null).order('borrado', { ascending: false })); },
    async sacarDePapelera(id) { ok(await sb.rpc('sacar_de_papelera', { p_pieza: id })); },
    async calendario(esp, desde, hasta) { return ok(await sb.rpc('calendario', { p_espacio: esp, p_desde: desde, p_hasta: hasta })); },
    async pieza(id) {
      const [p, versiones, correcciones, mensajes] = await Promise.all([   // 0.20.0: todo a la vez
        sb.from('piezas').select('*').eq('id', id).maybeSingle(),
        sb.from('versiones').select('*').eq('pieza_id', id).order('n'),
        sb.from('correcciones').select('*').eq('pieza_id', id).order('version').order('minuto', { nullsFirst: true }).order('creado'),
        sb.from('mensajes').select('*').eq('pieza_id', id).order('creado'),
      ].map(q => q.then(ok)));
      if (!p) throw new SinPermiso(PIEZA_NO_ESTA);
      return { ...p, versiones, correcciones, mensajes, correcciones_abiertas: correcciones.filter(c => !c.hecha).length };
    },
    async crearPieza(esp, datos) {
      const d = { ...datos }; if ('bruto_url' in d) d.bruto_url = limpiarUrl(d.bruto_url);
      return ok(await sb.rpc('crear_pieza', { p_espacio: esp, p_datos: d }));
    },
    // 0.19.1 · lo que hay ahora mismo en un campo, para no pisar algo más nuevo al guardar
    async leerCampo(id, campo, senal) {
      let q = sb.from('piezas').select(campo).eq('id', id); if (senal && q.abortSignal) q = q.abortSignal(senal);
      const f = ok(await q.maybeSingle()); if (!f) throw new SinPermiso('Esta pieza ya no está o ya no la puedes ver.'); return f[campo];
    },
    // 0.20.0 (parte 25) · comprueba y guarda en la misma orden: entre mirar y guardar no cabe otra persona. Sin la parte 25, en dos pasos
    async guardarCampoTexto(id, campo, bases, valor, senal, alMandar = () => {}) {
      if (!motor.sinGuardarCampo) {
        let q = sb.rpc('guardar_campo', { p_pieza: id, p_campo: campo, p_bases: bases, p_valor: valor }); if (senal && q.abortSignal) q = q.abortSignal(senal);
        alMandar(); const { data, error } = await q;
        if (!error && data) return data; if (error && !/PGRST202|42883|could not find the function/i.test(`${error.code} ${error.message}`)) throw traducir(error);
        motor.sinGuardarCampo = true;
      }
      const hay = await motor.leerCampo(id, campo, senal); if (mismo(hay, valor)) return { ok: true }; if (!bases.some(b => mismo(b, hay))) return { choque: hay };
      alMandar(); await motor.actualizarPieza(id, { [campo]: valor }, senal); return { ok: true };
    },
    async actualizarPieza(id, cambios, senal) {
      const c = { ...cambios }; if ('bruto_url' in c) c.bruto_url = limpiarUrl(c.bruto_url);
      let q = sb.from('piezas').update(c).eq('id', id); if (senal && q.abortSignal) q = q.abortSignal(senal);
      const filas = ok(await q.select());
      if (!filas.length) throw new SinPermiso('No puedes cambiar esta ficha.'); return filas[0];
    },
    async asignar(id, quien) {
      if (String(quien || '').startsWith('auto:')) return ok(await sb.rpc('asignar_editor', { p_pieza: id, p_tipo: 'auto', p_usuario: quien.slice(5) }));
      ok(await sb.rpc('asignar', { p_pieza: id, p_usuario: quien === 'claude' ? null : quien, p_claude: quien === 'claude' }));
    },
    async estilos(esp) {   // parte 14; si aún no está, ninguno (la app sigue con la lista de siempre). Todos: la app filtra por estado
      const { data, error } = await sb.from('estilos').select('*').eq('espacio_id', esp).order('nombre');
      return suave(error, data, []) || [];
    },
    async ejemplosEstilos(esp) {   // parte 15b: los vídeos de ejemplo de cada estilo, con enlaces firmados de 1 h (el cubo es privado)
      const { data, error } = await sb.from('estilo_ejemplos').select('estilo_clave, video, poster, titulo, detalle, orden').eq('espacio_id', esp).order('orden');
      if (error || !(data || []).length) return {};
      const rutas = [...new Set(data.flatMap(x => [x.video, x.poster].filter(Boolean)))];
      const { data: firmas } = await sb.storage.from('estilos-ejemplos').createSignedUrls(rutas, 3600);
      const url = Object.fromEntries((firmas || []).filter(f => f && f.signedUrl).map(f => [f.path, f.signedUrl]));
      const out = {};
      for (const x of data) if (url[x.video]) (out[x.estilo_clave] = out[x.estilo_clave] || []).push({ url: url[x.video], poster: url[x.poster] || '', titulo: x.titulo || '', detalle: x.detalle || '' });
      return out;
    },
    async referenciasEstilos(esp) {   // 0.23.0 · los enlaces y la nota de TODOS los estilos (`peticionesEstilos` solo trae lo último). La RLS decide cuáles
      const { data, error } = await sb.from('estilos_peticiones').select('id,accion,clave,datos,creado,creado_por,hecho:resultado->>clave').eq('espacio_id', esp).in('accion', ['crear', 'mejorar']).eq('estado', 'hecha').order('creado', { ascending: false }).limit(500);
      return (suave(error, data, []) || []).map(({ hecho, ...x }) => ({ ...x, resultado: { clave: hecho } }));
    },
    async peticionesEstilos(esp) {   // parte 15 (solo las ve el dueño); si aún no está, ninguna
      const { data, error } = await sb.from('estilos_peticiones').select('*').eq('espacio_id', esp).order('creado', { ascending: false }).limit(40);
      return suave(error, data, []) || [];
    },
    async pedirEstilo(esp, accion, clave, datos) { return ok(await sb.rpc('pedir_estilo', { p_espacio: esp, p_accion: accion, p_clave: clave || null, p_datos: datos || {} })); },
    async estiloPorDefecto(canalId, formato, clave) { ok(await sb.rpc('estilo_por_defecto', { p_canal: canalId, p_formato: formato, p_clave: clave || '' })); },
    async editoresAuto(esp) {   // parte 13; si aún no está, ninguno (la app sigue con «Editor automático»)
      const { data, error } = await sb.rpc('editores_auto_del_espacio', { p_espacio: esp });
      return suave(error, data, []) || [];
    },
    async borrarPieza(id) { ok(await sb.rpc('a_la_papelera', { p_pieza: id })); },
    async subirBruto(id, url) { ok(await sb.rpc('subir_bruto', { p_pieza: id, p_url: limpiarUrl(url) })); },
    async subirEditado(id, url, nota) { url = limpiarUrl(url); if (!url) throw new Error('Pega el enlace del editado.'); ok(await sb.rpc('subir_editado', { p_pieza: id, p_url: url, p_nota: nota || '' })); },
    async listoParaRevisar(id) { ok(await sb.rpc('listo_para_revisar', { p_pieza: id })); },
    async corregir(id, lista) { ok(await sb.rpc('corregir', { p_pieza: id, p_lista: lista })); },
    async volverAEditar(id) { ok(await sb.rpc('volver_a_editar', { p_pieza: id })); },   // parte 18
    async marcarCorreccion(corrId, hecha) { ok(await sb.rpc('marcar_correccion', { p_correccion: corrId, p_hecha: !!hecha })); },
    async aprobar(id) {
      const abiertas = ok(await sb.from('correcciones').select('id').eq('pieza_id', id).eq('hecha', false)) || [];
      ok(await sb.rpc('aprobar', { p_pieza: id }));
      // Lo que quedaba sin marcar se cierra al aprobar («no hizo falta»): marcar_correccion apunta quién y cuándo
      await Promise.all(abiertas.map(c => sb.rpc('marcar_correccion', { p_correccion: c.id, p_hecha: true }).then(ok)));
    },
    async mandarAEditar(id, { estilo, indicaciones } = {}) { ok(await sb.rpc('mandar_a_editar', { p_pieza: id, p_estilo: estilo || null, p_indicaciones: indicaciones == null ? null : indicaciones })); },
    async cancelarEdicion(id) { ok(await sb.rpc('cancelar_edicion', { p_pieza: id })); },
    async ordenarCola(esp, ids) { ok(await sb.rpc('ordenar_cola', { p_espacio: esp, p_orden: ids })); },
    async moverEnCola(id, a) { return ok(await sb.rpc('mover_en_cola', { p_pieza: id, p_a: a })); },   // parte 19
    // `clave`: el identificador del mensaje lo pone la app. Si se repite porque se perdió la respuesta, la base no lo guarda dos veces
    async enviarMensaje(id, texto, { aClaude = false, clave } = {}) {
      texto = String(texto || '').trim(); if (!texto) return;
      unaVez(clave, await sb.from('mensajes').insert({ ...(clave ? { id: clave } : {}), pieza_id: id, autor_id: yoId, texto, a_claude: !!aClaude, claude_estado: aClaude ? 'pendiente' : null }));
    },
    async chatGeneral(esp) {
      return (ok(await sb.from('mensajes').select('*').eq('espacio_id', esp).is('pieza_id', null).order('creado', { ascending: false }).limit(200)) || []).reverse();
    },
    async enviarGeneral(esp, texto, { aClaude = true, clave } = {}) {
      texto = String(texto || '').trim(); if (!texto) return;
      unaVez(clave, await sb.from('mensajes').insert({ ...(clave ? { id: clave } : {}), espacio_id: esp, pieza_id: null, autor_id: yoId, texto, a_claude: !!aClaude, claude_estado: aClaude ? 'pendiente' : null }));
    },
    async reintentarClaude(msgId) { ok(await sb.rpc('reintentar_claude', { p_mensaje: msgId })); },
    async rellenarSemana(esp, lunes, canal = null) { return ok(await sb.rpc('rellenar_semana', { p_espacio: esp, p_lunes: lunes, p_canal: canal || null })); },
  };
  // La sesión se ha cerrado sin que nadie pulse «Salir» (caducada, o cerrada en otro sitio): la app lo dice (alCaducar)
  if (sb.auth.onAuthStateChange) sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && !motor.saliendo && yoId && motor.alCaducar) setTimeout(() => motor.alCaducar(), 0); });
  return motor;
}

export function crearDatos() {
  const cfg = window.ESTUDIO_CONFIG || {};
  if (cfg.url && cfg.clave_publica) {
    if (!window.supabase) throw new Error('No se ha podido cargar la conexión con el servidor. Comprueba la conexión y vuelve a abrir la app.');
    return motorSupabase(cfg);
  }
  return motorDemo();
}

// Función «editor» (editor automático instalable, fase A, 0.14.0): la única puerta del programa que cada persona instala en
// su ordenador. JS sencillo (sin TypeScript) para probarlo sin red con Node: pruebas/editor_funcion_prueba.mjs.
//
// Cómo habla el editor con ella: POST con JSON { accion, ... } y su token de editor en «Authorization: Bearer ested_…».
// Solo «canjear» va sin token: cambia el código de un solo uso de la app por el token de ese ordenador (sale una vez).
// Aquí se usa la clave de servicio, que se queda en Supabase: el editor nunca la ve. Cada acción llama a una función de la
// parte 17 que comprueba la huella del token y que la pieza está encargada a SU editor (o es de un espacio suyo).
// La función no guarda ni enseña el token en ningún registro.

export const VERSION_EDITOR_FUNCION = '0.24.0';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^ested_[0-9a-f]{64}$/;
const SISTEMAS = ['mac', 'windows', 'linux'];
const CUBO_PREVIAS = 'previas', CUBO_EJEMPLOS = 'estilos-ejemplos';

class Mal extends Error { constructor(m, estado = 400) { super(m); this.estado = estado; } }
const texto = (v, max, nombre, { opcional = false } = {}) => {
  if (v == null || v === '') { if (opcional) return null; throw new Mal(`Falta «${nombre}».`); }
  if (typeof v !== 'string' || v.length > max) throw new Mal(`«${nombre}» no vale.`);
  return v;
};
const pieza = v => { if (!UUID.test(String(v || ''))) throw new Mal('«pieza» tiene que ser un id.'); return v; };

// Cada acción: qué función de la parte 17 llama y con qué
export const ACCIONES = {
  latido: a => ['editor_latido', { p_sistema: SISTEMAS.includes(a.sistema) ? a.sistema : null }],
  cola: () => ['editor_cola', {}],
  candidatas: () => ['editor_candidatas', {}],
  recoger: a => ['editor_recoger', { p_pieza: pieza(a.pieza), p_ruta: texto(a.ruta, 500, 'ruta') }],
  subido: a => {   // parte 29: lo que llega a su carpeta de brutos, a ConteniOS
    if (!['reel', 'largo'].includes(a.formato)) throw new Mal('«formato»: reel o largo.');
    return ['editor_subido', { p_clave: texto(a.clave, 32, 'clave'), p_titulo: texto(a.titulo, 200, 'titulo'), p_formato: a.formato, p_pieza: a.pieza == null ? null : pieza(a.pieza) }];
  },
  empezar: a => ['editor_empezar', { p_pieza: pieza(a.pieza), p_version: texto(a.version, 10, 'version', { opcional: true }) }],
  paso: a => ['editor_paso', { p_pieza: pieza(a.pieza), p_texto: texto(a.texto, 300, 'texto') }],
  fin: a => {
    if (!['hecho', 'dudas', 'espera', 'error'].includes(a.resultado)) throw new Mal('«resultado»: hecho, dudas, espera o error.');
    const url = texto(a.url, 2000, 'url', { opcional: true });
    if (url && !/^https:\/\//i.test(url)) throw new Mal('El enlace del editado tiene que empezar por https://');
    return ['editor_fin', { p_pieza: pieza(a.pieza), p_resultado: a.resultado, p_dudas: texto(a.dudas, 4000, 'dudas', { opcional: true }) || '', p_url: url, p_nota: texto(a.nota, 300, 'nota', { opcional: true }) || '' }];
  },
  // parte 35: los enlaces de Drive, cuando Drive ya los sabe
  enlaces: a => {
    if (a.otros != null && (!Array.isArray(a.otros) || a.otros.length > 3)) throw new Mal('«otros» no vale.');
    return ['editor_enlaces', { p_pieza: pieza(a.pieza), p_bruto: texto(a.bruto, 1000, 'bruto', { opcional: true }) || null, p_editado: texto(a.editado, 1000, 'editado', { opcional: true }) || null,
      p_otros: (a.otros || []).map(x => ({ para: texto(x && x.para, 40, 'para'), url: texto(x && x.url, 1000, 'url') })) }];
  },
  sigue: a => ['editor_sigue', { p_pieza: pieza(a.pieza) }],   // parte 34: ¿la han cancelado?
  previa: a => ['editor_previa', { p_pieza: pieza(a.pieza) }],
  estilo: a => ['editor_estilo', { p_pieza: pieza(a.pieza), ...(a.elegido == null ? {} : { p_elegido: texto(a.elegido, 80, 'elegido') }) }],   // parte 17b: con qué estilo se edita (de la fila del Estudio)
  // parte 31: el título, la ficha y la vista previa del bruto de lo que se sube
  ficha: a => {
    const f = a.ficha || {}, op = (k, n) => texto(f[k], n, k, { opcional: true }) || '';
    return ['editor_ficha', { p_pieza: pieza(a.pieza), p_antes: texto(a.antes, 200, 'antes'), p_ficha: { titulo: op('titulo', 120), idea: op('idea', 2000), gancho: op('gancho', 1000), desarrollo: op('desarrollo', 6000), cta: op('cta', 1000), rehacer: f.rehacer === true } }];
  },
  previa_bruto: a => ['editor_previa_bruto', { p_pieza: pieza(a.pieza) }],
  previa_bruto_lista: a => ['editor_previa_bruto_lista', { p_pieza: pieza(a.pieza), p_ruta: texto(a.ruta, 300, 'ruta'), p_seg: Number(a.seg) >= 0 && Number(a.seg) < 86400 ? Number(a.seg) : null }],
  // parte 32: los vídeos de ejemplo de sus estilos
  ejemplo: a => ['editor_ejemplo', { p_clave: texto(a.clave, 80, 'clave', { opcional: true }), p_pieza: a.pieza == null ? null : pieza(a.pieza) }],
  ejemplo_listo: a => ['editor_ejemplo_listo', { p_clave: texto(a.clave, 40, 'clave'), p_video: texto(a.video, 300, 'video'), p_poster: texto(a.poster, 300, 'poster'), p_titulo: texto(a.titulo, 200, 'titulo', { opcional: true }) || '',
    p_pieza: a.pieza == null ? null : pieza(a.pieza), p_bytes: Number.isInteger(a.bytes) && a.bytes >= 0 && a.bytes < 6e6 ? a.bytes : 0 }],
  // parte 30: los estilos de su espacio y lo que aprende de las correcciones
  aprender: a => {
    if (!Array.isArray(a.reglas) || a.reglas.length > 2) throw new Mal('«reglas» no vale.');
    return ['editor_aprender', { p_pieza: pieza(a.pieza), p_reglas: a.reglas.map(r => ({ texto: texto(r && r.texto, 300, 'texto'), cita: texto(r && r.cita, 300, 'cita') })) }];
  },
  estilo_importar: a => {
    const e = a.estilo || {};
    return ['editor_estilo_importar', { p_estilo: { nombre: texto(e.nombre, 60, 'nombre'), formato: texto(e.formato, 10, 'formato'), descripcion: texto(e.descripcion, 2000, 'descripcion'), cuando: texto(e.cuando, 2000, 'cuando', { opcional: true }) || '', montaje: texto(e.montaje, 30000, 'montaje') } }];
  },
  estilo_pedido: () => ['editor_estilo_pedido', {}],
  estilo_paso: a => ['editor_estilo_paso', { p_peticion: pieza(a.peticion), p_texto: texto(a.texto, 300, 'texto') }],
  estilo_fin: a => {
    if (a.estilo != null && (typeof a.estilo !== 'object' || Array.isArray(a.estilo))) throw new Mal('«estilo» no vale.');
    return ['editor_estilo_fin', { p_peticion: pieza(a.peticion), p_estilo: a.estilo ?? null, p_error: texto(a.error, 1000, 'error', { opcional: true }) || '' }];
  },
  previa_lista: a => {
    if (!['corte', 'montaje', 'final'].includes(a.tipo || 'final')) throw new Mal('«tipo»: corte, montaje o final.');
    const seg = a.seg == null ? null : Number(a.seg);
    if (seg != null && !(seg >= 0 && seg < 86400)) throw new Mal('«seg» no vale.');
    return ['editor_previa_lista', { p_pieza: pieza(a.pieza), p_ruta: texto(a.ruta, 300, 'ruta'), p_tipo: a.tipo || 'final', p_seg: seg }];
  },
};

const respuesta = (estado, cuerpo) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
// Los errores de la base: el texto de la función (en castellano y sin datos internos); el token que no vale, 401
function deBase(error) {
  const m = String((error && error.message) || error || '');
  if (error && (error.code === '28000' || /Token de editor no válido|ya no tiene permiso/.test(m))) return new Mal(m.replace(/^.*?(Token|Este ordenador)/, '$1').slice(0, 200), 401);
  if (/Sin permiso|42501|permission denied/i.test(m) || (error && error.code === '42501')) return new Mal(/Sin permiso: (.+)/.test(m) ? 'Sin permiso: ' + m.match(/Sin permiso: (.+)/)[1].slice(0, 160) : 'Sin permiso.', 403);
  return new Mal(/^[A-ZÁÉÍÓÚÑ¿][^\n]{3,200}$/.test(m) ? m : 'No se ha podido.', 400);
}

// La petición entera. `sb` es un cliente de Supabase con la clave de servicio (en la función) o uno de mentira (en las pruebas).
export async function manejar(req, sb) {
  try {
    if (req.method !== 'POST') return respuesta(405, { error: 'Solo POST.' });
    const crudo = await req.text();
    if (crudo.length > 64000) throw new Mal('Demasiado grande.', 413);
    let a; try { a = JSON.parse(crudo || '{}'); } catch (e) { throw new Mal('El cuerpo tiene que ser JSON.'); }
    if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Mal('El cuerpo tiene que ser un objeto JSON.');
    if (a.accion === 'canjear') {
      const codigo = texto(a.codigo, 20, 'codigo');
      // de dónde viene (para el límite de intentos fallidos; en la base solo queda su huella)
      const origen = String(req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || '').split(',')[0].trim().slice(0, 64) || null;
      const { data, error } = await sb.rpc('editor_canjear', { p_codigo: codigo, p_nombre: texto(a.nombre, 80, 'nombre', { opcional: true }) || 'Mi ordenador', p_sistema: SISTEMAS.includes(a.sistema) ? a.sistema : 'mac', p_origen: origen });
      if (error) throw deBase(error);
      if (data && data.error) throw new Mal(String(data.error).slice(0, 200), /Demasiados/.test(data.error) ? 429 : 400);
      return respuesta(200, { ok: true, datos: data });
    }
    const token = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!TOKEN.test(token)) throw new Mal('Falta el token de este ordenador (o no vale): vuelve a instalarlo desde la app.', 401);
    const fn = ACCIONES[a.accion];
    if (!fn) throw new Mal(`No conozco la acción «${String(a.accion || '').slice(0, 30)}».`);
    const [rpc, args] = fn(a);
    const { data, error } = await sb.rpc(rpc, { p_token: token, ...args });
    if (error) throw deBase(error);
    if (a.accion === 'previa' || a.accion === 'previa_bruto') {   // la subida firmada a esa ruta del cubo de previas (solo esa ruta, durante 2 h)
      const { data: s, error: e2 } = await sb.storage.from(CUBO_PREVIAS).createSignedUploadUrl(data.ruta);
      if (e2 || !s) throw new Mal('No se ha podido preparar la subida de la vista previa.', 500);
      return respuesta(200, { ok: true, datos: { ruta: data.ruta, subida: s.signedUrl, token_subida: s.token } });
    }
    if (a.accion === 'ejemplo' && data) {   // dos subidas firmadas, solo a esas dos rutas del cubo de ejemplos
      const c = sb.storage.from(CUBO_EJEMPLOS), v = await c.createSignedUploadUrl(data.video), j = await c.createSignedUploadUrl(data.poster);
      if (v.error || j.error) throw new Mal('No se ha podido preparar la subida del ejemplo.', 500);
      return respuesta(200, { ok: true, datos: { ...data, subida_video: v.data.signedUrl, subida_poster: j.data.signedUrl } });
    }
    if (a.accion === 'ejemplo_listo' && data && (data.quitar || []).length) await sb.storage.from(CUBO_EJEMPLOS).remove(data.quitar).catch(() => {});
    if ((a.accion === 'previa_lista' || a.accion === 'previa_bruto_lista') && data && data.anterior) {   // solo la última previa de cada pieza
      await sb.storage.from(CUBO_PREVIAS).remove([data.anterior]).catch(() => {});
    }
    return respuesta(200, { ok: true, datos: data ?? null });
  } catch (e) {
    if (e instanceof Mal) return respuesta(e.estado, { error: e.message });
    return respuesta(500, { error: 'Algo ha fallado en ConteniOS.' });
  }
}

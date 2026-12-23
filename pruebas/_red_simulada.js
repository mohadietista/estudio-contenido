// Supabase de mentira DENTRO del navegador (0.20.0), para medir y probar la app con el motor de verdad: la biblioteca de Supabase
// y todo el código de la app son los reales; solo se cambian `fetch` (la API y Storage) y `WebSocket` (el tiempo real).
// Lo inyecta pruebas/_banco.mjs antes de cargar la página. No sale nada a internet.
// Desde la prueba: __red.espera (ms por consulta), __red.modo ('ok' | 'cortada' | 'colgada'), __red.falla (regex de lo que
// contesta con error), __red.perdida (regex de lo que se hace pero pierde la respuesta), __red.avisar(tabla, tipo, fila) (un aviso de tiempo real) y __red.log (lo que se ha pedido).
(() => {
  const B = JSON.parse(document.currentScript ? '{}' : (globalThis.__BANCO || '{}')), db = B.db;
  const yo = B.yo, SES = 'sb-' + location.hostname.split('.')[0] + '-auth-token';
  if (!db || window.top !== window.self || !/^http/.test(location.protocol)) return;
  const guardado = sessionStorage.getItem('__banco_db'); if (guardado) { try { Object.assign(db, JSON.parse(guardado)); } catch (e) { /* da igual */ } }
  const R = window.__red = { db, espera: B.espera ?? 300, modo: 'ok', falla: null, perdida: null, log: [], sockets: [],
    guardar() { try { sessionStorage.setItem('__banco_db', JSON.stringify(db)); } catch (e) { /* da igual */ } } };
  if (yo && !B.sinSesion) {
    const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const u = db.usuarios.find(x => x.id === yo), exp = Math.floor(Date.now() / 1000) + 36000;
    localStorage.setItem(SES, JSON.stringify({ access_token: `${b64({ alg: 'none' })}.${b64({ sub: yo, exp })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: exp, user: { id: yo, email: u.email, aud: 'authenticated' } }));
  }
  const json = (x, status = 200) => new Response(x === undefined ? '' : JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
  const valor = t => t === 'null' ? null : t === 'true' ? true : t === 'false' ? false : t;
  const cumple = (fila, k, cond) => {
    let no = false; if (cond.startsWith('not.')) { no = true; cond = cond.slice(4); }
    const i = cond.indexOf('.'), op = cond.slice(0, i), v = cond.slice(i + 1), x = fila[k];
    const r = op === 'eq' ? String(x) === v : op === 'is' ? (x ?? null) === valor(v) : op === 'in' ? v.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(x)) : op === 'gte' ? String(x) >= v : true;
    return no ? !r : r;
  };
  const tabla = t => t === 'perfiles' ? db.usuarios : t === 'editor_latido' ? db.editor_estado.map(e => ({ espacio_id: e.espacio_id, latido: new Date().toISOString() })) : (db[t] = db[t] || []);
  const miRol = e => (db.miembros.find(m => m.espacio_id === e && m.usuario_id === yo) || {}).rol;
  const RPC = {
    mis_permisos: a => { const m = db.miembros.find(x => x.espacio_id === a.p_espacio && x.usuario_id === yo); return m ? m.permisos : {}; },
    calendario: a => db.piezas.filter(p => p.espacio_id === a.p_espacio && !p.borrado && p.fecha && p.fecha >= a.p_desde && p.fecha <= a.p_hasta)
      .map(({ id, titulo, formato, fase, fecha, hora, redes, asignado_a, asignado_claude, canal_id }) => ({ id, titulo, formato, fase, fecha, hora, redes, asignado_a, asignado_claude, canal_id, puede_abrir: true, puede_mover: true })),
    editores_auto_del_espacio: a => a.p_espacio === 'esp-otro' ? [] : [{ usuario_id: 'u-moha', nombre: 'Editor automático', persona: 'Moha', activo: true, instalado: false }],
    // parte 25 (con B.sinParte25, como si no estuviera pasada)
    que_funciona: a => { const e = a.p_espacio !== 'esp-otro'; return { editor: e, claude: db.editor_estado.some(x => x.espacio_id === a.p_espacio), metricas: db.metricas_cuenta.some(x => x.espacio_id === a.p_espacio) }; },
    puedo_crear_espacio: () => db.miembros.some(m => m.usuario_id === yo && m.rol === 'dueno'),
    cambiar_mi_nombre: a => { db.usuarios.find(u => u.id === yo).nombre = a.p_nombre; db.miembros.forEach(m => { if (m.usuario_id === yo) m.nombre = a.p_nombre; }); return a.p_nombre; },
    guardar_campo: a => { const p = db.piezas.find(x => x.id === a.p_pieza), v = x => x == null || x === '' || (Array.isArray(x) && !x.length) ? null : x, igual = (x, y) => JSON.stringify(v(x)) === JSON.stringify(v(y)); if (igual(p[a.p_campo], a.p_valor)) return { ok: true }; if (!a.p_bases.some(b => igual(b, p[a.p_campo]))) return { choque: p[a.p_campo] ?? null }; p[a.p_campo] = a.p_valor; return { ok: true }; },
    invitar: a => { db.miembros.push({ id: 'inv-' + db.miembros.length, espacio_id: a.p_espacio, usuario_id: null, email: a.p_email, nombre: a.p_nombre || a.p_email, rol: a.p_rol, permisos: {} }); },
    cambiar_rol: a => { db.miembros.find(m => m.id === a.p_miembro).rol = a.p_rol; },
    invitaciones_pendientes: () => [], mi_editor_de_siempre: () => ({ latido: new Date().toISOString() }),
    mover_pieza: a => { const p = db.piezas.find(x => x.id === a.p_pieza); if (a.p_cambiar_fecha) p.fecha = a.p_fecha; if (a.p_cambiar_hora) p.hora = a.p_hora; },
    marcar_correccion: a => { const c = db.correcciones.find(x => x.id === a.p_correccion); c.hecha = a.p_hecha; c.hecha_por = a.p_hecha ? yo : null; },
    mandar_a_editar: a => { const p = db.piezas.find(x => x.id === a.p_pieza); if (a.p_indicaciones != null) p.indicaciones = a.p_indicaciones; Object.assign(p, { editar: 'pedido', asignado_claude: true, asignado_a: null, fase: 'editando' }); R.mandada = a.p_indicaciones; },
    aprobar: a => { const p = db.piezas.find(x => x.id === a.p_pieza); p.fase = 'listo'; if (p.editar) p.editar = 'aprobado'; },
    asignar: a => { const p = db.piezas.find(x => x.id === a.p_pieza); p.asignado_a = a.p_usuario; p.asignado_claude = a.p_claude; },
    a_la_papelera: a => { db.piezas.find(x => x.id === a.p_pieza).borrado = new Date().toISOString(); }, sacar_de_papelera: a => { db.piezas.find(x => x.id === a.p_pieza).borrado = null; },
    corregir: a => { const p = db.piezas.find(x => x.id === a.p_pieza); a.p_lista.forEach(c => db.correcciones.push({ id: crypto.randomUUID(), pieza_id: p.id, espacio_id: p.espacio_id, version: p.version_actual, autor_id: yo, hecha: false, creado: new Date().toISOString(), ...c })); p.fase = 'editando'; },
  };
  function contesta(url, opc) {
    const u = new URL(url, location.href), m = (opc.method || 'GET').toUpperCase(), cuerpo = opc.body && typeof opc.body === 'string' ? JSON.parse(opc.body) : null;
    const nombre = `${m} ${u.pathname.replace(/^\/(rest|storage|auth)\/v1/, '')}`; R.log.push({ t: performance.now(), nombre, busca: u.search });
    if (R.falla && R.falla.test(nombre)) return json({ message: 'No se puede: respuesta de prueba', code: 'P0001' }, 400);
    if (u.pathname.startsWith('/auth/')) return R.auth ? json(R.auth, R.auth.code || 400) : json({}, 200);
    if (u.pathname.startsWith('/storage/')) {
      const cubo = u.pathname.split('/')[6]; R.firma = (R.firma || 0) + 1;
      if (cuerpo && cuerpo.paths) return json(cuerpo.paths.map(p => ({ path: p, signedURL: `/object/sign/${cubo}/${p}?token=t${R.firma}`, error: null })));
      return json({ signedURL: `/object/sign/${u.pathname.split('/').slice(6).join('/')}?token=t${R.firma}` });
    }
    const t = u.pathname.replace('/rest/v1/', '');
    if (B.sinParte25 && /^rpc\/(que_funciona|puedo_crear_espacio|cambiar_mi_nombre|guardar_campo)$/.test(t)) return json({ code: 'PGRST202', message: 'Could not find the function' }, 404);
    if (t.startsWith('rpc/')) { const f = RPC[t.slice(4)]; const r = f ? f(cuerpo || {}) : null; if (f) R.guardar(); return json(r === undefined ? null : r); }
    const filtros = [...u.searchParams].filter(([k]) => !['select', 'order', 'limit', 'offset', 'columns'].includes(k));
    let filas = tabla(t).filter(f => filtros.every(([k, v]) => cumple(f, k, v)));
    const aceptaUna = /pgrst\.object/.test(new Headers(opc.headers || {}).get('accept') || '');
    if (m === 'POST' && cuerpo && cuerpo.id && tabla(t).some(f => f.id === cuerpo.id)) return json({ code: '23505', message: 'duplicate key value violates unique constraint' }, 409);
    if (m === 'POST') { const x = { id: crypto.randomUUID(), creado: new Date().toISOString(), de_claude: false, espacio_id: (db.piezas.find(p => p.id === (cuerpo || {}).pieza_id) || {}).espacio_id, ...cuerpo }; tabla(t).push(x); R.guardar(); return json(x, 201); }
    if (m === 'PATCH') { filas.forEach(f => Object.assign(f, cuerpo)); R.guardar(); return json(aceptaUna ? filas[0] : filas); }
    if (t === 'miembros' && /espacios/.test(u.searchParams.get('select') || '')) filas = filas.map(f => ({ rol: f.rol, espacios: db.espacios.find(e => e.id === f.espacio_id) }));
    for (const o of (u.searchParams.get('order') || '').split(',').filter(Boolean).reverse()) { const [c, d] = o.split('.'); filas = [...filas].sort((a, b) => (d === 'desc' ? -1 : 1) * (String(a[c] ?? '').localeCompare(String(b[c] ?? ''), undefined, { numeric: true }))); }
    const lim = +u.searchParams.get('limit'); if (lim) filas = filas.slice(0, lim);
    if (aceptaUna) return filas.length ? json(filas[0]) : json({ code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
    return json(filas);
  }
  R.vuelo = 0;   // cuántas consultas van de camino
  R.tarda = [];   // [regex sobre «MÉTODO url», ms]: el servidor lo lee ya, pero la respuesta tarda
  const deVerdad = window.fetch.bind(window);
  window.fetch = (pide, opc = {}) => {
    const url = typeof pide === 'string' ? pide : pide.url || String(pide);
    if (!/\/(rest|auth)\/v1\/|\/storage\/v1\/object\/sign/.test(url)) return deVerdad(pide, opc);
    R.vuelo++; return new Promise((ok, mal) => {
      const s = opc.signal, aborta = () => mal(new DOMException('The operation was aborted.', 'AbortError'));
      if (s) { if (s.aborted) return aborta(); s.addEventListener('abort', aborta, { once: true }); }
      if (R.modo === 'cortada') return setTimeout(() => mal(new TypeError('Failed to fetch')), 20);
      if (R.modo === 'colgada') return;
      setTimeout(() => { if (R.modo === 'cortada') return mal(new TypeError('Failed to fetch')); try { const r = contesta(url, opc); if (R.perdida && R.perdida.test(R.log.at(-1).nombre)) return mal(new TypeError('Failed to fetch')); const t = R.tarda.find(x => x[0].test(`${opc.method || 'GET'} ${url}`)); if (t) setTimeout(() => ok(r), t[1]); else ok(r); } catch (e) { mal(e); } }, R.espera);
    }).finally(() => { R.vuelo--; });
  };
  // El tiempo real: el protocolo de los canales de Phoenix, lo justo para unirse y recibir filas
  window.WebSocket = class {
    constructor(url) { this.url = url; this.readyState = 0; this.temas = new Map(); R.sockets.push(this); setTimeout(() => { this.readyState = 1; if (this.onopen) this.onopen({}); }, 5); }
    send(t) {
      const m = JSON.parse(t); let r = {};
      if (m.event === 'phx_join') { const cs = ((m.payload.config || {}).postgres_changes || []).map((c, i) => ({ id: i + 1, ...c })); this.temas.set(m.topic, cs); r = { postgres_changes: cs }; }
      if (m.event === 'phx_leave') this.temas.delete(m.topic);
      setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: r } }) }), 5);
    }
    close() { this.readyState = 3; if (this.onclose) this.onclose({ code: 1000 }); }
    addEventListener() {} removeEventListener() {}
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  R.avisar = (nombre, tipo, fila) => { let n = 0; for (const s of R.sockets) for (const [topic, cs] of s.temas) for (const c of cs) if (c.table === nombre && s.onmessage) { n++;
    s.onmessage({ data: JSON.stringify({ topic, event: 'postgres_changes', ref: null, payload: { ids: [c.id], data: { schema: 'public', table: nombre, commit_timestamp: new Date().toISOString(), type: tipo, columns: [], record: tipo === 'DELETE' ? {} : fila, old_record: tipo === 'INSERT' ? {} : { id: fila.id }, errors: null } } }) }); } return n; };
  void miRol;
})();

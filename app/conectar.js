// Página de consentimiento del conector (fase 3, 0.9.0): la abre Supabase Auth cuando una IA (Claude, ChatGPT…) pide usar el
// Estudio con la cuenta de una persona. Aquí la persona entra (correo y código, como en la app), ve QUÉ IA pide entrar y con
// qué cuenta, y dice Permitir o No. Diseño: docs/CONECTOR.md §3.
// En el modo de prueba (config.js vacío) enseña una petición inventada y no conecta nada.
// Sin probar contra Supabase todavía: es el paso 0 de CONECTOR.md (necesita activar el servidor OAuth y una versión de
// supabase-js con `auth.oauth`; la de vendor/ puede no traerla: entonces se usan las rutas REST, ver `oauthApi`).

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROL_TXT = { dueno: 'dueño', editor: 'editor', colaborador: 'colaborador' };

// Lo que se pinta: una función pura (la prueba la llama sin navegador)
export function paginaConsentimiento({ paso, cliente, usuario, espacios = [], error = '', demo = false }) {
  const cab = `<div class="entrar conectar"><h1>Conectar tu IA a ConteniOS</h1>${demo ? '<p class="aviso info">Modo de prueba: esta petición es inventada y no se conecta nada.</p>' : ''}`;
  const err = error ? `<p class="aviso warn" role="alert">${esc(error)}</p>` : '';
  if (paso === 'correo') return `${cab}<p class="muted">Entra con tu cuenta de ConteniOS para dar permiso.</p>${err}
    <label class="f">Tu correo<input class="inp" id="c-correo" type="email" autocomplete="email" inputmode="email"></label>
    <div class="botonera"><button class="btn primary" id="c-enviar">Enviarme el código</button></div></div>`;
  if (paso === 'codigo') return `${cab}<p class="muted">Te hemos mandado un código al correo. Escríbelo aquí.</p>${err}
    <label class="f">Código<input class="inp" id="c-codigo" inputmode="numeric" autocomplete="one-time-code"></label>
    <div class="botonera"><button class="btn primary" id="c-entrar">Entrar</button></div></div>`;
  if (paso === 'pedir') {
    const nombre = (cliente && (cliente.name || cliente.client_name)) || 'Una aplicación';
    return `${cab}${err}<p><b>${esc(nombre)}</b> quiere usar ConteniOS con tu cuenta <b>${esc(usuario && usuario.email)}</b>.</p>
      <p class="muted">Podrá hacer lo mismo que tú en la app, con tus permisos y en tus espacios:</p>
      <ul class="c-esp">${espacios.length ? espacios.map(e => `<li>${esc(e.nombre)} · ${esc(ROL_TXT[e.rol] || e.rol)}</li>`).join('') : '<li>Todavía no perteneces a ningún espacio.</li>'}</ul>
      <p class="help">Nunca podrá borrar (como mucho, mandar a la papelera), publicar en redes, escribir a nadie ni tocar el equipo o los permisos. Puedes quitarle el permiso cuando quieras desde tu IA o en Ajustes de ConteniOS.</p>
      <div class="botonera"><button class="btn primary" id="c-permitir">Permitir</button><button class="btn ghost" id="c-denegar">No permitir</button></div></div>`;
  }
  if (paso === 'hecho') return `${cab}<p>Listo. Vuelve a tu IA: ya puede usar ConteniOS con tu cuenta.</p></div>`;
  if (paso === 'denegado') return `${cab}<p>No se ha conectado nada. Puedes cerrar esta ventana.</p></div>`;
  return `${cab}${err || '<p class="aviso warn">Falta la petición de tu IA. Vuelve a ella y pulsa «Conectar» otra vez.</p>'}</div>`;
}

// Las llamadas del consentimiento: las de supabase-js si las trae; si no, las rutas REST de Supabase Auth (a comprobar en el paso 0)
export function oauthApi(sb, cfg) {
  if (sb.auth.oauth) return sb.auth.oauth;
  const llamar = async (metodo, ruta, cuerpo) => {
    const { data } = await sb.auth.getSession();
    const r = await fetch(`${cfg.url}/auth/v1${ruta}`, { method: metodo, headers: { apikey: cfg.clave_publica, Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { data: j, error: null } : { data: null, error: { message: j.msg || j.message || r.statusText } };
  };
  return {
    getAuthorizationDetails: id => llamar('GET', `/oauth/authorizations/${encodeURIComponent(id)}`),
    approveAuthorization: id => llamar('POST', `/oauth/authorizations/${encodeURIComponent(id)}/consent`, { action: 'approve' }),
    denyAuthorization: id => llamar('POST', `/oauth/authorizations/${encodeURIComponent(id)}/consent`, { action: 'deny' }),
  };
}

async function arrancar() {
  const app = document.getElementById('app');
  if (window.top !== window.self) { app.innerHTML = '<div class="entrar"><p>Esta página no se puede abrir dentro de otra.</p></div>'; return; }
  const pintar = (o, alPintar) => { app.innerHTML = paginaConsentimiento(o); if (alPintar) alPintar(); };
  const id = new URLSearchParams(location.search).get('authorization_id');
  const cfg = window.ESTUDIO_CONFIG || {};
  if (!cfg.url) {   // modo de prueba
    const listo = () => { document.getElementById('c-permitir').onclick = () => pintar({ paso: 'hecho', demo: true }); document.getElementById('c-denegar').onclick = () => pintar({ paso: 'denegado', demo: true }); };
    return pintar({ paso: 'pedir', demo: true, cliente: { name: 'Claude' }, usuario: { email: 'moha@demo.test' }, espacios: [{ nombre: '@mohadietista', rol: 'dueno' }] }, listo);
  }
  if (!id) return pintar({ paso: 'sin-peticion' });
  const sb = window.supabase.createClient(cfg.url, cfg.clave_publica, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } });
  const api = oauthApi(sb, cfg);
  const pedir = async () => {
    const { data: s } = await sb.auth.getSession();
    if (!s.session) return pedirCorreo();
    const { data: det, error } = await api.getAuthorizationDetails(id);
    if (error) return pintar({ paso: 'sin-peticion', error: 'Esta petición ya no vale (caduca a los 10 minutos). Vuelve a tu IA y pulsa «Conectar» otra vez.' });
    if (det && det.redirect_url && !det.authorization_id && !det.client) { location.href = det.redirect_url; return; }   // ya dio permiso antes
    const { data: filas } = await sb.from('miembros').select('rol, espacios(nombre)').eq('usuario_id', s.session.user.id);
    pintar({ paso: 'pedir', cliente: det.client, usuario: s.session.user, espacios: (filas || []).filter(f => f.espacios).map(f => ({ nombre: f.espacios.nombre, rol: f.rol })) }, () => {
      document.getElementById('c-permitir').onclick = async () => { const { data, error: e } = await api.approveAuthorization(id); if (e) return pintar({ paso: 'pedir', error: e.message }); pintar({ paso: 'hecho' }); location.href = data.redirect_url || data.redirect_to; };
      document.getElementById('c-denegar').onclick = async () => { const { data } = await api.denyAuthorization(id); pintar({ paso: 'denegado' }); if (data && (data.redirect_url || data.redirect_to)) location.href = data.redirect_url || data.redirect_to; };
    });
  };
  let correo = '';
  const pedirCorreo = (error) => pintar({ paso: 'correo', error }, () => {
    document.getElementById('c-enviar').onclick = async () => {
      correo = document.getElementById('c-correo').value.trim().toLowerCase();
      const { error: e } = await sb.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false } });
      if (e) return pedirCorreo('No hemos podido mandar el código: ' + e.message);
      pintar({ paso: 'codigo' }, () => { document.getElementById('c-entrar').onclick = async () => {
        const { error: e2 } = await sb.auth.verifyOtp({ email: correo, token: document.getElementById('c-codigo').value.replace(/\D/g, ''), type: 'email' });
        if (e2) return pintar({ paso: 'codigo', error: 'Ese código no vale o ha caducado.' });
        pedir();
      }; });
    };
  });
  pedir();
}

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('app')) arrancar();

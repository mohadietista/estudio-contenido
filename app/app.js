// ConteniOS (antes «Estudio de contenido») · interfaz. Una sola app para todos los roles: lo que se ve depende del rol en el espacio.
import { crearDatos, FASES, FORMATOS, REDES, ROLES, PERMISOS, PLATAFORMAS, COLORES_CANAL, ordenCola, faltaEn, teToca, esperaGancho, archivoGancho, faseAntes, hoyIso, sumarDias, lunesDe, borrarLocal, SinPermiso, SinRed } from './datos.js?v=0.30.0';
import { ico, redIco } from './iconos.js?v=0.30.0';
import { crearBorradores, igual } from './borradores.js?v=0.30.0';
import { crearMemoria } from './memoria.js?v=0.30.0';
import { repintar, soltarHtml } from './repintar.js?v=0.30.0';

export const VERSION = '0.30.0';
let datos = null, errorArranque = null;
try { datos = crearDatos(); } catch (e) { errorArranque = e; }
const S = { yo: null, espacios: [], esp: null, miembros: [], piezas: [], canales: [], filtro: '', perm: {}, cal: { modo: 'semana', ref: hoyIso() }, vt: {}, quitarOyente: null };
// 0.20.0 · lo último que se sabe de cada consulta (memoria.js). Cuando algo cambia detrás, se repinta solo lo que cambia
const mem = crearMemoria({ alCambiar: (k, primera) => { if (!primera || DETRAS.test(k)) avisaCambio(); },
  // ya no existe o ya no se puede ver: fuera de la memoria, de las listas y de lo guardado en el dispositivo; la pantalla lo dice
  esFin: e => e instanceof SinPermiso, alPerder: k => { const id = (/^pieza:(.+)$/.exec(k) || [])[1]; if (id) { mem.olvidar(new RegExp(`^(edicion|clips|carr):${id}$`)); tocada(id); componer(); ponerPiezas(S.base.filter(x => x.id !== id)); guardarFoto(); } avisaCambio(); } });
const DETRAS = /^(ejemplos|refsEstilos|papelera|sobremi|ordenadores|desiempre|invitaciones|editor)$/;   // lo que se pinta sin esperar
let tCambio; const avisaCambio = () => { clearTimeout(tCambio); tCambio = setTimeout(() => render(true, true), 16); };
window.__estudio = { datos, S, mem, pintar: () => { mem.vaciar(); capas.length = 0; return render(true); }, opcionesEditor: v => opcionesEditor(v) }; // para depurar desde la consola (y la prueba de humo)

// ------------------------------------------------------------------ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem('estudio-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('estudio-' + k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem('estudio-' + k); } catch (e) {} } };
const formatos = new Map(), formato = o => { const k = JSON.stringify(o); let f = formatos.get(k); if (!f) formatos.set(k, f = new Intl.DateTimeFormat('es-ES', o)); return f; };   // crear uno por fila era lo más lento de una lista larga
const fecha = (iso, o = { weekday: 'short', day: 'numeric', month: 'short' }) => iso ? formato(o).format(new Date(iso + 'T12:00:00')).replace(/\./g, '') : '';
const fechaHora = ts => ts ? formato({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)).replace(/\./g, '') : '';
// m:ss, o h:mm:ss si pasa de la hora («1:02:03»)
const mmss = s => { if (s == null || !isFinite(s)) return '—'; s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, d = x => String(x).padStart(2, '0'); return h ? `${h}:${d(m)}:${d(s % 60)}` : `${m}:${d(s % 60)}`; };
const leerMin = t => { const m = String(t || '').trim().replace(/[.,]/g, ':').match(/^(\d+)(?::(\d{1,2}))?(?::(\d{1,2}))?$/); if (!m) return null; return m[3] != null ? +m[1] * 3600 + +m[2] * 60 + +m[3] : m[2] != null ? +m[1] * 60 + +m[2] : +m[1].slice(-6, -4) * 3600 + +m[1].slice(-4, -2) * 60 + +m[1].slice(-2); };   // sin los dos puntos (el teclado de números del móvil no los tiene), los dos últimos son los segundos: 130 = 1:30, 1005 = 10:05
const cap = t => { t = String(t || ''); return t.charAt(0).toUpperCase() + t.slice(1); };
const faseNombre = id => (FASES.find(f => f.id === id) || {}).nombre || id;
const formatoNombre = id => (FORMATOS.find(f => f.id === id) || {}).nombre || id;
// 0.20.0 · el chat y las correcciones a medias, también por persona («corr:<pieza>» → «corr:<persona>:<pieza>»; las de antes se pasan solas)
const priv = k => { const i = k.indexOf(':'), n = `${k.slice(0, i)}:${(S.yo || {}).id}${k.slice(i)}`, v = store.get(k, null); if (v != null) { store.set(n, v); store.del(k); } return n; };
const rol = () => S.esp && S.esp.rol;
const esDueno = () => rol() === 'dueno';
// 0.20.0 (parte 25) · qué puede funcionar aquí: «editor» (alguien tiene editor automático), «claude» (lo atiende el ordenador principal:
// preguntar a Claude, clips, carruseles, estilos) y «metricas». Si no se sabe (la parte 25 sin pasar), se enseña todo, como antes
const funciona = k => !S.funciona || S.funciona[k] !== false;
const hazEstilos = () => funciona('claude') || !!(S.funciona && S.funciona.estilos);   // 0.27.0 (parte 30): el ordenador principal o el editor instalado del dueño
const sinEstilo = () => funciona('editor') ? 'Lo decide el editor' : 'Sin elegir';   // sin editor automático, no hay quien lo decida
const nombreDueno = () => ((S.miembros || []).find(m => m.rol === 'dueno' && m.usuario_id) || {}).nombre || 'el dueño del espacio';
const puede = k => esDueno() || !!S.perm[k]; // permisos por miembro (Equipo)
const puedeOrdenarCola = () => puede('asignar_piezas') || puede('editar_calendario');   // 0.13.5 (parte 19)
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const COLORES = ['#2F75C8', '#268157', '#C44471', '#B55D27', '#8761C7', '#307E79', '#8D721B'];   // 0.13.0: más oscuros, para que la inicial en blanco pase AA (4,5:1)
const colorDe = id => { let h = 0; for (const c of String(id || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORES[h % COLORES.length]; };
const persona = id => S.miembros.find(m => m.usuario_id === id);
const iniciales = n => String(n || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
const avatar = (id, extra = '') => { const m = persona(id); return `<span class="av ${extra}" style="--c:${colorDe(id)}" title="${esc(m ? m.nombre : '')}">${esc(iniciales(m ? m.nombre : '?'))}</span>`; };
const avClaude = (extra = '', titulo = 'Editor automático') => `<span class="av claude ${extra}" title="${titulo}">C</span>`;
// 0.10.0: el editor automático es de una persona (hoy, el de Moha). Si no es el tuyo, se dice de quién.
const deQuienAuto = p => p.editor_auto_de && S.yo && p.editor_auto_de !== S.yo.id ? ((persona(p.editor_auto_de) || {}).nombre || '') : '';
const nombreAuto = p => { const d = deQuienAuto(p); return 'Editor automático' + (d ? ' de ' + d : ''); };
// 0.16.0 · la carpeta de brutos del editor que va a editar la pieza: «1 · Brutos ESTUDIO» en el de siempre (el ordenador del
// dueño, con su clave) y «1 · Brutos» en uno instalado («Estudio» o su carpeta única). Si no se sabe, una frase genérica.
function dondeBruto(p) {
  const de = p && p.asignado_claude ? p.editor_auto_de : null, e = de && (S.editoresAuto || []).find(x => x.usuario_id === de);
  if (!e || typeof e.instalado !== 'boolean') return 'la carpeta de brutos de su editor automático';
  const drive = de === (S.yo || {}).id ? 'tu Drive' : `el Drive de ${(persona(de) || {}).nombre || e.persona || 'quien lo tiene'}`;
  return `${e.instalado ? '«1 · Brutos»' : '«1 · Brutos ESTUDIO»'} ${('de ' + drive).replace(/^de el /, 'del ')}`;
}
function quienEdita(p, corto) {
  if (p.asignado_claude) return `<span class="quien">${avClaude('', esc(nombreAuto(p)))}<span>${esc(nombreAuto(p))}</span></span>`;
  if (p.asignado_a) { const m = persona(p.asignado_a); return `<span class="quien">${avatar(p.asignado_a)}<span>${esc(m ? m.nombre : 'Sin acceso')}</span></span>`; }
  return `<span class="quien"><span class="av sin">–</span><span>Sin asignar</span></span>`;
}
const laEdita = (p, ini = 'La edita') => S.yo && p.asignado_a === S.yo.id && !p.asignado_claude && ini === 'La edita' ? 'La editas tú'
  : p.asignado_claude || p.asignado_a ? `${ini} ${nombreEditor(p)}` : 'Todavía no la edita nadie';
const nombreEditor = p => p.asignado_claude ? 'el editor automático' + (deQuienAuto(p) ? ' de ' + deQuienAuto(p) : '') : p.asignado_a ? ((persona(p.asignado_a) || {}).nombre || 'alguien sin acceso') : 'nadie todavía';
// «Quién edita»: a mano (yo o una persona del equipo) o el editor automático de alguien. Valores: '' · <usuario> · auto:<usuario>
function opcionesEditor(valor) {
  const yo = S.yo && S.yo.id, personas = S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador');
  personas.sort((a, b) => (b.usuario_id === yo) - (a.usuario_id === yo));   // «La edito yo», siempre la primera
  const mano = personas.map(m => `<option value="${m.usuario_id}" ${valor === m.usuario_id ? 'selected' : ''}>${m.usuario_id === yo ? 'La edito yo' : esc(m.nombre) + ' (a mano)'}</option>`).join('');
  const lista = S.editoresAuto || [];
  const fuera = String(valor).startsWith('auto:') && valor.slice(5) && !lista.some(e => 'auto:' + e.usuario_id === valor)
    ? `<option value="${esc(valor)}" selected disabled>Editor automático de ${esc((persona(valor.slice(5)) || {}).nombre || 'otra persona')} (no disponible)</option>` : '';
  const autos = fuera + lista.map(e => `<option value="auto:${e.usuario_id}" ${valor === 'auto:' + e.usuario_id ? 'selected' : ''}${e.activo === false ? ' disabled' : ''}>${e.usuario_id === yo ? 'Mi editor automático' : 'El editor automático de ' + esc(e.persona || 'otra persona')}${e.activo === false ? ' (sin ordenador)' : ''}</option>`).join('')
    || (fuera ? '' : funciona('editor') ? `<option value="claude" ${String(valor).startsWith('auto:') || valor === 'claude' ? 'selected' : ''}>Editor automático</option>` : '<option value="" disabled>Sin instalar (en Ajustes)</option>');
  return `<option value="">Sin asignar</option><optgroup label="A mano">${mano}</optgroup><optgroup label="Editor automático">${autos}</optgroup>`;
}
const autoActivos = () => (S.editoresAuto || []).filter(e => e.activo !== false);
const valorEditor = p => p.asignado_claude ? (p.editor_auto_de ? 'auto:' + p.editor_auto_de : autoActivos().length ? 'auto:' + autoActivos()[0].usuario_id : 'claude') : (p.asignado_a || '');
const fasePill = f => `<span class="fase f-${esc(f)}">${esc(faseNombre(f))}</span>`;
// La fase de una pieza, y si el editor automático la está editando ya (aunque su fase aún diga otra cosa)
const pillPieza = p => p.editar === 'editando' && p.fase !== 'editando' ? `<span class="fase f-editando">${esc(faseNombre(p.fase))} · editándose</span>` : fasePill(p.fase);
const redesHtml = rs => `<span class="ics">${(rs || []).map(redIco).join('')}</span>`;
// ---- canales (0.2.0): cada pieza va a un canal del espacio; filtro «Todos» por defecto, recordado por espacio
const canalDe = id => S.canales.find(c => c.id === id) || null;
const activos = () => S.canales.filter(c => c.activo);
const platIco = pl => redIco(pl) || ico('target');
const platNombre = pl => (PLATAFORMAS.find(x => x.id === pl) || {}).nombre || pl;
// En los estilos, siempre con la plataforma (un canal de YouTube y uno de Instagram pueden ser el mismo «Moha Zouri»)
const canalConRed = c => `${c.nombre} · ${platNombre(c.plataforma)}`;
const nombreCanal = c => c ? `${c.nombre}${activos().filter(x => x.nombre === c.nombre).length > 1 ? ' · ' + platNombre(c.plataforma) : ''}` : '';
const chipCanal = (id, largo) => { const c = canalDe(id); if (!c) return ''; return `<span class="cch${c.activo ? '' : ' arch'}" style="--cc:${esc(c.color)}" title="${esc(c.nombre + ' · ' + platNombre(c.plataforma) + (c.activo ? '' : ' (archivado)'))}">${platIco(c.plataforma)}<span>${esc(largo ? nombreCanal(c) : c.nombre)}</span></span>`; };
// 0.28.4 · cada cuenta (el nombre) con sus canales (YouTube, Instagram, TikTok). El filtro puede ser '', una cuenta entera («c:nombre») o un canal
const claveCuenta = c => 'c:' + String(c.nombre || '').trim().toLowerCase();
const ordenRed = c => { const i = PLATAFORMAS.findIndex(x => x.id === c.plataforma); return i < 0 ? 99 : i; };
function cuentas(cs = activos()) {
  const m = new Map();
  for (const c of cs) { const k = claveCuenta(c); if (!m.has(k)) m.set(k, { k, nombre: String(c.nombre || '').trim(), color: c.color, canales: [] }); m.get(k).canales.push(c); }
  for (const g of m.values()) g.canales.sort((a, b) => ordenRed(a) - ordenRed(b));
  return [...m.values()];
}
const canalEnFiltro = c => !S.filtro || (!!c && (c.id === S.filtro || claveCuenta(c) === S.filtro));
const filtroVale = f => !f || activos().some(c => c.id === f || claveCuenta(c) === f);
// Los canales para un <select>: un grupo por cuenta, y dentro sus canales
const opcionesCanal = sel => cuentas().map(g => `<optgroup label="${esc(g.nombre)}">${g.canales.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(g.nombre)} · ${esc(platNombre(c.plataforma))}</option>`).join('')}</optgroup>`).join('');
const enFiltro = p => !S.filtro || canalEnFiltro(canalDe(p.canal_id));
const conFiltro = ps => ps.filter(enFiltro);
// Reparto que manda para una pieza nueva o un día: el del canal (si el espacio tiene canales) o el del espacio (0.1.0)
const repartoDe = canalId => { const c = canalDe(canalId); return c ? (c.reparto || {}) : activos().length ? {} : (S.esp.reparto || {}); };
function barraCanales() {
  const gs = cuentas(); if (!gs.length) return '';
  const sel = gs.length === 1 ? gs[0] : gs.find(g => S.filtro && g.canales.some(canalEnFiltro)) || null;
  const val = g => g.canales.length > 1 ? g.k : g.canales[0].id;   // con un solo canal, la cuenta es ese canal
  const cuantas = g => S.piezas.filter(p => p.fase !== 'publicado' && g.canales.some(c => c.id === p.canal_id)).length;
  const bot = (id, on, dentro, color, tt) => `<button class="cfil${on ? ' on' : ''}"${color ? ` style="--cc:${esc(color)}"` : ''} data-act="filtro" data-id="${esc(id)}" role="tab" aria-selected="${!!on}"${tt ? ` title="${esc(tt)}"` : ''}>${dentro}</button>`;
  // Primero, la cuenta: botones si son pocas; un desplegable si son más de 3
  const arriba = gs.length === 1 ? '' : gs.length > 3
    ? `<label class="cuenta-sel${sel ? ' on' : ''}"${sel ? ` style="--cc:${esc(sel.color)}"` : ''}>${sel && sel.canales.length === 1 ? platIco(sel.canales[0].plataforma) : ico('target')}<select data-act-change="filtro" aria-label="Filtrar por cuenta"><option value="">Todas las cuentas (${gs.length})</option>${gs.map(g => `<option value="${esc(val(g))}"${g === sel ? ' selected' : ''}>${esc(g.nombre)}${cuantas(g) ? ` (${cuantas(g)})` : ''}</option>`).join('')}</select>${ico('down')}</label>`
    : `<div class="canales" role="tablist" aria-label="Filtrar por cuenta">${bot('', !S.filtro, 'Todas')}${gs.map(g => bot(val(g), g === sel, `<span class="ics">${g.canales.map(c => platIco(c.plataforma)).join('')}</span><span>${esc(g.nombre)}</span>`, g.color, g.nombre + ' · ' + g.canales.map(c => platNombre(c.plataforma)).join(', '))).join('')}</div>`;
  // Después, los canales de esa cuenta, con el nombre corto de la red
  const todo = sel && gs.length > 1 ? sel.k : '';
  const abajo = !sel || sel.canales.length < 2 ? '' : `<div class="canales redes-cta" role="tablist" aria-label="Canales de ${esc(sel.nombre)}">${bot(todo, S.filtro === todo || S.filtro === sel.k, 'Todos sus canales', gs.length > 1 ? sel.color : '')}${sel.canales.map(c => bot(c.id, S.filtro === c.id, `${platIco(c.plataforma)}<span>${esc(platNombre(c.plataforma))}${sel.canales.filter(x => x.plataforma === c.plataforma).length > 1 && c.cuenta ? ' · ' + esc(c.cuenta) : ''}</span>`, c.color, canalConRed(c))).join('')}</div>`;
  return arriba || abajo ? `<div class="filtro-ctas">${arriba}${abajo}</div>` : '';
}
// 0.19.1 · con el cursor en un campo de texto (un desplegable no cuenta: al elegir en él sí hay que ver el resultado)
const deTexto = el => !!(el && el.matches && (el.isContentEditable || el.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color])')));
const escribiendo = () => { const a = document.activeElement; return !!a && $('#app').contains(a) && deTexto(a); };
const soltarCursor = () => { if (escribiendo() && document.activeElement.blur) document.activeElement.blur(); };   // al salir del campo, se guarda

const quieto = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const suave = () => (quieto() ? 'auto' : 'smooth');   // desplazarse con movimiento, solo si la persona no ha pedido menos
function irse(el, clase) { if (quieto() || !el.classList) return el.remove(); el.classList.add(clase); setTimeout(() => el.remove(), 180); }

function toast(msg, err, accionT) {   // accionT: { txt, fn } → un botón en el aviso (p. ej. «Deshacer»), 8 s
  $$('.toast').forEach(t => t.remove()); const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : '') + (accionT ? ' con-accion' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
  if (accionT) { const b = document.createElement('button'); b.className = 'toast-bt'; b.textContent = accionT.txt; b.onclick = () => { t.remove(); accionT.fn(); }; t.appendChild(b); }
  document.body.appendChild(t); setTimeout(() => irse(t, 'sale'), accionT ? 8000 : err ? 5000 : 2400);
}
function hoja(html, clase = '', alCerrar = null) {
  const antes = document.activeElement, bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.innerHTML = `<div class="sheet${clase ? ' ' + clase : ''}" role="dialog" aria-modal="true"><span class="asa" aria-hidden="true"></span>${html}</div>`;
  let abierta = true, preguntando = false;
  // 0.19.1 (P5) · con algo escrito, tocar fuera, Esc o la X preguntan antes de cerrar (Cancelar sí cierra: es lo que dice)
  const algoEscrito = () => $$('textarea,input', bg).some(x => deTexto(x) && !['date', 'time'].includes(x.type) && x.value.trim() && x.value !== x.defaultValue);
  const intentar = async () => {
    if (!abierta || preguntando) return;
    if (algoEscrito()) { preguntando = true; const si = await preguntar('Hay algo escrito sin guardar. ¿Cerrar y perderlo?', 'Cerrar y perderlo', true); preguntando = false; if (!si) return; }
    if (h.alDescartar) h.alDescartar(); cerrar();
  };
  const cerrar = () => { if (!abierta) return; abierta = false; if (bg.contains(document.activeElement)) document.activeElement.blur();   // lo último que se escribió se apunta antes de irse
    bg.classList.remove('sheet-bg'); bg.classList.add('sheet-bg0'); $$('[id]', bg).forEach(x => x.removeAttribute('id')); irse(bg, 'sale'); if (antes && antes.isConnected && antes.focus && antes !== document.body) antes.focus({ preventScroll: true }); document.removeEventListener('keydown', tecla); window.removeEventListener('hashchange', cerrar); if (alCerrar) alCerrar(); };
  const tecla = e => {
    if ($$('.sheet-bg').at(-1) !== bg) return;
    if (e.key === 'Tab') {   // el tabulador da la vuelta dentro de la ventana
      const xs = $$('a[href],button,input,select,textarea,summary,[tabindex="0"]', bg).filter(x => !x.disabled && x.offsetParent), a = document.activeElement, i = xs.indexOf(a);
      if (xs.length && (i < 0 || (e.shiftKey ? i === 0 : i === xs.length - 1))) { e.preventDefault(); (e.shiftKey ? xs.at(-1) : xs[0]).focus(); }
    }
    if (e.key === 'Escape' && $$('.sheet-bg').at(-1) === bg) intentar();   // solo la de encima
  };
  bg.addEventListener('click', e => { if (e.target === bg) intentar(); }); document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', cerrar);   // 0.13.5: al cambiar de pantalla, se cierra (no se queda encima de la otra)
  document.body.appendChild(bg); const h = { el: bg.firstElementChild, cerrar, intentar }; deslizar(h);
  const t = $('h2', h.el); if (t) { t.id = 'sh-t' + Date.now(); h.el.setAttribute('aria-labelledby', t.id); } h.el.tabIndex = -1; const af = $('[autofocus]', h.el); (af && !movil() ? af : h.el).focus({ preventScroll: true });
  return h;
}
// 0.20.0 · en el móvil, la hoja se cierra deslizándola hacia abajo (desde el asa, la cabecera o el cuerpo si está arriba del todo)
function deslizar(h) {
  const el = h.el; let y0 = null, x0 = 0, t0 = 0, dy = 0;
  const cuerpo = () => el.querySelector('.sh-cuerpo') || el;
  el.addEventListener('touchstart', e => { y0 = null; if (e.touches.length > 1 || !movil() || e.target.closest('input,textarea,select') || (cuerpo().contains(e.target) && cuerpo().scrollTop > 0)) return; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = Date.now(); dy = 0; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy <= 0 || Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { if (dy < -6) y0 = null; el.style.transform = ''; dy = Math.max(0, dy); return; } if (e.cancelable) e.preventDefault(); el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`; }, { passive: false });
  const fin = () => { if (y0 == null) return; y0 = null; el.style.transition = ''; if (dy > 110 || (dy > 40 && dy / (Date.now() - t0) > .6)) h.intentar().then(() => { if (el.isConnected && !el.closest('.sheet-bg0')) el.style.transform = ''; }); else el.style.transform = ''; };
  el.addEventListener('touchend', fin); el.addEventListener('touchcancel', fin);
}
// Ventana siempre dentro de la pantalla: cabecera y botones fijos, y el cuerpo con su propio scroll (0.5.2)
function hojaFija(titulo, ayuda, cuerpo, pie) {
  const h = hoja(`<div class="sh-cab"><div class="grow"><h2>${esc(titulo)}</h2>${ayuda ? `<p class="help">${esc(ayuda)}</p>` : ''}</div><button class="iconbtn" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
    <div class="sh-cuerpo">${cuerpo}</div><div class="sh-pie">${pie}</div>`, 'fija');
  $('[data-cerrar]', h.el).onclick = h.intentar; return h;
}
// 0.20.0 · lo escrito en una ventana se apunta: si se cierra sola (un «atrás», una recarga), al volver a abrirla sigue ahí.
// Devuelve cómo olvidarlo (al guardar, al cancelar o al decir que se pierda).
function conBorrador(h, clave) {
  const el = h.el, ctx = ctxSuelto(), campo = 'hoja:' + clave, refs = () => $$('[data-ref]', el);
  const sueltos = () => $$('input[id],select[id],textarea[id],select[data-crep]', el), k = x => x.id ? '#' + x.id : `[data-crep="${x.dataset.crep}"]`, textos = () => $$('textarea,input', el).filter(x => deTexto(x));
  const serie = JSON.stringify(textos().filter(x => x.id).map(x => x.defaultValue));
  const foto = () => ({ serie, c: Object.fromEntries(sueltos().map(x => [k(x), x.value])), radio: Object.fromEntries([...new Set($$('input[type=radio]', el).map(x => x.name))].map(n => [n, ($(`input[name="${n}"]:checked`, el) || {}).value || ''])), refs: refs().map(x => x.value), tipo: ($('.tipo[aria-pressed="true"]', el) || { dataset: {} }).dataset.f || '' });
  let acabada = false; const olvida = () => { acabada = true; B.soltar(ctx, campo); };   // descartada o guardada: ya no se apunta nada más
  const apunta = () => { if (acabada || el.closest('.sheet-bg0')) return; if (textos().some(x => x.value.trim() && x.value !== x.defaultValue)) B.anotar(ctx, campo, foto(), ''); else B.soltar(ctx, campo); };
  el.addEventListener('input', apunta); el.addEventListener('change', apunta); el.addEventListener('click', e => { if (e.target.closest('.tipo')) setTimeout(apunta, 0); });
  const v = (B.leer(ctx, campo) || {}).v;
  if (v) {
    for (const [q, x] of Object.entries(v.c || {})) { const n = $(q, el); if (n) n.value = x; }
    for (const [n, x] of Object.entries(v.radio || {})) $$(`input[name="${n}"]`, el).forEach(y => { y.checked = y.value === x; });
    const mas = $('[data-ref-mas]', el); while (mas && refs().length < (v.refs || []).length && refs().length < 5) mas.click(); refs().forEach((x, i) => { x.value = (v.refs || [])[i] || ''; });
    if (v.tipo) $$('.tipo', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.f === v.tipo)));
    toast(v.serie === serie ? 'Aquí está lo que habías dejado a medias' : 'Aquí está lo que habías dejado a medias. Ojo: lo guardado ha cambiado desde entonces');
  }
  h.alDescartar = olvida; return olvida;
}
function preguntar(texto, ok = 'Sí', peligro = false) {
  return new Promise(res => {
    let r = false;   // cerrarla de cualquier forma (Esc, fuera, otra pantalla) es «Cancelar»
    const h = hoja(`<h2>${esc(texto)}</h2><div class="botonera"><button class="btn ${peligro ? 'danger' : 'primary'}" data-r="1">${esc(ok)}</button><button class="btn ghost" data-r="0">Cancelar</button></div>`, 'pregunta', () => res(r));
    h.el.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { r = b.dataset.r === '1'; h.cerrar(); } });
  });
}
// 0.20.0 · un botón que espera: dice «Mandando…» (o «Guardando…»), no cambia de ancho y no se puede volver a tocar
function ocupar(b, dice) {
  if (!b || !b.classList || b._ocupado) return () => {};
  const html = b.innerHTML, ancho = b.offsetWidth, estilo = b.getAttribute('style'); b._ocupado = true; b.disabled = true; b.setAttribute('aria-busy', 'true');
  if (b.classList.contains('btn')) { b.style.width = ancho + 'px'; b.style.minWidth = '0'; b.classList.add('ocupado'); b.setAttribute('aria-label', dice || 'Un momento…'); b.innerHTML = `<span class="gira" aria-hidden="true"></span>${ancho >= 118 ? `<span class="oc-t">${dice || (/^(guardar|estilo-defecto|subir-bruto)/.test(b.dataset.act || '') ? 'Guardando…' : 'Mandando…')}</span>` : ''}`; }
  return () => { if (!b._ocupado) return; b._ocupado = false; b.disabled = false; b.removeAttribute('aria-busy'); if (b.classList.contains('ocupado')) { b.classList.remove('ocupado'); b.removeAttribute('aria-label'); b.innerHTML = html; if (estilo) b.setAttribute('style', estilo); else b.removeAttribute('style'); } };
}
// 0.19.1: antes de una acción, lo que se esté guardando. Si mientras tanto se ha cambiado de espacio, no se hace (sería en el otro)
async function listaParaActuar() {
  const esp = (S.esp || {}).id; await guardadosEnMarcha(); if ((S.esp || {}).id === esp) return true;
  toast('Has cambiado de espacio antes de que terminara: no se ha hecho. Vuelve y repítelo.', 1); return false;
}
// Ejecuta una acción que no se puede fingir: el botón espera a que esté hecha Y a tener los datos nuevos; entonces se repinta.
// (`accionQuieta` era la misma sin saltar arriba: ya no salta ninguna)
// Si se corta la red a medias, antes de decir que no se ha hecho se mira: `hecho()` lee del servidor si ya está.
let trabajando = 0;   // acciones en marcha, tengan botón o no
const deRed = e => e instanceof SinRed || /no contesta/.test(String(e && e.message));
const hechoEn = (id, f) => async () => { try { return f(await datos.pieza(id)); } catch (e) { if (e instanceof SinPermiso) return f({ borrado: true, correcciones: [] }); throw e; } };
async function accion(btn, fn, okMsg, opc) {
  const { alFallar, dice, hecho } = typeof opc === 'function' ? { alFallar: opc } : opc || {}, n = sesionN, soltar = ocupar(btn, dice); let r; trabajando++;
  try {
    soltarCursor(); if (!(await listaParaActuar())) return;
    try { r = await fn(); }
    catch (e) {
      console.warn(e); if (n !== sesionN) return;
      const red = deRed(e); let ya = false; if (red && hecho) { try { ya = await conLimite(hecho, 6000); } catch (x) { ya = null; } }
      if (n !== sesionN) return;
      if (!ya) {
        if (alFallar) alFallar(); if (red && !cortada) await alDia().then(() => render(true, true));
        toast(!red ? motivo(e) : ya === false && hecho ? 'No se ha hecho: se ha cortado la conexión. Vuelve a intentarlo.' : cortada ? 'Sin conexión: no se sabe si se ha hecho. Míralo antes de repetirlo.' : 'Se ha cortado la conexión a medias. Mira si se ha hecho antes de repetirlo.', 1); return;
      }
      r = true;
    }
    if (n !== sesionN) return; if (okMsg) toast(okMsg);
    await alDia(); return r;
  } finally { trabajando--; soltar(); if (n === sesionN) render(true); }
}
const accionQuieta = accion;
// Todo lo que se ve, al día (sin que un fallo de red deshaga lo que ya está hecho)
async function alDia() { mem.caducar(); await Promise.allSettled([recargar(), mem.refrescar(DE_PANTALLA())]); }
const DE_PANTALLA = () => { const v = vistaActual(), id = location.hash.split('/')[2]; return v === 'pieza' ? new RegExp(`^(pieza|clips|carr|edicion):${id}$|^editor$`) : { calendario: /^cal:/, editor: /^(editor$|peticiones$|cal:)/, claude: /^(chat|editor)$/, metricas: /^metricas$/, estilos: /^(ejemplos|refsEstilos)$/, ajustes: /^(papelera|sobremi|ordenadores|desiempre|invitaciones)$/ }[v] || /^$/; };

// ------------------------------------------------------------------ cambios al momento (0.20.0)
// Una «capa» es un cambio que ya se enseña y que el servidor aún no ha confirmado: se aplica por encima de lo que haya llegado.
// Si dice que no (o no hay red), se quita la capa y todo vuelve a como estaba, con un aviso.
const capas = [];
// Una lista pedida antes de un cambio puede llegar después: lo que se ha tocado desde que se pidió, se queda como está aquí; y una
// lista más vieja que la que ya se ve, no se pone.
let reloj = 0, listaPuesta = 0, cargaPuesta = 0; const tocadas = new Map(), tocada = id => tocadas.set(id, ++reloj);
const olvidarListas = () => { tocadas.clear(); listaPuesta = cargaPuesta = 0; };
const conCapas = p => { let q = p; for (const c of capas) if (c.id === p.id) q = c.f(q); return q; };
function ponerPiezas(base, desde) {
  if (desde != null) {
    componer(); if (desde < listaPuesta) return; listaPuesta = desde;
    const mias = new Map([...tocadas].filter(([, n]) => n > desde).map(([id]) => [id, S.base.find(x => x.id === id)]));
    if (mias.size) { const vistas = new Set(base.map(x => x.id)); base = [...base.map(x => mias.has(x.id) ? mias.get(x.id) : x), ...[...mias].filter(([id]) => !vistas.has(id)).map(([, x]) => x)].filter(Boolean); }
  }
  S.compuestas = S.piezas; S.base = base; componer();
}
function componer() { if (S.piezas !== S.compuestas) S.base = S.piezas; S.piezas = S.compuestas = capas.length ? S.base.map(conCapas) : S.base; }
const soloFila = p => { const { versiones, correcciones, mensajes, ...f } = p; return f; };
async function traerPieza(id) {   // la ficha recién pedida, y su fila en las listas
  const esp = S.esp.id, n = sesionN; mem.tocar('pieza:' + id, x => x); const p = await mem.pedir('pieza:' + id, () => datos.pieza(id));
  if (n === sesionN && S.esp && S.esp.id === esp && p.espacio_id === esp) { tocada(id); componer(); ponerPiezas(S.base.map(x => x.id === id ? { ...x, ...soloFila(p) } : x)); guardarFoto(); }
}
// Solo para lo que se puede repetir o deshacer sin consecuencias (fecha, fase, una corrección, un mensaje). Aprobar o mandar esperan (accion).
// `campos`: qué datos cambia. «Reintentar» solo vale mientras no haya un cambio posterior del mismo dato, de quien sea.
const ultimos = new Map();
// El calendario de quien no ve todas las piezas viene aparte: también se cambia ahí, para que no salte adelante y atrás
function tocarCalendario(id, f) {
  let fila = null;
  mem.tocarTodas(/^cal:/, v => { const x = v.find(p => p.id === id); if (!x) return v; const g = f(x); fila = Object.fromEntries(Object.keys(x).map(k => [k, g[k]])); return v.map(p => p === x ? fila : p); });
  if (fila && fila.fecha) mem.tocarTodas(/^cal:/, (v, k) => { const [, d, h] = k.split(':'); return fila.fecha >= d && fila.fecha <= h && !v.some(p => p.id === id) ? [...v, fila] : v; });
}
async function alMomento(id, f, mandar, { dicho = '', reintenta = null, alFallar = null, campos = [], esta = p => igual(f(p), p) } = {}) {
  const n = sesionN, ks = campos.map(c => id + ':' + c), turno = ++reloj, vigente = () => ks.every(k => ultimos.get(k) === turno); ks.forEach(k => ultimos.set(k, turno));
  const valores = () => campos.map(c => (S.base.find(x => x.id === id) || {})[c] ?? null);
  const capa = { id, f }; capas.push(capa); componer(); render(true); if (dicho) toast(dicho);
  const quitar = () => { const i = capas.indexOf(capa); if (i >= 0) capas.splice(i, 1); };
  const desde = Date.now(), r = await enCola(id, async () => {
    let mal = null, leida = false; try { if (cortada && desde < tCorte) throw new SinRed(); await conLimite(mandar); } catch (e) { mal = e; }
    // la capa se quita cuando ya ha llegado lo nuevo (sin parpadeo); si no llega, lo hecho se da por bueno en lo que hay
    try { if (!mal && capas.filter(c => c.id === id).length > 1) throw new Error('hay más cambios detrás: se lee al final'); await conLimite(() => traerPieza(id)); leida = true; } catch (e) { if (!mal && n === sesionN) { tocada(id); mem.tocar('pieza:' + id, f); if (S.piezas !== S.compuestas) S.base = S.piezas; S.base = S.base.map(x => x.id === id ? soloFila(f(x)) : x); } }
    if (n !== sesionN) return null;   // se ha salido mientras tanto
    // se cortó al volver la respuesta: antes de decir que no se ha guardado, se mira lo que hay
    if (mal && deRed(mal)) { const p = leida && mem.ver('pieza:' + id); if (p && esta(p)) mal = null; else if (!leida) mal.sinSaber = true; }
    if (!mal) tocarCalendario(id, f);
    quitar(); componer(); mem.caducar(/^(cal:|editor$)/); return mal;
  });
  if (n !== sesionN) return false;
  if (r) {
    console.warn(r); if (alFallar) alFallar(); const era = JSON.stringify(valores());
    if (vigente()) toast(r.sinSaber ? 'Se ha cortado la conexión y no se sabe si se ha guardado: de momento, vuelve a como estaba.' : `No se ha guardado (${motivo(r).toLowerCase()}): vuelve a como estaba.`, 1,
      reintenta ? { txt: 'Reintentar', fn: () => vigente() && JSON.stringify(valores()) === era ? reintenta() : toast('Ha cambiado después: se queda lo último.') } : null);
  }
  render(true, true); return !r;
}
const mover = (id, f, h, dicho) => alMomento(id, p => ({ ...p, ...(f !== undefined ? { fecha: f || null } : {}), ...(h !== undefined ? { hora: h || null } : {}) }), s => datos.moverPieza(id, f, h, s), { dicho, campos: [f !== undefined && 'fecha', h !== undefined && 'hora'].filter(Boolean), reintenta: () => mover(id, f, h, dicho) });

// ------------------------------------------------------------------ carga
// 0.19.1 (R3) · se carga todo de un espacio sin tocar la pantalla, y solo entonces se pone: nunca queda medio espacio y medio otro
async function cargarEspacio(esp) {
  const desde = ++reloj, antes = S.esp && S.esp.id === esp.id ? S : {};   // lo que es de apoyo, si falla, se queda como estaba
  const [miembros, piezas, pe, canales, editoresAuto, estilos, pets, funciona_] = await Promise.all([datos.miembros(esp.id), datos.piezas(esp.id), datos.misPermisos(esp.id), datos.canales(esp.id),
    datos.editoresAuto(esp.id).catch(() => antes.editoresAuto || []), datos.estilos(esp.id).catch(() => antes.estilos || []), esp.rol === 'colaborador' ? [] : datos.peticionesEstilos(esp.id).catch(() => antes.peticiones || []),
    datos.queFunciona ? datos.queFunciona(esp.id).catch(() => antes.funciona || null) : null]);
  const perm = pe || {}, crea = esp.rol === 'dueno' || (esp.rol === 'editor' && !!perm.crear_estilos);
  return { desde, miembros, piezas, perm, canales: canales || [], editoresAuto, estilos, peticiones: crea ? pets : [], funciona: funciona_ };
}
function ponerEspacio(esp, { piezas, desde, ...todo }) {
  if (!S.esp || S.esp.id !== esp.id) { capas.length = 0; olvidarListas(); S.miniUrls = {}; S.acc = {}; }
  S.esp = esp; Object.assign(S, todo); mem.poner(`${S.yo.id}|${esp.id}`); ponerPiezas(piezas, desde);
  S.filtro = store.get('filtro:' + esp.id, '');
  if (!filtroVale(S.filtro)) S.filtro = ''; // canal archivado o de otro espacio
}
async function recargar() {
  const esp = S.esp, n = sesionN; if (!esp) return;
  const todo = await cargarEspacio(esp);
  if (n === sesionN && S.esp && S.esp.id === esp.id && todo.desde > cargaPuesta) { cargaPuesta = todo.desde; ponerEspacio(S.esp, todo); guardarFoto(); }   // si mientras tanto se ha cambiado de espacio, esto ya no vale
}
// 0.20.0 · la «foto»: lo último que se vio en este dispositivo, para abrir al instante la próxima vez (y ponerse al día detrás).
// Solo la de la última persona y su último espacio; al cerrar sesión se borra con todo lo demás. Sin enlaces firmados.
const FOTO = 1; let tFoto;
function guardarFoto() {
  if (S.yo && S.esp) podarTt();
  if (datos.modo === 'demo' || !S.yo || !S.esp) return;
  clearTimeout(tFoto); tFoto = setTimeout(() => {
    if (!S.yo || !S.esp) return; if (S.piezas !== S.compuestas) componer();
    const foto = piezas => ({ f: FOTO, yo: S.yo, esp: S.esp, espacios: S.espacios, miembros: S.miembros, piezas, perm: S.perm, canales: S.canales, funciona: S.funciona, editoresAuto: S.editoresAuto, estilos: (S.estilos || []).map(({ contenido_md, ...e }) => e) });
    let t = JSON.stringify(foto(S.base)); if (t.length > 2e6) t = JSON.stringify(foto(S.base.map(p => ({ ...p, guion_desarrollo: '', guion_cta: '', indicaciones: '' }))));
    try { localStorage.removeItem('estudio-foto'); if (t.length <= 2e6) localStorage.setItem('estudio-foto', t); } catch (e) { /* sin sitio: la próxima vez se espera a la red */ }   // nunca a costa de los borradores
  }, 1200);
}
async function cambiarEspacio(id) {
  const n = sesionN, esp = S.espacios.find(e => e.id === id); if (!esp || (S.esp && S.esp.id === id)) return false;
  let todo; try { todo = await cargarEspacio(esp); } catch (e) { console.warn(e); toast(`No se ha podido abrir ${esp.nombre} (${motivo(e).toLowerCase()}). Sigues en ${S.esp.nombre}.`, 1); return false; }
  if (n !== sesionN) return false; store.set('espacio', id); S.pieza = null; S.ctx = null; ponerEspacio(esp, todo); guardarFoto(); escucharEspacio(); return true;
}
// Al salir (o si la sesión es de otra persona), nada de lo anterior se queda en la pantalla ni en la memoria
// (`sesionN` sube: lo que se hubiera pedido antes y llegue después, se tira)
let sesionN = 0;
function vaciarTodo() { sesionN++; olvidarListas(); ultimos.clear(); clearTimeout(tFoto); if (S.quitarOyente) S.quitarOyente(); mem.poner(''); mem.vaciar(); capas.length = 0; store.del('foto'); sitios.clear(); sesionS.set('sitios', []); firmas.clear(); Object.assign(S, { quitarOyente: null, yo: null, esp: null, espacios: [], pieza: null, ctx: null, miembros: [], piezas: [], base: [], compuestas: null, canales: [], perm: {}, estilos: [], peticiones: [], editoresAuto: [], miniUrls: {}, codigoEditor: null }); }
async function arrancar() {
  // L4: dentro del marco de otra página (clickjacking), la app no se pinta
  if (window.top !== window.self) { $('#app').innerHTML = '<div class="entrar"><h1>ConteniOS</h1><p class="muted">Esta app no se puede abrir dentro de otra página.</p></div>'; return; }
  if (errorArranque) throw errorArranque;
  // 0.20.0 · primero, lo guardado en este dispositivo (si hay sesión guardada); detrás, la red
  const foto = datos.modo !== 'demo' && !S.yo && datos.haySesion && datos.haySesion() ? store.get('foto', null) : null, elegido = store.get('espacio', null);
  if (foto && foto.f === FOTO && foto.yo && foto.esp && (!elegido || elegido === foto.esp.id)) {
    S.yo = foto.yo; S.espacios = foto.espacios; ponerEspacio(S.espacios.find(e => e.id === foto.esp.id) || foto.esp, { miembros: foto.miembros, piezas: foto.piezas, perm: foto.perm, canales: foto.canales, funciona: foto.funciona || null, editoresAuto: foto.editoresAuto, estilos: foto.estilos, peticiones: [] });
    render(true);
  }
  const deFoto = S.yo && foto ? S.esp : null; let n = sesionN; const otra = () => n !== sesionN;   // se ha salido (o entrado otra persona) mientras se esperaba
  try {
    const quien = datos.quien ? await datos.quien() : await datos.sesion(); if (otra()) return;
    if (!quien) { const habia = !!deFoto; vaciarTodo(); if (habia) S.caducada = true; return render(); }
    if (S.yo && S.yo.id !== quien.id) { vaciarTodo(); n = sesionN; }
    // con la foto se sabe el espacio: todo a la vez, en un solo viaje
    const [yo, espacios, adelantado] = await Promise.all([datos.sesion(), datos.espacios(), deFoto && S.esp ? cargarEspacio(S.esp).catch(e => ({ mal: e })) : null]);
    if (otra()) return; if (!yo) { vaciarTodo(); return render(); }
    S.yo = yo; S.espacios = espacios;
    const esp = espacios.find(e => e.id === (store.get('espacio', null) || (S.esp || {}).id)) || espacios[0] || null;
    if (S.esp && (!esp || esp.id !== S.esp.id) && deFoto) { store.del('foto'); S.pieza = null; S.ctx = null; }
    if (!esp) { S.esp = null; S.piezas = []; } else { const todo = adelantado && !adelantado.mal && deFoto && deFoto.id === esp.id ? adelantado : await cargarEspacio(esp); if (otra()) return; mem.caducar(); ponerEspacio(esp, todo); guardarFoto(); }
  } catch (e) {
    if (otra()) return; if (!deFoto || !S.esp) throw e;
    console.warn(e); sinRed(true);   // con la foto en pantalla: se sigue con lo último y se reintenta
  }
  escucharEspacio();
  await render(true, !!deFoto); if (otra()) return;
  if (S.esp && rol() !== 'colaborador') mem.detras('editor', () => datos.editorEstado(S.esp.id));   // de paso: así la primera ficha y «Editor» ya lo tienen
}
// ---- hay una versión nueva (sw-registro.js la deja preparada): se avisa; y si la app está en segundo plano y no hay nada a medias, se pone sola
// «Nada a medias» cuenta también lo que no tiene botón: acciones en marcha y peticiones que cambian algo, aún de camino
const quietoTodo = () => !colas.size && !trabajando && !(datos && datos.mandando);
const nadaAMedias = () => quietoTodo() && !capas.length && !$('.sheet-bg') && !$$('.ocupado').length && !$$('video').some(v => !v.paused && !v.ended) && !$$('input,textarea').some(x => deTexto(x) && x.id !== 'chtx' && !SUELTOS[x.id] && !(x.dataset.campo && CAMPOS_TEXTO.includes(x.dataset.campo)) && x.value !== x.defaultValue);
window.addEventListener('estudio-version', () => {
  if ($('.nueva-version') || !document.body.appendChild) return; const V = window.__version;
  const d = document.createElement('div'); d.className = 'nueva-version'; d.setAttribute('role', 'status'); d.innerHTML = '<span>Hay una versión nueva</span><button type="button">Actualizar</button>'; d.querySelector('button').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Actualizando…'; soltarCursor(); for (let i = 0; i < 80 && !(await guardadosEnMarcha(), quietoTodo()); i++) await new Promise(r => setTimeout(r, 200)); V.actualizar(); };
  document.body.appendChild(d);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && nadaAMedias()) V.actualizar(); });
});
function escucharEspacio() {
  if (S.quitarOyente) S.quitarOyente(); S.quitarOyente = null;
  if (S.esp) {
    // 0.6.0 (H3): cada aviso dice qué tabla cambió; se aplica lo justo en vez de recargarlo todo, y lo que no se ve en la
    // pantalla actual no vuelve a pintar nada. Sin tabla (modo de prueba, o al volver a la pestaña), se recarga todo.
    let t, pendiente = { todo: false, piezas: false, canales: false, pintar: false };
    const aplicar = async () => {
      const q = pendiente, n = sesionN; pendiente = { todo: false, piezas: false, canales: false, pintar: false };
      try {
        if (q.todo) {
          mem.caducar(); const [es] = await Promise.all([datos.espacios(), recargar()]); if (n !== sesionN) return; S.espacios = es;
          const mio = es.find(e => e.id === (S.esp && S.esp.id));
          if (mio) { const cambia = mio.rol !== S.esp.rol; S.esp = mio; if (cambia) await recargar(); } else if (S.esp) { toast(`Ya no tienes acceso a ${S.esp.nombre}`, 1); store.del('espacio'); S.esp = null; return arrancar(); }
        } else {
          const esp = S.esp.id;
          if (q.piezas) { const desde = ++reloj, ps = await datos.piezas(esp); if (n === sesionN && S.esp && S.esp.id === esp) { ponerPiezas(ps, desde); guardarFoto(); } }
          if (q.canales) { const cs = await datos.canales(esp); if (n === sesionN && S.esp && S.esp.id === esp) S.canales = cs; }
        }
      } catch (e) { console.warn(e); }
      if (n !== sesionN) return; if (q.todo || q.piezas || q.canales || q.pintar) render(true, true);   // solo cambia lo que cambia: también mientras se escribe
    };
    const caducaPieza = pl => { const f = pl && (pl.new && pl.new.pieza_id ? pl.new : pl.old), id = f && f.pieza_id; mem.caducar(id ? new RegExp(`^(pieza|edicion|clips|carr):${id}$`) : /^(pieza|edicion|clips|carr):/); };
    S.quitarOyente = datos.escuchar(S.esp.id, (tabla, pl) => {
      const v = vistaActual();
      if (tabla === 'piezas' && pl && (pl.new || pl.old)) {   // la fila viene en el aviso: se aplica sin pedir nada
        const nueva = pl.new && pl.new.id ? pl.new : null, id = (nueva || pl.old || {}).id;
        if (S.piezas !== S.compuestas) S.base = S.piezas; const base = [...S.base], i = base.findIndex(x => x.id === id), vieja = i >= 0 ? base[i] : null;
        if (nueva && !nueva.borrado) { const fila = { ...(vieja || {}), ...nueva, correcciones_abiertas: vieja ? vieja.correcciones_abiertas : 0 }; if (vieja) base[i] = fila; else base.push(fila); }
        else if (i >= 0) base.splice(i, 1);
        if (nueva) mem.tocar('pieza:' + id, p => ({ ...p, ...nueva })); else { mem.olvidar(new RegExp(`^(pieza|edicion|clips|carr):${id}$`)); }
        tocada(id);
        S.piezas = S.compuestas = base; S.base = base; componer(); guardarFoto(); mem.caducar(/^cal:/); pendiente.pintar = true;
      } else if (tabla === 'correcciones') { pendiente.piezas = true; caducaPieza(pl); }   // cambia el «por corregir» de las tarjetas
      else if (tabla === 'canales') pendiente.canales = true;
      else if (tabla === 'editor_estado' || tabla === 'ediciones') { mem.caducar(/^editor$/); caducaPieza(pl); if (v === 'editor' || v === 'pieza') pendiente.pintar = true; }
      else if (tabla === 'mensajes' || tabla === 'versiones') { mem.caducar(/^chat$/); caducaPieza(pl); if (v === 'pieza' || v === 'claude') pendiente.pintar = true; }
      else if (tabla === 'clips_peticiones' || tabla === 'carruseles_peticiones') { mem.caducar(/^peticiones$/); caducaPieza(pl); if (v === 'pieza' || v === 'editor') pendiente.pintar = true; }   // 0.14.2: las propuestas de clips (0.19.0: y de carruseles), al llegar; 0.21.0: y en «Editor»
      else pendiente.todo = true;   // miembros, o sin tabla
      clearTimeout(t); t = setTimeout(aplicar, 150);
    });
  }
}
// 0.12.0: el menú «···» de un estilo se cierra al tocar fuera o con Esc
const cerrarMenus = () => document.querySelectorAll('.mas-menu .menu.open').forEach(m => { m.classList.remove('open'); const b = m.previousElementSibling; if (b) b.setAttribute('aria-expanded', 'false'); });
document.addEventListener('click', e => { if (!(e.target.closest && e.target.closest('.mas-menu'))) cerrarMenus(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMenus(); });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[aria-busy=true]')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // un botón trabajando no se vuelve a tocar, ni por dentro
window.addEventListener('hashchange', () => { soltarCursor(); cambiaEntrada(); render(); });   // 0.19.1 (R1): antes de irse, el campo se guarda en SU pieza
window.addEventListener('offline', () => sinRed(true));
window.addEventListener('online', () => { reconectar(); });   // vuelve la red: al día, y lo que quedó sin guardar se reintenta solo
// En el móvil, la cabecera de la ficha se encoge al bajar (título y punto de la fase)
// Cabecera compacta al bajar (0.16.1): con margen entre encender y apagar. Al encogerse, la cabecera sube el contenido y el
// navegador baja scrollY lo mismo; con un solo umbral (90) volvía a cruzarlo y la cabecera parpadeaba en el móvil.
window.addEventListener('scroll', () => { const b = document.body.classList, y = scrollY; if (y > 220) b.add('bajado'); else if (y < 12) b.remove('bajado'); }, { passive: true });
matchMedia('(min-width: 1000px)').addEventListener('change', () => { if (vistaActual() === 'pieza') render(true, true); });
// 0.14.0 · la cuenta atrás del código de instalación; al caducar, desaparece
const cuentaAtras = iso => { const s = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
setInterval(() => {
  const c = document.querySelector('[data-cuenta]'); if (!c) return;
  if (Date.parse(c.dataset.cuenta) <= Date.now()) { S.codigoEditor = null; render(true, true); return; }
  c.textContent = cuentaAtras(c.dataset.cuenta);
}, 1000);
setInterval(() => { if (vistaActual() === 'editor' && document.visibilityState === 'visible') render(true, true); }, 60000);
// 0.12.0: mientras haya una petición de estilos en marcha, «Estilos» se pone al día sola (cada 4 s)
setInterval(async () => { if (vistaActual() !== 'estilos' || !(S.peticiones || []).some(ABIERTA) || document.visibilityState !== 'visible') return;
  await recargarEstilos(); render(true, true); }, 4000);

// ------------------------------------------------------------------ marco: pestañas por rol
// Lo que no puede funcionar en este espacio no sale en el menú (con su dirección, se explica qué falta: noDisponible)
const hayPantalla = k => k === 'editor' ? funciona('editor') : k === 'claude' ? funciona('claude') : k === 'metricas' ? funciona('metricas') : k === 'estilos' ? hazEstilos() || (S.estilos || []).length > 0 : true;
function noDisponible(k) {
  const T = { editor: ['Editor', 'Aquí no hay editor automático', 'Con él instalado en un ordenador, edita solo lo que le encargues y aquí verás qué está haciendo y su cola. Mientras tanto, asigna cada pieza a una persona en «Quién edita».'],
    claude: ['Claude', 'Claude no está conectado a este espacio', 'Contesta desde el ordenador principal, y este espacio no tiene uno. Puedes usar ConteniOS desde tu propia IA: conéctala desde ella con la dirección de ConteniOS.'],
    metricas: ['Métricas', 'Este espacio todavía no tiene métricas', 'Las calcula el ordenador principal con las cuentas del espacio, y este no tiene ninguna conectada.'],
    estilos: ['Estilos de edición', 'Todavía no hay estilos', 'Los estilos los prepara el editor automático del dueño a partir de vídeos, y este espacio no tiene uno conectado.'] }[k];
  return cabecera(T[0], subE()) + `<main><section class="vacio-g"><span class="ah-ic">${ico({ editor: 'film', claude: 'spark', metricas: 'chart', estilos: 'paleta' }[k])}</span><h2>${T[1]}</h2><p class="muted">${T[2]}</p>
    <div class="botonera">${k === 'editor' && rol() !== 'colaborador' ? `<button class="btn primary" data-act="instalar-editor">${ico('download')}Instalar mi editor automático</button>` : ''}<a class="btn" href="#/">Ir al inicio</a></div></section></main>`;
}
function secciones() {
  const T = esDueno() ? [['inicio', '#/', 'Te toca', 'inbox'], ['tablero', '#/tablero', 'Tablero', 'board'], ['calendario', '#/calendario', 'Calendario', 'cal'], ['editor', '#/editor', 'Editor', 'film'], ['metricas', '#/metricas', 'Métricas', 'chart'], ['estilos', '#/estilos', 'Estilos', 'paleta', 'ancho'], ['claude', '#/claude', 'Claude', 'spark'], ['ajustes', '#/ajustes', 'Ajustes', 'gear']].filter(([k]) => hayPantalla(k))
    : rol() === 'editor' ? [['inicio', '#/', 'Mis piezas', 'inbox'], ...(puede('ver_todas_las_piezas') ? [['tablero', '#/tablero', 'Tablero', 'board']] : []), ['calendario', '#/calendario', 'Calendario', 'cal'], ['editor', '#/editor', 'Editor', 'film'], ...(puede('ver_todas_las_piezas') ? [['metricas', '#/metricas', 'Métricas', 'chart']] : []), ...(puedeEstilos() ? [['estilos', '#/estilos', 'Estilos', 'paleta', 'ancho']] : []), ['ajustes', '#/ajustes', 'Ajustes', 'gear']].filter(([k]) => hayPantalla(k))
    : [['inicio', '#/', 'Inicio', 'inbox'], ['tablero', '#/tablero', 'Tablero', 'board'], ['calendario', '#/calendario', 'Calendario', 'cal'], ['ajustes', '#/ajustes', 'Ajustes', 'gear']];
  return T;
}
function vistaMas() {
  const T = secciones(), QUE = { editor: 'Qué está haciendo y su cola', metricas: 'La cuenta y cada pieza publicada', claude: 'Pregúntale por tu contenido', estilos: 'Cómo se monta cada vídeo', ajustes: 'Espacio, equipo y tu cuenta' }, n = esDueno() ? estilosPorRevisar().n : 0;
  return cabecera('Más', subE()) + `<main><div class="lista">${T.slice(4).map(([k, h, t, i]) => `<a class="fila" href="${h}"><span class="tt-ico neutro">${ico(i)}</span><div class="grow"><div class="t">${t}</div><div class="s">${QUE[k] || ''}</div></div>${k === 'estilos' && n ? `<span class="pill rosa">${n} por revisar</span>` : ''}${ico('right')}</a>`).join('')}</div>
    <p class="help mas-pie">${esc(S.yo.nombre)} · ${esc(ROLES[rol()])} · ConteniOS ${VERSION}</p></main>`;
}
function tabs() {
  const n = teTocaYo(S.piezas).length + (esDueno() ? estilosPorRevisar().n : 0), T = secciones();
  // En el móvil, cinco como mucho: si no caben, las últimas van a «Más». En el ordenador, el lateral las lleva todas
  const on = { equipo: 'ajustes', estilo: 'estilos' }[vistaActual()] || vistaActual(), resto = T.length > 5 ? T.slice(4) : [], enMas = on === 'mas' || resto.some(x => x[0] === on);
  return `<nav class="tabbar" aria-label="Secciones"><div class="tb-brand"><a class="tb-logo" href="#/" title="Ir al inicio" aria-label="ConteniOS, ir al inicio"><img class="logotipo claro" src="marca/logotipo-claro.svg" alt=""><img class="logotipo oscuro" src="marca/logotipo-oscuro.svg" alt=""></a><span>${esc(S.esp.nombre)} · ${esc(ROLES[rol()])}</span></div>
    <div class="tb-menu"><button class="iconbtn" data-act="menu" data-m="${store.get('menu', 'abierta') === 'iconos' ? 'abierta' : 'iconos'}" aria-label="${store.get('menu', 'abierta') === 'iconos' ? 'Expandir el menú' : 'Plegar el menú a iconos'}" title="${store.get('menu', 'abierta') === 'iconos' ? 'Expandir el menú' : 'Plegar el menú'}">${ico(store.get('menu', 'abierta') === 'iconos' ? 'right' : 'left')}</button><button class="iconbtn" data-act="menu" data-m="oculta" aria-label="Ocultar el menú" title="Ocultar el menú">${ico('x')}</button></div>
    ${T.map(([k, h, t, i]) => `<a href="${h}" class="tb${on === k ? ' on' : ''}${resto.some(x => x[0] === k) ? ' tb-ancho' : ''}" title="${t}" ${on === k ? 'aria-current="page"' : ''}>${ico(i)}<span class="tbt">${t}</span>${k === 'inicio' && n ? `<span class="badge" aria-label="${n} cosas te tocan">${n}</span>` : ''}</a>`).join('')}${resto.length ? `<a href="#/mas" class="tb tb-mas${enMas ? ' on' : ''}" title="Más" ${on === 'mas' ? 'aria-current="page"' : ''}>${ico('more')}<span class="tbt">Más</span>${esDueno() && estilosPorRevisar().n ? '<i class="tdot"></i>' : ''}</a>` : ''}
    <div class="tb-pie">${esc(S.yo.nombre)} · v${VERSION}${datos.modo === 'demo' ? ' · prueba' : ''}</div></nav>
    <button class="menu-mostrar" data-act="menu" data-m="abierta" aria-label="Mostrar el menú" title="Mostrar el menú">${ico('list')}</button>`;
}
const vistaActual = () => { const h = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; return h === 'pieza' ? 'pieza' : (h || 'inicio'); };
const bandaDemo = () => datos.modo === 'demo' ? `<div class="demo-band">${ico('info')}<span>Modo de prueba: datos inventados en este navegador. Eres <b>${esc(S.yo ? S.yo.nombre : '')}</b>.</span> <button data-act="cambiar-usuario">Cambiar de usuario</button></div>` : '';
// Debajo del título: en qué espacio estás (solo si tienes varios) y lo que de verdad hay que saber
const subE = (...xs) => { const x = xs.filter(Boolean).join(' · '); return (S.espacios.length > 1 ? `<span class="hs-esp">${esc(S.esp.nombre)}${x ? ' · ' : ''}</span>` : '') + x; };   // con el lateral a la vista, el espacio ya se lee allí
function cabecera(titulo, sub, acciones = '', atras = false) {
  return `${bandaDemo()}<header class="top"><div class="hrow">${atras ? `<button class="iconbtn" data-act="atras" aria-label="Atrás">${ico('back')}</button>` : ''}
    <div class="htit grow"><h1>${esc(titulo)}</h1>${sub ? `<div class="hsub">${sub}</div>` : ''}</div><div class="row">${acciones}</div></div></header>`;
}
const botonNueva = () => esDueno() ? `<button class="btn primary sm" data-act="nueva">${ico('plus')}Nueva pieza</button>` : rol() === 'colaborador' ? `<button class="btn primary sm" data-act="nueva">${ico('bulb')}Nueva idea</button>` : '';

// ------------------------------------------------------------------ pintar (0.20.0)
// La pantalla nueva sale al instante con lo que ya se sabe (memoria) y se pone al día detrás; si no se sabe nada, un esqueleto con
// su forma. Al repintar la misma, solo cambia lo que cambia (repintar.js).
let pintando = 0, pintada = '', esqueletoDe = '';
const tic = () => new Promise(r => setTimeout(r, 0));   // lo que ya está en memoria llega antes que esto
const claveRuta = () => `${(S.yo || {}).id}|${(S.esp || {}).id}|${location.hash.replace(/^#?\/?$/, '#/')}`;
function cuerpoDe(v, nueva) {
  const arg = location.hash.split('/')[2];
  if ((v === 'editor' && rol() !== 'colaborador' || v === 'claude' && esDueno() || v === 'metricas' && puedeMetricas() || v === 'estilos' && puedeEstilos()) && !hayPantalla(v)) return noDisponible(v);
  return v === 'pieza' ? vistaPieza(arg, nueva)
    : v === 'guion' && arg ? (pantallaDespierta(), vistaLeerGuion(arg))
    : v === 'tablero' && (rol() !== 'editor' || puede('ver_todas_las_piezas')) ? vistaTablero()
    : v === 'calendario' ? vistaCalendario()
    : v === 'equipo' ? vistaEquipo()
    : v === 'mas' && secciones().length > 5 ? vistaMas()
    : v === 'ajustes' ? vistaAjustes()
    : v === 'editor' && rol() !== 'colaborador' ? vistaEditor()
    : v === 'claude' && esDueno() ? vistaClaude()
    : v === 'metricas' && puedeMetricas() ? vistaMetricas()
    : v === 'estilos' && puedeEstilos() ? vistaEstilos(arg)
    : v === 'estilo' && puedeVerEstilo(decodeURIComponent(arg || '')) ? vistaEstilo(decodeURIComponent(arg))
    : vistaInicio();
}
const enPantalla = (cuerpo, clave) => `<div class="pantalla" data-v="${esc(clave)}">${cuerpo}</div>${tabs()}`;
// `solo`: repintar porque ha llegado algo (tiempo real, un reloj), no porque la persona haya hecho nada
async function render(_, solo) {
  const yo = ++pintando, app = $('#app'), aqui = claveRuta(), misma = aqui === pintada, nueva = {};   // `nueva`: la pieza que se va a pintar no pasa a ser «la de la pantalla» hasta que de verdad lo es (R1)
  if (!solo) soltarHtml(app);
  try {
    let html;
    if (!S.yo) html = vistaEntrar();
    else if (!S.esp) html = await vistaSinEspacio();
    else {
      const v = vistaActual(), prom = (async () => cuerpoDe(v, nueva))();
      if (!misma && !(await Promise.race([prom.then(() => 1, () => 1), tic()])) && esqueletoDe !== aqui) {
        if (yo !== pintando) { prom.catch(() => {}); return; }
        const prov = {}; poner(app, enPantalla(esqueleto(v, prov), aqui), prov, false); esqueletoDe = aqui; pintada = '';
      }
      html = enPantalla(await prom, aqui);
    }
    if (yo !== pintando) return;
    poner(app, html, nueva, true, misma); pintada = aqui; esqueletoDe = ''; window.__arrancada = true; ponerVideo();
  } catch (e) {
    if (yo !== pintando) return;
    if (misma && !(e instanceof SinPermiso)) { console.warn(e); if (!solo) toast(motivo(e), 1); return; }   // 0.19.1 (P1): no se borra lo que hay en pantalla porque falle la red
    if (!(e instanceof SinPermiso || e instanceof SinRed)) console.error(e); pintada = ''; esqueletoDe = '';
    const permiso = e instanceof SinPermiso, red = e instanceof SinRed;
    const cuerpo = cabecera(red ? 'Sin conexión' : 'No se puede abrir', '', '', true) + `<main><div class="aviso">${ico(permiso ? 'lock' : 'info')}<div><b>${permiso ? 'Sin permiso' : red ? 'No se ha podido cargar' : 'Algo ha fallado'}</b>${esc(red ? 'No hay conexión con el servidor, y esta pantalla aún no se había abierto en este dispositivo.' : e.message)}</div></div>
      <div class="botonera">${permiso ? '' : `<button class="btn primary" data-act="reintentar">${ico('refresh')}Reintentar</button>`}<a class="btn" href="#/">Ir al inicio</a></div></main>`;
    poner(app, S.esp ? enPantalla(cuerpo, aqui + '|mal') : cuerpo, {}, true, false);
  }
}
let tEntra;
const rAF = f => (globalThis.requestAnimationFrame || setTimeout)(f);
function poner(app, html, nueva, entera, misma) {
  const body = document.body, sinTabs = !S.yo || !S.esp, abajo = vistaActual() === 'claude' && misma && innerHeight + scrollY > (body.scrollHeight || 0) - 120;
  const lista = $('#chl', app), alFinal = lista && lista.scrollHeight - lista.scrollTop - lista.clientHeight < 60, conMsgs = lista ? $$('.msg', lista).length : 0;
  if (body.classList.contains && body.classList.contains('sin-tabs') !== sinTabs) { body.classList.toggle('listo', false); rAF(() => rAF(() => body.classList.toggle('listo', true))); }
  body.classList.toggle('sin-tabs', sinTabs);
  const menu = store.get('menu', 'abierta'); body.classList.toggle('menu-iconos', menu === 'iconos'); body.classList.toggle('menu-oculta', menu === 'oculta');
  if (!misma && esqueletoDe !== claveRuta() && S.yo && S.esp && body.classList.add) { body.classList.add('entra'); clearTimeout(tEntra); tEntra = setTimeout(() => body.classList.remove('entra'), 260); }
  repintar(app, html); Object.assign(S, nueva);
  // lo que solo hace falta al aparecer algo nuevo en pantalla (los eventos van aparte, una sola vez: enlazarApp)
  if (S.yo && S.esp) { ponerSueltos(app, vistaActual() === 'pieza' ? S.ctx : null); if (vistaActual() === 'pieza' && S.ctx) pintarEstados(S.ctx); }
  $$('textarea.crece', app).forEach(crece);
  const l = $('#chl', app); if (l && (l !== lista || alFinal || $$('.msg', l).length !== conMsgs)) l.scrollTop = l.scrollHeight;
  if (vistaActual() === 'claude' && /class="msg/.test(html) && (!misma || abajo)) scrollTo(0, body.scrollHeight || 1e6); else if (!misma) ponerSitio(entera);
  if (S.irCol && vistaActual() === 'tablero' && entera) { const c = $$('.col').find(x => ($('.ctit', x) || {}).textContent === S.irCol); S.irCol = null; if (c) { c.open = true; c.scrollIntoView({ block: 'start', inline: 'center' }); if (scrollY) scrollBy(0, -(($('header.top') || {}).offsetHeight || 0) - 8); } }
  if (!body.classList.contains || !body.classList.contains('listo')) rAF(() => body.classList.toggle('listo', true));
}
// ---- cada lista vuelve a donde estaba: el sitio se guarda por entrada del historial (y sobrevive a una recarga)
const sesionS = { get(k, d) { try { return JSON.parse(sessionStorage.getItem('estudio-' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { sessionStorage.setItem('estudio-' + k, JSON.stringify(v)); } catch (e) { /* da igual */ } } };
const sitios = new Map(sesionS.get('sitios', [])); let entrada = 0, porPoner = null;
const claveDet = d => d.className + '|' + ((d.querySelector('summary') || {}).textContent || '').replace(/\d+/g, '').trim().slice(0, 40);
function apuntarSitio() {
  if (!entrada || esqueletoDe) return; const b = $('.board'), app = $('#app');
  sitios.delete(entrada); sitios.set(entrada, { y: Math.round(scrollY), x: b ? b.scrollLeft : 0, det: $$('.pantalla details:not(.tt)', app).map(d => [claveDet(d), d.open]) });
  while (sitios.size > 40) sitios.delete(sitios.keys().next().value); sesionS.set('sitios', [...sitios]);
}
function numerarEntrada() {   // cada entrada del historial, con su número: si ya lo tiene, es que se ha vuelto a ella
  let st = null; try { st = history.state; } catch (e) { /* da igual */ }
  if (st && st.n) { entrada = st.n; porPoner = sitios.get(entrada) || null; return; }
  const n = sesionS.get('entradas', 0) + 1; sesionS.set('entradas', n); entrada = n; porPoner = null;
  if (history.replaceState) history.replaceState({ n }, ''); if (!sesionS.get('primera', 0)) sesionS.set('primera', n);
}
function cambiaEntrada() { apuntarSitio(); numerarEntrada(); }
function ponerSitio(entera) {
  const q = porPoner; if (!q) return scrollTo(0, 0);
  if (!entera) { scrollTo(0, 0); return; }   // con el esqueleto aún no hay sitio al que volver: al llegar lo de verdad
  const por = new Map(q.det || []); $$('.pantalla details').forEach(d => { const a = por.get(claveDet(d)); if (a != null && a !== d.open) d.open = a; });
  const b = $('.board'); if (b && q.x) b.scrollLeft = q.x; scrollTo(0, q.y); porPoner = null;
}
// ---- sin conexión: un aviso discreto, y se reintenta solo
let cortada = false, tRed, tCorte = 0;   // tCorte: desde cuándo se sabe que no hay red (lo que ya esperaba su turno no espera otros 15 s)
function sinRed(si) {
  if (si) tCorte = Date.now();
  if (si === cortada || !document.body.appendChild) return; cortada = si; clearInterval(tRed); const v = $('.sin-red'); if (v) v.remove(); if (!si) return;
  const d = document.createElement('div'); d.className = 'sin-red'; d.setAttribute('role', 'status'); d.innerHTML = `<span>Sin conexión${S.esp ? ' · ves lo último guardado' : ''}</span><button type="button">Reintentar</button>`;
  const b = d.querySelector && d.querySelector('button'); if (b) b.onclick = async () => { b.disabled = true; b.textContent = 'Reintentando…'; await reconectar(); b.disabled = false; b.textContent = 'Reintentar'; };
  document.body.appendChild(d); tRed = setInterval(() => { if (document.visibilityState === 'visible') reconectar(); }, 20000);
}
async function reconectar() {
  if (!S.yo) return arrancar().catch(e => console.warn(e));
  await alDia(); await render(true, true); if (!cortada) reintentarTextos();
}
// Al volver la red se guarda solo todo lo que falló, también lo de otras piezas de este espacio
function reintentarTextos() {
  if (!S.yo || !S.esp) return;
  for (const { id, campo, d } of textosSinGuardar(true)) if (d.error && !d.choque) guardarTexto(ctxDeTexto(id, campo, d), campo);
}
const textosSinGuardar = (todos = false) => B.lista(S.yo.id).filter(x => todos || x.d.choque || !igual(x.d.v, x.d.base)).filter(x => x.esp === S.esp.id && x.id !== '-' && CAMPOS_TEXTO.includes(x.campo));
const ctxDeTexto = (id, campo, d) => S.ctx && S.ctx.id === id ? S.ctx : { yo: S.yo.id, esp: S.esp.id, id, srv: { [campo]: d.base } };
const NOMBRE_CAMPO = { titulo: 'título', idea: 'idea', guion_gancho: 'gancho', guion_desarrollo: 'desarrollo', guion_cta: 'llamada a la acción', indicaciones: 'indicaciones', titulos: 'opciones de título', miniaturas: 'miniaturas' };
function bloqueSinGuardar() {
  const por = new Map(); for (const x of textosSinGuardar()) por.set(x.id, [...(por.get(x.id) || []), x]); if (!por.size) return '';
  const filas = [...por].map(([id, xs]) => { const p = S.piezas.find(y => y.id === id), choque = xs.some(x => x.d.choque), cs = cap(xs.map(x => NOMBRE_CAMPO[x.campo]).join(', '));
    return p ? `<button class="fila" data-act="texto-abrir" data-id="${esc(id)}" data-t="${xs.every(x => x.campo === 'indicaciones') ? 'edicion' : xs.every(x => ['titulos', 'miniaturas'].includes(x.campo)) ? 'resumen' : 'guion'}"><span class="tt-ico asignar">${ico('edit')}</span><div class="grow"><div class="t">${esc(p.titulo)}</div><div class="s"><span>${esc(cs)} · ${choque ? 'hay otra versión guardada: elige cuál se queda' : 'sin guardar'}</span></div></div>${ico('right')}</button>`
      : `<div class="fila"><span class="tt-ico asignar">${ico('info')}</span><div class="grow"><div class="t">Una pieza que ya no está</div><div class="s"><span>${esc(cs)}: «${esc(verValor(xs[0].d.v).slice(0, 120))}»</span></div></div><button class="btn sm ghost" data-act="texto-descartar" data-id="${esc(id)}">Descartar</button></div>`; }).join('');
  return `<section class="sec sin-guardar"><h2>${ico('info')}Sin guardar<span class="grow"></span>${[...por.values()].flat().some(x => !x.d.choque) ? `<button class="btn sm" data-act="textos-reintentar">${ico('refresh')}Guardar ahora</button>` : ''}</h2><div class="lista">${filas}</div></section>`;
}
if (datos) datos.alCaducar = () => { if (!S.yo) return; vaciarTodo(); S.caducada = true; $$('.sheet-bg').forEach(x => x.remove()); render(); };
// En otra pestaña se ha cerrado la sesión (o ha entrado otra persona): aquí también, sin dejar nada
if (datos) datos.alSalirFuera = otra => { if (!S.yo) return; vaciarTodo(); S.caducada = false; $$('.sheet-bg').forEach(x => x.remove()); $$('.toast').forEach(x => x.remove()); if (!otra) { location.hash = '#/'; render(); borrarLocal(); } else arrancar().catch(e => { console.warn(e); errorInicio(e); }); };
if (datos) datos.alRed = va => { if (va) { const antes = cortada; sinRed(false); if (antes) setTimeout(reintentarTextos, 50); } else sinRed(true); };
// ---- esqueletos: la forma de cada pantalla mientras llega lo suyo por primera vez
const barra = (n = 1, cls = '') => Array.from({ length: n }, (_, i) => `<span class="eq ${cls}" style="--w:${[92, 74, 85, 60][i % 4]}%"></span>`).join('');
const TITULOS = { inicio: 'Te toca', tablero: 'Tablero', calendario: 'Calendario', editor: 'Editor', metricas: 'Métricas', claude: 'Claude', estilos: 'Estilos de edición', ajustes: 'Ajustes', equipo: 'Equipo' };
function esqueleto(v, prov) {
  if (v === 'pieza') {
    const id = location.hash.split('/')[2], f = S.piezas.find(x => x.id === id);
    if (f) return htmlPieza(id, { ...f, versiones: [], mensajes: [], correcciones: Array.from({ length: f.correcciones_abiertas || 0 }, (_, i) => ({ id: 'esq' + i, hecha: false, version: f.version_actual, texto: '' })) }, {}, prov, true);
    return cabecera('', '', '', true).replace('<h1></h1>', '<h1><span class="eq tit"></span></h1>') + `<main class="esq" data-cargando>${esqFicha()}</main>`;
  }
  const filas = n => `<div class="lista">${Array.from({ length: n }, () => `<div class="fila"><span class="eq cua"></span><div class="grow">${barra(2)}</div></div>`).join('')}</div>`;
  const cuerpo = v === 'calendario' ? `<div class="semana">${Array.from({ length: 7 }, () => `<div class="dia"><h3>${barra(1)}</h3><span class="eq caja"></span></div>`).join('')}</div>`
    : v === 'editor' ? `<span class="eq caja alta"></span>${filas(4)}` : v === 'metricas' ? `<div class="kpis">${'<span class="eq caja"></span>'.repeat(4)}</div>${filas(3)}`
    : v === 'claude' ? `<div class="chl alto">${['', 'yo', '', 'yo'].map(x => `<div class="msg ${x}"><span class="eq bur"></span></div>`).join('')}</div>` : filas(6);
  return cabecera(v === 'equipo' && esDueno() ? 'Equipo y canales' : TITULOS[v] || 'ConteniOS', subE(), '', v === 'equipo') + `<main class="esq" data-cargando><p class="sr" role="status">Cargando…</p>${cuerpo}</main>`;
}
const esqFicha = () => { const f = S.piezas.find(x => x.id === location.hash.split('/')[2]), vert = !f || f.formato !== 'largo'; return `<div class="esq esq-ficha ${vert ? 'vert' : 'hor'}" data-cargando><p class="sr" role="status">Cargando…</p><span class="eq vid"></span><div class="blk">${barra(5)}</div></div>`; };

// ------------------------------------------------------------------ entrar
function vistaEntrar() {
  if (datos.modo === 'demo') return `<div class="entrar"><img class="logotipo claro" src="marca/logotipo-claro.svg" alt="ConteniOS"><img class="logotipo oscuro" src="marca/logotipo-oscuro.svg" alt="ConteniOS"><h1 class="sr">ConteniOS</h1>
    <p class="muted">Modo de prueba: no hay cuentas de verdad ni se manda ningún correo. Elige con quién quieres entrar para probar cada rol.</p>
    <div class="usuarios">${datos.usuariosDemo().map(u => `<button class="usuario" data-act="entrar-como" data-id="${u.id}"><span class="av lg" style="--c:${colorDe(u.id)}">${esc(iniciales(u.nombre))}</span><div><b>${esc(u.nombre)}</b><span>${esc(u.descripcion)}</span></div></button>`).join('')}</div>
    <p class="help" style="margin-top:18px">Consejo: abre dos ventanas (una como Moha y otra como Ayman) y verás los cambios de una en la otra.</p></div>`;
  const pedido = store.get('codigo-pedido', false), correo = store.get('correo-entrar', '') || '';
  return `<div class="entrar"><img class="logotipo claro" src="marca/logotipo-claro.svg" alt="ConteniOS"><img class="logotipo oscuro" src="marca/logotipo-oscuro.svg" alt="ConteniOS"><h1 class="sr">ConteniOS</h1>
    ${S.caducada ? `<div class="aviso info">${ico('info')}<div><b>Tu sesión ha caducado</b>Vuelve a entrar con tu correo. Lo que tenías sin guardar sigue en este dispositivo.</div></div>` : ''}
    <p class="muted">Escribe tu correo y te mandamos un código para entrar. Sin contraseñas.</p>
    <label class="f">Correo<input class="inp" type="email" id="correo" autocomplete="email" inputmode="email" enterkeyhint="send" autocapitalize="off" spellcheck="false" placeholder="tu@correo.com" value="${esc(correo)}"></label>
    <p class="help mal" id="correo-mal" role="alert" hidden></p>
    <div class="botonera"><button class="btn ${pedido ? '' : 'primary '}full" data-act="enviar-enlace">${ico('send')}${pedido ? 'Mandarme otro código' : 'Mandarme el código'}</button></div>
    <div id="paso-codigo"${pedido ? '' : ' hidden'}>
      <label class="f">Código del correo<input class="inp codigo" id="codigo" inputmode="numeric" enterkeyhint="go" autocomplete="one-time-code" maxlength="10" placeholder="12345678"></label>
      <p class="help mal" id="codigo-mal" role="alert" hidden></p>
      <div class="botonera"><button class="btn primary full" data-act="entrar-codigo">${ico('check')}Entrar</button></div>
    </div>
    <p class="help" id="enviado">${pedido ? 'Escribe aquí el código que te ha llegado al correo.' : ''}</p></div>`;
}
// Invitaciones pendientes para este correo (0.6.0, M1): nadie entra en un espacio sin aceptarlo
function bloqueInvitaciones(xs) {
  if (!xs.length) return '';
  return `<section class="sec"><h2>${ico('inbox')}Te han invitado</h2><div class="lista">${xs.map(x => `<div class="miembro"><span class="av lg" style="--c:${colorDe(x.espacio_id)}">${esc(iniciales(x.espacio))}</span>
    <div class="grow"><b>${esc(x.espacio)}</b><div class="small muted">Como ${esc(ROLES[x.rol] || x.rol)}${x.invita ? ' · te invita ' + esc(x.invita) : ''}</div></div>
    <button class="btn sm primary" data-act="aceptar-inv" data-id="${esc(x.miembro_id)}">${ico('check')}Aceptar</button><button class="btn sm ghost" data-act="rechazar-inv" data-id="${esc(x.miembro_id)}">Rechazar</button></div>`).join('')}</div></section>`;
}
async function vistaSinEspacio() {
  const [inv, crea] = await Promise.all([datos.invitacionesPendientes().catch(() => []), datos.puedoCrearEspacio ? datos.puedoCrearEspacio().catch(() => false) : true]);
  return `${bandaDemo()}<div class="entrar"><h1>Hola, ${esc(S.yo.nombre)}</h1>
    ${bloqueInvitaciones(inv)}
    <p class="muted">${inv.length ? 'Acepta la invitación para entrar en ese espacio.' : `Todavía no estás en ningún espacio. Pide a quien lo lleve que te invite con este correo: <b>${esc(S.yo.email)}</b>.`}</p>
    ${crea ? `<label class="f">${inv.length ? 'O crea' : 'Crea'} tu propio espacio<input class="inp" id="nuevo-esp" maxlength="80" enterkeyhint="done" placeholder="@tucuenta"></label>` : ''}
    <div class="botonera">${crea ? `<button class="btn primary" data-act="crear-espacio">${ico('plus')}Crear espacio</button>` : ''}${inv.length ? '' : `<button class="btn${crea ? '' : ' primary'}" data-act="reintentar">${ico('refresh')}Ya me han invitado</button>`}<button class="btn ghost" data-act="salir">${ico('logout')}Salir</button></div></div>`;
}

// ------------------------------------------------------------------ inicio (Te toca / Mis piezas)
// «Te toca» de esta persona: las ideas nuevas de otros salen al dueño hasta que las abre (se recuerda en este navegador)
const ideasVistas = () => new Set(store.get('ideas-vistas:' + (S.esp && S.esp.id), []));
const teTocaYo = ps => { const v = ideasVistas(); return teToca(ps, rol(), S.yo.id).filter(t => t.tipo !== 'idea' || !v.has(t.pieza.id)); };
function filaTeToca(t0) {
  const t = t0.tipo === 'idea' ? { ...t0, texto: `Nueva idea de ${(persona(t0.pieza.creado_por) || {}).nombre || 'alguien del equipo'}` } : t0;
  const p = t.pieza; const i = { revisar: 'eye', dudas: 'info', corregir: 'edit', editar: 'film', asignar: 'user', bruto: 'upload', mandar: 'spark', idea: 'bulb', gancho: 'upload' }[t.tipo];
  return `<a class="fila" href="#/pieza/${p.id}"><span class="tt-ico ${t.tipo}">${ico(i)}</span><div class="grow"><div class="t">${esc(p.titulo)}</div>
    <div class="s">${chipCanal(p.canal_id)}<span>${esc(t.texto)}</span>${p.fecha ? `<span class="tt-f">${ico('cal')}${esc(fecha(p.fecha))}${p.hora ? ' · ' + esc(p.hora) : ''}</span>` : ''}</div></div>${ico('right')}</a>`;
}
// 0.20.0 · «Te toca» es un bloque que se abre y se cierra, y se recuerda por persona y espacio. Cerrado, no se abre solo: si entra algo
// que no estaba al cerrarlo, sale el punto. `vistos`: lo que había al cerrarlo (lo que se va, se olvida: si vuelve, es nuevo)
const kTt = () => `tt:${S.yo.id}:${S.esp.id}`, claveTt = t => `${t.pieza.id}:${t.tipo}:${t.pieza.version_actual || 0}`;
function plegarTt(cerrar) { if (cerrar) store.set(kTt(), { vistos: teTocaYo(S.piezas).map(claveTt) }); else store.del(kTt()); }
// Solo con lo que acaba de decir el servidor (guardarFoto): con la copia del dispositivo, que puede ir atrasada, se olvidaría de más
function podarTt() { const q = store.get(kTt(), null); if (!q) return; const hay = new Set(teTocaYo(S.base).map(claveTt)), vistos = (q.vistos || []).filter(k => hay.has(k)); if (vistos.length !== (q.vistos || []).length) store.set(kTt(), { vistos }); }
function bloqueTeToca(tt) {
  const q = store.get(kTt(), null), nuevo = !!q && tt.some(t => !(q.vistos || []).includes(claveTt(t)));
  if (!tt.length) return `<p class="tt-nada">${ico('check')}Nada pendiente</p>`;
  return `<section class="sec tt-sec"><details class="tt" data-clave="tt"${q ? '' : ' open'}><summary>${ico('flag')}<h2>Te toca</h2><span class="tt-n">· ${tt.length}</span><span class="tt-1">${esc(tt[0].pieza.titulo)}</span>${nuevo ? '<span class="tt-nuevo"><i class="tdot"></i><span class="sr">Hay algo nuevo</span></span>' : ''}${ico('down')}</summary>
    <div class="lista">${tt.map(filaTeToca).join('')}</div></details></section>`;
}
// Al abrirlo o cerrarlo, lo de debajo se desliza desde donde estaba, en vez de dar un salto
function deslizarDebajo(sec) {
  const xs = []; for (let n = sec.nextElementSibling; n; n = n.nextElementSibling) xs.push([n, n.getBoundingClientRect().top]);
  rAF(() => { if (quieto()) return; for (const [n, y] of xs) { const d = y - n.getBoundingClientRect().top; if (d && n.animate) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }); } });
}
// Las filas de una lista grande: en el ordenador, en columnas fijas (día · título y canal · fase · formato y hora · quién); en el móvil, como siempre
function filaGrande(p) {
  const hoy = hoyIso(), cuando = p.fecha === hoy ? ' hoy' : p.fecha && p.fecha < hoy ? ' pasada' : '';
  return `<a class="fila gr${cuando}" href="#/pieza/${p.id}"><div class="fecha">${p.fecha ? `<b>${new Date(p.fecha + 'T12:00').getDate()}</b><span>${esc(fecha(p.fecha, { weekday: 'short' }))}</span>${cuando === ' hoy' ? '<span class="sr">hoy</span>' : ''}` : '<span>sin fecha</span>'}</div>
    <div class="grow"><div class="t">${esc(p.titulo)}</div><div class="s"><span class="g-fase">${pillPieza(p)}${p.correcciones_abiertas && faseAntes(p.fase, 'listo') ? `<span class="pill rosa">${p.correcciones_abiertas} por corregir</span>` : ''}</span><span class="g-canal">${chipCanal(p.canal_id)}</span><span class="g-fmt">${esc(formatoNombre(p.formato))}${p.hora ? ' · ' + esc(p.hora) : ''}</span>${quienEdita(p, true)}</div></div>${ico('right')}</a>`;
}
function filaPieza(p) {
  return `<a class="fila" href="#/pieza/${p.id}"><div class="fecha">${p.fecha ? `<b>${new Date(p.fecha + 'T12:00').getDate()}</b><span>${esc(fecha(p.fecha, { weekday: 'short' }))}</span>` : '<span>sin fecha</span>'}</div>
    <div class="grow"><div class="t">${esc(p.titulo)}</div><div class="s">${pillPieza(p)}${chipCanal(p.canal_id)}<span>${esc(formatoNombre(p.formato))}${p.hora ? ' · ' + esc(p.hora) : ''}</span>${p.correcciones_abiertas && faseAntes(p.fase, 'listo') ? `<span class="pill rosa">${p.correcciones_abiertas} por corregir</span>` : ''}${quienEdita(p, true)}</div></div>${ico('right')}</a>`;
}
const porFecha = (a, b) => String(a.fecha || '9999').localeCompare(String(b.fecha || '9999')) || String(a.hora || '').localeCompare(String(b.hora || ''));
// Primera vez: tres pasos cortos según el papel. Los del dueño se tachan solos; los demás se quitan con «Entendido»
function bloquePrimera() {
  const k = `pasos:${S.yo.id}:${S.esp.id}`; if (store.get(k, false)) return '';
  const r = rol(), hecho = [S.canales.length > 0, S.piezas.length > 0, S.miembros.length > 1 || (S.editoresAuto || []).some(e => e.activo !== false)];
  if (r === 'dueno' ? hecho.every(Boolean) || S.piezas.length > 3 : S.piezas.some(p => p.asignado_a === S.yo.id && !faseAntes(p.fase, 'para_revisar')) || (r === 'colaborador' && S.piezas.some(p => p.creado_por === S.yo.id))) return '';
  const pasos = r === 'dueno' ? [['Añade tus canales', 'Tus cuentas de YouTube, Instagram o TikTok: cada pieza va a una.', `<a class="btn sm" href="#/equipo">Añadir canal</a>`], ['Crea la primera pieza', 'Con un título basta; el guion y la fecha, cuando quieras.', `<button class="btn sm" data-act="nueva">Crear pieza</button>`],
      ['Decide quién edita', 'Invita a una persona, o instala tu editor automático.', `<a class="btn sm" href="#/equipo">Invitar</a><button class="btn sm ghost" data-act="instalar-editor">Editor automático</button>`]]
    : r === 'editor' ? [['Abre lo que te asignen', 'Sale aquí, con sus indicaciones y el enlace al vídeo en bruto.'], ['Edítalo y pega el enlace', 'En la pestaña «Edición» de la pieza.'], ['Mándalo a revisar', `${nombreDueno()} lo aprueba o te deja correcciones con su minuto.`]]
    : [['Apunta tus ideas', 'Con «Nueva idea»: de qué va y por qué ahora.'], ['Sube el bruto cuando esté grabado', 'Pega su enlace de Drive en la pieza.'], ['Mira cuándo sale', 'En el calendario ves todo lo que está previsto.']];
  return `<section class="primera"><h2>${r === 'dueno' ? 'Para empezar' : 'Cómo funciona'}</h2><ol>${pasos.map(([t, x, bt], i) => `<li class="${r === 'dueno' && hecho[i] ? 'hecho' : ''}"><span class="n">${r === 'dueno' && hecho[i] ? ico('check') : i + 1}</span><div class="grow"><b>${esc(t)}</b><span>${esc(x)}</span></div>${bt && !hecho[i] ? `<div class="bts">${bt}</div>` : ''}</li>`).join('')}</ol>
    <button class="btn sm ghost" data-act="pasos-ok">${r === 'dueno' ? 'No volver a enseñarlo' : 'Entendido'}</button></section>`;
}
function vistaInicio() {
  const piezas = conFiltro(S.piezas);
  const tt = teTocaYo(piezas);
  const bloqueTt = bloqueTeToca(tt);
  if (rol() === 'editor') {
    const mias = piezas.filter(p => p.asignado_a === S.yo.id).sort(porFecha);
    const enTt = new Set(tt.map(t => t.pieza.id));
    const abiertas = mias.filter(p => faseAntes(p.fase, 'listo') && !enTt.has(p.id)), hechas = mias.filter(p => !faseAntes(p.fase, 'listo'));
    return cabecera('Mis piezas', subE()) + `<main class="inicio">${bloqueSinGuardar()}${bloquePrimera()}${barraCanales()}${bloqueTt}
      <section class="sec grande"><h2>${ico('film')}Asignadas a ti</h2><div class="lista">${abiertas.map(filaGrande).join('') || `<p class="vacio">${enTt.size ? 'Nada más: lo que tienes asignado está arriba, en «Te toca».' : 'No tienes piezas asignadas. Cuando te asignen una, saldrá aquí.'}</p>${enTt.size ? '' : '<p class="vacio-ir"><a class="btn sm" href="#/calendario">Ver el calendario</a></p>'}`}</div></section>
      ${hechas.length ? `<section class="sec grande"><h2>${ico('check')}Terminadas</h2><div class="lista">${hechas.reverse().slice(0, 10).map(filaGrande).join('')}</div></section>` : ''}
      <p class="help">${puede('ver_todas_las_piezas') ? 'Ves también el resto de piezas del espacio en Tablero y Calendario' : 'Solo abres las piezas que te asignan; el calendario lo ves entero'}${puede('editar_calendario') ? ', y puedes mover las piezas de día y hora.' : ', en lectura.'}</p></main>`;
  }
  const L = lunesDe(hoyIso()), D = sumarDias(L, 6);
  const semana = piezas.filter(p => p.fecha && p.fecha >= L && p.fecha <= D).sort(porFecha);
  if (rol() === 'colaborador') {
    const ideas = piezas.filter(p => p.fase === 'idea').sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
    return cabecera('Inicio', subE(), botonNueva()) + `<main class="inicio">${bloqueSinGuardar()}${bloquePrimera()}${barraCanales()}${bloqueTt}
      <section class="sec grande"><h2>${ico('bulb')}Ideas</h2><div class="lista">${ideas.map(filaGrande).join('') || `<div class="vacio"><p>Sin ideas todavía.</p><button class="btn sm" data-act="nueva">${ico('bulb')}Apuntar una idea</button></div>`}</div></section>
      <section class="sec grande"><h2>${ico('cal')}Esta semana</h2><div class="lista">${semana.map(filaGrande).join('') || '<p class="vacio">Ninguna idea tuya con fecha esta semana.</p>'}</div></section></main>`;
  }
  const cuenta = f => piezas.filter(p => f.includes(p.fase)).length;
  const cont = [['Para revisar', cuenta(['para_revisar']), 'Para revisar'], ['Editando', cuenta(['editando']), 'Editando'], ['Listas', cuenta(['listo', 'programado']), 'Listo'], ['Esta semana', semana.length, '']];
  return cabecera('Te toca', subE(), botonNueva()) + `<main class="inicio">${bloqueSinGuardar()}${bloquePrimera()}${barraCanales()}
    ${bloqueTt}${avisoEstilos(false)}
    <div class="ini-sem"><nav class="contadores" aria-label="De un vistazo">${cont.map(([t, x, col]) => `<a href="${col ? '#/tablero' : '#/calendario'}"${col ? ` data-act="ir-col" data-id="${col}"` : ' data-act="ir-semana"'} class="${x ? '' : 'cero'}"><b>${x}</b><span>${t}</span></a>`).join('')}</nav>
    <section class="sec grande"><h2>${ico('cal')}Esta semana</h2><div class="lista">${semana.map(filaGrande).join('') || `<div class="vacio"><p>Nada con fecha esta semana.</p><a class="btn sm" href="#/calendario">Ir al calendario</a></div>`}</div></section></div></main>`;
}

// ------------------------------------------------------------------ tablero
const COLUMNAS = [
  { t: 'Ideas y guion', f: ['idea', 'guion'] }, { t: 'Por grabar', f: ['por_grabar'] }, { t: 'Grabado', f: ['grabado'] }, { t: 'Editando', f: ['editando'] },
  { t: 'Para revisar', f: ['para_revisar'] }, { t: 'Listo', f: ['listo', 'programado'] }, { t: 'Publicado', f: ['publicado'] },
];
const fechaCorta = p => p.fecha ? `${fecha(p.fecha, { weekday: 'short' }).replace('.', '')} ${new Date(p.fecha + 'T12:00').getDate()}${p.hora ? ' · ' + p.hora : ''}` : '';
const avQuien = p => p.asignado_claude ? avClaude() : p.asignado_a ? avatar(p.asignado_a) : '<span class="av sin" title="Sin asignar">–</span>';
// 0.25.0 · en qué redes falta una pieza que ya está en alguna
const nombreRed = r => (REDES.find(x => x.id === r) || {}).nombre || r;
const faltaTxt = p => { const f = ['listo', 'programado', 'publicado'].includes(p.fase) ? faltaEn(p) : []; return f.length > 1 ? `Faltan ${f.length} redes` : f.length ? `Falta ${nombreRed(f[0])}` : ''; };
function tarjeta(p, unaFase) {
  const mini = (p.miniaturas || []).find(m => m.elegida), miniSrc = mini && (mini.ruta ? (S.miniUrls || {})[mini.ruta] : null);
  return `<a class="nc${miniSrc ? ' con-mini' : ''}" href="#/pieza/${p.id}"${esDueno() ? ` draggable="true" data-arrastra="${p.id}"` : ''}>${miniSrc ? `<img class="nc-mini" src="${esc(miniSrc)}" alt="" loading="lazy">` : ''}<div class="flags">${unaFase && !(p.editar === 'editando' && p.fase !== 'editando') ? '' : pillPieza(p)}${chipCanal(p.canal_id)}${p.fase === 'para_revisar' && esDueno() ? '<span class="tetoca">Te toca</span>' : ''}${p.correcciones_abiertas && faseAntes(p.fase, 'listo') ? `<span class="pill rosa">${p.correcciones_abiertas} por corregir</span>` : ''}${faltaTxt(p) ? `<span class="pill rosa">${esc(faltaTxt(p))}</span>` : ''}</div>
    <div class="nt">${esc(p.titulo)}</div><div class="nm">${avQuien(p)}<span class="nf">${esc(fechaCorta(p))}</span></div></a>`;
}
// 0.28.1 · arrastrar una tarjeta a otra columna (Moha: «no se puede seleccionar y mover la tarjeta de los vídeos»). Solo el dueño, como en la ficha
function moverColumna(id, t) {
  const p = S.piezas.find(x => x.id === id), c = COLUMNAS.find(x => x.t === t);
  if (!p || !c || c.f.includes(p.fase)) return;
  if (p.editar === 'editando') return toast('Se está editando ahora: se mueve sola al acabar.', 1);
  // «Editando» no es solo una columna: con el editor automático, hay que mandarla con sus indicaciones
  if (t === 'Editando' && !p.asignado_a && puedeMandarA(p, true)) { store.set('tab:' + id, 'edicion'); go('#/pieza/' + id); return toast('Escribe las indicaciones y pulsa «Mandar a editar».'); }
  const poner = (fase, subido) => { const k = { fase, ...(Array.isArray(p.subido) ? { subido } : {}) }; return alMomento(id, q => ({ ...q, ...k }), () => datos.actualizarPieza(id, k), { campos: Object.keys(k), reintenta: () => moverColumna(id, t) }); };
  const antes = [p.fase, p.subido];
  return poner(c.f[0], c.f[0] === 'publicado' ? [...(p.redes || [])] : p.fase === 'publicado' ? [] : p.subido).then(ok => { if (ok) toast(`Movida a «${t}»`, 0, { txt: 'Deshacer', fn: () => poner(...antes) }); });
}
function vistaTablero() {
  // 0.14.1 · la miniatura elegida, de portada (enlaces firmados de una vez; al llegar, se vuelve a pintar)
  const faltan = S.piezas.map(p => ((p.miniaturas || []).find(m => m.elegida) || {}).ruta).filter(r => r && !(S.miniUrls || {})[r]);
  if (faltan.length && !S.pidiendoMinis) { const esp = S.esp.id; S.pidiendoMinis = true; firmar(faltan, x => datos.urlsMiniaturas(x)).then(o => { S.pidiendoMinis = false; if (S.esp && S.esp.id === esp && Object.keys(o).length) { Object.assign(S.miniUrls = S.miniUrls || {}, o); if (vistaActual() === 'tablero') render(true, true); } }).catch(() => { S.pidiendoMinis = false; }); }
  const cols = COLUMNAS.map(c => { const ps = conFiltro(S.piezas).filter(p => c.f.includes(p.fase)).sort(c.t === 'Publicado' ? (a, b) => porFecha(b, a) : porFecha), tope = ((S.mas || {})[c.t] || 20); const col = (FASES.find(f => f.id === c.f[0]) || {}).id;
    return `<details class="col"${esDueno() ? ` data-col="${esc(c.t)}"` : ''} ${ps.length && c.t !== 'Publicado' ? 'open' : ''}><summary><span class="fase f-${col}"></span><span class="ctit">${esc(c.t)}</span><span class="count">${ps.length}</span><span class="col-fl">${ico('down')}</span></summary><div class="cards">${ps.slice(0, tope).map(x => tarjeta(x, c.f.length === 1)).join('') || '<p class="vacio small">Vacío</p>'}${ps.length > tope ? `<button class="btn sm ghost" data-act="tablero-mas" data-id="${esc(c.t)}">Ver ${Math.min(ps.length - tope, 60)} más de ${ps.length - tope}</button>` : ''}</div></details>`; }).join('');
  return cabecera('Tablero', subE(esDueno() ? '' : 'Solo lectura'), botonNueva()) + `<main class="ancho">${barraCanales()}${S.piezas.length ? `<div class="board">${cols}</div>` : `<section class="vacio-g"><span class="ah-ic">${ico('board')}</span><h2>Aquí se ve por dónde va cada pieza</h2><p class="muted">${rol() === 'editor' ? 'Todavía no hay ninguna.' : 'Empieza por una idea: irá pasando de columna hasta publicarse.'}</p>${rol() === 'editor' ? '' : `<button class="btn primary" data-act="nueva">${ico('plus')}${esDueno() ? 'Crear la primera pieza' : 'Apuntar una idea'}</button>`}</section>`}</main>`;
}

// ------------------------------------------------------------------ calendario (mes y semana, con quién edita)
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function colorPieza(p) { return p.asignado_claude ? '#C66A4A' : p.asignado_a ? colorDe(p.asignado_a) : '#9AA0AC'; }
// Quién edita la pieza principal del día según el reparto: del canal filtrado, o de cada canal activo (sin canales, el del espacio)
function reglaDia(i) {
  const fuentes = activos().length ? activos().filter(canalEnFiltro).map(c => c.reparto || {}) : [S.esp.reparto || {}];
  const vistos = new Set();
  return fuentes.map(rep => rep[i + 1] || rep.defecto).filter(Boolean).map(r => {
    const k = r.tipo === 'persona' ? r.usuario_id : r.tipo; if (vistos.has(k)) return ''; vistos.add(k);
    return r.tipo === 'claude' ? avClaude() : r.tipo === 'persona' && persona(r.usuario_id) ? avatar(r.usuario_id) : '';
  }).join('');
}
function sinFechaCal() {   // 0.14.2
  const xs = conFiltro(S.piezas || []).filter(p => !p.fecha && !p.borrado && p.fase !== 'publicado' && (!faseAntes(p.fase, 'grabado') || esperaGancho(p)));   // 0.19.0: y los clips que esperan su gancho
  if (!xs.length) return '';
  return `<details class="blk sin-fecha"${xs.length <= 6 ? ' open' : ''}><summary class="bhd"><h2>${ico('cal')}Sin fecha <span class="cnt">${xs.length}</span></h2><span class="grow"></span>${ico('down')}</summary>
    <p class="help" style="margin-top:0">Grabadas, editándose o listas que aún no tienen día de salida (los clips nuevos, aquí). Ponles fecha en su ficha.</p>
    <div class="lista">${xs.map(filaPieza).join('')}</div></details>`;
}
async function vistaCalendario() {
  const { modo, ref } = S.cal; const hoy = hoyIso();
  let desde, hasta, titulo, corto = '';
  if (modo === 'mes') { const d = new Date(ref + 'T12:00'); const primero = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; desde = lunesDe(primero); hasta = sumarDias(desde, 41); titulo = cap(fecha(primero, { month: 'long', year: 'numeric' })); corto = cap(fecha(primero, { month: 'short' })) + ' ' + d.getFullYear(); }
  else { desde = lunesDe(ref); hasta = sumarDias(desde, 6); const mesDe = f => fecha(f, { month: 'short' });
    titulo = mesDe(desde) === mesDe(hasta) ? `${+desde.slice(8)}–${+hasta.slice(8)} ${mesDe(hasta)}` : `${+desde.slice(8)} ${mesDe(desde)} – ${+hasta.slice(8)} ${mesDe(hasta)}`; }
  // quien ve todas las piezas ya las tiene: sin esperar a nada (y un cambio de día se ve al momento). Los demás, las pide el servidor
  const todas = puede('ver_todas_las_piezas') ? S.piezas.map(p => ({ ...p, puede_abrir: true, puede_mover: puede('editar_calendario') }))
    : (await mem.lee(`cal:${desde}:${hasta}`, () => datos.calendario(S.esp.id, desde, hasta))).map(conCapas);
  const evs = conFiltro(todas).filter(p => p.fecha && p.fecha >= desde && p.fecha <= hasta).sort(porFecha);
  const delDia = f => evs.filter(e => e.fecha === f);
  const arr = e => e.puede_mover ? ` draggable="true" data-arrastra="${e.id}"` : '';
  const ev = e => `<button class="ev f-${esc(e.fase)}${e.puede_abrir ? '' : ' cerrada'}"${arr(e)} data-act="abrir-ev" data-id="${e.id}" data-f="${esc(e.fecha || '')}" data-h="${esc(e.hora || '')}" data-abre="${e.puede_abrir ? 1 : 0}" data-mueve="${e.puede_mover ? 1 : 0}" data-quien="${esc(laEdita(e, 'Esta pieza la edita'))}" title="${esc(e.titulo)} · ${esc(faseNombre(e.fase))}${canalDe(e.canal_id) ? ' · ' + esc(canalDe(e.canal_id).nombre) : ''} · ${esc(laEdita(e).toLowerCase())}">
    ${e.asignado_claude ? avClaude() : e.asignado_a ? avatar(e.asignado_a) : ''}<span class="eh">${esc(e.hora || '')}</span><span class="et">${esc(e.titulo)}</span></button>`;
  let cuerpo;
  if (modo === 'mes') {
    const mesRef = ref.slice(0, 7);
    cuerpo = `<div class="mes">${DIAS.map(d => `<div class="dn">${d.slice(0, 3)}</div>`).join('')}${Array.from({ length: 42 }, (_, i) => { const f = sumarDias(desde, i);
      return `<div class="cd${f === hoy ? ' hoy' : ''}${f.slice(0, 7) !== mesRef ? ' fuera' : ''}" data-dia="${f}"><span class="cn">${+f.slice(8)}</span>${delDia(f).map(ev).join('')}</div>`; }).join('')}</div>`;
  } else {
    const tarjeta = e => { const c = canalDe(e.canal_id);
      return `<button class="evs f-${esc(e.fase)}"${arr(e)} data-act="abrir-ev" data-id="${e.id}" data-f="${esc(e.fecha || '')}" data-h="${esc(e.hora || '')}" data-abre="${e.puede_abrir ? 1 : 0}" data-mueve="${e.puede_mover ? 1 : 0}" data-quien="${esc(laEdita(e, 'Esta pieza la edita'))}" title="${esc(e.titulo)} · ${esc(faseNombre(e.fase))}${c ? ' · ' + esc(c.nombre) : ''} · ${esc(laEdita(e).toLowerCase())}">
        <span class="e1"><span class="fdot"></span><span class="fnm">${esc(faseNombre(e.fase))}</span>${c ? `<span class="ered" style="--cc:${esc(c.color)}" title="${esc(nombreCanal(c))}">${platIco(c.plataforma)}</span>` : ''}</span>
        <span class="t">${esc(e.titulo)}</span>
        <span class="e3"><span class="eav" title="${esc(laEdita(e))}">${e.asignado_claude ? avClaude() : e.asignado_a ? avatar(e.asignado_a) : `<span class="av sin">–</span>`}</span><span class="grow"></span>${e.hora ? `<span class="eho">${esc(e.hora)}</span>` : ''}${e.puede_mover ? `<span class="mover" data-act="mover" data-id="${e.id}" data-f="${e.fecha}" data-h="${esc(e.hora || '')}" data-t="${esc(e.titulo)}" role="button" aria-label="Mover de día" title="Mover de día">${ico('cal')}</span>` : e.puede_abrir ? '' : ico('lock')}</span></button>`; };
    cuerpo = `<div class="semana">${Array.from({ length: 7 }, (_, i) => { const f = sumarDias(desde, i); const xs = delDia(f);
      return `<div class="dia${f === hoy ? ' hoy' : ''}${xs.length ? '' : ' libre'}" data-dia="${f}"><h3><span class="dnom">${esc(fecha(f, { weekday: 'long' }))}</span><span class="dnum">${+f.slice(8)}</span>${f === hoy ? '<span class="hoyt">Hoy</span>' : ''}<span class="rep" title="Reparto: quién edita la pieza principal">${reglaDia(i)}</span></h3>
        ${xs.map(tarjeta).join('') || '<p class="dvacio">Sin piezas</p>'}</div>`; }).join('')}</div>`;
  }
  const personas = S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador');
  return cabecera('Calendario', subE(puede('editar_calendario') ? '' : 'Solo lectura'), botonNueva()) + `<main>${barraCanales()}
    <div class="calbar"><div class="calnav"><button class="iconbtn" data-act="cal-mover" data-n="-1" aria-label="Anterior">${ico('left')}</button><h2><span class="tl">${esc(titulo)}</span>${corto ? `<span class="tc">${esc(corto)}</span>` : ''}</h2><button class="iconbtn" data-act="cal-mover" data-n="1" aria-label="Siguiente">${ico('right')}</button>
      <button class="btn sm ghost" data-act="cal-hoy">Hoy</button></div>
      <div class="vsw" role="tablist"><button class="${modo === 'semana' ? 'on' : ''}" data-act="cal-modo" data-m="semana">Semana</button><button class="${modo === 'mes' ? 'on' : ''}" data-act="cal-modo" data-m="mes">Mes</button></div>${esDueno() && modo === 'semana' ? `<button class="btn sm" data-act="rellenar" data-lunes="${desde}" title="${S.filtro ? 'Solo en el canal elegido' : 'En todos los canales con reparto'}">${ico('spark')}Rellenar con el reparto${S.filtro && canalDe(S.filtro) ? ' · ' + esc(canalDe(S.filtro).nombre) : ''}</button>` : ''}</div>
    ${cuerpo}
    ${sinFechaCal()}
    <details class="leyenda"><summary>${ico('info')}Leyenda${puede('editar_calendario') ? ' · arrastra una pieza a otro día para moverla (con el teclado: M, o Alt y las flechas)' : ' · calendario en lectura'}</summary><div class="ley">${personas.map(m => `<span class="quien">${avatar(m.usuario_id)}<span>${esc(m.nombre)}</span></span>`).join('')}<span class="quien">${avClaude()}<span>Editor automático</span></span>${activos().map(c => chipCanal(c.id, true)).join('')}${FASES.map(f => fasePill(f.id)).join('')}</div></details></main>`;
}

// ------------------------------------------------------------------ ficha de la pieza
const esVideoDirecto = u => /^demo\//.test(u) || /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u);
const driveId = u => { const m = String(u).match(/drive\.google\.com\/file\/d\/([\w-]+)/); return m ? m[1] : null; };
// 0.10.1 · el vídeo de cualquier ficha (Moha: «aunque ya esté subido o aunque esté en otra fase pueda ver yo el vídeo»)
const ytId = u => { const m = String(u || '').match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})/); return m ? m[1] : null; };
const esInstagram = u => /^https:\/\/(www\.)?instagram\.com\/(reel|reels|p)\//i.test(String(u || ''));
// Lo publicado: YouTube con su reproductor sin cookies; Instagram, una tarjeta con el enlace (su inserción necesita un script de fuera)
function videoPublicado(url, vert) {
  const id = ytId(url);
  if (id) return `<iframe class="yt" src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="Vídeo publicado en YouTube" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe>`;
  if (esInstagram(url)) return `<div class="ig-card"><span class="ig-ic">${redIco('instagram')}</span><span class="muted">Instagram no deja reproducirlo aquí.</span><a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ico('link')}Ver en Instagram</a></div>`;
  return '';
}
// Qué vídeo enseña la ficha, por orden: la vista previa del editor → la última versión editada → lo publicado → el bruto (Drive)
function fuenteVideo(p, ed, pvUrl) {
  if (p.formato === 'carrusel') return null;   // un carrusel no es un vídeo (su «editado» es el diseño)
  const prev = pvUrl ? { tipo: 'previa', etiqueta: `${TIPO_PREVIA[ed.previa_tipo] || 'Vista previa'} · ${horaTxt(ed.previa_hora)}`, titulo: 'Vista previa' } : null;
  if (p.editado_url && (esVideoDirecto(p.editado_url) || !prev)) {
    const v = p.versiones.at(-1) || {};
    if (esVideoDirecto(p.editado_url) || driveId(p.editado_url)) return { tipo: 'editado', titulo: 'Editado', etiqueta: `Versión ${p.version_actual}` + (v.creado ? ' · ' + fechaHora(v.creado) : '') + (v.nota ? ' · «' + v.nota + '»' : ''), url: p.editado_url };
  }
  if (prev) return prev;
  if (p.editado_url) return { tipo: 'enlace', titulo: 'Editado', etiqueta: `Versión ${p.version_actual}`, url: p.editado_url };
  if (p.publicado_url && (ytId(p.publicado_url) || esInstagram(p.publicado_url))) return { tipo: 'publicado', titulo: 'Publicado', etiqueta: ytId(p.publicado_url) ? 'Publicado en YouTube' : 'Publicado en Instagram', url: p.publicado_url };
  if (p.bruto_url && driveId(p.bruto_url) && !(p.asignado_claude && p.bruto_ruta)) return { tipo: 'bruto', titulo: 'Bruto', etiqueta: 'Bruto', url: p.bruto_url };
  return null;
}
// 0.22.1 · la vista previa de un vídeo largo pesa unos 20 MB y el navegador se la bajaba con solo abrir la ficha: ahora, cuando se le da a
// reproducir. Mientras, de portada, su miniatura (la elegida o la primera que haya). Los cortos pesan poco: como siempre.
function cargaVideo(vert, p) {
  if (vert) return 'preload="metadata"';
  const ms = ((p || {}).miniaturas || []).filter(m => m.ruta && (S.miniUrls || {})[m.ruta]), m = ms.find(x => x.elegida) || ms[0];
  return `preload="none" class="espera"${m ? ` poster="${esc(S.miniUrls[m.ruta])}"` : ''}`;
}
// Lleva el vídeo a un segundo, también si aún no se ha cargado (entonces se carga y, al saber cuánto dura, salta: «loadedmetadata»)
function alSegundo(v, s) { S.vt[kVid()] = s; if (v.readyState >= 1) v.currentTime = s; else { v.preload = 'metadata'; v.load(); } }
function videoFicha(f, pvUrl, vert, conIds, editadoUrl, p) {   // 0.18.2: editadoUrl, para poner «Ver en Drive» y «Descargar» también bajo la vista previa
  if (!f) return '';
  const id = x => conIds ? ` id="${x}"` : '';
  let cuerpo;
  if (f.tipo === 'previa') cuerpo = `<video${id('vp')} controls playsinline ${cargaVideo(vert, p)} src="${esc(pvUrl)}"></video>`;
  else if (f.tipo === 'publicado') cuerpo = videoPublicado(f.url, vert);
  else if (f.tipo === 'editado' && esVideoDirecto(f.url)) cuerpo = `<video${id('vv')} controls playsinline ${cargaVideo(vert, p)} src="${esc(f.url)}"></video>`;
  else if (driveId(f.url)) cuerpo = `<iframe${id('vf')} src="https://drive.google.com/file/d/${esc(driveId(f.url))}/preview" allow="autoplay" title="${esc(f.etiqueta)}" loading="lazy"></iframe>`;
  else cuerpo = `<p class="help">Este enlace no se puede ver aquí.</p>`;
  const abrir = f.tipo === 'editado' || f.tipo === 'enlace' ? enlacesEditado(f.url) : f.tipo === 'previa' && editadoUrl ? enlacesEditado(editadoUrl) : f.tipo === 'bruto' ? enlacesBruto(f.url) : f.tipo === 'publicado' && ytId(f.url) ? enlace(f.url, 'Abrir en YouTube') : '';
  const otras = p && abrir && (f.tipo === 'editado' || (f.tipo === 'previa' && editadoUrl)) ? otrasVersiones((p.versiones || []).find(v => v.url === (f.tipo === 'editado' ? f.url : editadoUrl))) : '';
  return `<div class="vprev fv ${vert ? 'vert' : 'hor'} fuente-${f.tipo}"><div class="vtag">${esc(f.etiqueta)}</div>${cuerpo}${abrir ? `<div class="vlinks">${abrir}${otras}</div>` : ''}</div>`;
}
// 0.18.1 · Debajo del vídeo, «Ver en Drive» y «Descargar» (Moha: «un enlace o un botoncito pequeño para ir a verlo en drive
// para descargarlo»). Si no es un archivo de Drive, el enlace de siempre.
const enlaceDescarga = (url, txt) => `<a class="enlace" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ico('download')}<span>${esc(txt)}</span></a>`;
const descargaDrive = (d, txt) => enlaceDescarga(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(d)}&export=download&confirm=t`, txt);
// 0.30.0 · las demás versiones de ese vídeo (la de Shorts, con otra despedida), con su nombre
const otrasVersiones = v => (v && Array.isArray(v.otros) ? v.otros : []).map(o => enlace(o.url, `Ver «${o.para}» en Drive`) + (driveId(o.url) ? descargaDrive(driveId(o.url), `Descargar «${o.para}»`) : '')).join('');
const enlacesBruto = url => enlace(url, 'Abrir el bruto en Drive') + (driveId(url) ? descargaDrive(driveId(url), 'Descargar el bruto') : '');
function enlacesEditado(url) {
  const d = driveId(url);
  return d ? enlace(url, 'Ver en Drive') + descargaDrive(d, 'Descargar')
    : enlace(url, /^https:\/\/drive\.google\.com\//.test(url || '') ? 'Ver en Drive' : 'Abrir el editado');
}
const enlace = (url, txt) => url ? `<a class="enlace" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ico('link')}<span>${esc(txt || url)}</span>${ico('right')}</a>` : '';
function textoBloque(campo, titulo, valor, editable, ph) {
  return `<label class="f">${esc(titulo)}${editable ? `<textarea class="inp" data-campo="${campo}" placeholder="${esc(ph || '')}">${esc(valor || '')}</textarea>` : `<div class="texto${valor ? '' : ' vacio-t'}" style="margin-top:4px;color:var(--text);font-weight:400">${esc(valor || 'Vacío')}</div>`}</label>`;
}
// 0.14.1 · «Título y miniatura» (Moha: «para Youtube, para las fichas habría que dejar un hueco para las miniaturas y los títulos»)
const idCorto = () => Math.random().toString(36).slice(2, 10);
const esYoutube = p => p.formato === 'largo' || (canalDe(p.canal_id) || {}).plataforma === 'youtube';
function bloquePaquete(p, edita, dueno, urls) {
  if (!esYoutube(p) || p.formato === 'carrusel') return '';
  const ts = p.titulos || [], ms = p.miniaturas || [];
  if (!edita && !ts.length && !ms.length) return '';
  const elegido = ts.find(t => t.elegido);
  const tit = edita ? `<div class="tits">${ts.map((t, i) => `<div class="tit"><input type="radio" name="tit-el" data-act-change="tit-elegir" data-i="${i}" ${t.elegido ? 'checked' : ''} aria-label="Elegir este título">
      <textarea class="inp crece" rows="1" data-act-change="tit-texto" data-i="${i}" maxlength="150" placeholder="Título ${i + 1}">${esc(t.texto)}</textarea><span class="faint small tit-n">${(t.texto || '').length}</span>
      <button class="iconbtn" data-act="tit-quitar" data-i="${i}" aria-label="Quitar este título">${ico('x')}</button></div>`).join('')}</div>
      ${ts.length < 5 ? `<button class="btn sm" data-act="tit-add">${ico('plus')}Añadir título</button>` : ''}`
    : `<ul class="tits-leer">${ts.map(t => `<li${t.elegido ? ' class="elegido"' : ''}>${esc(t.texto)}${t.elegido ? ' <span class="pill ok">Elegido</span>' : ''}</li>`).join('')}</ul>`;
  const mini = (m, i) => {
    const src = m.ruta ? urls[m.ruta] : null;
    const img = src ? `<img src="${esc(src)}" alt="Miniatura ${i + 1}" loading="lazy">` : m.url && !m.ruta ? `<a class="mini-drive" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${ico('link')}Ver en Drive</a>` : `<span class="mini-vacia">${ico('eye')}${m.ruta ? 'La imagen no ha cargado' : 'Solo la idea'}</span>`;
    const drive = !m.ruta ? '' : m.url ? `<a class="mini-drive" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${ico('folder')}Abrir en Drive</a>` : m.alta && funciona('claude') ? `<span class="mini-drive">${ico('clock')}Va a Drive con el ordenador encendido</span>` : '';
    return `<div class="mini${m.elegida ? ' elegida' : ''}"><div class="mini-img">${img}</div>${drive}
      ${edita ? `<label class="mini-el"><input type="radio" name="mini-el" data-act-change="mini-elegir" data-i="${i}" ${m.elegida ? 'checked' : ''}>${m.elegida ? 'Elegida' : 'Elegir'}</label>
        <textarea class="inp" data-act-change="mini-nota" data-i="${i}" rows="2" maxlength="300" placeholder="Texto: 3 palabras… fondo, cara, contraste">${esc(m.nota || '')}</textarea>
        <button class="btn sm ghost danger" data-act="mini-quitar" data-i="${i}">${ico('trash')}Quitar</button>`
        : `${m.elegida ? '<span class="pill ok">Elegida</span>' : ''}<p class="small">${esc(m.nota || '')}</p>`}</div>`;
  };
  // 0.22.1 · en «Resumen», debajo del vídeo (Moha: «que salgan en […] resumen debajo del vídeo antes que el guion»), y se pliega con la flecha
  return `<details class="blk plegable paquete" data-pleg="paquete"${plegado('paquete') ? '' : ' open'}><summary class="bhd"><h2>${ico('portada')}Títulos y miniaturas</h2><span class="grow"></span>${ms.length ? `<span class="pill">${ms.length}</span>` : ''}${ico('down')}</summary>
    <label class="f">Títulos<span class="faint small"> · hasta 5; marca el elegido</span></label>${tit}
    ${elegido && elegido.texto ? `<p class="help">Título final: <b>«${esc(elegido.texto)}»</b></p>` : ''}
    <label class="f">Miniaturas<span class="faint small"> · hasta 10, con su imagen, su enlace de Drive o solo la idea</span></label>
    <div class="minis">${ms.map(mini).join('')}</div>
    ${edita && ms.length < 10 ? `<div class="subida mini-add">${dueno ? `<label class="btn sm">${ico('upload')}Subir imagen<input type="file" accept="image/*" data-act-change="mini-subir" hidden></label>` : ''}
      <input class="inp" id="mini-url" type="url" placeholder="o pega un enlace de Drive (o deja solo la idea)"><button class="btn sm" data-act="mini-enlace">${ico('plus')}Añadir</button></div>
      ${dueno ? '<p class="help">Súbela tal cual, sin mirar cuánto pesa: se ajusta sola para YouTube' + (funciona('claude') ? ' y se guarda en la carpeta de este vídeo, en Drive. Las que dejes en esa carpeta también salen aquí.' : '.') + '</p>' : ''}` : ''}
  </details>`;
}
// Lo que cada persona deja plegado en «Resumen» vale para todas las piezas y se recuerda en este dispositivo
const plegado = k => store.get('pleg:' + k, false);
// 0.19.1 (P3) · los títulos y las miniaturas de `p` son siempre lo que hay en pantalla: cada tecla y cada botón los cambia al momento
// (y el bloque se repinta aquí mismo), y se guardan enteros y en orden. Así un guardado lento no pisa al siguiente.
const limpiaTitulo = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 150);
const repintarPaquete = () => render(true);
function escribePaquete(ctx, p, el) {   // con cada tecla: solo se apunta
  const i = +el.dataset.i, titulo = el.dataset.actChange === 'tit-texto', c = titulo ? 'titulos' : 'miniaturas';
  p[c] = (p[c] || []).map((x, j) => j !== i ? x : titulo ? { ...x, texto: el.value } : { ...x, nota: el.value }); anota(ctx, c, p[c]);
}
async function guardarPaquete(a, el, ctx = S.ctx, p = S.pieza) {
  if (!p || !ctx) return; const aqui = () => { if (S.pieza && S.pieza.id === ctx.id) p = S.pieza; };
  const i = +el.dataset.i, c = a.startsWith('tit') ? 'titulos' : 'miniaturas'; let borrar = null, u = '';
  if (a === 'mini-quitar') { if (!(await preguntar('¿Quitar esta miniatura?', 'Quitar'))) return; aqui(); }
  if (a === 'mini-enlace') { u = (($('#mini-url') || {}).value || '').trim(); if (u && !/^https:\/\//i.test(u)) { toast('El enlace tiene que empezar por https://', 1); return; } B.soltar(ctx, 'mini-url'); const c = $('#mini-url'); if (c) c.value = ''; }
  let xs = (p[c] || []).map(x => ({ ...x }));
  if (a === 'tit-add') xs.push({ texto: '', elegido: false });
  if (a === 'tit-quitar') { const era = xs[i] && xs[i].elegido; xs.splice(i, 1); if (era && xs[0]) xs[0].elegido = true; }
  if (a === 'tit-texto' && xs[i]) { xs[i].texto = limpiaTitulo(el.value); if (xs[i].texto && !xs.some(t => t.elegido)) xs[i].elegido = true; }
  if (a === 'tit-elegir') xs = xs.map((t, j) => ({ ...t, elegido: j === i }));
  if (a === 'mini-nota' && xs[i]) xs[i].nota = el.value.trim().slice(0, 300);
  if (a === 'mini-elegir') xs = xs.map((m, j) => ({ ...m, elegida: j === i }));
  if (a === 'mini-quitar') { const m = xs.splice(i, 1)[0]; borrar = m && [m.ruta, m.alta].filter(Boolean); if (m && m.elegida && xs[0]) xs[0].elegida = true; }
  if (a === 'mini-enlace') xs.push({ id: idCorto(), nota: '', ...(u ? { url: u } : {}), elegida: !xs.length });
  p[c] = xs; anota(ctx, c, xs);
  if (!['tit-texto', 'mini-nota'].includes(a)) await repintarPaquete();
  if (a === 'tit-add') { const t = $$('[data-act-change="tit-texto"]').at(-1); if (t) t.focus(); }
  if (await guardarTexto(ctx, c) && borrar) for (const r of borrar) await datos.borrarMiniatura(r).catch(() => {});   // primero se guarda; después se borra la imagen
}
async function subirMini(s, ctx = S.ctx, p = S.pieza) {
  const f = s.files && s.files[0]; if (!f || !p) return;
  if (s.disabled) return; s.disabled = true; const bt = s.closest('label'); if (bt) bt.classList.add('ocupado'); toast('Subiendo la miniatura…');
  try {
    const { ruta, alta } = await datos.subirMiniatura(ctx.id, f), url = await datos.urlsMiniaturas([ruta]).catch(() => ({}));
    const q = S.pieza && S.pieza.id === ctx.id ? S.pieza : p; Object.assign(S.miniUrls = S.miniUrls || {}, url);   // si se ha vuelto a pintar mientras subía, la de ahora
    q.miniaturas = [...(q.miniaturas || []), { id: idCorto(), nota: '', ruta, ...(alta ? { alta } : {}), elegida: !(q.miniaturas || []).length }]; anota(ctx, 'miniaturas', q.miniaturas); repintarPaquete(); await guardarTexto(ctx, 'miniaturas'); toast('Miniatura subida');
  } catch (e) { toast(motivo(e), 1); } finally { s.disabled = false; s.value = ''; if (bt) bt.classList.remove('ocupado'); }
}
function piezaDeOtroEspacio(p) {
  const e = S.espacios.find(x => x.id === p.espacio_id);
  return cabecera('Pieza de otro espacio', esc(S.esp.nombre), '', true) + `<main><div class="aviso">${ico('info')}<div><b>Esta pieza es de otro espacio${e ? ': ' + esc(e.nombre) : ''}</b>Ahora estás en ${esc(S.esp.nombre)}. ${e ? 'Cámbiate de espacio para abrirla.' : ''}</div></div>
    <div class="botonera">${e ? `<button class="btn primary" data-act="ir-a-espacio" data-id="${esc(e.id)}">Cambiar a ${esc(e.nombre)}</button>` : ''}<a class="btn" href="#/">Ir al inicio</a></div></main>`;
}
// Los enlaces firmados (1 h) se piden una vez y se reutilizan: la misma imagen no se vuelve a bajar en cada pantalla
const firmas = new Map();
async function firmar(rutas, fn) {
  rutas = (rutas || []).filter(Boolean); const faltan = rutas.filter(r => !(firmas.has(r) && firmas.get(r).hasta > Date.now()));
  if (faltan.length) { const o = await fn(faltan).catch(() => ({})); for (const [r, v] of Object.entries(o)) firmas.set(r, { v, hasta: Date.now() + 50 * 60e3 }); }
  return Object.fromEntries(rutas.filter(r => firmas.has(r)).map(r => [r, firmas.get(r).v]));
}
// Todo lo de la ficha, a la vez: con lo que ya se sabe de su fila no hay que esperar a una consulta para lanzar la siguiente
function datosPieza(id) {
  const f = S.piezas.find(x => x.id === id), nada = Promise.resolve(null), largo = !f || f.formato === 'largo', conRes = p => p && puedeMetricas() && (['programado', 'publicado'].includes(p.fase) || p.publicado_url);
  const pza = mem.lee('pieza:' + id, () => datos.pieza(id));
  const imgs = p => Promise.all([p && p.carrusel && (p.carrusel.imagenes || []).length ? firmar(p.carrusel.imagenes, x => datos.urlsCarrusel(x)) : {}, p ? firmar((p.miniaturas || []).map(m => m.ruta), x => datos.urlsMiniaturas(x)) : {}]);
  const edic = mem.lee('edicion:' + id, () => datos.edicion(id)).catch(() => null);
  const previa = e => (e && e.previa ? mem.lee('previa:' + e.previa, () => datos.previaUrl(e.previa), 45 * 60e3).catch(() => null) : null);
  previa((((mem.ver('editor') || {}).ediciones) || []).find(x => x.pieza_id === id));   // si el estado del editor ya la dice, se firma sin esperar a la edición
  return Promise.all([pza, largo ? mem.lee('clips:' + id, () => datos.peticionClips(id)).catch(() => null) : nada, largo && datos.peticionCarruseles ? mem.lee('carr:' + id, () => datos.peticionCarruseles(id)).catch(() => null) : nada,
    edic, edic.then(previa), mem.lee('editor', () => datos.editorEstado(S.esp.id)).catch(() => null), f ? imgs(f) : null, pza.then(p => imgs(p)), conRes(f) ? cargarMetricas().catch(() => null) : nada]);
}
// ------------------------------------------------------------------ leer el guion entero (0.24.0)
// Moha: «un sitio donde poder ver el guion completo para grabarlo, porque ahora se ven como casillas pequeñas, o poder exportarlo en
// pdf». Todo seguido y en grande; los guiones llevan Markdown de Obsidian (títulos, listas dentro de listas, tablas, citas, [[enlaces]]).
// Lo que se dice va en cita («>») y sale destacado; un párrafo entero en cursiva es una nota y se puede esconder. Un apartado cuyo título
// dice que es una versión anterior o sustituida sale plegado, y no va al PDF.
const TAMANOS_LEC = [17, 20, 24, 29, 36], VIEJO_LEC = /anterior(es)?\b|sustituid|descartad/i;
const sinMarcas = t => String(t || '').replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, (_, x) => x.split('/').pop().split('#')[0]).replace(/[*`=]{1,3}/g, '').trim();
function mdGuion(texto, pre, indice) {
  const linea = t => esc(String(t).replace(/\[\[[^\]|]*\|([^\]]+)\]\]/g, '$1').replace(/\[\[([^\]]+)\]\]/g, (_, x) => x.split('/').pop().split('#')[0]))
    .replace(/`([^`]+)`/g, '$1').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/==([^=]+)==/g, '<mark>$1</mark>').replace(/(^|[\s(«])\*([^*\n]+)\*(?=[\s).,;:»]|$)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const out = [], L = String(texto || '').replace(/\r/g, '').split('\n'); let lista = '', plegado = 0, n = 0;
  const cerrar = () => { if (lista) { out.push(`</${lista}>`); lista = ''; } };
  const titulo = (nivel, t) => { const k = `${pre}-${++n}`; if (!plegado) indice.push([k, sinMarcas(t), nivel]); out.push(`<h3 class="lec-h" id="${k}">${linea(t)}</h3>`); };
  for (let i = 0; i < L.length; i++) {
    const l = L[i], s = l.trim(); let m;
    if (!s) { if (!/^\s*([-*+]|\d+[.)])\s/.test(L[i + 1] || '')) cerrar(); continue; }
    if ((m = s.match(/^(#{1,6})\s+(.*)$/))) {
      cerrar(); const nivel = m[1].length;
      if (plegado && nivel <= plegado) { out.push('</div></details>'); plegado = 0; }
      if (!plegado && VIEJO_LEC.test(m[2])) { plegado = nivel; out.push(`<details class="lec-vieja"><summary>${linea(m[2])}</summary><div>`); }
      else titulo(nivel, m[2]);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(s)) { cerrar(); out.push('<hr>'); }
    else if (s[0] === '|') {
      cerrar(); const filas = []; for (; i < L.length && L[i].trim()[0] === '|'; i++) filas.push(L[i].trim().replace(/^\||\|$/g, '').replace(/\\\|/g, '\u0001').split('|').map(c => c.trim().replace(/\u0001/g, '|'))); i--;
      const cab = filas[1] && filas[1].every(c => /^:?-+:?$/.test(c)); const fila = (f, t) => `<tr>${f.map(c => `<${t}>${linea(c)}</${t}>`).join('')}</tr>`;
      out.push(`<div class="lec-tabla"><table>${cab ? `<thead>${fila(filas[0], 'th')}</thead>` : ''}<tbody>${filas.slice(cab ? 2 : 0).map(f => fila(f, 'td')).join('')}</tbody></table></div>`);
    } else if (s[0] === '>') { cerrar(); const q = []; for (; i < L.length && L[i].trim()[0] === '>'; i++) q.push(L[i].trim().replace(/^>\s?/, '').replace(/^\[!\w+\][-+]?\s*/, '')); i--; out.push(`<blockquote>${q.filter(Boolean).map(x => `<p>${linea(x)}</p>`).join('')}</blockquote>`); }
    else if ((m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/))) {
      const t = /\d/.test(m[2]) ? 'ol' : 'ul', sangria = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)); if (lista !== t && (!sangria || !lista)) { cerrar(); out.push(`<${t}>`); lista = t; }
      out.push(`<li class="n${sangria}${sangria ? ' ' + t : ''}"${t === 'ol' ? ` value="${parseInt(m[2], 10)}"` : ''}>${linea(m[3])}</li>`);
    } else if (/^\*\*[^*]+\*\*:?(\s*[*(].*[)*])?$/.test(s)) { cerrar(); titulo(9, s); }
    else if (/^\*(?!\*).*[^*]\*$/.test(s) && !/^\*[^*]+\*.*[^*\s].*\*[^*]+\*$/.test(s.replace(/\*\*/g, ''))) { cerrar(); out.push(`<p class="lec-nota">${linea(s.slice(1, -1))}</p>`); }
    else { cerrar(); out.push(`<p>${linea(s)}</p>`); }
  }
  cerrar(); if (plegado) out.push('</div></details>');
  return out.join('');
}
// La «Chuleta de grabación» de los guiones largos: su apartado, hasta el siguiente título de su nivel. '' si no hay
function chuletaDe(texto) {
  const L = String(texto || '').split('\n'), i = L.findIndex(l => /^#{1,6}\s.*chuleta de grabaci/i.test(l)); if (i < 0) return '';
  const nivel = L[i].match(/^#+/)[0].length, j = L.findIndex((l, k) => k > i && /^#{1,6}\s/.test(l) && l.match(/^#+/)[0].length <= nivel);
  return L.slice(i, j < 0 ? undefined : j).join('\n');
}
const hayTextoGuion = p => [p.guion_gancho, p.guion_desarrollo, p.guion_cta].some(x => (x || '').trim());
async function vistaLeerGuion(id) {
  let p; try { p = (await datosPieza(id))[0]; } catch (e) { p = e instanceof SinRed && S.piezas.find(x => x.id === id); if (!p) throw e; }
  if (p.borrado || (p.espacio_id && S.esp && p.espacio_id !== S.esp.id)) return vistaPieza(id);
  const ctx = { yo: S.yo.id, esp: p.espacio_id || S.esp.id, id, srv: Object.fromEntries(CAMPOS_TEXTO.map(c => [c, p[c]])) }, ver = c => p.fase !== 'publicado' ? B.ver(ctx, c, p[c]) : p[c];   // lo escrito y sin guardar, también
  const carr = p.formato === 'carrusel', tam = Math.min(TAMANOS_LEC.length - 1, Math.max(0, store.get('lec-tam', 1))), sinNotas = store.get('lec-sin-notas', false), indice = [];
  const chuleta = carr ? '' : chuletaDe(ver('guion_desarrollo')), solo = !!chuleta && store.get('lec-chuleta:' + id, false);
  const partes = solo ? `<section class="lec-parte">${mdGuion(chuleta, 'lec0', indice)}</section>` : [['guion_gancho', carr ? 'Portada' : 'Gancho'], ['guion_desarrollo', carr ? 'Diapositivas' : 'Desarrollo'], ['guion_cta', carr ? 'Última diapositiva' : 'Llamada a la acción']]
    .map(([c, t], i) => { const v = ver(c); if (!(v || '').trim()) return ''; indice.push([`lec${i}`, t, 0]); return `<section class="lec-parte"><h2 id="lec${i}">${t}</h2>${mdGuion(v, `lec${i}`, indice)}</section>`; }).join('');
  const notas = /class="lec-nota"/.test(partes);
  return cabecera(ver('titulo') || p.titulo, solo ? 'Chuleta de grabación' : 'Guion completo', '', true) + `<main class="lectura${sinNotas ? ' sin-notas' : ''}" style="--lec:${TAMANOS_LEC[tam]}px" data-titulo-pdf="${esc(ver('titulo') || p.titulo)}">
    <div class="lec-barra"><div class="lec-tam" role="group" aria-label="Tamaño de la letra"><button class="btn" data-act="lec-tam" data-d="-1" aria-label="Letra más pequeña"${tam === 0 ? ' disabled' : ''}>A−</button><button class="btn" data-act="lec-tam" data-d="1" aria-label="Letra más grande"${tam === TAMANOS_LEC.length - 1 ? ' disabled' : ''}>A+</button></div>
      ${chuleta ? `<button class="btn${solo ? '' : ' primary'}" data-act="lec-chuleta" data-id="${esc(id)}">${solo ? 'Ver todo el guion' : 'Solo la chuleta'}</button>` : ''}${notas ? `<button class="btn" data-act="lec-notas" aria-pressed="${sinNotas}">${sinNotas ? 'Ver notas' : 'Quitar notas'}</button>` : ''}${partes ? `<button class="btn" data-act="lec-pdf">${ico('file')}PDF</button>` : ''}</div>
    ${indice.length > 3 ? `<details class="blk plegable lec-indice"><summary class="bhd"><h2>${ico('list')}Ir a un bloque</h2><span class="grow"></span>${ico('down')}</summary><ul>${indice.map(([k, t, n]) => `<li class="${n ? 'sub' : ''}"><button class="lec-ir" data-act="lec-ir" data-a="${k}">${esc(t)}</button></li>`).join('')}</ul></details>` : ''}
    <article class="lec-hoja"><h1 class="lec-tit">${esc(ver('titulo') || p.titulo)}</h1>${partes || '<p class="vacio">Esta pieza todavía no tiene guion.</p>'}</article></main>`;
}
// Mientras se lee, la pantalla no se apaga (si el navegador deja)
let despierta = null;
async function pantallaDespierta() {
  const leyendo = vistaActual() === 'guion' && document.visibilityState === 'visible';
  try { if (leyendo && !despierta && navigator.wakeLock) { despierta = await navigator.wakeLock.request('screen'); despierta.addEventListener('release', () => { despierta = null; }); if (vistaActual() !== 'guion' && despierta) await despierta.release(); }
    else if (!leyendo && despierta) await despierta.release(); } catch (e) { despierta = null; }
}
document.addEventListener('visibilitychange', pantallaDespierta); window.addEventListener('hashchange', pantallaDespierta);

async function vistaPieza(id, nueva = {}) {
  let todo; try { todo = await datosPieza(id); }
  catch (e) { const f = e instanceof SinRed && S.piezas.find(x => x.id === id); if (!f) throw e; return htmlPieza(id, { ...f, versiones: [], mensajes: [], correcciones: [] }, {}, nueva, 'sinred'); }   // lo que ya se sabe por la lista
  const [p, petClips, petCarr, ed, pvUrl, , , [carrUrls, miniUrls]] = todo;
  if (p.borrado) return cabecera('En la papelera', esc(p.titulo), '', true) + `<main><section class="vacio-g"><span class="ah-ic">${ico('trash')}</span><h2>Esta pieza está en la papelera</h2><p class="muted">Se borra del todo a los 30 días de mandarla allí.</p><div class="botonera"><button class="btn primary" data-act="pieza-recuperar" data-id="${esc(p.id)}">${ico('undo')}Recuperar</button><a class="btn" href="#/tablero">Ir al tablero</a></div></section></main>`;
  if (p.espacio_id && S.esp && p.espacio_id !== S.esp.id) { mem.olvidar(new RegExp(':' + id + '$')); return piezaDeOtroEspacio(p); }   // 0.19.1 (R3)
  return htmlPieza(id, conCapas({ ...p }), { petClips, petCarr, ed, pvUrl, carrUrls, miniUrls }, nueva, false);
}
// `prov`: con la fila de la lista mientras llega lo demás (el título, la fase, lo que toca y el guion ya son los de verdad)
function htmlPieza(id, p, { petClips = null, petCarr = null, ed = null, pvUrl = null, carrUrls = {}, miniUrls = {} }, nueva, prov) {
  const ctx = { yo: S.yo.id, esp: p.espacio_id || S.esp.id, id, srv: Object.fromEntries(CAMPOS_TEXTO.map(c => [c, p[c]])) };
  Object.assign(nueva, { pieza: p, ctx, petClips: p.formato === 'largo' ? petClips : null, petCarr: p.formato === 'largo' ? petCarr : null });
  Object.assign(S.miniUrls = S.miniUrls || {}, miniUrls);
  if (rol() === 'dueno' && p.creado_por && p.creado_por !== S.yo.id && p.fase === 'idea') { const v = ideasVistas(); if (!v.has(id)) { v.add(id); store.set('ideas-vistas:' + S.esp.id, [...v].slice(-300)); } }
  // En revisión, si el editado es un enlace de Drive (no se puede leer el minuto), se usa la previa ligera del Mac
  const previaRev = pvUrl && ed.previa_tipo === 'final' && p.editado_url && !esVideoDirecto(p.editado_url);
  const r = rol(), mia = p.asignado_a === S.yo.id, dueno = r === 'dueno';
  const editaFicha = p.fase !== 'publicado' && (dueno || (r === 'colaborador' && p.creado_por === S.yo.id && p.fase === 'idea'));   // 0.14.2: lo publicado, de solo lectura
  for (const c of CAMPOS_TEXTO) if (c === 'indicaciones' ? dueno && p.fase !== 'publicado' : editaFicha) p[c] = B.ver(ctx, c, p[c]);   // 0.19.1: lo escrito y sin guardar, a la vista
  const carr = p.formato === 'carrusel';
  const subeBruto = p.fase !== 'publicado' && !esperaGancho(p) && (dueno || r === 'colaborador' || (r === 'editor' && mia));   // 0.19.0: el gancho grabado, por la carpeta   // 0.13.4: publicada, nadie (ni el dueño)
  const subeEditado = p.fase !== 'publicado' && (dueno || (r === 'editor' && mia && faseAntes(p.fase, 'para_revisar') && (p.bruto_url || !faseAntes(p.fase, 'grabado'))));
  const marcaListo = (dueno || (r === 'editor' && mia)) && p.editado_url && ['grabado', 'editando'].includes(p.fase);
  const cierraCorr = dueno || (r === 'editor' && mia);
  const revisa = dueno && p.fase === 'para_revisar';
  const abiertas = p.correcciones.filter(c => !c.hecha);

  // «Qué toca ahora»: una sola línea arriba con la acción principal (0.5.1; Moha: «que no sea como ahi mucha información de golpe»)
  const ultimoPaso = ed && (ed.pasos || []).length ? ed.pasos[ed.pasos.length - 1].paso : '';
  // ir: a qué parte de la pestaña lleva; solo: se esconde si ya estás en esa pestaña (lo que enseña ya se ve). M5: el texto puede llevar un nombre
  const bTab = (t, txt, prim = true, ir = '', solo = false) => `<button class="btn sm${prim ? ' primary' : ''}" data-act="tab" data-t="${esc(t)}"${ir ? ` data-ir="${esc(ir)}"` : ''}${solo ? ' data-solo="1"' : ''}>${esc(txt)}</button>`;
  // ¿la última versión es posterior a las correcciones? (con la ficha a medio cargar no se sabe: no se dice)
  const subidaTras = !prov && p.version_actual > Math.max(0, ...p.correcciones.map(c => c.version || 0));
  let subidaHtml = ''; let toca = null; // [icono, título, detalle, botones, tono]
  if (revisa) toca = ['eye', `Te toca revisar la versión ${p.version_actual}`, carr ? 'Mira el diseño y apunta lo que cambiarías, o apruébalo.' : 'Pulsa «Corregir aquí» en cada minuto que quieras cambiar, o apruébala.', bTab('edicion', 'Revisar', true, '#btn-corr'), ''];
  else if (dueno && ['dudas', 'error'].includes(p.editar) && carr && p.carrusel) toca = ['info', p.editar === 'dudas' ? 'El carrusel no se ha podido montar' : 'El montaje del carrusel no terminó', p.editor_dudas || '',
    (p.carrusel.tipo === 'frase' ? `<button class="btn sm primary" data-act="carr-rehacer" data-negro="1">${ico('file')}Hacerlo en texto negro</button>` : '')
    + `<button class="btn sm${p.carrusel.tipo === 'frase' ? '' : ' primary'}" data-act="carr-rehacer">${ico('refresh')}Volver a intentarlo</button>`, 'warn'];   // 0.19.0: sin versión montada, también
  else if (dueno && ['dudas', 'error'].includes(p.editar)) toca = ['info', p.editar === 'dudas' ? 'El editor automático tiene dudas' : 'La edición automática no terminó', p.editor_dudas || '', bTab('edicion', 'Ver y volver a mandar'), 'warn'];
  else if (p.editar === 'editando') toca = ['film', 'Editándose', ultimoPaso, bTab('edicion', 'Ver los pasos', false, '', true), 'acc'];
  else if (esperaGancho(p)) toca = ['upload', 'Te toca: graba el gancho', `«${p.clip_de.graba}» (3-5 s, a cámara). Súbelo como «${archivoGancho(p)}» a ${dondeBruto(p)}: el editor automático lo pone delante del clip.`,
    S.esp.drive_brutos ? `<a class="btn sm primary" href="${esc(S.esp.drive_brutos)}" target="_blank" rel="noopener noreferrer">${ico('folder')}Abrir la carpeta</a>` : '', 'entero'];
  else if (['pedido', 'corregir'].includes(p.editar)) toca = ['clock', p.editar === 'corregir' ? 'Corrección en cola del editor automático' : 'En cola del editor automático', p.bruto_ruta ? 'Empieza en cuanto le toque.' : cortaSolo(p) ? cortaSolo(p) + '.' : 'Falta el bruto: súbelo a ' + dondeBruto(p) + '.', bTab('edicion', 'Ver', false), ''];
  else if (r === 'editor' && mia && p.fase === 'editando' && abiertas.length) toca = ['edit', `Te toca corregir: ${abiertas.length} ${abiertas.length === 1 ? 'corrección' : 'correcciones'}`, 'Márcalas como hechas, sube la versión nueva y pulsa «Subir y mandar a revisar».', bTab('edicion', 'Corregir', true, '#corrs'), ''];
  else if (r === 'editor' && mia && p.fase === 'editando' && p.version_actual > 0) toca = subidaTras ? ['send', `Ya está subida la versión ${p.version_actual}`, 'Falta mandarla a revisar.', bTab('edicion', 'Mandar a revisar', true, '', true), '']
    : ['upload', 'Sube la versión nueva', 'Las correcciones están hechas: pega el enlace del vídeo corregido y pulsa «Subir y mandar a revisar».', bTab('edicion', 'Subirla', true, '#editado'), ''];
  else if (r === 'editor' && mia && ['grabado', 'editando'].includes(p.fase)) toca = ['film', 'Te toca editar', p.bruto_url ? 'Descarga el bruto, edítalo y pulsa «Subir y mandar a revisar».' : p.bruto_ruta ? `El vídeo ya está grabado y guardado, pero falta su enlace: pídeselo a ${nombreDueno()} por el chat de la pieza.` : 'Falta el bruto: avisa por el chat de la pieza.', bTab('edicion', 'Editar', true, '', true), ''];
  else if (r === 'editor' && mia && p.fase === 'para_revisar') toca = ['clock', 'En revisión', `${nombreDueno()} lo está revisando: aquí te llegarán las correcciones o la aprobación.`, '', ''];
  else if (['listo', 'programado', 'publicado'].includes(p.fase)) {
    const pub = p.fase === 'publicado', yaPaso = p.fecha && p.fecha < hoyIso();
    const diaTxt = p.fecha ? fecha(p.fecha, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    const cuando = !p.fecha ? (pub ? 'Publicada.' : 'Sin fecha de salida todavía.')
      : pub && p.fecha > hoyIso() ? `Publicada antes de su día (estaba para el ${diaTxt}${p.hora ? ' a las ' + p.hora : ''}).`
      : `${pub || yaPaso ? 'Salió' : 'Sale'} el ${diaTxt}${p.hora ? ' a las ' + p.hora : ''}.`;
    toca = ['check', `${faseNombre(p.fase)}${p.version_actual ? ` · aprobada en la versión ${p.version_actual}` : ''}`, cuando,
      (p.publicado_url ? `<a class="btn sm" href="${esc(p.publicado_url)}" target="_blank" rel="noopener noreferrer">${ico('link')}Ver la publicación</a>` : '')
      + (dueno && !pub ? `<button class="btn sm primary" data-act="publicada">${ico('check')}Marcar como publicada</button>` : ''), 'ok'];
    // 0.25.0 (parte 27) · una casilla por red; sin la parte 27 no llega «subido» y no se enseñan
    if (dueno && Array.isArray(p.subido) && (p.redes || []).length) subidaHtml = casillasSubida(p);
  }
  else if (p.asignado_a && !p.asignado_claude && faseAntes(p.fase, 'para_revisar')) {
    const quien = nombreEditor(p), conBruto = p.bruto_ruta || p.bruto_url;
    if (['idea', 'guion'].includes(p.fase) && editaFicha) toca = ['file', p.fase === 'idea' ? 'Es una idea: toca el guion' : 'En guion', `Cuando esté escrita y grabada, ${mia ? 'la editas tú' : 'la edita ' + quien}.`, bTab('guion', 'Escribir el guion'), ''];
    else toca = ['user', mia ? 'La editas tú' : `La edita ${quien}`, faseAntes(p.fase, 'grabado') ? (mia ? 'Cuando esté grabada y tengas el bruto, te tocará editarla.' : `Cuando esté grabada, sube el bruto y ${quien} la editará.`)
      : p.fase === 'editando' && abiertas.length ? `${mia ? 'Estás corrigiendo' : quien + ' está corrigiendo'} (${abiertas.length} ${abiertas.length === 1 ? 'corrección' : 'correcciones'}).`
      : p.fase === 'editando' && p.version_actual > 0 && !subidaTras ? (mia ? 'Correcciones hechas: sube la versión nueva.' : `Correcciones hechas: falta que ${quien} suba la versión nueva.`)
      : p.editado_url ? (mia ? `Has subido la versión ${p.version_actual}: falta mandarla a revisar.` : `Ha subido la versión ${p.version_actual}: falta que la mande a revisar.`)
      : p.bruto_url || (mia && p.bruto_ruta) ? (mia ? 'Tienes el bruto: edítala y sube el editado.' : 'Tiene el bruto: le toca editarla y subir el editado.')
      : conBruto ? `El bruto ya está recogido, pero ${quien} no tiene el enlace: pégalo en «Edición».` : mia ? 'Falta el bruto: cuando lo tengas, pega su enlace en «Edición».' : `Falta el bruto para que ${quien} pueda editarla.`,
      mia ? '' : bTab('chat', `Escribir a ${quien}`, false), ''];
  }
  else if (puedeMandarA(p, dueno) && !p.editar && !p.asignado_a && (p.bruto_ruta || p.bruto_url || !faseAntes(p.fase, 'grabado'))) toca = ['film', 'Lista para editar', 'Escribe las indicaciones y mándala al editor automático.', bTab('edicion', 'Mandar a editar'), ''];
  else if (dueno && !funciona('editor') && !p.asignado_a && ['grabado', 'editando'].includes(p.fase)) toca = ['user', 'Decide quién la edita', 'Asígnala a una persona, o a ti.', bTab('resumen', 'Elegir', true, '[data-act-change=asignar]'), ''];
  else if (editaFicha && ['idea', 'guion'].includes(p.fase)) toca = ['file', p.fase === 'idea' ? 'Es una idea' : 'En guion', [p.idea, p.guion_gancho, p.guion_desarrollo].some(x => (x || '').trim()) ? 'Sigue con el guion cuando quieras.' : 'Todavía no tiene nada escrito: empieza por la idea y el gancho.', bTab('guion', 'Escribir el guion'), ''];
  else if (p.fase === 'por_grabar' && hayTextoGuion(p)) toca = ['file', 'Por grabar', 'El guion entero y en grande, para leerlo mientras grabas.', `<a class="btn primary" href="#/guion/${esc(id)}">Leer guion</a>`, ''];
  else if (r === 'colaborador' && !editaFicha) toca = ['eye', 'Solo lectura', carr ? 'Puedes escribir en el chat de la pieza.' : 'Puedes subir el bruto y escribir en el chat de la pieza.', '', ''];
  const tocaHtml = toca ? `<div class="toca ${toca[4]}"><span class="toca-ic">${ico(toca[0])}</span><div class="grow"><b>${esc(toca[1])}</b>${toca[2] ? `<span>${esc(toca[2])}</span>` : ''}</div>${toca[3] ? `<div class="toca-bt">${toca[3]}</div>` : ''}${subidaHtml}</div>` : '';

  // Vídeo: el editado (o la previa del Mac) con «Corregir aquí»; en el ordenador va en su columna, en el móvil dentro de Edición
  const ancho = matchMedia('(min-width: 1000px)').matches;   // en el ordenador, el vídeo en su columna
  const borr = store.get(priv('corr:' + id), []);
  const vert = p.formato !== 'largo';
  const hayVideoRev = !!p.editado_url;
  const fuente = fuenteVideo(p, ed, pvUrl);
  const videoHtml = hayVideoRev && previaRev
    ? `<div class="vprev fv ${vert ? 'vert' : 'hor'} fuente-previa"><div class="vtag">Vista previa${ed.previa_seg ? ' · dura ' + mmss(ed.previa_seg) : ''} · ${esc(hechaTxt(ed.previa_hora))}</div><video id="vv" controls playsinline ${cargaVideo(vert, p)} src="${esc(pvUrl)}"></video>
      <div class="vlinks">${enlacesEditado(p.editado_url)}</div></div>`
    : hayVideoRev && fuente && fuente.tipo === 'editado' ? videoFicha(fuente, pvUrl, vert, true, null, p)
    : videoFicha(fuente, pvUrl, vert, true, p.editado_url, p);
  // 0.13.4 · «Corregir aquí» debajo del vídeo, como en la Panel (Moha: «prefiero que salga debajo del vídeo […] le daba a
  // "Corregir aquí" y se abría una cajita para ponerle comentarios y se marcaba el minuto solo»). Hasta que se aprueba; después,
  // «Editar» la vuelve a abrir; publicada, nada.
  const hayVid = fuente && fuente.tipo !== 'publicado' && !carr;   // (el carrusel, con su propia caja: más abajo)
  const leeMin = /id="(vv|vp)"/.test(videoHtml);
  const hayEditado = (p.version_actual || 0) > 0 || !!p.editado_url;
  const aprobada = ['listo', 'programado'].includes(p.fase);
  const puedeCorr = dueno && hayVid && p.fase !== 'publicado' && !aprobada;
  const kVid = id + ':' + p.version_actual;
  const aMano = (!!p.asignado_a && !p.asignado_claude) || !puedeMandarA(p, dueno);   // sin editor automático, las indicaciones son para una persona
  const nCon = borr.filter(c => (c.texto || '').trim()).length;
  const txtMandar = hayEditado ? `Mandar correcciones${nCon ? ` (${nCon})` : ''}` : aMano ? 'Guardar indicaciones' : 'Mandar a editar';
  let corrCtl = '';
  const borradorHtml = `<div class="borrador" id="borrador"${carr ? ' data-sin-min="1"' : ''}>${borr.map((c, i) => filaCorr(c, i, carr)).join('')}</div>`;
  if (dueno && hayVid && p.editar === 'editando' && p.fase !== 'publicado') corrCtl = `<div class="corr-aqui"><p class="corr-ocupado">${ico('film')}Editándose ahora… Cuando termine, podrás corregir aquí.</p></div>`;
  else if (puedeCorr) corrCtl = `<div class="corr-aqui">
      <button class="btn primary btn-corr" id="btn-corr" data-act="corregir-aqui">${ico('edit')}<span>Corregir aquí</span>${leeMin ? `<span class="min-pill" id="min-vivo">${esc(mmss(S.vt[kVid] || 0))}</span>` : ''}</button>
      ${leeMin ? '' : '<p class="help">Con la vista de Drive no se puede leer el minuto: escríbelo en cada corrección.</p>'}
      ${ancho ? '' : borradorHtml}
      <div class="botonera corr-bot"${borr.length || revisa ? '' : ' hidden'}><button class="btn primary" data-act="mandar-corr" data-hay-editado="${hayEditado ? 1 : 0}"${borr.length ? '' : ' hidden'}>${ico(!hayEditado && aMano ? 'check' : 'send')}<span class="corr-txt">${esc(txtMandar)}</span></button>${revisa && hayEditado ? `<button class="btn ok" data-act="aprobar">${ico('check')}Aprobar</button>` : ''}</div>
      ${!hayEditado ? `<p class="help corr-ayuda"${borr.length ? '' : ' hidden'}>${aMano ? `Todavía no hay versión editada: se guardan en las indicaciones, con su minuto, para ${p.asignado_a ? esc(nombreEditor(p)) : 'quien la edite'}.` : 'Todavía no hay versión editada: se añaden a las indicaciones, con su minuto, y se manda a editar.'}</p>` : ''}</div>`;
  else if (dueno && carr && revisa) corrCtl = `<div class="corr-aqui carr">
      <button class="btn primary btn-corr" id="btn-corr" data-act="corregir-aqui">${ico('edit')}<span>Añadir corrección</span></button>
      <p class="help">Di qué cambiarías del diseño (qué diapositiva y qué). Cuando acabes, mándalas o apruébalo.</p>
      ${borradorHtml}
      <div class="botonera corr-bot"><button class="btn primary" data-act="mandar-corr" data-hay-editado="1"${borr.length ? '' : ' hidden'}>${ico('send')}<span class="corr-txt">${esc(txtMandar)}</span></button><button class="btn ok" data-act="aprobar">${ico('check')}Aprobar</button></div></div>`;
  else if (dueno && aprobada) corrCtl = `<div class="corr-aqui"><button class="btn" data-act="volver-editar" data-programada="${p.fase === 'programado' ? 1 : 0}">${ico('edit')}Editar</button><span class="help">Vuelve a revisión para marcar cambios.</span></div>`;
  // los enlaces del vídeo («Abrir el editado», «Bruto»), debajo del botón y pequeños
  const vLinks = (videoHtml.match(/<div class="vlinks">[\s\S]*?<\/div>/) || [''])[0];
  const videoSolo = corrCtl && vLinks ? videoHtml.replace(vLinks, '') : videoHtml;
  const bloqueVideo = videoHtml ? `<section class="blk fvideo"><div class="bhd"><h2>${ico('play')}${esc((fuente && fuente.titulo) || (hayVideoRev ? 'Editado' : 'Vista previa'))}</h2></div>${videoSolo}${corrCtl}${corrCtl && vLinks ? vLinks.replace('class="vlinks"', 'class="vlinks bajo"') : ''}</section>` : '';
  // En el móvil, el vídeo también arriba del resumen (sin ids: los de «Corregir aquí» son los de la pestaña Edición)
  const videoResumen = fuente && !carr ? `<section class="blk fvideo fvideo-res"><div class="bhd"><h2>${ico('play')}${esc(fuente.titulo)}</h2></div>${videoFicha(fuente, pvUrl, vert, false, p.editado_url)}</section>` : '';

  // Edición: bruto, editado, listo para revisar
  const abiertaManual = r === 'editor' || (!p.asignado_claude && (subeEditado || subeBruto) && !p.bruto_url);
  const edicion = `<details class="blk plegable"${abiertaManual ? ' open' : ''}><summary class="bhd"><h2>${ico('upload')}${carr ? 'El diseño' : 'Bruto y editado a mano'}</h2><span class="grow"></span>${quienEdita(p, true)}${ico('down')}</summary>
    ${carr ? '' : `<label class="f">Bruto</label>${p.bruto_url ? enlacesBruto(p.bruto_url) : p.bruto_ruta && p.formato !== 'clip' ? '<p class="help">El bruto ya está recogido, pero falta su enlace. El original está en Drive, en «3 · Brutos ya usados».</p>' : '<p class="help">Todavía no hay bruto.</p>'}`}
    ${subeBruto && !carr ? `<div class="subida"><input class="inp" id="bruto" type="url" placeholder="Pega el enlace de Drive del bruto" value=""><button class="btn" data-act="subir-bruto">${ico('upload')}${p.bruto_url ? 'Cambiar' : 'Guardar'}</button></div>` : ''}
    ${subeEditado ? `<label class="f">${carr ? 'Subir el diseño' : 'Subir el editado'} ${p.version_actual ? `(será la versión ${p.version_actual + 1})` : ''}</label>
      ${S.esp.drive_editados ? `<p class="help">Súbelo a la carpeta compartida y pega aquí su enlace: ${enlace(S.esp.drive_editados, 'Carpeta «Editados» del espacio')}</p>` : ''}
      <div class="subida"><input class="inp" id="editado" type="url" placeholder="https://drive.google.com/file/d/…"><input class="inp" id="nota-ed" placeholder="Nota (opcional): qué has cambiado"></div>
      <div class="botonera">${['grabado', 'editando'].includes(p.fase) || !p.version_actual ? `<button class="btn primary" data-act="subir-y-mandar">${ico('send')}Subir y mandar a revisar</button>` : ''}<button class="btn ghost" data-act="subir-editado">${ico('upload')}Solo subir</button></div>
      ${datos.modo === 'demo' && !carr ? `<button class="btn sm ghost" data-act="usar-muestra">${ico('play')}Usar el vídeo de muestra (prueba)</button>` : ''}` : ''}
    ${marcaListo && !abiertas.length ? `<div class="botonera"><button class="btn" data-act="listo">${ico('check')}Mandar a revisar la versión ${p.version_actual} (ya subida)</button>${abiertas.length ? `<span class="pill rosa">${abiertas.length} sin marcar</span>` : ''}</div>` : ''}
  </details>`;

  // Correcciones agrupadas por versión
  const leeMinEnv = !carr && leeMin;   // 9 · el minuto, un botón si el vídeo deja moverse (no con la vista de Drive)
  const porVersion = {}; p.correcciones.forEach(c => { (porVersion[c.version] = porVersion[c.version] || []).push(c); });
  const correcciones = p.correcciones.length ? `<section class="blk" id="corrs"><div class="bhd"><h2>${ico('edit')}Correcciones</h2><span class="grow"></span>${abiertas.length && faseAntes(p.fase, 'listo') ? `<span class="pill rosa">${abiertas.length} por hacer</span>` : '<span class="pill ok">Todas cerradas</span>'}</div>
    ${Object.keys(porVersion).sort((a, b) => b - a).map(v => { const pend = porVersion[v].filter(c => !c.hecha), hechas = porVersion[v].filter(c => c.hecha);
      return `<div class="vg"><div class="vgrupo">Sobre la versión ${v}</div><ul class="clist pend">${pend.map(filaEnviada).join('')}</ul>${hechas.length ? `<details class="hechas"${ancho ? ' open' : ''}><summary>${ico('check')}<span class="nh">${hechas.length} ${hechas.length === 1 ? 'hecha' : 'hechas'}</span>${ico('down')}</summary><ul class="clist">${hechas.map(filaEnviada).join('')}</ul></details>` : ''}</div>`; }).join('')}</section>` : '';
  function filaEnviada(c) { return `<li class="${c.hecha ? 'hecha' : ''}${S.recien === c.id ? ' recien' : ''}" data-corr="${c.id}">
      <input type="checkbox" data-act="corr-hecha" data-id="${c.id}" ${c.hecha ? 'checked' : ''} ${cierraCorr ? '' : 'disabled'} aria-label="Hecha">${c.minuto != null && leeMinEnv ? `<button class="min ir-min" data-act="ir-min" data-s="${c.minuto}" aria-label="Llevar el vídeo a ${esc(mmss(c.minuto))}">${esc(mmss(c.minuto))}</button>` : `<span class="min">${esc(c.minuto == null ? '—' : mmss(c.minuto))}</span>`}
      <span class="ct">${esc(c.texto)}<span class="cm">${esc((persona(c.autor_id) || {}).nombre || '')} · ${esc(fechaHora(c.creado))}${c.hecha ? (!faseAntes(p.fase, 'listo') && c.hecha_por && c.hecha_por !== p.asignado_a && (persona(c.hecha_por) || {}).rol === 'dueno' ? ` · no hizo falta: cerrada al aprobar${c.hecha_en ? ' el ' + esc(fechaHora(c.hecha_en)) : ''}` : ` · hecha por ${esc((persona(c.hecha_por) || {}).nombre || '')}`) : ''}</span></span></li>`; }

  const versiones = p.versiones.length ? `<details class="blk plegable versiones-blk"${p.versiones.length <= 2 ? ' open' : ''}><summary class="bhd"><h2>${ico('list')}Versiones <span class="tcnt">${p.versiones.length}</span></h2><span class="grow"></span>${ico('down')}</summary><ul class="versiones">${p.versiones.slice().reverse().map(v => `<li><span class="vn">v${v.n}</span><div class="grow"><a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(v.nota || 'Sin nota')}</a>${otrasVersiones(v)}<div class="small muted">${esc((persona(v.subida_por) || {}).nombre || '')} · ${esc(fechaHora(v.creado))}</div></div></li>`).join('')}</ul></details>` : '';

  // Propiedades (como en Notion)
  const asignables = S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador');
  const sel = (campo, opciones, valor) => `<select class="inp" data-campo="${campo}">${opciones.map(([v, t]) => `<option value="${esc(v)}" ${v === valor ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const props = `<details class="blk plegable datos"${store.get('datos:' + id, false) ? ' open' : ''}><summary class="bhd"><h2>${ico(editaFicha || dueno ? 'edit' : 'status')}${editaFicha || dueno ? 'Editar datos' : 'Todos los datos'}</h2><span class="grow"></span><span class="small muted">fase, canal, formato, fecha, hora, quién edita, redes</span>${ico('down')}</summary><dl class="props">
    <dt>${ico('status')}Fase</dt><dd>${dueno ? sel('fase', FASES.map(f => [f.id, f.nombre]), p.fase) : fasePill(p.fase)}</dd>
    ${S.canales.length ? `<dt>${ico('target')}Canal</dt><dd>${editaFicha ? `<select class="inp" data-campo="canal_id">${p.canal_id ? '' : '<option value="">Sin canal</option>'}${S.canales.filter(c => c.activo || c.id === p.canal_id).map(c => `<option value="${c.id}" ${c.id === p.canal_id ? 'selected' : ''}>${esc(c.nombre)} · ${esc(platNombre(c.plataforma))}${c.activo ? '' : ' (archivado)'}</option>`).join('')}</select>` : (chipCanal(p.canal_id, true) || 'Sin canal')}</dd>` : ''}
    <dt>${ico('film')}Formato</dt><dd>${editaFicha ? sel('formato', FORMATOS.map(f => [f.id, f.nombre]), p.formato) : esc(formatoNombre(p.formato))}</dd>
    <dt>${ico('cal')}Fecha</dt><dd>${puede('editar_calendario') ? `<div class="con-quitar"><input class="inp" type="date" data-campo="fecha" value="${esc(p.fecha || '')}">${p.fecha ? '<button class="btn sm ghost" data-act="sin-valor" data-de="fecha">Quitar</button>' : ''}</div>` : esc(p.fecha ? fecha(p.fecha, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Sin fecha')}</dd>
    <dt>${ico('clock')}Hora</dt><dd>${puede('editar_calendario') ? `<div class="con-quitar"><input class="inp" type="time" data-campo="hora" value="${esc(p.hora || '')}">${p.hora ? '<button class="btn sm ghost" data-act="sin-valor" data-de="hora">Quitar</button>' : ''}</div>` : esc(p.hora || '—')}</dd>
    <dt>${ico('user')}Quién edita</dt><dd>${puede('asignar_piezas') ? `<select class="inp" data-act-change="asignar" aria-label="Quién edita"${p.editar === 'editando' ? ' disabled title="Se está editando: espera a que termine para cambiarlo"' : ''}>${opcionesEditor(valorEditor(p))}</select>${p.editar === 'editando' ? '<p class="help">Se está editando ahora: cuando termine, podrás cambiar quién la edita.</p>' : ''}` : quienEdita(p)}</dd>
    ${p.publicado_url ? `<dt>${ico('link')}Publicado</dt><dd>${enlace(p.publicado_url, 'Ver la publicación')}</dd>` : ''}
    ${p.origen && dueno ? `<dt>${ico('file')}Ficha</dt><dd class="small muted" title="Importada de la ficha «${esc(p.origen.split('/').pop().replace(/\.md$/, ''))}»: si se vuelve a importar, se actualiza desde allí">Importada</dd>` : ''}
    <dt>${ico('link')}Redes</dt><dd>${editaFicha ? `<div class="redes">${REDES.map(x => `<label>${redIco(x.id)}<input type="checkbox" data-red="${x.id}" ${(p.redes || []).includes(x.id) ? 'checked' : ''}>${esc(x.nombre)}</label>`).join('')}</div>` : (redesHtml(p.redes) || '—')}</dd>
  </dl></details>`;

  const tb = (campo, titulo, valor, edit, ph) => edit || (valor || '').trim() ? textoBloque(campo, titulo, valor, edit, ph) : '';
  const hayGuion = editaFicha || [p.idea, p.guion_gancho, p.guion_desarrollo, p.guion_cta, p.indicaciones].some(x => (x || '').trim());
  const paquete = bloquePaquete(p, editaFicha, dueno, miniUrls);
  const guion = `<div class="g2"><section class="blk"><div class="bhd"><h2>${ico('file')}Idea y guion</h2><span class="grow"></span>${hayTextoGuion(p) ? `<a class="btn sm" href="#/guion/${esc(id)}">${ico('eye')}Leer guion</a>` : ''}</div>
    ${hayGuion ? '' : '<p class="vacio">Todavía no hay guion.</p>'}
    ${tb('idea', 'Idea', p.idea, editaFicha, 'De qué va y por qué ahora')}
    ${tb('guion_gancho', carr ? 'Portada' : 'Gancho', p.guion_gancho, editaFicha, carr ? 'La primera diapositiva: la frase que hace parar' : 'Los primeros segundos')}
    ${tb('guion_desarrollo', carr ? 'Diapositivas' : 'Desarrollo', p.guion_desarrollo, editaFicha, carr ? 'Una línea por diapositiva, en orden' : 'Los puntos, en orden')}
    ${tb('guion_cta', carr ? 'Última diapositiva' : 'Llamada a la acción', p.guion_cta, editaFicha, carr ? 'Qué hacer al terminar (guardar, comentar…)' : 'Cómo cierra')}
    ${puedeMandarA(p, dueno) ? '' : tb('indicaciones', 'Indicaciones para quien edita', p.indicaciones, dueno, 'Estilo, música, qué cortar, referencias…')}
</section></div>`;

  const macOn = macEncendido();
  const chat = `<section class="blk"><div class="bhd"><h2>${ico('chat')}Chat de la pieza</h2></div>
    <div class="chl" id="chl">${burbujas(p.mensajes, macOn) || '<p class="vacio">Escribid aquí lo que haga falta de esta pieza: dudas del bruto, referencias, cambios…' + (dueno && funciona('claude') ? ' Y pregúntale a Claude: correcciones, fechas, mandarla a editar…' : '') + '</p>'}</div>
    <div class="chin"><textarea class="inp" id="chtx" data-k="${esc(priv('chat:' + id))}" rows="2" placeholder="${dueno && funciona('claude') ? 'Escribe un mensaje (o «Claude, …» para preguntarle)…' : 'Escribe un mensaje…'}">${esc(store.get(priv('chat:' + id), ''))}</textarea>
      <div class="chbt">${dueno && funciona('claude') ? `<button class="btn primary" data-act="enviar" data-claude="1">${ico('spark')}Preguntar a Claude</button><button class="btn" data-act="enviar">${ico('send')}Enviar</button>` : `<button class="btn primary" data-act="enviar">${ico('send')}Enviar</button>`}</div></div></section>`;

  // Pestañas: Resumen, Guion, Edición y Chat (se recuerda la última de cada pieza)
  const nChat = p.mensajes.length;
  const tabDef = revisa || ['editando', 'dudas', 'error'].includes(p.editar) || (r === 'editor' && mia) ? 'edicion' : editaFicha && ['idea', 'guion'].includes(p.fase) ? 'guion' : 'resumen';
  const tab = store.get('tab:' + id, tabDef);
  const TABS = [['resumen', 'Resumen', 'status', ''], ['guion', 'Guion', 'file', ''], ['edicion', 'Edición', 'film', revisa || abiertas.length ? '<i class="tdot"></i>' : ''], ['chat', 'Chat', 'chat', nChat ? `<span class="tcnt">${nChat}</span>` : '']];
  const pestanas = `<nav class="ftabs" role="tablist" aria-label="Secciones de la pieza">${TABS.map(([k, t, i, x]) => `<button role="tab" class="ftab${tab === k ? ' on' : ''}" aria-selected="${tab === k}" data-act="tab" data-t="${k}">${ico(i)}<span>${t}</span>${x}</button>`).join('')}</nav>`;
  const panel = (k, html) => `<div class="fpanel${tab === k ? ' on' : ''}" data-panel="${k}" role="tabpanel">${html}</div>`;
  const uv = p.versiones.at(-1);
  const redesTxt = (p.redes || []).map(x => `<span class="rd">${redIco(x)}${esc((REDES.find(y => y.id === x) || {}).nombre || x)}</span>`).join('');
  const fila = (icono, titulo, html, extra = '') => `<div class="rfila${extra}"><span class="ric">${ico(icono)}</span><div class="grow"><span class="rt">${titulo}</span>${html}</div></div>`;
  const esencial = `<details class="blk plegable resumen" data-pleg="esencial"${plegado('esencial') ? '' : ' open'}><summary class="bhd"><h2>${ico('status')}Lo esencial</h2><span class="grow"></span>${ico('down')}</summary>
    ${fila('bulb', 'Idea', p.idea ? `<p class="rtx clamp4">${esc(p.idea)}</p>` : `<p class="rtx vacio-t">Sin idea escrita</p>`)}
    ${p.guion_gancho ? fila('flag', 'Gancho', `<p class="rtx una">${esc(p.guion_gancho)}</p>`) : ''}
    ${fila('film', 'Última versión', uv ? `<p class="rtx">v${uv.n}${uv.creado ? ' · ' + esc(fechaHora(uv.creado)) : ''}${uv.nota ? ' · «' + esc(uv.nota) + '»' : ''}</p>` : `<p class="rtx vacio-t">${p.bruto_ruta || p.bruto_url ? 'Con bruto, sin editar todavía' : 'Sin editar todavía'}</p>`)}
    ${abiertas.length ? fila('edit', `Correcciones abiertas · ${abiertas.length}`, `<ul class="rlist">${abiertas.slice(0, 3).map(c => `<li><span class="min">${esc(c.minuto == null ? '—' : mmss(c.minuto))}</span>${esc(c.texto)}</li>`).join('')}</ul>${abiertas.length > 3 ? `<p class="rtx small muted">y ${abiertas.length - 3} más</p>` : ''}`) : ''}
    ${nombreEstiloPieza(p) ? fila('paleta', 'Estilo de edición', `<p class="rtx">${esc(nombreEstiloPieza(p))}</p>`) : ''}
    ${fila('link', 'Redes', redesTxt ? `<div class="rredes">${redesTxt}</div>` : `<p class="rtx vacio-t">Sin redes</p>`)}
    ${p.publicado_url && !esInstagram(p.publicado_url) ? fila('check', 'Publicado', enlace(p.publicado_url, 'Ver la publicación')) : ''}
    ${editaFicha && !['idea', 'guion'].includes(p.fase) ? `<div class="botonera">${bTab('guion', 'Ver el guion', false)}</div>` : ''}</details>`;   // en Instagram ya está la tarjeta del vídeo
  // El hueco del vídeo cuando todavía no hay: dice en qué está la pieza
  const huecoEstado = esperaGancho(p) ? ['upload', 'Te toca: graba el gancho', `Súbelo como «${archivoGancho(p)}»`] : p.editar === 'editando' ? ['film', 'Editándose…', ultimoPaso] : ['pedido', 'corregir'].includes(p.editar) ? ['clock', 'En cola del editor automático', p.bruto_ruta ? '' : cortaSolo(p) || 'Falta el bruto']
    : p.bruto_ruta || p.bruto_url ? ['download', 'Bruto recogido', p.asignado_a ? (p.asignado_a === S.yo.id ? 'Lo editas tú' : `Lo edita ${nombreEditor(p)}`) : 'Sin editar todavía'] : faseAntes(p.fase, 'grabado') ? ['film', 'Sin grabar', faseNombre(p.fase)] : ['film', faseNombre(p.fase), ''];
  const hueco = `<section class="blk hueco ${vert ? 'vert' : 'hor'}"><div class="hueco-in"><span class="hueco-ic">${ico(huecoEstado[0])}</span><b>${esc(huecoEstado[1])}</b>${huecoEstado[2] ? `<span>${esc(huecoEstado[2])}</span>` : ''}</div></section>`;
  const resultados = bloqueResultados(p);
  const tFinal = ((p.titulos || []).find(t => t.elegido && t.texto) || {}).texto;
  const resumen = `${tFinal ? `<p class="titulo-final">${ico('portada')}<span>Título final: <b>«${esc(tFinal)}»</b></span></p>` : ''}${carr && p.carrusel ? bloqueCarrusel(p, carrUrls) : ''}${ancho ? '' : videoResumen + paquete}<div class="rgrid${ancho && !carr ? ' con-hueco ' + (vert ? 'vert' : 'hor') : ''}">${ancho && !carr ? `<div class="rmedia">${videoResumen || hueco}${paquete}</div>` : ''}<div class="resc">${esencial}${resultados}${props}</div></div>`;
  const cajaMac = bloqueMac(p, ed, null);
  // 0.13.5 · las indicaciones de una pieza que edita una persona a mano, a la vista en Edición (para quien la edita y para el dueño)
  const indPersona = p.asignado_a && !p.asignado_claude && (dueno || mia) && ((p.indicaciones || '').trim() || (dueno && p.fase !== 'publicado'))
    ? `<section class="blk ind-persona"><div class="bhd"><h2>${ico('list')}Indicaciones para ${mia ? 'ti' : esc(nombreEditor(p))}</h2></div>${textoBloque('indicaciones', '', p.indicaciones, dueno && p.fase !== 'publicado', 'Qué cortar, qué poner en pantalla, referencias… (con «Corregir aquí» se añaden con su minuto)')}</section>` : '';
  // 0.17.0 · Moha: «organiza la página mejor para que esté el video arriba y lo demás abajo […] que quede bien bonito, bien
  // organizado y fácil de usarse». Nada fijo con «sticky»: todo se ve bajando la página, con cualquier número de correcciones.
  // 0.17.0 (revisión): en el ordenador, lo que se está escribiendo va a la derecha, encima de lo enviado; a la izquierda solo el
  // vídeo, «Corregir aquí», «Mandar» y «Aprobar», y cabe en una pantalla. Los reels, siempre a unos 420 px con lo demás al lado.
  const escribiendo = ancho && corrCtl && /btn-corr/.test(corrCtl) ? `<section class="blk escribiendo"${borr.length ? '' : ' hidden'}><div class="bhd"><h2>${ico('edit')}Lo que estás escribiendo</h2></div>${borradorHtml}</section>` : '';
  const resto = `${cajaMac}${indPersona}${bloqueEstiloPieza(p, dueno)}${cajaMac && p.editar === 'editando' ? '' : bloqueAuto(p, dueno)}${versiones}${edicion}${bloqueClips(p, dueno, petClips, petCarr)}`;
  const derecha = `${escribiendo}${correcciones}`;
  const zonaRev = !bloqueVideo ? derecha : ancho && vert
    ? `<div class="rev-zona vert"><div class="rev-video">${bloqueVideo}</div><div class="rev-lista">${derecha}${resto}</div></div>`
    : `<div class="rev-zona ${vert ? 'vert' : 'hor'}${ancho && derecha ? ' dos' : ''}"><div class="rev-video">${bloqueVideo}</div>${derecha ? `<div class="rev-lista">${derecha}</div>` : ''}</div>`;
  const edicionVacia = carr && !subeEditado && !(marcaListo && !abiertas.length);   // 10 · «El diseño», solo si hay algo que hacer ahí
  const edicionTab = carr ? `${bloqueCarrusel(p, carrUrls)}${corrCtl ? `<section class="blk corr-carr"><div class="bhd"><h2>${ico('edit')}Correcciones del diseño</h2></div>${corrCtl}</section>` : ''}${correcciones}${versiones}${edicionVacia ? '' : edicion}`
    : `${zonaRev}${ancho && vert && bloqueVideo ? '' : resto}`;
  const falta = prov === 'sinred' ? `<div class="aviso">${ico('info')}<div><b>Sin conexión</b>Esta parte aún no se había abierto en este dispositivo. El título, la fecha y el guion son los últimos que se guardaron.</div></div><div class="botonera"><button class="btn" data-act="reintentar">${ico('refresh')}Reintentar</button></div>` : prov ? esqFicha() : '';
  const cuerpo = `${tocaHtml.replace(new RegExp(`data-t="${tab}" data-solo="1"`, 'g'), '$& hidden')}${pestanas}${panel('resumen', falta || resumen)}${panel('guion', prov && S.recortada ? falta : guion)}${panel('edicion', falta || edicionTab)}${panel('chat', falta || chat)}`;
  const conVideo = false;   // 0.17.0: el vídeo va dentro de Edición (arriba) y en Resumen; ya no hay columna fija
  const deColab = p.creado_por && p.creado_por !== S.yo.id && (persona(p.creado_por) || {}).rol === 'colaborador';
  const meta = `<div class="pmeta">${fasePill(p.fase)}<span class="pm pm-f">${esc(formatoNombre(p.formato))}</span>${deColab ? `<span class="pm">${ico('bulb')}Idea de ${esc(persona(p.creado_por).nombre)}</span>` : ''}${canalDe(p.canal_id) ? chipCanal(p.canal_id, true) : ''}${p.fecha ? `<span class="pm">${ico('cal')}${esc(fecha(p.fecha))}${p.hora ? ' · ' + esc(p.hora) : ''}</span>` : ''}<span class="pm">${quienEdita(p, true)}</span>${(p.redes || []).length ? `<span class="pm pm-r">${redesHtml(p.redes)}</span>` : ''}${p.pieza_madre ? `<span class="pm sale-de">${ico('film')}Sale de: ${S.piezas.some(x => x.id === p.pieza_madre) ? linkPieza(p.pieza_madre) : 'un vídeo largo'}</span>` : ''}</div>`;
  return `${bandaDemo()}<header class="top ficha-top"><div class="hrow"><button class="iconbtn" data-act="atras" aria-label="Atrás">${ico('back')}</button>
    <div class="htit grow"><span class="pdot fase f-${esc(p.fase)}" aria-hidden="true"></span><h1 class="ptitle" ${editaFicha ? 'contenteditable="true" spellcheck="false" data-titulo title="Toca para cambiar el título"' : ''}>${esc(p.titulo)}</h1>${meta}</div>
    <div class="row">${dueno ? `<button class="iconbtn" data-act="borrar" aria-label="Borrar pieza">${ico('trash')}</button>` : ''}</div></div></header>
    <main class="fmain"><div class="ficha${conVideo ? ' con-video ' + (vert ? 'vert' : 'hor') : ''}">${conVideo ? `<aside class="fcol-video">${bloqueVideo}</aside>` : ''}<div class="fcol">${cuerpo}</div></div></main>`;
}


// ------------------------------------------------------------------ chat con Claude (0.5.0)
// Contesta el trabajador del Mac (estudio_trabajador.py chat). La pregunta pasa por pendiente → pensando → hecho (o error).
const macEncendido = () => { const e = mem.ver('editor'); return !e || macVivo(e.estado); };
function burbujas(ms, macOn) {
  return ms.map(m => {
    const yo = !m.de_claude && m.autor_id === S.yo.id;
    const quien = m.de_claude ? 'Claude' : yo ? 'Tú' : ((persona(m.autor_id) || {}).nombre || 'Alguien');
    let estado = '';
    if (m.enviando) estado = '';
    else if (m.a_claude && m.claude_estado === 'pendiente') estado = `<div class="msg cl esc"><span class="mh">${avClaude('', 'Claude')}Claude</span><div class="bur"><span class="dots"><i></i><i></i><i></i></span>${macOn ? 'Enviado: Claude contesta en un minuto o dos' : 'Tu ordenador no responde: Claude contestará cuando se encienda'}</div></div>`;
    else if (m.a_claude && m.claude_estado === 'pensando') estado = `<div class="msg cl esc"><span class="mh">${avClaude('', 'Claude')}Claude</span><div class="bur"><span class="dots"><i></i><i></i><i></i></span>Claude está escribiendo…</div></div>`;
    else if (m.a_claude && m.claude_estado === 'error') estado = `<div class="msg cl err"><span class="mh">${avClaude('', 'Claude')}Claude</span><div class="bur">No he podido responder (algo ha fallado en tu ordenador).<button class="btn sm" data-act="reintentar-claude" data-id="${esc(m.id)}">${ico('refresh')}Reintentar</button></div></div>`;
    return `<div class="msg ${m.de_claude ? 'cl' : yo ? 'yo' : ''}${m.a_claude ? ' aclaude' : ''}${m.enviando ? ' enviando' : ''}">${m.de_claude ? `<span class="mh">${avClaude('', 'Claude')}Claude · ${esc(fechaHora(m.creado))}</span>` : ''}<div class="bur">${esc(m.texto)}</div>
      ${m.de_claude ? '' : `<span class="mh">${m.a_claude ? ico('spark') : !m.pieza_id ? '<span class="pill nota">Nota</span>' : ''}${esc(quien)}${m.a_claude ? ' → Claude' : ''} · ${m.enviando ? 'Enviando…' : esc(fechaHora(m.creado))}</span>`}</div>${estado}`;
  }).join('');
}
async function vistaClaude() {
  const [ms] = await Promise.all([mem.lee('chat', () => datos.chatGeneral(S.esp.id)), mem.lee('editor', () => datos.editorEstado(S.esp.id)).catch(() => null)]), macOn = macEncendido();
  const k = priv('chat:general:' + S.esp.id);
  const ejemplos = ['¿Qué tengo esta semana?', '¿Qué está esperando a que lo revise?', 'Dame 3 ideas para el lunes y créalas'], chips = ejemplos.map(t => `<button class="chip" data-act="ejemplo">${esc(t)}</button>`).join('');
  return cabecera('Claude', subE()) + `<main class="chat-g">
    <div class="chl alto" id="chl">${burbujas(ms, macOn) || `<div class="vacio-claude">${avClaude('lg', 'Claude')}<h2>Pregúntale por tu contenido</h2><p>Ve tu calendario, la cola de edición y cada pieza. También puede mover fechas, crear piezas, añadir correcciones o mandar a editar.</p>
      <div class="ejemplos-c">${chips}</div></div>`}</div>
    <div class="chin">${ms.length ? `<div class="ejemplos-c fila-ej">${chips}</div>` : ''}<div class="ch-caja"><textarea class="inp crece" id="chtx" data-k="${esc(k)}" rows="1" placeholder="Escribe a Claude…" aria-label="Mensaje para Claude">${esc(store.get(k, ''))}</textarea><button class="btn primary ch-manda" data-act="enviar-general" data-claude="1" aria-label="Enviar a Claude" title="Enviar a Claude">${ico('send')}</button></div>
      <p class="ch-pie"><span>Contesta en un minuto o dos.</span><button class="btn sm ghost" data-act="enviar-general" title="Se queda en este chat como nota tuya; no se lo manda a Claude">Guardar nota</button></p></div></main>`;
}

// ------------------------------------------------------------------ editor del Mac (fase 2a)
// Lo escribe el trabajador del Mac (trabajador/estudio_trabajador.py) en Supabase; aquí solo se lee. Como la pestaña
// Editor de la Panel 3.3-3.6: estado del Mac, «Ahora», cola, actividad y ediciones de estos días.
const MAC_MUDO = 10 * 60000;
const QUE_TXT = { editando: 'Editando', recogiendo: 'Recogiendo de Drive', identificando: 'Identificando un bruto', revisando: 'Revisando', esperando: 'Encendido, sin nada que hacer' };
const ETAPAS = [['Plan', /direcci[oó]n|plan del/i], ['Bruto', /bruto/i], ['Corte', /corte/i], ['Subtítulos', /subt[ií]t/i], ['Recursos', /recurso|gr[aá]fic|im[aá]gen/i],
  ['Color', /color/i], ['Sonido', /sonido|m[uú]sica|audio/i], ['Exportar', /export/i], ['Revisión', /revisi[oó]n del director|cambios del director/i]];
function horaTxt(iso) { const t = Date.parse(iso); if (isNaN(t)) return ''; const d = new Date(t); const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return new Date(t).toDateString() === new Date().toDateString() ? hm : `${d.getDate()}/${d.getMonth() + 1} ${hm}`; }
function hechaTxt(iso) { const t = Date.parse(iso); if (isNaN(t)) return ''; const h = horaTxt(iso); return new Date(t).toDateString() === new Date().toDateString() ? `hecha a las ${h}` : `hecha el ${h.replace(' ', ', a las ')}`; }
function haceTxt(iso) { const t = Date.parse(iso); if (isNaN(t)) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} d`; }
function llevaTxt(iso) { const t = Date.parse(iso); if (isNaN(t)) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'menos de 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; }
const macVivo = E => { const t = Date.parse(E && E.latido); return !isNaN(t) && Date.now() - t < MAC_MUDO; };
const tituloPieza = id => ((S.piezas.find(p => p.id === id) || {}).titulo) || 'Pieza';
const linkPieza = (id, txt) => S.piezas.some(p => p.id === id) ? `<a href="#/pieza/${esc(id)}">${esc(txt || tituloPieza(id))}</a>` : `<b>${esc(txt || tituloPieza(id))}</b>`;
// 0.29.1 · el editor instalado (el propio de cada persona) cuenta otros pasos: con los de arriba, la barra se quedaba en «Bruto»
const ETAPAS_INST = [['Bruto', /^juntando los clips|^escuchando el bruto/i], ['Plan', /^direcci[oó]n/i], ['Montaje', /^monta|^gr[aá]ficos:|^rojo y verde/i], ['Revisión', /^revisi[oó]n del director|cambios del director/i], ['Entrega', /^subiendo la vista previa/i]];
const etapasDe = e => ((e && e.pasos) || []).some(x => /^(juntando los clips|escuchando el bruto|montaje con tu montador)/i.test(x.paso || '')) ? ETAPAS_INST : ETAPAS;
function etapaDe(e) { if (!e) return -1; const ETAPAS = etapasDe(e); if (e.terminado && e.resultado === 'hecho') return ETAPAS.length; let k = -1; for (const p of e.pasos || []) ETAPAS.forEach((x, i) => { if (x[1].test(p.paso) && i > k) k = i; }); return k; }
const stepper = e => { const ETAPAS = etapasDe(e), k = etapaDe(e), n = ETAPAS.length, q = Math.min(Math.max(k, 0), n - 1), quedan = n - 1 - q; return `<p class="stp-t"><b>Paso ${q + 1} de ${n}</b> · ${ETAPAS[q][0]}<span>${quedan ? `${quedan === 1 ? 'queda' : 'quedan'} ${quedan}` : 'el último'}</span></p><ol class="stp" aria-hidden="true">${ETAPAS.map((x, i) => `<li class="${i < k ? 'ya' : i === k ? 'cur' : ''}"><i></i><span>${x[0]}</span></li>`).join('')}</ol>`; };
function pasosHtml(e, max = 8) {
  const ps = (e && e.pasos) || []; const xs = ps.slice(-max);
  return `<ol class="pasos">${ps.length > max ? `<li class="ya"><span class="h"></span><span class="muted">${ps.length - max} pasos antes</span></li>` : ''}${xs.map((p, i) => `<li class="${!e.terminado && i === xs.length - 1 ? 'cur' : 'ya'}"><span class="h">${esc(horaTxt(p.hora))}</span><span>${esc(p.paso)}</span></li>`).join('')}</ol>`;
}
const estadoEd = e => !e.terminado ? ['Editando', 'acc'] : e.resultado === 'hecho' ? ['Para revisar', 'acc'] : e.resultado === 'espera' ? ['En espera', ''] : e.resultado === 'dudas' ? ['Tiene dudas', 'warn'] : e.resultado === 'cancelada' ? ['Cancelada', ''] : ['No terminó', 'warn'];
const TIPO_PREVIA = { bruto: 'Lo que has grabado, sin editar (el principio)', corte: 'El corte, sin acabar (sin subtítulos ni recursos)', montaje: 'El montaje, mientras lo revisa el director', anterior: 'La versión anterior (la que se está corrigiendo)', final: 'El editado, en calidad baja para verlo rápido' };

// En la ficha: pasos de su edición en el Mac y la vista previa (si no se usa ya arriba, en la revisión)
function bloqueMac(p, e, pvUrl) {
  if (!e) return '';
  const reciente = Date.now() - Date.parse(e.actualizado) < 864e5;
  if (e.terminado && !reciente && !pvUrl) return '';
  const [t, c] = estadoEd(e);
  return `<section class="blk mac"><div class="bhd"><h2>${ico('film')}Editor automático</h2><span class="grow"></span><span class="est ${c}">${t}</span></div>
    ${!e.terminado && (e.pasos || []).length > 1 ? stepper(e) : ''}${pasosHtml(e)}
    ${pvUrl ? `<div class="vprev"><div class="vtag">${esc(TIPO_PREVIA[e.previa_tipo] || 'Vista previa')} · ${esc(horaTxt(e.previa_hora))}</div><video id="vp" controls playsinline preload="metadata" src="${esc(pvUrl)}"></video></div>` : ''}
    <p class="help">Lo cuenta el editor automático mientras edita; se actualiza solo.</p>${botonParar(p)}</section>`;
}

// En la ficha (fase 2b): «Mandar a editar» al editor del Mac, con el estilo; en qué punto está la edición automática
const EDITAR_TXT = { pedido: ['En cola del editor automático', ''], editando: ['Editándose', 'acc'], corregir: ['Corrección en cola', ''], hecho: ['Editada', 'acc'],
  dudas: ['El editor tiene dudas', 'warn'], error: ['La edición no terminó', 'warn'], espera: ['En espera', ''], aprobado: ['Aprobada', 'ok'] };
// 0.29.0 · la que ya ha empezado también se puede parar (Amal: «no hay forma de cancelar una edición que ya ha empezado»)
const botonParar = p => esDueno() && p.editar === 'editando' ? `<div class="subida"><button class="btn ghost" data-act="parar-edicion">${ico('x')}Cancelar la edición</button></div>` : '';
const puedeMandarA = (p, dueno) => dueno && (funciona('editor') || !!p.editor_auto_de) && p.fase !== 'publicado' && !['listo', 'programado'].includes(p.fase) && p.editar !== 'editando';   // 0.13.4: hasta que se aprueba (después, «Editar»)
// 0.13.4 · las cajitas de «Corregir aquí»: una fila, sus escuchas y el botón de mandar (sin volver a pintar la ficha)
const filaCorr = (c, i, sinMin) => `<div class="corr${sinMin ? ' sin-min' : ''}">${sinMin ? '' : `<span class="min-c"><input class="inp minuto" data-borr-min="${i}" value="${esc(c.minuto == null ? '' : mmss(c.minuto))}" placeholder="m:ss" maxlength="8" aria-label="Minuto" inputmode="numeric"><span class="min-ve" role="status"></span></span>`}<textarea class="inp crece" rows="1" data-borr="${i}" placeholder="${sinMin ? 'Qué cambiarías del diseño…' : 'Qué cambiarías en ese momento…'}">${esc(c.texto)}</textarea><button class="iconbtn" data-act="borr-quitar" data-i="${i}" aria-label="Quitar">${ico('x')}</button></div>`;
// La caja crece con el texto (con «field-sizing» donde se puede; si no, aquí: Safari)
const creceSolo = !!(globalThis.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
const crece = t => { if (!creceSolo && t.style) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; } };
function actualizarCorr() {
  const b = store.get(priv('corr:' + ((S.pieza || {}).id)), []), bt = $('[data-act="mandar-corr"]'), bot = $('.corr-bot'), ay = $('.corr-ayuda');
  const escr = $('.escribiendo'); if (escr) escr.hidden = !b.length;
  if (!bt) return;
  const n = b.filter(c => (c.texto || '').trim()).length;
  bt.hidden = !b.length; if (bot) bot.hidden = !b.length && !$('[data-act="aprobar"]', bot); if (ay) ay.hidden = !b.length;
  const tx = $('.corr-txt', bt); if (tx && bt.dataset.hayEditado === '1') tx.textContent = `Mandar correcciones${n ? ` (${n})` : ''}`;
}
// 0.14.2 · «Sacar clips» (Moha: «lo de los clips que salgan los mejores momentos y poder elegir cuál quiero […] y ya se quedan
// listos»): en el vídeo largo ya editado, el dueño pide los clips; el editor propone los mejores momentos; se marcan y se hacen.
const cortaSolo = p => p.clip_de && p.clip_de.graba && !p.bruto_ruta ? `Graba el gancho («${String(p.clip_de.graba)}») y súbelo: el resto se corta solo del vídeo largo (${tramosTxt(p.clip_de)})`
  : p.clip_de && !p.bruto_ruta ? `Se corta solo del vídeo largo (${tramosTxt(p.clip_de)})`
  : p.formato === 'carrusel' && p.carrusel && !p.bruto_ruta ? 'Se monta solo con el texto aprobado' : '';   // 0.14.2 clips; 0.19.0 carruseles
function bloqueClips(p, dueno, pet, petCarr) {
  if (p.formato !== 'largo') return '';
  const hijos = S.piezas.filter(x => x.pieza_madre === p.id);
  const hayEd = (p.version_actual || 0) > 0 || !!p.editado_url;
  if (!funciona('claude')) dueno = false;   // buscar momentos y montar carruseles lo hace el ordenador principal
  if (!hijos.length && !(dueno && hayEd)) return '';
  const filaHijo = x => `<a class="fila" href="#/pieza/${esc(x.id)}"><span class="tt-ico">${ico(x.formato === 'carrusel' ? 'file' : 'corto')}</span><div class="grow"><div class="t">${esc(x.titulo)}</div><div class="s">${x.clip_de ? `${tramosTxt(x.clip_de)} · ` : ''}${x.formato === 'carrusel' && x.carrusel ? `${x.carrusel.tipo === 'frase' ? 'Pantalla dividida' : 'Texto en negro'} · ` : ''}${x.fecha ? esc(fecha(x.fecha)) + ' · ' : ''}${esc((canalDe(x.canal_id) || {}).nombre || '')}</div></div>${pillPieza(x)}</a>`;
  const hClips = hijos.filter(x => x.formato !== 'carrusel'), hCarr = hijos.filter(x => x.formato === 'carrusel');
  const lista = (hClips.length ? `<div class="clips-hijos"><label class="f">Clips de este vídeo</label><div class="lista">${hClips.map(filaHijo).join('')}</div></div>` : '')
    + (hCarr.length ? `<div class="clips-hijos"><label class="f">Carruseles de este vídeo</label><div class="lista">${hCarr.map(filaHijo).join('')}</div></div>` : '');
  let cuerpo = '';   // los clips (0.14.2)
  const estado = pet && pet.estado;
  if (dueno && hayEd && faseAntes(p.fase, 'listo') && !['pedida', 'trabajando', 'lista'].includes(estado)) cuerpo = `<p class="help" style="margin-top:0">Cuando lo apruebes podrás sacar sus clips: se sacan del vídeo ya aprobado.</p>`;
  else if (dueno && hayEd) {
    if (estado === 'pedida' || estado === 'trabajando') cuerpo = `<p class="corr-ocupado">${ico('clock')}${estado === 'trabajando' ? 'El editor está buscando los mejores momentos…' : 'Pedido: el editor automático buscará los mejores momentos en cuanto pueda.'}</p>`;
    else if (estado === 'lista') {
      const verticales = (S.canales || []).filter(c => c.plataforma !== 'youtube' || /short/i.test(c.nombre || ''));
      const porDefecto = (verticales.find(c => c.plataforma === 'instagram') || verticales[0] || {}).id;
      cuerpo = propuestasClips(pet) + `
      ${verticales.length > 1 ? `<label class="f">Canal de los clips<select class="inp" id="clips-canal">${verticales.map(c => `<option value="${esc(c.id)}"${c.id === porDefecto ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>` : ''}
      <div class="botonera"><button class="btn primary" data-act="clips-hacer"${vivas(pet).some(i => clipDe(pet, i).on) ? '' : ' disabled'}>${ico('film')}<span class="clips-txt">Hacer estos clips (${vivas(pet).filter(i => clipDe(pet, i).on).length})</span></button><button class="btn" data-act="buscar-otros" data-tipo="clip" data-id="${esc(pet.id)}">${ico('spark')}Buscar otros</button><button class="btn ghost" data-act="clips-descartar" data-id="${esc(pet.id)}">Descartar</button></div>`;
    } else cuerpo = `${estado === 'error' && pet.error ? `<div class="aviso warn">${ico('info')}<div>${esc(pet.error)}</div></div>` : ''}<p class="help" style="margin-top:0">El editor automático busca en el editado los problemas que resuelve el vídeo y te propone reels con su gancho (de 25 a 60 s). Antes de enseñártelos los revisa aparte: solo ves los que pasan.</p>
      <div class="botonera"><button class="btn" data-act="clips-pedir">${ico(estado === 'error' ? 'refresh' : 'spark')}${estado === 'error' ? 'Reintentar' : 'Sacar clips'}</button></div>`;
  }
  // 0.19.0 · los carruseles, aparte (una petición puede estar en marcha mientras la otra ya tiene propuestas)
  let cuerpoCarr = '';
  const ec = petCarr && petCarr.estado;
  if (dueno && hayEd && !faseAntes(p.fase, 'listo')) {
    if (ec === 'pedida' || ec === 'trabajando') cuerpoCarr = `<p class="corr-ocupado">${ico('clock')}${ec === 'trabajando' ? 'El editor está preparando los carruseles…' : 'Pedido: el editor automático propondrá los carruseles en cuanto pueda.'}</p>`;
    else if (ec === 'lista') cuerpoCarr = propuestasCarrusel(petCarr);
    else cuerpoCarr = `${ec === 'error' && petCarr.error ? `<div class="aviso warn">${ico('info')}<div>${esc(petCarr.error)}</div></div>` : ''}<p class="help" style="margin-top:0">El editor propone carruseles que resuelven un problema del vídeo, con la portada como gancho: «pantalla dividida» (dos fotos tuyas y una frase) y «texto en negro». Los revisa aparte antes de enseñártelos. Primero apruebas el texto; después se montan.</p>
      <div class="botonera"><button class="btn" data-act="carr-pedir">${ico(ec === 'error' ? 'refresh' : 'file')}${ec === 'error' ? 'Reintentar' : 'Sacar carruseles'}</button></div>`;
  }
  const sub = (t, html) => html ? `<div class="sacar-sub"><h3>${t}</h3>${html}</div>` : '';
  return `<section class="blk sacar"><div class="bhd"><h2>${ico('corto')}Sacar contenido</h2></div>${cuerpoCarr ? sub('Clips', cuerpo) + sub('Carruseles', cuerpoCarr) : cuerpo}${lista}</section>`;
}
// 0.19.0 · las propuestas de carruseles: se marcan (2 por defecto, lo que saca Moha por vídeo) y se corrige ahí mismo el título y
// el texto de cada diapositiva (o se quita una). Lo retocado se guarda en este navegador hasta «Hacer estos carruseles».
const huecosCarrusel = () => (S.piezas || []).filter(x => x.formato === 'carrusel' && ['idea', 'guion'].includes(x.fase) && !x.pieza_madre && !(x.version_actual > 0) && !x.editado_url && !x.carrusel && !x.borrado)
  .sort((a, b) => String(a.fecha || '9999').localeCompare(String(b.fecha || '9999')));
const carrEdit = pet => store.get('carr:' + pet.id, {});
const clipEdit = pet => store.get('clip:' + pet.id, {});
function clipDe(pet, i) {   // 0.19.0 · la propuesta de clip i con lo que haya retocado Moha (sobrevive a volver a pintar)
  const x = pet.propuestas[i], e = clipEdit(pet)[i] || {};
  return { on: !x.rechazada && (e.on != null ? e.on : true), titulo: e.titulo != null ? e.titulo : String(x.titulo || '').replace(/\*/g, ''), gp: e.gp != null ? e.gp : x.gancho_pantalla || '', formato: e.formato || x.estilo || 'clip-horizontal' };
}
function guardarClip(el) {
  const pet = S.petClips; if (!pet) return;
  const i = +(el.dataset.clipI ?? el.dataset.clipTit ?? el.dataset.clipGp ?? el.dataset.clipFormato), st = clipEdit(pet), e = { ...(st[i] || {}) };
  if (el.dataset.clipI != null) e.on = el.checked; else if (el.dataset.clipTit != null) e.titulo = el.value; else if (el.dataset.clipFormato != null) e.formato = el.value; else e.gp = el.value;
  st[i] = e; store.set('clip:' + pet.id, st);
}
function carrDe(pet, i) {   // la propuesta i con lo que haya retocado Moha
  const x = pet.propuestas[i], e = carrEdit(pet)[i] || {};
  return { on: !x.rechazada && (e.on != null ? e.on : i < 2), titulo: e.titulo != null ? e.titulo : x.titulo || '', pie: e.pie != null ? e.pie : x.pie || '', hueco: e.hueco || '', diapos: e.diapos || x.diapos || [], tocada: !!(e.titulo != null || e.pie != null || e.diapos) };
}
const movil = () => typeof matchMedia === 'function' && matchMedia('(max-width: 600px)').matches;
// 0.19.0 · el «se abre una cada vez» (name) solo en el móvil; si cambia el tamaño con la ficha abierta, se ajusta sin volver a pintar
if (typeof matchMedia === 'function' && typeof document !== 'undefined') {
  const mq = matchMedia('(max-width: 600px)');
  const ajustar = () => document.querySelectorAll('details.clip-det, details.carr-det').forEach(d => {
    const n = d.classList.contains('clip-det') ? 'clip-det' : 'carr-det';
    if (mq.matches) { d.setAttribute('name', n); d.open = false; }
    else { d.removeAttribute('name'); if (n === 'clip-det') d.open = true; }
  });
  if (mq.addEventListener) mq.addEventListener('change', ajustar);
}
// 0.19.0 · los tramos de un clip, en el orden del montaje (los de antes, un solo tramo)
function tramosDe(x) { return (x && Array.isArray(x.tramos) && x.tramos.length ? x.tramos : x && x.desde != null ? [{ desde: x.desde, hasta: x.hasta }] : []).map(t => ({ desde: +t.desde, hasta: +t.hasta })); }
function tramosTxt(x) { return tramosDe(x).map(t => `${mmss(t.desde)}–${mmss(t.hasta)}`).join(' → '); }
// 0.22.0 · los tres formatos de un clip (Moha: «hacer 3 formatos diferentes»): cada uno es un estilo de edición. El editor propone y él elige
const FORMATOS_CLIP = [['clip-horizontal', 'Horizontal', 'El vídeo a lo ancho y el título arriba'], ['clip-vertical', 'Vertical', 'Tú a pantalla completa, con subtítulos'], ['clip-pizarra', 'Pizarra', 'Tú abajo y arriba los dibujos']];
const formatosClip = () => FORMATOS_CLIP.filter(([k]) => (S.estilos || []).some(e => e.clave === k && (e.estado || 'activo') === 'activo'));
const vivas = pet => pet.propuestas.map((x, i) => i).filter(i => !pet.propuestas[i].rechazada);
const MOTIVOS = [['gancho', 'Gancho flojo'], ['nada', 'No resuelve nada'], ['contado', 'Ya lo he contado'], ['otro', 'Otro']];
// «No me convence»: el motivo (y una nota, si quiere) se guarda y lo leen el editor y el revisor la próxima vez
function noConvence(tipo, pet, i) {
  return `<details class="nmc"><summary class="btn sm ghost">${ico('x')}No me convence</summary><div class="nmc-caja" role="group" aria-label="Por qué no te convence">
    <div class="nmc-motivos">${MOTIVOS.map(([v, t], k) => `<label class="chip"><input type="radio" name="nmc-${tipo}-${i}" value="${v}"${k === 0 ? ' checked' : ''}>${t}</label>`).join('')}</div>
    <input class="inp" maxlength="500" placeholder="Si quieres, dime por qué (opcional)" data-nmc-nota="${tipo}-${i}" aria-label="Por qué no te convence (opcional)">
    <div class="botonera"><button class="btn sm" data-act="prop-rechazar" data-tipo="${tipo}" data-id="${esc(pet.id)}" data-i="${i}">Descartar esta</button></div></div></details>`;
}
function rechazadaTxt(x) { const m = MOTIVOS.find(([v]) => v === x.rechazada); return `<p class="small muted nmc-hecho">${ico('x')}Descartada: ${esc(m ? m[1].toLowerCase() : 'otro motivo')}. Se tendrá en cuenta la próxima vez.</p>`; }
function propuestasClips(pet) {
  const fmts = formatosClip(), viejas = pet.propuestas.length && pet.propuestas.every(x => !x.problema && !Array.isArray(x.tramos));
  return `${viejas ? `<div class="aviso">${ico('info')}<div>Estas propuestas son del método anterior: no dicen qué problema resuelven ni las ha revisado nadie aparte. Pulsa «Buscar otros» para que vengan con el método nuevo.</div></div>` : ''}
    <p class="help" style="margin-top:0">Marca los que quieres: cada uno será un clip en la cola del editor automático. Puedes cambiar el título y el texto en pantalla. Los que no marques se descartan.</p>
    <div class="clips-prop">${pet.propuestas.map((x, i) => { const ts = tramosDe(x), dur = x.duracion || Math.round(ts.reduce((a, t) => a + t.hasta - t.desde, 0)), ed = clipDe(pet, i);
      const ab = movil() ? '' : ' open';   // 0.19.0: en el móvil, plegadas (y se abre una cada vez)
      return `<div class="clip-prop${x.rechazada ? ' fuera' : ''}"><label class="clip-sel"><input type="checkbox" data-clip-i="${i}"${x.rechazada ? ' disabled' : ed.on ? ' checked' : ''} aria-label="Hacer este clip"></label>
      <div class="grow"><textarea class="inp clip-tit crece" rows="1" data-clip-tit="${i}" maxlength="150" aria-label="Título del clip"${x.rechazada ? ' disabled' : ''}>${esc(ed.titulo)}</textarea>
        ${!x.rechazada && fmts.length ? `<div class="clip-fmt" role="radiogroup" aria-label="Formato del clip">${fmts.map(([k, t, a]) => `<label class="chip" title="${esc(a)}"><input type="radio" name="cf-${i}" value="${k}" data-clip-formato="${i}"${ed.formato === k ? ' checked' : ''}>${t}</label>`).join('')}</div>` : ''}
        <details class="clip-det"${movil() ? ' name="clip-det"' : ''}${ab}><summary>${ico('list')}${x.problema ? 'Problema, gancho y solución' : 'Detalles'} · ${esc(String(dur))}\u00a0s<span class="grow"></span>${ico('down')}</summary>
        ${x.problema ? `<div class="clip-linea"><span class="clip-et">Problema</span>${esc(x.problema)}</div>` : ''}
        ${x.graba ? `<div class="clip-linea"><span class="clip-et">Graba este gancho</span>«${esc(x.graba)}» <span class="muted">(3-5 s a cámara; el clip espera en «Por grabar» hasta que lo subas)</span></div>`
          : x.gancho ? `<div class="clip-linea"><span class="clip-et">Gancho</span>«${esc(x.gancho)}»</div>` : ''}
        ${x.problema || x.gancho_pantalla ? `<label class="clip-linea clip-gp"><span class="clip-et">Texto en pantalla</span><input class="inp" maxlength="90" data-clip-gp="${i}" value="${esc(ed.gp)}" placeholder="Los 3 primeros segundos" aria-label="Texto en pantalla de los 3 primeros segundos"${x.rechazada ? ' disabled' : ''}></label>` : ''}
        ${x.solucion ? `<div class="clip-linea"><span class="clip-et">Solución</span>${esc(x.solucion)}</div>` : ''}
        <div class="small muted">${esc(tramosTxt(x))} · ${esc(String(dur))}\u00a0s${ts.length > 1 ? ` · ${ts.length}\u00a0tramos` : ''}</div>
        ${!x.problema && x.porque ? `<div class="small muted">${esc(x.porque)}</div>` : ''}</details>
        ${x.rechazada ? rechazadaTxt(x) : `<div class="clip-acc"><button class="btn sm" data-act="clip-ver" data-tramos="${esc(ts.map(t => t.desde + '-' + t.hasta).join(','))}">${ico('play')}Ver</button>${noConvence('clip', pet, i)}</div>`}</div></div>`; }).join('')}</div>
`;
}
function propuestasCarrusel(pet) {
  const huecos = huecosCarrusel();
  const n = pet.propuestas.filter((x, i) => !x.rechazada && carrDe(pet, i).on).length;
  // 0.19.0 · lo que el revisor marca de una diapositiva (una cifra o una comparación a la que le falta una condición)
  const aviso = (x, k) => (x.avisos || []).filter(a => +a.diapo === k + 1).map(a => `<p class="carr-aviso">${ico('info')}<span>${esc(a.aviso)}</span></p>`).join('');
  const minuto = t => t != null ? `<span class="small muted carr-min">Sale del <button class="ir-min" data-act="ir-min" data-s="${Math.floor(t)}">${esc(mmss(t))}</button></span>` : '';
  const diapo = (x, i, d, k, total) => x.tipo === 'frase'
    ? `<div class="carr-dp"><span class="carr-dp-n">${k + 1}</span><div class="grow carr-dp-txt">
        <textarea class="inp crece" rows="1" maxlength="200" data-carr="${i}" data-k="${k}" data-c="arriba" aria-label="Diapositiva ${k + 1}, arriba">${esc(d.arriba || '')}</textarea>
        <textarea class="inp crece" rows="1" maxlength="200" data-carr="${i}" data-k="${k}" data-c="abajo" aria-label="Diapositiva ${k + 1}, abajo">${esc(d.abajo || '')}</textarea>
        ${minuto(d.t_arriba)}${aviso(x, k)}</div>
      <button class="iconbtn" data-act="carr-quitar" data-i="${i}" data-k="${k}" aria-label="Quitar la diapositiva ${k + 1}"${total <= 2 ? ' disabled' : ''}>${ico('x')}</button></div>`
    : `<div class="carr-dp"><span class="carr-dp-n">${k + 1}</span><div class="grow carr-dp-txt"><span class="carr-dp-rol">${k === 0 ? 'Portada' : k === total - 1 ? 'Cierre' : ''}</span>
        <textarea class="inp crece carr-dp-tit" rows="1" maxlength="150" data-carr="${i}" data-k="${k}" data-c="titulo" aria-label="Título de la diapositiva ${k + 1}">${esc(d.titulo || '')}</textarea>
        <textarea class="inp crece" rows="1" maxlength="580" data-carr="${i}" data-k="${k}" data-c="texto" aria-label="Texto de la diapositiva ${k + 1}">${esc(d.texto || '')}</textarea>${minuto(d.t)}${aviso(x, k)}</div>
      <button class="iconbtn" data-act="carr-quitar" data-i="${i}" data-k="${k}" aria-label="Quitar la diapositiva ${k + 1}"${total <= 2 ? ' disabled' : ''}>${ico('x')}</button></div>`;
  return `<p class="help" style="margin-top:0">Marca los que quieres y corrige aquí el texto: no se monta nada hasta que pulses «Hacer estos carruseles». Los que no marques se descartan.</p>
    <div class="carr-props">${pet.propuestas.map((x, i) => { const c = carrDe(pet, i); if (x.rechazada) return `<div class="carr-prop fuera">
      <div class="carr-cab"><label class="clip-sel"><input type="checkbox" disabled aria-label="Descartada"></label><div class="grow"><span class="pill">${x.tipo === 'frase' ? 'Pantalla dividida' : 'Texto en negro'}</span>
        <div class="t">${esc(c.titulo)}</div>${rechazadaTxt(x)}</div></div></div>`;
      return `<div class="carr-prop${c.on ? ' on' : ''}">
      <div class="carr-cab"><label class="clip-sel"><input type="checkbox" data-carr-on="${i}" ${c.on ? 'checked' : ''} aria-label="Hacer este carrusel"></label>
        <div class="grow"><span class="pill">${x.tipo === 'frase' ? 'Pantalla dividida' : 'Texto en negro'}</span>
        <textarea class="inp clip-tit crece" rows="1" maxlength="150" data-carr="${i}" data-c="titulo-pieza" aria-label="Título del carrusel">${esc(c.titulo)}</textarea>
        ${x.problema ? `<div class="clip-linea"><span class="clip-et">Problema</span>${esc(x.problema)}</div>` : ''}
        ${x.solucion ? `<div class="clip-linea"><span class="clip-et">Solución</span>${esc(x.solucion)}</div>` : ''}
        ${!x.problema && x.porque ? `<div class="small muted">${esc(x.porque)}</div>` : ''}${(x.avisos || []).length ? `<p class="carr-aviso">${ico('info')}<span>El revisor ha marcado ${x.avisos.length === 1 ? 'una cifra o comparación' : x.avisos.length + ' cifras o comparaciones'} (${x.avisos.map(v => 'diapositiva ' + (+v.diapo)).join(', ')}): míralo antes de hacerlo.</span></p>` : ''}<div class="clip-acc">${noConvence('carrusel', pet, i)}</div></div></div>
      <details class="carr-det"${movil() ? ' name="carr-det"' : ''}${c.on && !movil() ? ' open' : ''}><summary>${ico('list')}${c.diapos.length} diapositivas${c.tocada ? ' · retocado' : ''}<span class="grow"></span>${ico('down')}</summary>
        ${x.tipo === 'guardar' ? '<p class="help" style="margin:6px 0 0">Fondo negro y texto blanco: una idea por diapositiva, en grande.</p>' : ''}<div class="carr-dps">${c.diapos.map((d, k) => diapo(x, i, d, k, c.diapos.length)).join('')}</div>
        <label class="f">Texto de la publicación<textarea class="inp crece" rows="2" maxlength="2200" data-carr="${i}" data-c="pie">${esc(c.pie)}</textarea></label>
        ${huecos.length ? `<label class="f">Dónde va<select class="inp" data-carr-hueco="${i}"><option value="">Pieza nueva (sin fecha)</option>${huecos.map(h => `<option value="${esc(h.id)}"${c.hueco === h.id ? ' selected' : ''}>Usar el hueco «${esc(h.titulo)}»${h.fecha ? ' · ' + esc(fecha(h.fecha)) : ''}</option>`).join('')}</select></label>
          <p class="help">Un hueco es un carrusel ya previsto y vacío: hereda su fecha y no sale duplicado.</p>` : ''}
        ${c.tocada ? `<button class="btn sm ghost" data-act="carr-restaurar" data-i="${i}">${ico('undo')}Volver al texto propuesto</button>` : ''}
      </details></div>`; }).join('')}</div>
    <div class="botonera"><button class="btn primary" data-act="carr-hacer"${n ? '' : ' disabled'}>${ico('file')}<span class="carr-txt">Hacer estos carruseles (${n})</span></button><button class="btn" data-act="buscar-otros" data-tipo="carrusel" data-id="${esc(pet.id)}">${ico('spark')}Buscar otros</button><button class="btn ghost" data-act="carr-descartar" data-id="${esc(pet.id)}">Descartar</button></div>`;
}
// 0.19.0 · el carrusel de una pieza: las diapositivas montadas (deslizando), descargarlas, su carpeta de Drive y el texto
function bloqueCarrusel(p, urls) {
  const car = p.carrusel; if (!car || !Array.isArray(car.diapos)) return '';
  const imgs = (car.imagenes || []).map(r => (urls || {})[r]).filter(Boolean), nom = String(p.titulo || 'carrusel').replace(/[^\wáéíóúñü -]+/gi, '').trim().slice(0, 60) || 'carrusel';
  const corrigiendo = imgs.length && ['corregir', 'editando'].includes(p.editar) && (car.version || 0) > 0;
  const aviso = corrigiendo ? `<p class="corr-ocupado">${ico('clock')}${p.editar === 'editando' ? 'Corrigiéndose ahora: estas son las diapositivas de la versión ' + car.version + '.' : 'Se está corrigiendo (en la cola del editor automático): estas son las diapositivas de la versión ' + car.version + '.'}</p>` : '';
  const vista = imgs.length && (corrigiendo || !['pedido', 'corregir', 'editando'].includes(p.editar))
    ? aviso + `<div class="carr-vista"><button class="iconbtn carr-flecha" data-act="carr-mover" data-n="-1" aria-label="Diapositiva anterior">${ico('left')}</button>
      <div class="carr-tira" tabindex="0" role="group" aria-label="Diapositivas del carrusel">${imgs.map((u, i) => `<figure class="carr-diapo"><img src="${esc(u.ver)}" alt="Diapositiva ${i + 1} de ${imgs.length}" loading="lazy" width="1080" height="1350">
        <figcaption><span>${i + 1} / ${imgs.length}</span><a class="btn sm ghost" href="${esc(u.bajar)}" download="${esc(nom)} ${i + 1}.jpg">${ico('download')}Descargar</a></figcaption></figure>`).join('')}</div>
      <button class="iconbtn carr-flecha" data-act="carr-mover" data-n="1" aria-label="Diapositiva siguiente">${ico('right')}</button></div>`
    : `<p class="corr-ocupado">${ico('clock')}${p.editar === 'editando' ? 'Montándose…' : ['pedido', 'corregir'].includes(p.editar) ? 'Se monta solo con el texto aprobado, en cuanto le toque al editor automático.' : p.editar === 'error' ? 'El montaje no terminó: mira el aviso de arriba.' : 'Todavía sin montar.'}</p>`;
  const enlaces = car.drive ? `<div class="vlinks"><a class="enlace sm" href="${esc(car.drive)}" target="_blank" rel="noopener noreferrer">${ico('folder')}Ver en Drive (para descargarlas todas)</a></div>` : '';
  const texto = `<details class="plegable carr-texto"><summary>${ico('list')}Texto de las ${car.diapos.length} diapositivas<span class="grow"></span>${ico('down')}</summary><ol class="carr-lista">${car.diapos.map(d => car.tipo === 'frase'
    ? `<li>${esc(d.arriba || '')}<br><span class="muted">${esc(d.abajo || '')}</span></li>` : `<li><b>${esc(d.titulo || '')}</b>${d.texto ? '<br>' + esc(d.texto) : ''}</li>`).join('')}</ol>
    ${car.pie ? `<label class="f">Texto de la publicación</label><p class="carr-pie">${esc(car.pie)}</p><button class="btn sm ghost" data-act="carr-copiar-pie">${ico('copy')}Copiar el texto</button>` : ''}</details>`;
  return `<section class="blk carr-blk"><div class="bhd"><h2>${ico('file')}${car.tipo === 'frase' ? 'Pantalla dividida' : 'Texto en negro'}</h2><span class="grow"></span>${car.version ? `<span class="pill">v${car.version}</span>` : ''}</div>${vista}${enlaces}${texto}</section>`;
}
function bloqueAuto(p, dueno) {
  const puedeMandar = puedeMandarA(p, dueno);
  if (!p.editar && !puedeMandar) return '';
  const [t, c] = esperaGancho(p) ? ['Te toca: graba el gancho', 'warn'] : EDITAR_TXT[p.editar] || ['Sin pedir', ''];
  const enCola = ['pedido', 'corregir'].includes(p.editar) && !esperaGancho(p);
  const grupo = enCola ? ordenCola(S.piezas).filter(x => !!x.bruto_ruta === !!p.bruto_ruta) : [];   // con bruto, o esperándolo
  const pos = grupo.findIndex(x => x.id === p.id) + 1;
  const moverAqui = enCola && grupo.length > 1 && puedeOrdenarCola() ? `<div class="botonera mover-cola">
      <button class="btn sm" data-act="cola-mover" data-id="${esc(p.id)}" data-a="antes"${pos > 1 ? '' : ' disabled'}>${ico('back')}Adelantar</button>
      <button class="btn sm" data-act="cola-mover" data-id="${esc(p.id)}" data-a="despues"${pos < grupo.length ? '' : ' disabled'}>Atrasar${ico('right')}</button>
      ${pos > 1 ? `<button class="btn sm ghost" data-act="cola-mover" data-id="${esc(p.id)}" data-a="primera">${ico('flag')}Que sea la siguiente</button>` : ''}</div>` : '';
  const largo = p.formato === 'largo';
  let info = '';
  if (esperaGancho(p)) info = `<div class="gancho-graba"><p class="t">«${esc(p.clip_de.graba)}»</p><p class="help">Grábalo a cámara (3-5 s, en vertical si puedes) y súbelo con este nombre: <b>${esc(archivoGancho(p))}</b>, a ${esc(dondeBruto(p))}. El editor automático lo recoge, lo pone delante de los tramos del vídeo largo y edita el clip.</p>
    ${S.esp.drive_brutos ? `<a class="btn sm" href="${esc(S.esp.drive_brutos)}" target="_blank" rel="noopener noreferrer">${ico('folder')}Abrir la carpeta de Drive</a>` : '<p class="help">Pon el enlace de esa carpeta en Ajustes para tener aquí el botón.</p>'}</div>`;
  else if (enCola && !p.bruto_ruta && p.clip_de) info = `<p class="help">${esc(cortaSolo(p))}: el editor automático lo saca del editado y lo edita en vertical.</p>`;
  else if (enCola && !p.bruto_ruta) info = (grupo.length > 1 ? `<p class="help">Es la <b>${pos}.ª</b> de las que esperan el bruto.</p>` : '') + `<p class="help">Falta el bruto: súbelo a ${esc(dondeBruto(p))} (mejor con el título de la pieza en el nombre del archivo). El editor automático lo recoge, lo une a esta pieza y la edita.</p>`;
  else if (enCola) info = `<p class="help">Es la <b>${pos}.ª</b> de la cola${grupo.length > 1 ? ` (de ${grupo.length})` : ''}. El editor automático hace las ediciones de una en una.</p>`;
  info += moverAqui;
  if (['dudas', 'error', 'espera'].includes(p.editar) && p.editor_dudas) info += `<div class="aviso ${p.editar === 'espera' ? 'info' : 'warn'}">${ico('info')}<div><b>${esc(t)}</b>${esc(p.editor_dudas)}${p.editar === 'dudas' ? '<br>Contesta en las indicaciones y vuelve a mandarla.' : ''}</div></div>`;
  // Las indicaciones van aquí, al lado del botón (Moha, 21-12-2026: «pon las indicaciones al lado del botón»); se guardan al mandar
  const ind = puedeMandar ? `<label class="f">Indicaciones para el editor<textarea class="inp" id="ind-ed" data-campo="indicaciones" placeholder="Qué cortar, qué poner en pantalla, referencias… (por ejemplo: al final, «Comenta ROSCÓN»)">${esc(p.indicaciones || '')}</textarea></label>` : '';
  const ctl = puedeMandar ? `${ind}<div class="subida">
      <button class="btn${esperaGancho(p) ? '' : ' primary'}" data-act="mandar-editar">${ico('film')}${esperaGancho(p) ? 'Guardar las indicaciones' : p.editar && !enCola ? 'Volver a mandar a editar' : enCola ? 'Actualizar el pedido' : 'Mandar a editar'}</button>
      ${['pedido', 'corregir', 'espera', 'dudas', 'error'].includes(p.editar) ? `<button class="btn ghost" data-act="cancelar-edicion">Quitar de la cola</button>` : ''}</div>
    <p class="help">${formatoEstilo(p.formato) ? 'Con el estilo que se ve arriba. ' : ''}La edita el editor automático (lo edita, lo revisa y lo corrige solo) con tus indicaciones; cuando acabe, la tendrás «Para revisar» con su vista previa.</p>` : '';
  if (p.asignado_a && !p.asignado_claude && !p.editar) return `<details class="blk plegable auto"><summary class="bhd"><h2>${ico('spark')}Pasarla al editor automático</h2><span class="grow"></span>${ico('down')}</summary>${info}${ctl}</details>`;
  return `<section class="blk auto"><div class="bhd"><h2>${ico('spark')}Edición automática</h2><span class="grow"></span><span class="est ${c}">${esc(t)}</span></div>${info}${ctl}${botonParar(p)}</section>`;
}

// 0.21.0 · los reels y carruseles que se piden desde un vídeo largo (Moha: «¿No crees que deberian de psar por ella? asi vemos lo que se
// está haciendo»). Van aparte de la cola de edición: no la ordenan ni la paran; solo comparten ordenador, que hace una cosa cada vez.
const PET_TXT = { trabajando: ['Buscando ideas', 'acc'], pedida: ['Esperando al ordenador', ''], lista: ['Listo para elegir', 'ok'], error: ['No ha salido', 'warn'] };
const petTipo = x => x.tipo === 'clip' ? 'Reels' : 'Carruseles';
// El motivo, en claro: sin errores técnicos (el detalle entero está en la ficha) ni «pulsa Reintentar» (el botón está al lado, si se puede)
function petError(x) {
  const e = String(x.error || '').replace(/[:.]?\s*pulsa «Reintentar»\.?\s*$/i, '').trim();
  return !e ? 'No se han podido preparar las propuestas' : /l[ií]mite de uso/i.test(e) ? 'Claude llegó a su límite de uso: inténtalo más tarde' : /^No ha salido:/.test(e) ? 'Algo falló al prepararlas' : e.length > 160 ? e.slice(0, 157).trim() + '…' : e;
}
function bloquePedidos(xs, vivo, E) {
  if (!xs.length) return '';
  const ocupado = E.que && E.que !== 'esperando' || xs.some(x => x.estado === 'trabajando');
  const detalle = x => x.estado === 'trabajando' ? (vivo ? `Lleva ${llevaTxt(x.actualizado)}` : 'El ordenador no responde: puede haberse parado')
    : x.estado === 'pedida' ? (!vivo ? 'Empieza solo cuando se encienda' : ocupado ? 'Está con otra cosa: hace una cada vez' : 'Empieza en un momento')
    : x.estado === 'lista' ? (x.n ? `${x.n} ${x.n === 1 ? 'propuesta' : 'propuestas'}` : 'Todas descartadas') : petError(x) + (esDueno() && !lista(x) ? '. Aprueba el vídeo para reintentar' : '');
  const lista = x => !faseAntes((S.piezas.find(p => p.id === x.pieza_id) || {}).fase, 'listo');   // solo se sacan de un vídeo aprobado
  const quitar = x => `<button class="btn sm ghost" data-act="pet-quitar" data-id="${esc(x.id)}" data-t="${x.tipo}">Quitar</button>`;
  const boton = x => !esDueno() ? '' : x.estado === 'lista' && !x.n ? `${lista(x) ? `<button class="btn sm" data-act="pet-otros" data-id="${esc(x.id)}" data-pieza="${esc(x.pieza_id)}" data-t="${x.tipo}">Buscar otros</button>` : ''}${quitar(x)}`
    : x.estado === 'lista' ? `<button class="btn sm primary" data-act="pet-elegir" data-id="${esc(x.pieza_id)}" data-t="${x.tipo}" aria-label="Elegir ${petTipo(x).toLowerCase()}">Elegir</button>`
    : x.estado === 'error' ? `${lista(x) ? `<button class="btn sm" data-act="pet-reintentar" data-id="${esc(x.pieza_id)}" data-t="${x.tipo}">${ico('refresh')}Reintentar</button>` : ''}${quitar(x)}` : '';
  return `<section class="ecard epet"><div class="ech"><h3>Reels y carruseles pedidos</h3><span class="cnt">${xs.length}</span></div>${xs.map(x => { const [t, c] = x.estado === 'lista' && !x.n ? ['Sin propuestas', ''] : PET_TXT[x.estado], bs = boton(x);
    return `<div class="qrow" data-clave="${esc(x.tipo + x.pieza_id)}"><span class="qn">${ico(x.tipo === 'clip' ? 'corto' : 'file')}</span><a class="grow qlink" href="#/pieza/${esc(x.pieza_id)}"><span class="qt">${esc(tituloPieza(x.pieza_id))}</span>
      <span class="qs">${petTipo(x)} · pedido ${esc(horaTxt(x.creado))}</span><span class="qs epet-e"><span class="est ${c}">${t}</span><span>${esc(detalle(x))}</span></span></a>${bs ? `<span class="epet-b">${bs}</span>` : ''}</div>`; }).join('')}</section>`;
}
async function vistaEditor() {
  const hoyC = hoyIso(), kCal = `cal:${sumarDias(hoyC, -60)}:${sumarDias(hoyC, 120)}`;
  const [est, pets, delCal] = await Promise.all([mem.lee('editor', () => datos.editorEstado(S.esp.id)), mem.lee('peticiones', () => datos.peticiones(S.esp.id)).catch(() => []), puede('ver_todas_las_piezas') ? [] : mem.lee(kCal, () => datos.calendario(S.esp.id, sumarDias(hoyC, -60), sumarDias(hoyC, 120))).catch(() => [])]);
  let { estado: E, ediciones } = est;
  const cab = cabecera('Editor', subE());
  if (!E) return cab + `<main><section class="ahora quieto"><span class="ah-ic">${ico('info')}</span><div class="ah-tx"><div class="eyebrow">Sin noticias</div><h2>El editor automático aún no ha mandado nada</h2>
    <p class="muted">Cuando el editor automático esté en marcha en tu ordenador, aquí verás si está encendido, qué edita, la cola y lo que ha hecho.</p></div></section></main>`;
  const vivo = macVivo(E); const k = !vivo ? 'mudo' : E.que && E.que !== 'esperando' ? 'activo' : 'quieto';
  // Sin «ver todas»: abre solo lo suyo. Si puede tocar el calendario, ve allí los títulos: aquí también (sin el botón de la ficha)
  const veo = id => !!id && S.piezas.some(x => x.id === id);
  const enCal = new Map();
  delCal.forEach(x => enCal.set(x.id, x.titulo));
  const conTit = id => veo(id) || enCal.has(id);
  const Pt = pets.filter(x => veo(x.pieza_id)), buscando = Pt.find(x => x.estado === 'trabajando'), enEspera = Pt.find(x => x.estado === 'pedida');
  const tit = id => veo(id) ? tituloPieza(id) : enCal.get(id) || 'una pieza del espacio';
  ediciones = ediciones.filter(x => conTit(x.pieza_id) && !(x.terminado && !x.resultado && x.previa_tipo === 'bruto'));   // la vista previa de un bruto no es una edición
  const pedidas = ordenCola(S.piezas).filter(x => !(E.que === 'editando' && x.id === E.pieza_id));
  const P = pedidas.filter(x => x.bruto_ruta).map(x => ({ pieza_id: x.id, titulo: x.titulo, tipo: x.editar === 'corregir' ? 'corrección' : 'edición' }));
  const sinBruto = pedidas.filter(x => !x.bruto_ruta); const C = E.en_cola || [], Dr = E.en_drive || [];
  const mueve = puedeOrdenarCola() && P.length > 1, mueveS = puedeOrdenarCola() && sinBruto.length > 1;
  const hoyN = ediciones.filter(e => e.terminado && e.resultado === 'hecho' && new Date(e.actualizado).toDateString() === new Date().toDateString()).length;
  let h = `<div class="estrip"><span class="echip ${k}"><span class="dot ${k}"></span>${k === 'mudo' ? 'Ordenador sin señal' : 'Ordenador encendido'}<em>${k === 'mudo' ? esc(E.latido ? 'desde las ' + horaTxt(E.latido) : '') : 'comprobado ' + esc(haceTxt(E.latido))}</em></span>
    ${P.length ? `<span class="echip"><b>${P.length}</b> por editar</span>` : ''}${sinBruto.length ? `<span class="echip"><b>${sinBruto.length}</b> esperando el bruto</span>` : ''}${C.length + Dr.filter(x => x.motivo !== 'subiendo').length ? `<span class="echip"><b>${C.length + Dr.filter(x => x.motivo !== 'subiendo').length}</b> por recoger</span>` : ''}${Dr.some(x => x.motivo === 'subiendo') ? `<span class="echip"><b>${Dr.filter(x => x.motivo === 'subiendo').length}</b> subiéndose a Drive</span>` : ''}${hoyN ? `<span class="echip"><b>${hoyN}</b> hecha${hoyN === 1 ? '' : 's'} hoy</span>` : ''}</div>`;
  const e = E.que === 'editando' && E.pieza_id ? ediciones.find(x => x.pieza_id === E.pieza_id) : null;
  if (k === 'mudo') h += `<section class="ahora mudo"><span class="ah-ic">${ico('info')}</span><div class="ah-tx"><div class="eyebrow">El ordenador no responde</div><h2>Puede estar apagado o dormido</h2>
    <p class="muted">Última señal: ${esc(horaTxt(E.latido) || '—')}. ${buscando ? 'Estaba buscando ideas: si se cortó, se podrá reintentar' : 'Al encenderlo sigue donde lo dejó'}${E.que && E.que !== 'esperando' ? `: estaba ${esc((QUE_TXT[E.que] || E.que).toLowerCase())}${E.pieza_id ? ' «' + esc(tit(E.pieza_id)) + '»' : ''}` : ''}.</p></div></section>`;
  else if (E.que === 'editando' && E.pieza_id) {
    const u = e && (e.pasos || []).at(-1);
    h += `<section class="ahora activo editando"><span class="ah-ic">${ico('film')}</span><div class="ah-tx"><div class="eyebrow"><span class="dot prog"></span>Editando ahora${e && e.version && e.version !== 'v1' ? ' · corrección ' + esc(e.version) : ''}</div>
      <h2>${veo(E.pieza_id) ? linkPieza(E.pieza_id) : enCal.has(E.pieza_id) ? `<b>${esc(enCal.get(E.pieza_id))}</b>` : 'Una pieza del espacio'}</h2><p class="muted">${u ? esc(u.paso) + ' · ' : ''}lleva ${esc(llevaTxt((e && e.inicio) || E.desde))}</p>
      ${e && (e.pasos || []).length > 1 ? stepper(e) : ''}
      ${veo(E.pieza_id) ? `<div class="botonera"><a class="btn" href="#/pieza/${esc(E.pieza_id)}">${ico('file')}Abrir la ficha</a>${e && e.previa ? `<a class="btn primary" href="#/pieza/${esc(E.pieza_id)}">${ico('play')}Ver ${e.previa_tipo === 'corte' ? 'el corte' : 'la vista previa'}</a>` : ''}</div>` : ''}</div></section>`;
  } else if (E.que === 'recogiendo' || E.que === 'identificando') {
    const pc = +((String(E.detalle || '').match(/\((\d+) %\)/) || [])[1] || NaN);
    h += `<section class="ahora activo"><span class="ah-ic">${ico(E.que === 'recogiendo' ? 'download' : 'search')}</span><div class="ah-tx"><div class="eyebrow"><span class="dot activo"></span>${esc(QUE_TXT[E.que])}${E.desde ? ' · desde las ' + esc(horaTxt(E.desde)) : ''}</div>
      <h2>${esc(String(E.detalle || '').replace(/:.*$/, '').replace(/ \(\d+ %\)$/, '') || QUE_TXT[E.que])}</h2>${isNaN(pc) ? '' : `<div class="pbar"><i style="width:${pc}%"></i></div>`}</div></section>`;
  } else if (buscando) h += `<section class="ahora activo"><span class="ah-ic">${ico('spark')}</span><div class="ah-tx"><div class="eyebrow"><span class="dot activo"></span>Buscando ideas · lleva ${esc(llevaTxt(buscando.actualizado))}</div>
    <h2>${petTipo(buscando)} de ${linkPieza(buscando.pieza_id)}</h2><p class="muted">Cuando acabe, las propuestas salen aquí abajo para elegir.</p></div></section>`;
  else h += `<section class="ahora quieto"><span class="ah-ic ok">${ico('check')}</span><div class="ah-tx"><div class="eyebrow">Al día</div><h2>${P.length ? 'Va a por la siguiente edición' : enEspera ? `Va a por los ${petTipo(enEspera).toLowerCase()} pedidos` : 'Nada que hacer ahora'}</h2><p class="muted">${esc(E.detalle && E.detalle !== 'Nada pendiente' ? E.detalle : P.length || enEspera ? 'Empieza en un momento.' : 'Cuando pidas una edición en ConteniOS, la verás aquí.')}</p></div></section>`;
  const flechas = (pid, i, n) => (n > 1 && puedeOrdenarCola() ? `<span class="qord"><button class="iconbtn" data-act="cola-mover" data-id="${esc(pid)}" data-a="antes" aria-label="Subir en la cola"${i ? '' : ' disabled'}>${ico('down')}</button><button class="iconbtn" data-act="cola-mover" data-id="${esc(pid)}" data-a="despues" aria-label="Bajar en la cola"${i < n - 1 ? '' : ' disabled'}>${ico('down')}</button></span>` : '');
  const cola = (P.length && (sinBruto.length || C.length || Dr.length) ? `<div class="qgrp">Por editar<span>con el bruto, en este orden</span></div>` : '') + P.map((x, i) => `<div class="qrow"><span class="qn">${i + 1}</span><a class="grow qlink" href="#/pieza/${esc(x.pieza_id)}"><span class="qt">${esc(x.titulo || tituloPieza(x.pieza_id))}</span><span class="qs">${x.tipo === 'corrección' ? 'Corrección' : 'Edición'}${chipCanal((S.piezas.find(q => q.id === x.pieza_id) || {}).canal_id) ? ' · ' + esc((canalDe((S.piezas.find(q => q.id === x.pieza_id) || {}).canal_id) || {}).nombre || '') : ''}</span></a>
      ${mueve ? `${flechas(x.pieza_id, i, P.length)}` : ''}</div>`).join('')
    + (sinBruto.length ? `<div class="qgrp">Esperando el bruto<span>${esc((d => d.size === 1 ? 'súbelo a ' + [...d][0] : 'súbelo a la carpeta de brutos de su editor automático')(new Set(sinBruto.map(x => dondeBruto(S.piezas.find(y => y.id === (x.id || x.pieza_id)) || x)))))}</span></div>` + sinBruto.map((x, i) => mueveS
        ? `<div class="qrow"><span class="qn">${ico('upload')}</span><a class="grow qlink" href="#/pieza/${esc(x.id)}"><span class="qt">${esc(x.titulo)}</span><span class="qs">${esc(cortaSolo(x) || 'Edición pedida · falta el vídeo')}</span></a>${flechas(x.id, i, sinBruto.length)}</div>`
        : `<a class="qrow" href="#/pieza/${esc(x.id)}"><span class="qn">${ico('upload')}</span><span class="grow"><span class="qt">${esc(x.titulo)}</span><span class="qs">${esc(cortaSolo(x) || 'Edición pedida · falta el vídeo')}</span></span>${ico('right')}</a>`).join('') : '')
    + (C.length || Dr.some(x => x.motivo !== 'subiendo') ? `<div class="qgrp">Por recoger<span>ya en Drive: el editor automático los recoge</span></div>` : '')
    + C.map(x => `<div class="qrow"><span class="qn">${ico('search')}</span><span class="grow"><span class="qt">${esc(x.nombre || x)}</span><span class="qs">Recogido · falta saber de qué pieza es</span></span></div>`).join('')
    + Dr.filter(x => x.motivo !== 'subiendo').map(x => `<div class="qrow"><span class="qn">${ico('download')}</span><span class="grow"><span class="qt">${esc(x.nombre)}</span><span class="qs">En Drive, para recoger${x.tipo === 'largo' ? ' · YouTube' : ''}</span></span></div>`).join('')
    + (Dr.some(x => x.motivo === 'subiendo') ? `<div class="qgrp">Subiéndose a Drive<span>se recogen cuando terminen de subir</span></div>` : '')
    + Dr.filter(x => x.motivo === 'subiendo').map(x => `<div class="qrow"><span class="qn">${ico('upload')}</span><span class="grow"><span class="qt">${esc(x.nombre)}</span><span class="qs">Aún se está subiendo${x.tipo === 'largo' ? ' · YouTube' : ''}</span></span></div>`).join('');
  const H = (E.hecho || []).map(x => x.pieza_id && !conTit(x.pieza_id) ? { ...x, texto: String(x.texto).replace(/«[^»]*»/g, '«una pieza»') } : x);
  const evIco = t => /editad|corregid/i.test(t) ? ['check', 'ok'] : /dudas|falló|no terminó|problema/i.test(t) ? ['info', 'warn'] : /recogido/i.test(t) ? ['download', 'acc'] : ['clock', ''];
  const act = H.map(x0 => { const x = x0.pieza_id && !conTit(x0.pieza_id) ? { ...x0, texto: String(x0.texto).replace(/«[^»]*»/g, '«una pieza»') } : x0; const [ic, c] = evIco(x.texto); return `<li><span class="tl-ic ${c}">${ico(ic)}</span><span class="grow">${x.pieza_id && S.piezas.some(p => p.id === x.pieza_id) ? `<a href="#/pieza/${esc(x.pieza_id)}">${esc(x.texto)}</a>` : esc(x.texto)}</span><span class="tl-h">${esc(horaTxt(x.hora))}</span></li>`; }).join('');
  const abierta = store.get('actAbierta', false);
  h += bloquePedidos(Pt, vivo, E);
  h += `<div class="egrid"><section class="ecard"><div class="ech"><h3>En cola</h3><span class="cnt">${P.length + sinBruto.length + C.length + Dr.length}</span></div>${cola || `<div class="vacio"><p>Nada en cola.${esDueno() ? ' Las piezas se mandan a editar desde su ficha, en «Edición».' : ''}</p><a class="btn sm" href="#/tablero">Ir al tablero</a></div>`}${mueve || mueveS ? '<p class="help">Ordénala con las flechas: el editor automático sigue tu orden al empezar la siguiente edición (la que está en marcha no se para). Lo que no ordenes va por fecha de salida.</p>' : ''}</section>
    <details class="ecard eact" ${abierta ? 'open' : ''}><summary class="ech"><h3>Actividad</h3><span class="cnt">${H.length}</span><span class="grow eult">${H.length && !abierta ? esc(horaTxt(H[0].hora) + ' · ' + H[0].texto) : ''}</span>${ico('down')}</summary>${act ? `<ol class="tl">${act}</ol>` : '<p class="vacio">Aún nada.</p>'}</details></div>`;
  if (ediciones.length) h += `<section class="ecard"><div class="ech"><h3>Ediciones de estos días</h3><span class="cnt">${ediciones.length}</span></div><div class="edg">${ediciones.map(x => { const pz = S.piezas.find(q => q.id === x.pieza_id);
    const [t, c] = pz && !faseAntes(pz.fase, 'para_revisar') ? [faseNombre(pz.fase), pz.fase === 'para_revisar' ? 'acc' : 'ok'] : estadoEd(x);
    const dentro = `<span class="edc-t">${esc(tit(x.pieza_id))}</span><span class="edc-s"><span class="est ${c}">${t}</span>${x.previa && veo(x.pieza_id) ? ico('play') : ''}<span>${esc(horaTxt(x.actualizado))}</span></span>`;
    return veo(x.pieza_id) ? `<a class="edc" href="#/pieza/${esc(x.pieza_id)}">${dentro}</a>` : `<div class="edc">${dentro}</div>`; }).join('')}</div></section>`;
  return cab + `<main class="edpg">${h}</main>`;
}

// ------------------------------------------------------------------ equipo y reparto
// Resumen de un reparto: «lunes Ayman · miércoles Ayman · viernes Ayman · el resto Claude»
function resumenReparto(rep) {
  const q = r => !r ? '' : r.tipo === 'claude' ? 'editor automático' : r.tipo === 'nadie' ? 'sin asignar' : ((persona(r.usuario_id) || {}).nombre || 'alguien sin acceso');
  const partes = DIAS.map((d, i) => rep[i + 1] ? `${d} ${q(rep[i + 1])}` : '').filter(Boolean);
  if (rep.defecto) partes.push(`${partes.length ? 'el resto' : 'todos los días'} ${q(rep.defecto)}`);
  return partes.length ? partes.join(' · ') : 'ninguno («Rellenar» no crea piezas en este canal)';
}
// El editor automático, en un reparto: solo si hay uno (o si ya estaba puesto, diciendo que falta)
const opAuto = v => funciona('editor') ? [['claude', 'Editor automático']] : v === 'claude' ? [['claude', 'Editor automático (sin instalar)']] : [];
function filaCanal(c, dueno) {
  return `<div class="miembro canal${c.activo ? '' : ' arch'}"><span class="csw" style="--cc:${esc(c.color)}">${platIco(c.plataforma)}</span>
    <div class="grow"><b>${esc(c.nombre)}</b>${c.activo ? '' : ' <span class="pill warn">Archivado</span>'}<div class="small muted">${esc(platNombre(c.plataforma))}${c.cuenta ? ' · ' + esc(c.cuenta) : ''}</div>
    ${dueno ? `<div class="small muted">Reparto: ${esc(resumenReparto(c.reparto || {}))}</div>` : ''}</div>
    ${dueno ? `<button class="btn sm" data-act="canal-editar" data-id="${c.id}">${ico('edit')}Cambiar</button><button class="iconbtn" data-act="canal-archivar" data-id="${c.id}" data-activo="${c.activo ? 0 : 1}" aria-label="${c.activo ? 'Archivar' : 'Recuperar'} ${esc(c.nombre)}" title="${c.activo ? 'Archivar' : 'Recuperar'}">${ico(c.activo ? 'archive' : 'refresh')}</button>` : ''}</div>`;
}
function vistaEquipo() {
  if (!esDueno()) return cabecera('Equipo', subE(), '', true) + `<main><div class="lista">${S.miembros.map(m => `<div class="miembro">${m.usuario_id ? avatar(m.usuario_id, 'lg') : '<span class="av lg">?</span>'}<div class="grow"><b>${esc(m.nombre)}</b><div class="small muted">${esc(ROLES[m.rol])}</div></div></div>`).join('')}</div>
    ${activos().length ? `<section class="sec"><h2>${ico('target')}Canales</h2><div class="lista">${cuentas().flatMap(g => g.canales).map(c => filaCanal(c, false)).join('')}</div></section>` : ''}</main>`;
  const opRol = (m) => `<select class="inp" data-act-change="rol" data-id="${m.id}">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${m.rol === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  const rep = S.esp.reparto || {};
  const opReparto = i => { const r = rep[i] || { tipo: 'defecto' }; const v = r.tipo === 'persona' ? r.usuario_id : r.tipo;
    const ops = [['defecto', 'Como el resto'], ...opAuto(v), ['nadie', 'Sin asignar'], ...S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador').map(m => [m.usuario_id, m.nombre])];
    return `<select class="inp" data-reparto="${i}">${ops.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`; };
  const def = rep.defecto || { tipo: 'nadie' }; const vDef = def.tipo === 'persona' ? def.usuario_id : def.tipo;
  return cabecera('Equipo y canales', subE(), '', true) + `<main class="equipo"><div class="eq-1">
    <section class="sec"><h2>${ico('users')}Personas del espacio</h2><div class="lista">${S.miembros.map(m => `<div class="miembro">${m.usuario_id ? avatar(m.usuario_id, 'lg') : `<span class="av lg" style="--c:var(--faint)">${esc(iniciales(m.nombre))}</span>`}
      <div class="grow"><b>${esc(m.nombre)}</b>${m.usuario_id === S.yo.id ? ' <span class="pill">Tú</span>' : ''}<div class="small muted">${esc(m.email)}</div>${m.pendiente ? `<div class="inv-pend"><span class="pill warn">Invitación pendiente</span> <button class="btn sm ghost" data-act="copiar-invitacion" data-id="${esc(m.id)}">${ico('copy')}Copiar el mensaje</button></div>` : ''}</div>
      ${m.usuario_id === S.yo.id ? `<span class="pill">${esc(ROLES[m.rol])}</span>` : `${opRol(m)}<button class="iconbtn" data-act="quitar" data-id="${m.id}" aria-label="Quitar acceso a ${esc(m.nombre)}">${ico('trash')}</button>`}</div>
      ${m.rol !== 'dueno' ? `<div class="permisos" role="group" aria-label="Qué puede hacer ${esc(m.nombre)}">${PERMISOS.filter(x => !x.roles || x.roles.includes(m.rol)).map(x => `<label class="perm"><input type="checkbox" data-act="permiso" data-id="${m.id}" data-k="${x.id}" ${(m.permisos || {})[x.id] ? 'checked' : ''}><span><b>${esc(x.nombre)}</b><span class="small muted">${esc(x.ayuda)}</span></span></label>`).join('')}</div>` : ''}`).join('')}</div>
      <details class="ayuda"><summary>${ico('info')}Qué puede hacer cada uno</summary><p class="help"><b>Dueño</b>: todo. <b>Editor</b>: edita lo que le asignan; por defecto ve todas las piezas y puede mover el calendario (crear estilos, solo si se lo enciendes). <b>Colaborador</b>: crea ideas, sube brutos y ve el calendario. Los interruptores de cada persona cambian lo que puede hacer; al cambiar el rol vuelven los de ese rol. Aprobar y pedir correcciones es solo del dueño.</p></details></section>
    <section class="sec"><h2>${ico('send')}Invitar</h2><div class="blk" style="margin-top:0">
      <div class="f2"><label class="f">Correo<input class="inp" id="inv-correo" type="email" placeholder="correo@ejemplo.com"></label><label class="f">Nombre<input class="inp" id="inv-nombre" placeholder="Cómo se llama"></label></div>
      <label class="f">Rol<select class="inp" id="inv-rol"><option value="editor">Editor</option><option value="colaborador">Colaborador</option><option value="dueno">Dueño</option></select></label>
      <div class="botonera"><button class="btn primary" data-act="invitar">${ico('plus')}Invitar</button></div>
      <p class="help">${datos.modo === 'demo' ? 'Modo de prueba: no se manda ningún correo; la persona aparece como «Invitación pendiente».' : 'Dile que entre en la app con ese correo: al entrar, verá el espacio con su rol.'}</p></div></section>
    </div><div class="eq-2"><section class="sec"><h2>${ico('target')}Canales y cuentas</h2><div class="lista">${[...cuentas(activos()).flatMap(g => g.canales), ...S.canales.filter(c => !c.activo)].map(c => filaCanal(c, true)).join('') || '<p class="vacio">Sin canales todavía. Añade tus canales de YouTube y cuentas de Instagram o TikTok: cada pieza irá a uno y podrás filtrar por canal.</p>'}</div>
      <div class="botonera"><button class="btn primary" data-act="canal-nuevo">${ico('plus')}Añadir canal</button></div>
      <p class="help">Cada canal tiene su color, su estilo de edición y su reparto de la semana (quién edita la pieza principal de cada día). Archivar un canal no borra sus piezas.</p></section>
    ${S.canales.some(c => c.activo) ? '' : `<section class="sec"><h2>${ico('cal')}Reparto de la semana</h2><div class="blk" style="margin-top:0">
      <p class="help" style="margin-top:0">Quién edita la pieza principal de cada día. Se usa al crear una pieza con fecha y con «Rellenar con el reparto» en el calendario. Cuando añadas canales, el reparto pasa a ser de cada canal.</p>
      <div class="reparto" style="margin-top:10px">${DIAS.map((d, i) => `<label>${d}</label>${opReparto(i + 1)}`).join('')}
        <label>El resto</label><select class="inp" data-reparto="defecto">${[...opAuto(vDef), ['nadie', 'Sin asignar'], ...S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador').map(m => [m.usuario_id, m.nombre])].map(([k, t]) => `<option value="${esc(k)}" ${k === vDef ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="botonera"><button class="btn primary" data-act="guardar-reparto">${ico('check')}Guardar reparto</button></div></div></section>`}
    <section class="sec"><h2>${ico('folder')}Carpetas de Drive</h2><div class="blk" style="margin-top:0">
      <label class="f">Para editar (brutos)<input class="inp" id="drive-brutos" type="url" value="${esc(S.esp.drive_brutos || '')}" placeholder="https://drive.google.com/drive/folders/…"></label>
      <label class="f">Editados<input class="inp" id="drive-editados" type="url" value="${esc(S.esp.drive_editados || '')}" placeholder="https://drive.google.com/drive/folders/…"></label>
      <div class="botonera"><button class="btn" data-act="guardar-drive">${ico('check')}Guardar carpetas</button></div>
      <p class="help">Los vídeos viven en tu Drive; aquí solo se guardan los enlaces. Comparte cada carpeta en Drive con quien la necesite.</p></div></section></div></main>`;
}


// ------------------------------------------------------------------ métricas (fase 2d, 0.7.0)
// Lo mismo que la pestaña Métricas de la Panel, en sencillo: la cuenta (YouTube, Instagram), la semana o el mes frente al
// anterior y cada pieza publicada con sus cifras a 7 y 28 días frente a SU mediana (la del formato, a 7 días, como la tarea
// de los domingos) y lo que guarda la gente por cada 1.000 vistas. Si un dato no existe, se dice: nunca un cero inventado.
const RELANZ = '2026-09-24';   // etapa actual del canal: la mediana de largos y Shorts cuenta desde aquí (la misma regla que la Panel)
const CLASE_TXT = { largo: 'Vídeo largo', short: 'Short', reel: 'Reel', clip_ig: 'Clip', carrusel: 'Carrusel', foto: 'Foto' };
const puedeMetricas = () => esDueno() || (rol() === 'editor' && puede('ver_todas_las_piezas'));
const nES = (x, d = 0) => x == null || !isFinite(x) ? '—' : Number(x).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: 0, useGrouping: 'always' });   // «1.171», no «1171»
const xES = r => '×' + Number(r).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const banda = r => r == null ? '' : r >= 1.15 ? 'up' : r <= 0.85 ? 'down' : 'mid';
const medianaDe = a => { a = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const diasDesde = f => Math.round((Date.parse(hoyIso() + 'T12:00') - Date.parse(f + 'T12:00')) / 864e5);
const conMedianas = new WeakMap();
async function cargarMetricas() { return medidas(await mem.lee('metricas', () => datos.metricas(S.esp.id), 300000)); }
function medidas(m) { if (!m) return { cuenta: null, piezas: [], med: {} }; let x = conMedianas.get(m); if (!x) conMedianas.set(m, x = { ...m, med: {} }); return x; }
// Lo medido a n días: su ventana; en Instagram, si aún no la tiene y ya cumplió n días, lo acumulado (aproximado)
function aN(p, n) {
  const v = (p.ventanas || {})[n];
  if (v) return { m: v, aprox: p.red === 'instagram' && v.dias_reales && v.dias_reales != n };   // eslint-disable-line eqeqeq
  if (p.red === 'instagram' && p.ahora && p.ahora.vistas != null && diasDesde(p.fecha) >= n) return { m: p.ahora, aprox: true };
  return null;
}
const etapa = p => !['largo', 'short'].includes(p.clase) || p.fecha >= RELANZ;
// 0.26.0: cada pieza, frente a las de su cuenta (no se mezclan dos cuentas de Instagram)
function medClase(M, pz, n) {
  const clase = pz.clase, k = clase + n + '|' + pz.canal_id; if (k in M.med) return M.med[k];
  const P = M.piezas.filter(p => p.clase === clase && p.canal_id === pz.canal_id && etapa(p));
  const ex = P.map(p => (p.ventanas || {})[n]).filter(Boolean);
  const vals = clase === 'largo' || clase === 'short' || ex.length >= 3 ? ex.map(v => v.vistas) : P.filter(p => p.ahora && diasDesde(p.fecha) >= n).map(p => p.ahora.vistas);
  return (M.med[k] = medianaDe(vals));
}
const por1000 = (p, m) => !m || !m.vistas ? null : p.red === 'instagram'
  ? (m.guardados != null || m.compartidos != null ? 1000 * ((m.guardados || 0) + (m.compartidos || 0)) / m.vistas : null)
  : (m.subs != null ? 1000 * m.subs / m.vistas : null);
const por1000Txt = p => p.red === 'instagram' ? 'guardados y compartidos por cada 1.000 vistas' : 'suscriptores por cada 1.000 vistas';
function medPor1000(M, pz) {
  const k = 'k' + pz.clase + '|' + pz.canal_id; if (k in M.med) return M.med[k];
  return (M.med[k] = medianaDe(M.piezas.filter(p => p.clase === pz.clase && p.canal_id === pz.canal_id && etapa(p)).map(p => { const x = aN(p, 7); return x ? por1000(p, x.m) : null; })));
}
function medidaPieza(M, p) {
  const out = { p };
  for (const n of [7, 28]) { const x = aN(p, n); const med = medClase(M, p, n); out['m' + n] = x; out['r' + n] = x && x.m.vistas != null && med ? x.m.vistas / med : null; }
  out.k = out.m7 ? por1000(p, out.m7.m) : null; out.medK = medPor1000(M, p);
  return out;
}
const normTit = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const icoRed = p => p.red === 'youtube' ? redIco('youtube') : redIco('instagram');
function tarjetaMetrica(M, p, { enFicha = false } = {}) {
  const x = medidaPieza(M, p), pz = p.pieza_id && S.piezas.find(q => q.id === p.pieza_id);
  const linea = n => { const m = x['m' + n], r = x['r' + n];
    if (!m) return `<div class="mpn"><span class="kl">A ${n} días</span><span class="faint">Todavía sin datos${diasDesde(p.fecha) < n ? ` (los tendrá a partir del ${esc(fecha(sumarDias(p.fecha, n)))})` : ''}</span></div>`;
    return `<div class="mpn"><span class="kl">A ${n} días</span><b>${nES(m.m.vistas)} vistas</b>${r != null ? `<span class="xm ${banda(r)}" title="Frente a la mediana de tus ${esc((CLASE_TXT[p.clase] || '').toLowerCase())}s a ${n} días">${xES(r)} frente a tu mediana</span>` : ''}${m.aprox ? '<span class="faint">aprox.</span>' : ''}</div>`; };
  const k = x.k != null ? `<div class="mpn"><span class="kl">Por 1.000 vistas</span><b>${nES(x.k, 1)}</b><span class="faint">${por1000Txt(p)}${x.medK != null ? ` · tu mediana, ${nES(x.medK, 1)}` : ''}</span></div>` : '';
  const ahora = p.ahora && p.ahora.vistas != null ? `<span class="faint">${nES(p.ahora.vistas)} vistas en total</span>` : '';
  return `<article class="mp${x.r7 != null ? ' b-' + banda(x.r7) : ''}"><div class="mp-h">${icoRed(p)}<span class="mp-c">${esc(CLASE_TXT[p.clase] || p.clase)}</span><span class="mp-f">${esc(fecha(p.fecha))}${p.hora ? ' · ' + esc(p.hora) : ''}</span><span class="grow"></span>${ahora}</div>
    ${enFicha ? '' : `<div class="mp-t">${pz ? `<a href="#/pieza/${esc(pz.id)}">${esc(pz.titulo)}</a>` : esc(p.titulo || CLASE_TXT[p.clase] + ' del ' + fecha(p.fecha))}</div>${pz && p.titulo && normTit(p.titulo) !== normTit(pz.titulo) ? `<div class="mp-st">Publicado como «${esc(p.titulo)}»</div>` : ''}`}
    ${linea(7)}${linea(28)}${k}${p.url ? `<a class="mp-l" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${ico('link')}Ver la publicación</a>` : ''}</article>`;
}
// La cuenta, por día (Estadisticas.json → diaria): suma de un tramo y el último día con datos de cada red
const diariaDe = M => ((M.cuenta && M.cuenta.estadisticas) || {}).diaria || [];
// 0.26.0 (parte 28): una serie por cuenta. Las que sube el dueño (M.cuentas) y la de siempre, la del ordenador principal (diaria)
function series(M, red, canalId) {
  const suyas = (M.cuentas || []).filter(x => x.red === (red === 'yt' ? 'youtube' : 'instagram') && (!canalId || x.canal_id === canalId));
  const S_ = suyas.map(x => Object.entries(x.dias || {}).map(([fecha, v]) => ({ fecha, v: red === 'yt' ? { ...v, subs: v.netos } : v })));
  if (!canalId || !suyas.length) S_.push(diariaDe(M).map(x => ({ fecha: x.fecha, v: x[red] })));
  return S_.map(s => s.filter(x => x.v && x.v.vistas != null).sort((a, b) => a.fecha.localeCompare(b.fecha))).filter(s => s.length);
}
// El último día que tienen todas (una cuenta que lleva más de dos semanas sin datos no frena a las demás)
function ultimoDia(M, red, canalId) { const u = series(M, red, canalId).map(s => s[s.length - 1].fecha).sort(), nuevo = u[u.length - 1]; return nuevo ? u.find(f => f >= sumarDias(nuevo, -14)) : null; }
function sumaCuenta(M, red, a, b, canalId) {
  const xs = series(M, red, canalId).flat().filter(x => x.fecha >= a && x.fecha <= b).map(x => x.v);
  if (!xs.length) return null;
  const s = k => xs.reduce((t, x) => t + (x[k] || 0), 0);
  return red === 'yt' ? { vistas: s('vistas'), netos: s('subs'), horas: Math.round(10 * s('horas')) / 10, dias: xs.length } : { vistas: s('vistas'), netos: s('netos'), dias: xs.length };
}
function tramos(per, hasta) {   // [a, b] y el anterior [pa, pb], acabando en el último día con datos de esa red
  if (per === 'mes') { const a = hasta.slice(0, 8) + '01', n = diasDesde(a) - diasDesde(hasta); const pa = sumarDias(a, -1).slice(0, 8) + '01'; return { a, b: hasta, pa, pb: sumarDias(pa, n) }; }
  return { a: sumarDias(hasta, -6), b: hasta, pa: sumarDias(hasta, -13), pb: sumarDias(hasta, -7) };
}
async function vistaMetricas() {
  const M = await cargarMetricas();
  const per = store.get('m-per', 'semana') === 'mes' ? 'mes' : 'semana';
  const canalesM = [...new Set([...M.piezas, ...(M.cuentas || [])].map(p => p.canal_id + '|' + p.red))].map(k => { const [id, red] = k.split('|'); const c = canalDe(id); return { k, red, txt: `${red === 'youtube' ? 'YouTube' : 'Instagram'}${c ? ' · ' + c.nombre : ''}` }; })
    .sort((a, b) => a.red.localeCompare(b.red) * -1);
  let cta = store.get('m-cta:' + S.esp.id, 'todo'); if (cta !== 'todo' && !canalesM.some(c => c.k === cta)) cta = 'todo';
  const gruposM = [...new Set(canalesM.map(c => (canalDe(c.k.split('|')[0]) || {}).nombre || 'Otras'))];
  const red = cta === 'todo' ? null : cta.split('|')[1], canalId = cta === 'todo' ? null : cta.split('|')[0];
  const gen = [M.cuenta && M.cuenta.generado, ...(M.cuentas || []).map(x => x.actualizado)].filter(Boolean).sort().pop();
  const cab = cabecera('Métricas', subE(gen ? `Datos del ${esc(fecha(String(gen).slice(0, 10), { day: 'numeric', month: 'long' }))}` : 'Todavía sin datos'));
  if (!M.cuenta && !M.piezas.length && !(M.cuentas || []).length) return cab + `<main class="metr"><div class="aviso">${ico('info')}<div><b>Todavía sin datos</b>Las sube tu Claude, si lo tienes conectado a ConteniOS: dile «actualiza mis métricas». En cuanto estén, saldrán aquí: cada cuenta por separado, la semana y el mes, y cada pieza frente a tu mediana.</div></div></main>`;
  const sw = (k, opts, cur) => `<div class="vsw" data-mfiltro="${k}">${opts.map(([v, t]) => `<button class="${cur === v ? 'on' : ''}" data-act="m-filtro" data-k="${k}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
  const filtros = `<div class="mfil">${sw('per', [['semana', 'Últimos 7 días'], ['mes', 'Este mes']], per)}${canalesM.length ? `<select class="inp mcta" data-act-change="m-cta" aria-label="Cuenta"><option value="todo"${cta === 'todo' ? ' selected' : ''}>Todas</option>${gruposM.map(g => `<optgroup label="${esc(g)}">${canalesM.filter(c => ((canalDe(c.k.split('|')[0]) || {}).nombre || 'Otras') === g).map(c => `<option value="${esc(c.k)}"${c.k === cta ? ' selected' : ''}>${esc(c.txt)}</option>`).join('')}</optgroup>`).join('')}</select>` : ''}</div>`;
  // Cifras de la cuenta
  const redes = red ? [red === 'youtube' ? 'yt' : 'ig'] : ['yt', 'ig'];
  const hoyD = hoyIso(), T = {}, U = {};
  for (const r of redes) { U[r] = ultimoDia(M, r, canalId); if (U[r]) T[r] = tramos(per, U[r]); }
  const cur = r => T[r] ? sumaCuenta(M, r, T[r].a, T[r].b, canalId) : null, prev = r => T[r] ? sumaCuenta(M, r, T[r].pa, T[r].pb, canalId) : null;
  const sumar = (fn, k) => { const v = redes.map(r => (fn(r) || {})[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const kpi = (t, v, p, d, nota, signo) => { const dif = v != null && p != null && p !== 0 ? Math.round(100 * (v - p) / Math.abs(p)) : null;
    return `<div class="kpi"><span class="kl">${t}</span><b>${v == null ? '<span class="faint">Sin dato</span>' : (signo && v > 0 ? '+' : '') + nES(v, d || 0)}</b>
      <span class="kd">${dif == null ? (v != null ? `<span class="faint">sin datos del periodo anterior</span>` : '') : `<em class="${Math.abs(dif) < 5 ? 'flat' : dif >= 0 ? 'up' : 'down'}">${dif >= 0 ? '+' : ''}${dif} %</em> <span class="faint">frente a ${nES(p, d || 0)}</span>`}</span>${nota ? `<span class="kn">${nota}</span>` : ''}</div>`; };
  const desde = per === 'mes' ? hoyD.slice(0, 8) + '01' : sumarDias(hoyD, -6);
  const filtradas = M.piezas.filter(p => (!red || (p.red === red && (p.canal_id || '') === (canalId === 'null' ? '' : canalId))));
  const enP = filtradas.filter(p => p.fecha >= desde && p.fecha <= hoyD).sort((a, b) => (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || '')));
  const prevN = filtradas.filter(p => { const t = tramos(per, hoyD); return p.fecha >= t.pa && p.fecha <= t.pb; }).length;
  const kpis = `<div class="kpis">${kpi('Vistas', sumar(cur, 'vistas'), sumar(prev, 'vistas'), 0, !red ? 'YouTube: reproducciones. Instagram: veces que se vio la cuenta (también historias).' : '')}
    ${kpi('Seguidores nuevos', sumar(cur, 'netos'), sumar(prev, 'netos'), 0, 'Los que llegan menos los que se van.', true)}
    ${redes.includes('yt') ? kpi('Horas vistas', (cur('yt') || {}).horas, (prev('yt') || {}).horas, 1, red ? '' : 'Solo YouTube: Instagram no las da.') : ''}
    ${kpi('Piezas publicadas', enP.length, prevN, 0, '')}</div>
    <details class="ayuda"><summary>${ico('info')}De qué días son estas cifras</summary><p class="help">Cada fuente, hasta su último día con datos: ${redes.map(r => `${r === 'yt' ? 'YouTube' : 'Instagram'}, ${U[r] ? `del ${esc(fecha(T[r].a))} al ${esc(fecha(T[r].b))}` : 'sin datos todavía'}`).join(' · ')}${redes.includes('yt') ? ' (YouTube va 2 o 3 días por detrás)' : ''} · piezas publicadas, del ${esc(fecha(desde))} al ${esc(fecha(hoyD))}.</p></details>`;
  // Cada pieza
  const lista = enP.length ? `<div class="mps">${enP.map(p => tarjetaMetrica(M, p)).join('')}</div>` : `<p class="vacio">Nada publicado ${per === 'mes' ? 'este mes' : 'en los últimos 7 días'}${red ? ' en esta cuenta' : ''}.</p><p class="vacio-ir"><a class="btn sm" href="#/tablero" data-act="ir-col" data-id="Listo">Ver lo que está listo</a></p>`;
  const sinMedir = enP.length && !enP.some(p => aN(p, 7));
  const ultimas = filtradas.filter(p => aN(p, 7) && !enP.includes(p)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  const extra = (sinMedir || !enP.length) && ultimas.length ? `<section class="sec"><h2>${ico('check')}Lo último ya medido a 7 días</h2><div class="mps">${ultimas.map(p => tarjetaMetrica(M, p)).join('')}</div></section>` : '';
  const de28 = filtradas.filter(p => aN(p, 28) && !enP.includes(p)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  const extra28 = de28.length ? `<section class="sec"><h2>${ico('cal')}Ya medido a 28 días</h2><div class="mps">${de28.map(p => tarjetaMetrica(M, p)).join('')}</div><p class="help">Lo más reciente que ya ha cumplido sus 28 días.</p></section>` : '';
  const ctl = (((M.cuenta || {}).estadisticas || {}).controles || []);
  const controles = ctl.length ? `<section class="sec"><h2>${ico('flag')}Controles de este domingo</h2><div class="lista">${ctl.map(c => `<div class="fila"><div class="grow"><div class="t">${esc(c.ficha || '')}</div><div class="s"><span class="pill">${esc(c.control || '')}</span><span>${esc(c.resumen || '')}</span></div></div></div>`).join('')}</div></section>` : '';
  return cab + `<main class="metr">${filtros}
    <p class="help mleyenda" title="Lo normal es la mediana de las piezas del mismo formato, a 7 días, como en los controles de los domingos."><b class="c-up">Verde</b> y <b class="c-down">rojo</b>: un 15 % por encima o por debajo de lo normal.</p>
    <section class="sec"><h2>${ico('chart')}La cuenta</h2>${kpis}</section>
    <section class="sec"><h2>${ico('film')}${per === 'mes' ? 'Lo publicado este mes' : 'Lo publicado en los últimos 7 días'}</h2>${lista}${sinMedir ? `<p class="help">Lo de ${per === 'mes' ? 'este mes' : 'estos 7 días'} aún no tiene sus 7 días: debajo, lo último ya medido.</p>` : ''}</section>
    ${extra}${extra28}${controles}</main>`;
}
// En la ficha: sus resultados, si los hay (y si se pueden ver)
function bloqueResultados(p) {
  if (!puedeMetricas() || !(['programado', 'publicado'].includes(p.fase) || p.publicado_url)) return '';
  const M = medidas(mem.ver('metricas'));
  const suyas = M.piezas.filter(x => x.pieza_id === p.id).sort((a, b) => a.red.localeCompare(b.red) * -1);
  return `<section class="blk resultados"><div class="bhd"><h2>${ico('chart')}Resultados</h2><span class="grow"></span>${suyas.length ? `<a class="btn sm ghost" href="#/metricas">Ver en Métricas</a>` : ''}</div>
    ${suyas.length ? `<div class="mps en-ficha">${suyas.map(x => tarjetaMetrica(M, x, { enFicha: true })).join('')}</div>` : `<p class="vacio-t">Todavía sin datos. ${p.fase === 'publicado' ? 'Las cifras llegan al actualizar las métricas (a los 7 y a los 28 días de publicarla).' : 'Cuando se publique, aquí saldrán sus cifras.'}</p>`}</section>`;
}


// ------------------------------------------------------------------ estilos de edición (0.11.0, paso E1)
// Los estilos son archivos de la bóveda: el editor automático los sube a ConteniOS cuando cambian. Aquí se ven y se eligen.
// En una pieza, `estilo` vacío = el del canal; «auto» = que lo decida el editor; si no, la clave del estilo (revisión de la 0.11.0).
const puedeEstilos = () => esDueno() || (rol() === 'editor' && (puede('ver_todas_las_piezas') || puede('crear_estilos')));
// 0.16.0 (parte 22): crear y mejorar, el dueño y el editor con el permiso (queda en borrador o propuesta); lo demás, el dueño
const puedeCrearEstilos = () => hazEstilos() && puedePedirEstilos();
const puedePedirEstilos = () => esDueno() || (rol() === 'editor' && puede('crear_estilos'));
// Lo que espera el visto bueno del dueño: borradores y propuestas de mejora sin decidir
function estilosPorRevisar() {
  const borr = (S.estilos || []).filter(e => e.estado === 'borrador');
  const props = (S.peticiones || []).filter(x => x.accion === 'mejorar' && x.estado === 'hecha' && (x.resultado || {}).propuesta && !x.resultado.decision && estiloDe(x.clave));
  return { borr, props, n: borr.length + props.length };
}
function avisoEstilos(enEstilos) {
  if (!esDueno()) return '';
  const { borr, props, n } = estilosPorRevisar();
  if (!n) return '';
  const partes = [borr.length && `${borr.length} ${borr.length === 1 ? 'borrador' : 'borradores'}`, props.length && `${props.length} ${props.length === 1 ? 'propuesta de mejora' : 'propuestas de mejora'}`].filter(Boolean).join(' y ');
  const quien = [...new Set((S.peticiones || []).filter(x => x.creado_por && x.creado_por !== S.yo.id && ['crear', 'mejorar'].includes(x.accion)).map(x => (persona(x.creado_por) || {}).nombre).filter(Boolean))];
  const txt = `${partes} ${n === 1 ? 'espera' : 'esperan'} tu visto bueno${quien.length ? ` (${quien.length === 1 ? 'lo ha pedido' : 'lo han pedido'} ${esc(quien.join(' y '))})` : ''}.`;
  return enEstilos ? `<div class="aviso info est-revisar">${ico('paleta')}<div><b>Por revisar</b>${txt} Ábrelos para aprobarlos, aceptarlos o descartarlos.</div></div>`
    : `<a class="aviso info est-revisar" href="#/estilos">${ico('paleta')}<div class="grow"><b>Estilos por revisar</b>${txt}</div>${ico('right')}</a>`;
}
const formatoEstilo = f => f === 'largo' ? 'largo' : f === 'carrusel' ? null : 'vertical';   // reel, clip y Short → vertical
const estilosDe = formato => (S.estilos || []).filter(e => e.formato === formato && e.estado === 'activo');   // 0.12.0: ni borradores ni archivados
const estiloDe = clave => (S.estilos || []).find(e => e.clave === clave);
const estiloDefectoDe = (canalId, formato) => { const c = canalDe(canalId); return c ? (formato === 'largo' ? c.estilo_largo : c.estilo_vertical) || '' : ''; };
// El estilo con el que se edita de verdad una pieza (la clave), o '' si lo decide el editor. Una publicada: solo el que se guardó.
// Claves que ya no son un estilo y se ven como otro (21-12-2026: «cuaderno» es la piel del «Cuaderno de dietista», clave «divulgativo»)
const CLAVES_UNIDAS = { cuaderno: 'divulgativo' };
const conEstiloUnido = p => (CLAVES_UNIDAS[p.estilo] ? { ...p, estilo: CLAVES_UNIDAS[p.estilo] } : p);
function estiloEfectivo(p) {
  p = conEstiloUnido(p);
  const fmt = formatoEstilo(p.formato); if (!fmt) return '';
  if (p.estilo === 'auto') return '';
  if (p.fase === 'publicado') return p.estilo || '';   // publicada: solo el que se guardó
  const e = p.estilo && estiloDe(p.estilo);
  if (p.estilo && (!e || e.estado === 'activo')) return p.estilo;
  return estiloDefectoDe(p.canal_id, fmt);   // vacío, o el suyo archivado o en borrador: el del canal
}
// Quien no tiene la pestaña puede abrir (solo leer) el estilo de las piezas que ve
const puedeVerEstilo = clave => !!clave && (puedeEstilos() || (S.piezas || []).some(p => estiloEfectivo(p) === clave));
const enlaceEstilo = clave => !estiloDe(clave) ? '' : puedeEstilos() ? `#/estilos/${encodeURIComponent(clave)}` : puedeVerEstilo(clave) ? `#/estilo/${encodeURIComponent(clave)}` : '';
// Markdown sencillo y seguro: primero se escapa todo, luego títulos, listas, negritas, cursivas y código
function md(texto) {
  const linea = t => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:]|$)/g, '$1<i>$2</i>');
  const out = []; let lista = null;
  const cerrar = () => { if (lista) { out.push(`</${lista}>`); lista = null; } };
  for (const l of String(texto || '').split('\n')) {
    const h = l.match(/^(#{2,4})\s+(.*)$/), li = l.match(/^\s*[-*]\s+(.*)$/), ol = l.match(/^\s*\d+[.)]\s+(.*)$/), sub = /^\s{2,}[-*]\s/.test(l);
    if (h) { cerrar(); out.push(`<h4 class="md-h">${linea(h[2])}</h4>`); }
    else if (li || ol) { const t = li ? 'ul' : 'ol'; if (lista !== t) { cerrar(); out.push(`<${t}>`); lista = t; } out.push(`<li${sub ? ' class="sub"' : ''}>${linea((li || ol)[1])}</li>`); }
    else if (l.trim().startsWith('>')) { cerrar(); out.push(`<blockquote>${linea(l.trim().replace(/^>\s?/, ''))}</blockquote>`); }
    else if (!l.trim()) cerrar();
    else { cerrar(); out.push(`<p>${linea(l)}</p>`); }
  }
  cerrar();
  return `<div class="md">${out.join('')}</div>`;
}
const fechaCortaEs = f => f ? fecha(f, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
// El origen de una regla, sin la fecha si ya se enseña arriba («IMG_0894, 18-12-2026» → «IMG_0894»)
const origenSinFecha = (o, f) => f ? String(o || '').replace(/,?\s*\d{1,2}-\d{1,2}-\d{4}/g, '').replace(/^[\s,·-]+|[\s,·-]+$/g, '') : String(o || '');
// ---- 0.12.0 · diseño «Galería» (Moha eligió la A: «me lo esperaba más bonito y mejor organizado, incluso algún video de
// ejemplo… que la información de dentro esté mejor estructurada e incluso oculta y que sea como desplegable»)
// Una línea, cuándo y rasgos: de la ficha corta (estilos.ficha) o, si no hay, de lo que dice el archivo.
// 0.13.4 · los textos de los estilos vienen de sus archivos (markdown): sin «**», «_», «#», «`» ni enlaces en crudo
const sinMd = t => String(t || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|[\s(«])[*_]([^*_\n]+)[*_](?=[\s).,;:!?»]|$)/g, '$1$2').replace(/`([^`]*)`/g, '$1').replace(/^\s{0,3}(#{1,6}|[-*+]|>)\s+/gm, '').replace(/\*\*|__/g, '').trim();
const lineaDe = e => sinMd((e.ficha || {}).linea || String(e.descripcion || '').split(/(?<=[.!?])\s/)[0] || '').slice(0, 200);
const cuandoDe = e => sinMd(e.cuando || (e.ficha || {}).cuando || '');
const rasgosDe = e => ((e.ficha || {}).rasgos || []).slice(0, 6);
const ejemplosDe = clave => (S.ejemplos || {})[clave] || [];
const ultimaRegla = e => (((e.secciones || {}).reglas || []).map(r => r.fecha).filter(Boolean).sort().pop()) || '';
const diaMes = f => f ? fecha(f, { day: 'numeric', month: 'short' }) : '';
function afinadoHtml(e, conUltima = false) {
  const n = e.n_reglas || 0, on = n >= 10 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0, u = ultimaRegla(e);
  const txt = n ? `${n} ${n === 1 ? 'regla' : 'reglas'}${conUltima && u ? ' · última ' + diaMes(u) : ''}` : 'Sin afinar';
  return `<span class="afinado" title="Correcciones que ha aprendido"><span class="barras" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${i <= on ? 'on' : ''}"></i>`).join('')}</span>${txt}</span>`;
}
const canalesPorDefecto = e => S.canales.filter(c => c.activo !== false && (e.formato === 'largo' ? c.estilo_largo : c.estilo_vertical) === e.clave);
// El vídeo de ejemplo: en bucle, sin sonido; el sello dice de qué pieza sale (nunca el nombre del archivo)
function mediaEstilo(e, x, { sello = true, cls = '' } = {}) {
  const fl = e.formato === 'largo' ? 'l' : 'v';
  if (!x && !S.ejemplos && puedeEstilos()) return `<div class="media ${fl} ${cls}"><span class="eq"></span></div>`;
  if (!x) return `<div class="media ${fl} no-ej ${cls}"><div class="no-ej-in"><span class="g-ic">${ico(e.formato === 'largo' ? 'pantalla' : 'movil')}</span>Sin ejemplo todavía</div></div>`;
  // 0.12.1: no se reproduce solo (Moha: «mejor cuando le dé yo a play»); el botón lo arranca y lo para
  return `<div class="media ${fl} ${cls}"><video src="${esc(x.url)}${x.poster ? '' : '#t=0.1'}"${x.poster ? ` poster="${esc(x.poster)}"` : ''} muted loop playsinline preload="metadata" aria-label="Ejemplo de ${esc(e.nombre)}"></video><button type="button" class="play-ej" data-act="estilo-play" aria-label="Reproducir el ejemplo de ${esc(e.nombre)}"><span class="tri"></span><span class="pau"><i></i><i></i></span></button>${sello && x.titulo ? `<span class="sello">${esc(x.titulo)}</span>` : ''}</div>`;
}
function tarjetaEstilo(e) {
  const def = canalesPorDefecto(e);
  return `<a class="gcard ${e.formato === 'largo' ? 'largo' : 'vertical'}${e.estado === 'borrador' ? ' borrador' : ''}" href="#/estilos/${esc(e.clave)}">${mediaEstilo(e, ejemplosDe(e.clave)[0])}
    <div class="cb"><div class="g-nm"><b>${esc(e.nombre)}</b>${e.estado === 'borrador' ? '<span class="pill warn">Borrador</span>' : ''}</div>
      ${lineaDe(e) ? `<div class="ln clamp2">${esc(lineaDe(e))}</div>` : ''}${cuandoDe(e) ? `<div class="cu clamp2">Cuándo: ${esc(cuandoDe(e))}</div>` : ''}
      <div class="g-pie">${afinadoHtml(e)}<span class="grow"></span>${def.length ? `<span class="def-dot"></span><span class="canal-txt">${esc(def.map(canalConRed).join(', '))}</span>` : ''}</div></div></a>`;
}
// Los ejemplos (enlaces firmados de 1 h) llegan detrás: la galería sale ya, con el hueco de cada vídeo
function cargarEjemplos() { S.ejemplos = mem.detras('ejemplos', () => datos.ejemplosEstilos(S.esp.id), null, 45 * 60e3); if (puedePedirEstilos()) S.refsEstilos = mem.detras('refsEstilos', () => datos.referenciasEstilos(S.esp.id), [], 60e3); }
function vistaEstilos(clave) {
  cargarEjemplos();
  if (clave) return vistaEstilo(decodeURIComponent(clave));
  const desdeAjustes = /[?&]desde=ajustes\b/.test(location.hash);
  const dueno = esDueno(), crea = puedeCrearEstilos(), borr = (S.estilos || []).filter(e => e.estado === 'borrador'), arch = (S.estilos || []).filter(e => e.estado === 'archivado');
  const pets = crea ? (S.peticiones || []).slice(0, 12) : [];
  const sec = (formato, titulo, sub) => { const xs = estilosDe(formato);
    return `<section class="gsec ${formato}" id="est-${formato}"><div class="gsec-h"><h2>${ico(formato === 'largo' ? 'pantalla' : 'movil')}${titulo}</h2><span class="n">${sub} · ${xs.length} ${xs.length === 1 ? 'estilo' : 'estilos'}</span><span class="linea"></span></div>
      ${xs.length || (crea && formato === 'largo') ? `<div class="ggrid">${xs.map(tarjetaEstilo).join('')}${crea && formato === 'largo' ? `<button class="gnuevo" data-act="estilo-crear"><span class="g-ic">${ico('plus')}</span>Crear estilo a partir de vídeos que te gusten</button>` : ''}</div>`
        : `<p class="vacio">Todavía no hay estilos ${formato === 'largo' ? 'de vídeo largo' : 'verticales'}.</p>`}</section>`; };
  return cabecera('Estilos de edición', 'Aprenden de tus correcciones', crea ? `<button class="btn primary solo-ico" data-act="estilo-crear" aria-label="Crear estilo">${ico('plus')}<span>Crear estilo</span></button>` : '', desdeAjustes) + `<main class="estilos galeria">
    ${(S.estilos || []).length ? '' : `<div class="aviso">${ico('info')}<div><b>Todavía sin estilos</b>Los sube el editor automático desde sus archivos. En cuanto lo haga, saldrán aquí.</div></div>`}
    <div class="est-saltos" role="group" aria-label="Ir a"><button class="btn sm vertical" data-act="estilos-ir" data-a="vertical">${ico('movil')}Vertical</button><button class="btn sm largo" data-act="estilos-ir" data-a="largo">${ico('pantalla')}Largo</button></div>
    ${avisoEstilos(true)}${!dueno && crea ? `<p class="help est-editor">Puedes pedir estilos nuevos y mejoras: quedan en borrador o como propuesta hasta que el dueño los apruebe.</p>` : ''}
    ${bloquePeticiones(pets)}
    ${crea && borr.length ? `<section class="gsec borradores"><div class="gsec-h"><h2>${ico('edit')}Borradores</h2><span class="n">${dueno ? 'aún no se pueden elegir: ábrelos y apruébalos' : 'aún no se pueden elegir: los aprueba el dueño'}</span><span class="linea"></span></div>${borr.some(e => e.formato !== 'largo') ? `<div class="ggrid v">${borr.filter(e => e.formato !== 'largo').map(tarjetaEstilo).join('')}</div>` : ''}${borr.some(e => e.formato === 'largo') ? `<div class="ggrid l">${borr.filter(e => e.formato === 'largo').map(tarjetaEstilo).join('')}</div>` : ''}</section>` : ''}
    ${sec('vertical', 'Vertical', 'Reels, clips y Shorts')}${sec('largo', 'Largo', 'Vídeos de YouTube')}
    ${dueno && arch.length ? `<details class="blk plegable est-arch"><summary class="bhd"><h2>${ico('archive')}Archivados</h2><span class="grow"></span><span class="pill">${arch.length}</span>${ico('down')}</summary>
      <ul class="arch-lista">${arch.map(e => `<li><span class="est-ic">${ico(e.formato === 'largo' ? 'pantalla' : 'movil')}</span><div class="grow"><b>${esc(e.nombre)}</b><div class="faint small">${e.formato === 'largo' ? 'Largo' : 'Vertical'} · fuera de los selectores</div></div>
        <a class="btn sm ghost" href="#/estilos/${esc(e.clave)}">Ver</a><button class="btn sm" data-act="estilo-recuperar" data-clave="${esc(e.clave)}" ${abiertaDe(e.clave) ? 'disabled' : ''}>${ico('undo')}Recuperar</button></li>`).join('')}</ul></details>` : ''}
  </main>`;
}
// «Cómo se edita» en bloques (Plano, Subtítulos, Gancho, Recursos, Música, Cierre), sacados del montaje del archivo:
// cada punto de primer nivel (o cada «###») va al bloque que dice su etiqueta; lo que no encaja, a «Más».
const BLOQUES = [['Plano', /plano|encuadre|c[aá]mara|zoom|corte|ritmo|toma|clon|pantalla dividida|formato/], ['Subtítulos', /subt[ií]tul|texto|r[oó]tulo|letra|palabra|tipograf/],
  ['Gancho', /gancho|primer minuto|primeros|inicio|arranque|intro|portada/], ['Recursos', /recurso|b-?roll|imagen|gr[aá]fic|foto|loom|animaci|estudio|superposic|tarjeta|captura|icono|pizarra/],
  ['Música', /m[uú]sica|sonido|sfx|whoosh|audio|voz/], ['Cierre', /final|cierre|cta|comenta|despedida|llamada/]];
// El resumen de un bloque («Uno solo, fijo»): lo que va entre paréntesis en la etiqueta si es corto y no es una fecha o una
// referencia; si no, la primera parte de lo que dice, sin paréntesis, cortada por palabras.
function resumenDe(etiqueta, resto) {
  const paren = (etiqueta.match(/\(([^)]{2,32})\)/) || [])[1] || '';
  const vale = paren && !/\d{1,2}-\d{1,2}-\d{2,4}|\d{1,2}-[a-z]{3}|desde|regla|moha|skill|com[uú]n|\bV\d|^\s*\d+\s*$/i.test(paren);
  let t = vale ? paren : String(resto || '').replace(/\([^)]*\)/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s,;:.—-]+/, '').split(/[.;:(]|,\s/)[0].trim();
  if (t.length > 42) t = t.slice(0, 42).replace(/\s+\S*$/, '') + '…';
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
const limpiaMd = t => String(t || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();
function bloquesDe(montaje) {
  const items = []; let actual = null, titulo = '';
  for (const l of String(montaje || '').split('\n')) {
    const h = l.match(/^#{2,4}\s+(.*)$/), top = l.match(/^[-*]\s+(.*)$/), sub = l.match(/^\s{2,}[-*]\s+(.*)$/);
    if (h) { titulo = limpiaMd(h[1]); actual = null; continue; }
    if (top) { actual = { texto: top[1], subs: [], titulo }; items.push(actual); continue; }
    if (sub && actual) { actual.subs.push(sub[1]); continue; }
    if (l.trim() && !actual) { actual = { texto: l.trim(), subs: [], titulo }; items.push(actual); }
  }
  const por = new Map();
  for (const it of items) {
    const m = it.texto.match(/^\*\*([^*]+?)\*\*:?\s*(.*)$/);
    const etiqueta = limpiaMd(m ? m[1] : it.titulo || '').replace(/:$/, ''), resto = limpiaMd(m ? m[2] : it.texto);
    const clave = (etiqueta + ' ' + (m ? '' : resto.slice(0, 40))).toLowerCase();
    const [t] = BLOQUES.find(([, re]) => re.test(clave)) || ['Más'];
    if (!por.has(t)) por.set(t, { t, r: '', p: [] });
    const b = por.get(t);
    let punto = resto;
    if (!b.r) {
      b.r = resumenDe(etiqueta, resto);
      const base = b.r.replace(/…$/, '').toLowerCase();   // si el resumen sale del principio del punto, el punto sigue desde ahí
      if (base && punto.toLowerCase().startsWith(base)) punto = punto.slice(base.length).replace(/^[\s,;:.—-]+/, '');
      if (!/[\p{L}\p{N}]/u.test(punto)) punto = '';   // solo quedaba un punto o una coma: el resumen ya lo dice todo
      if (punto) punto = punto[0].toUpperCase() + punto.slice(1);
    }
    if (punto) b.p.push(punto.length > 220 ? punto.slice(0, 217).replace(/\s+\S*$/, '') + '…' : punto);
    it.subs.forEach(x => b.p.push(limpiaMd(x).slice(0, 200)));
  }
  return [...BLOQUES.map(([t]) => t), 'Más'].filter(t => por.has(t)).map(t => ({ ...por.get(t), p: por.get(t).p.slice(0, 5) }));
}
function acordeon(e, id, icono, titulo, resumen, cuerpo) {
  const abierto = !!(S.acc || {})[`${e.clave}:${id}`];
  return `<section class="desp${abierto ? ' open' : ''}" data-desp="${id}"><button class="desp-h" data-act="acc" data-k="${esc(e.clave)}:${id}" aria-expanded="${abierto}"><span class="g-ic">${ico(icono)}</span><span class="tt"><b>${titulo}</b><span class="res">${esc(resumen)}</span></span>${ico('down', 'chev')}</button>
    <div class="desp-b"${abierto ? '' : ' inert'}><div><div class="desp-in">${cuerpo}</div></div></div></section>`;
}
function desplegables(e) {
  const bl = bloquesDe((e.secciones || {}).montaje), reglas = [...((e.secciones || {}).reglas || [])].reverse(), ejs = ejemplosDe(e.clave);
  const desc = e.descripcion && sinMd(e.descripcion) !== lineaDe(e) ? `<p class="desc-larga">${esc(sinMd(e.descripcion))}</p>` : '';
  const m = desc + (bl.length ? `<div class="bloques">${bl.map(b => `<div class="bloque"><h5>${esc(b.t)}</h5>${b.r ? `<p class="r">${esc(b.r)}</p>` : ''}<ul>${b.p.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>`
    : '<p class="vacio-t">Sin descripción del montaje.</p>');
  const rg = reglas.length ? `<ol class="reglas-tl">${reglas.map(r => { const o = origenSinFecha(r.origen, r.fecha);
    return `<li><div class="regla-meta">${r.fecha ? `<b>${esc(diaMes(r.fecha))}</b>` : ''}${o ? `<span>${esc(o)}</span>` : ''}</div><p class="regla-t">${esc(limpiaMd(r.texto).replace(/\s+—\s+Moha:.*$/, ''))}</p>${r.cita ? `<q>${esc(r.cita)}</q>` : ''}</li>`; }).join('')}</ol>`
    : '<p class="vacio-t">Todavía no ha aprendido ninguna regla: llegan con las correcciones.</p>';
  const ej = ejs.length ? `<div class="ejemplos ${e.formato === 'largo' ? 'l' : 'v'}">${ejs.map(x => `<div class="ejemplo">${mediaEstilo(e, x, { sello: false })}<div class="cap">${x.titulo ? `<b>${esc(x.titulo)}</b>` : ''}${x.detalle ? `<span>${esc(x.detalle)}</span>` : ''}</div></div>`).join('')}</div>`
    : '<p class="vacio-t">Sin ejemplo todavía. El editor automático lo saca de la primera pieza editada con este estilo.</p>';
  const plats = e.formato === 'largo' ? ['youtube'] : ['instagram', 'youtube', 'tiktok'];
  const cs = S.canales.filter(c => c.activo !== false && plats.includes(c.plataforma)), dueno = esDueno() && e.estado === 'activo';
  const cn = cs.length ? `<div class="est-canales">${cs.map(c => { const on = (e.formato === 'largo' ? c.estilo_largo : c.estilo_vertical) === e.clave;
    return `<div class="est-canal"><span class="est-canal-av">${redIco(c.plataforma)}</span><div class="c-nm"><b>${esc(c.nombre)}</b><span>${esc(platNombre(c.plataforma))}${e.formato === 'vertical' && c.plataforma === 'youtube' ? ' Shorts' : ''}${on ? ' · por defecto' : ''}</span></div>
      ${dueno ? `<button class="sw" data-act="estilo-defecto" data-canal="${c.id}" data-formato="${e.formato}" data-clave="${on ? '' : esc(e.clave)}" aria-pressed="${on}" aria-label="Por defecto en ${esc(canalConRed(c))}"></button>` : on ? '<span class="pill ok">Por defecto</span>' : ''}</div>`; }).join('')}</div>`
    : '<p class="vacio-t">No hay canales de este tipo.</p>';
  const def = canalesPorDefecto(e);
  return `<div class="desps">${acordeon(e, 'montaje', 'tijera', 'Cómo se edita', bl.length ? `${bl.length} ${bl.length === 1 ? 'apartado' : 'apartados'} · ${bl.slice(0, 3).map(b => b.t).join(', ')}${bl.length > 3 ? '…' : ''}` : 'Sin descripción', m)}
    ${acordeon(e, 'reglas', 'check', 'Reglas aprendidas', reglas.length ? `${reglas.length} ${reglas.length === 1 ? 'regla' : 'reglas'}${ultimaRegla(e) ? ' · última ' + diaMes(ultimaRegla(e)) : ''}` : 'Ninguna todavía', rg)}
    ${acordeon(e, 'ejemplos', 'film', 'Vídeos de ejemplo', ejs.length ? `${ejs.length} ${ejs.length === 1 ? 'vídeo' : 'vídeos'}` : 'Sin ejemplo todavía', ej)}
    ${acordeon(e, 'canales', 'target', 'Canales que lo usan', def.length ? `Por defecto en ${def.map(canalConRed).join(', ')}` : 'Ningún canal por defecto', cn)}</div>`;
}
function accionesEstilo(e) {
  if (!esDueno()) return puedeCrearEstilos() && e.estado === 'activo'
    ? `<div class="acciones"><button class="btn" data-act="estilo-mejorar" data-clave="${esc(e.clave)}"${abiertaDe(e.clave) || propuestaAbierta(e.clave) ? ' disabled' : ''}>${ico('upload')}<span>Mejorar<span class="lg"> con vídeos</span></span></button>${propuestaAbierta(e.clave) ? '<span class="small muted est-espera">Hay una propuesta por decidir</span>' : ''}</div>` : '';
  const c = `data-clave="${esc(e.clave)}"${abiertaDe(e.clave) ? ' disabled' : ''}`;
  if (e.estado === 'archivado') return `<div class="acciones"><button class="btn primary" data-act="estilo-recuperar" ${c}>${ico('undo')}Recuperar</button></div>`;
  const resto = `<button class="btn ghost sm" data-act="estilo-renombrar" ${c}>${ico('edit')}Cambiar nombre</button><button class="btn ghost sm" data-act="estilo-editar" ${c}>${ico('list')}Editar</button>
    <button class="btn ghost sm" data-act="estilo-duplicar" ${c}>${ico('copy')}Duplicar</button><button class="btn ghost sm danger" data-act="estilo-archivar" ${c}>${ico('archive')}Archivar</button>`;
  return `<div class="acciones">${e.estado === 'borrador' ? `<button class="btn primary" data-act="estilo-aprobar" ${c}>${ico('check')}Aprobar</button>`
      : `<button class="btn primary" data-act="estilo-usar" data-clave="${esc(e.clave)}">${ico('target')}Usar en canal</button>`}
    <button class="btn" data-act="estilo-mejorar" ${c}${propuestaAbierta(e.clave) && !abiertaDe(e.clave) ? ' disabled title="Hay una propuesta por decidir"' : ''}>${ico('upload')}<span>Mejorar<span class="lg"> con vídeos</span></span></button>${propuestaAbierta(e.clave) ? '<span class="small muted est-espera">Hay una propuesta por decidir</span>' : ''}
    <span class="acc-sec">${resto}</span>
    <span class="mas-menu"><button class="iconbtn" data-act="estilo-menu" aria-label="Más acciones" aria-expanded="false">${ico('more')}</button><div class="menu">${resto}</div></span></div>`;
}
function vistaEstilo(clave) {
  const e = estiloDe(clave);
  if (!e) { setTimeout(() => { if (/^#\/estilos\/./.test(location.hash)) location.hash = '#/estilos'; toast('Ese estilo no está disponible'); }, 0);
    return cabecera('Estilo', '', '', true) + `<main><p class="vacio">Ese estilo no está disponible. Vuelves a la galería…</p></main>`; }
  const fl = e.formato === 'largo' ? 'largo' : 'vertical', def = canalesPorDefecto(e);
  const pets = esDueno() ? peticionesDe(e.clave).slice(0, 8) : [];
  return cabecera('Estilos', puedeEstilos() ? '' : 'Solo lectura', '', true) + `<main class="estilos est-det ${fl}">
    <div class="det ${fl}">${fl === 'largo' ? '' : `<div class="izq">${mediaEstilo(e, ejemplosDe(e.clave)[0])}</div>`}<div class="der">
      <div class="esen"><div class="tags"><span class="tag ${fl}">${ico(fl === 'largo' ? 'pantalla' : 'movil')}${fl === 'largo' ? 'Largo' : 'Vertical'}</span>${def.map(c => `<span class="tag def">${ico('check')}Por defecto en ${esc(canalConRed(c))}</span>`).join('')}${e.estado === 'borrador' ? '<span class="tag warn">Borrador</span>' : ''}</div>
        <h2 class="est-nombre">${esc(e.nombre)}</h2>${lineaDe(e) ? `<p class="ln">${esc(lineaDe(e))}</p>` : ''}
        ${rasgosDe(e).length ? `<div class="chips">${rasgosDe(e).map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div>` : ''}
        ${cuandoDe(e) ? `<div class="cuando"><b>Cuándo usarlo</b><p>${esc(cuandoDe(e))}</p></div>` : ''}${afinadoHtml(e, true)}${accionesEstilo(e)}</div>
      ${fl === 'largo' ? `<div class="izq">${mediaEstilo(e, ejemplosDe(e.clave)[0])}</div>` : ''}
      ${e.estado === 'borrador' ? `<div class="aviso info">${ico('info')}<div><b>Borrador</b>${esDueno() ? 'Todavía no se puede elegir en las piezas. Revísalo y, si está bien, apruébalo.' : 'Todavía no se puede elegir en las piezas: lo aprueba el dueño.'}${(pr0 => pr0 ? lineaPedido({ ...pr0, datos: { ...pr0.datos, nota: '' } }) : '')((S.peticiones || []).find(x => x.accion === 'crear' && x.estado === 'hecha' && (x.resultado || {}).clave === e.clave))}</div></div>` : ''}
      ${e.estado === 'archivado' ? `<div class="aviso">${ico('archive')}<div><b>Archivado</b>No sale en los selectores. Recupéralo para volver a usarlo.</div></div>` : ''}
      ${bloqueReferencias(e)}${bloquePeticiones(pets, 'Cambios', false)}${bloquePropuesta(e)}${desplegables(e)}</div></div></main>`;
}
// «Crear estilo» y «Mejorar con vídeos»: como en el diseño (tipo, nombre, de 1 a 5 vídeos y nota)
const URL_REF = /^https:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|drive\.google\.com)\/\S*$/i;
function camposReferencias() {
  return `<div class="campo"><label>Vídeos de referencia <span class="muted">· de 1 a 5</span></label><div class="refs" id="ge-refs">${filaRef()}</div>
    <button class="btn sm ghost" data-ref-mas type="button" style="margin-top:8px;color:var(--accent)">${ico('plus')}Añadir otro</button>
    <p class="help">${esDueno() ? 'Enlaces de YouTube, Instagram, TikTok o Google Drive (compartido con «Cualquier persona con el enlace»). También puedes escribir el nombre de una carpeta de tu carpeta de referencias de Drive.' : 'Enlaces de YouTube, Instagram, TikTok o Google Drive. Si uno no se puede bajar (pasa con Instagram), súbelo a tu Drive, compártelo con «Cualquier persona con el enlace» y pega aquí el enlace.'}</p></div>
    <div class="campo"><label for="ge-nota">Nota <span class="muted">· opcional</span></label><textarea class="inp" id="ge-nota" rows="3" maxlength="2000" placeholder="Qué te gusta de estos vídeos: los subtítulos, el ritmo, la música…"></textarea></div>`;
}
const filaRef = () => `<div class="ref"><span class="pre">${ico('link')}</span><input class="inp" data-ref maxlength="500" placeholder="${esDueno() ? 'Enlace o carpeta de Drive' : 'Enlace del vídeo'}"></div>`;
function leerReferencias(el) {
  const vs = $$('[data-ref]', el).map(x => x.value.trim()).filter(Boolean), videos = [], carpetas = [];
  for (const v of vs) { if (/^https?:\/\//i.test(v)) { if (!URL_REF.test(v)) throw new Error('Ese enlace no es de YouTube, Instagram, TikTok ni Google Drive.'); videos.push(v); } else if (!esDueno()) throw new Error('Pega el enlace del vídeo (de YouTube, Instagram, TikTok o Google Drive).'); else carpetas.push(v); }
  if (carpetas.length > 1) throw new Error('Una sola carpeta de Drive por estilo.');
  if (!videos.length && !carpetas.length) throw new Error('Pon al menos un vídeo.');
  return { videos, carpeta: carpetas[0] || undefined, nota: ($('#ge-nota', el).value || '').trim() || undefined };
}
function modalVideos(titulo, ayuda, cuerpoExtra, okTxt, leer, accionPet, clave) {
  const h = hojaFija(titulo, ayuda, `<div class="crear-estilo hoja-estilo"><div class="crear-pasos" aria-hidden="true"><i class="hecho"></i><i></i></div>${cuerpoExtra}${camposReferencias()}</div>`,
    `<span class="muted small crear-paso">Paso 1 de 2</span><button class="btn ghost" id="ge-no">Cancelar</button><button class="btn primary" id="ge-ok">${esc(okTxt)}</button>`);
  const el = h.el;
  el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-ref-mas], [data-tipo]'); if (!b) return;
    if ('refMas' in b.dataset) { const rs = $('#ge-refs', el); if ($$('[data-ref]', rs).length < 5) { rs.insertAdjacentHTML('beforeend', filaRef()); $$('[data-ref]', rs).pop().focus(); } if ($$('[data-ref]', rs).length >= 5) b.hidden = true; ev.stopPropagation(); }
    if ('tipo' in b.dataset) { $$('.tipo', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); ev.stopPropagation(); }
  });
  const olvida = conBorrador(h, `estilo-${accionPet}-${clave || 'nuevo'}`);
  $('#ge-no', el).onclick = () => { olvida(); h.cerrar(); };
  $('#ge-ok', el).onclick = async ev => {
    let d; try { d = leer(el); } catch (er) { toast(er.message, 1); return; }
    const soltar = ocupar(ev.currentTarget);
    try { await datos.pedirEstilo(S.esp.id, accionPet, clave || null, d); olvida(); h.cerrar(); toast(pedidoTxt()); await recargarEstilos(); render(true); }
    catch (er) { toast(motivo(er), 1); soltar(); }
  };
  return h;
}
function abrirCrearEstilo() {
  modalVideos('Crear estilo', 'Pásale vídeos que te gusten y el editor saca cómo están montados. Queda como borrador hasta que lo apruebe' + (esDueno() ? 's' : ' el dueño') + '.', `
    <div class="campo"><label>Tipo</label><div class="tipos">
      <button class="tipo v" type="button" data-tipo data-f="vertical" aria-pressed="true"><span class="fig"></span><span><b>Vertical</b><span>Reels, clips y Shorts</span></span></button>
      <button class="tipo l" type="button" data-tipo data-f="largo" aria-pressed="false"><span class="fig"></span><span><b>Largo</b><span>Vídeos de YouTube</span></span></button></div></div>
    <div class="campo"><label for="ge-nombre">Nombre</label><input class="inp" id="ge-nombre" maxlength="60" placeholder="Por ejemplo, «Receta rápida»"></div>`,
  'Analizar vídeos', el => { const nombre = $('#ge-nombre', el).value.trim(); if (nombre.length < 2) throw new Error('Ponle un nombre.');
    return { formato: ($('.tipo[aria-pressed="true"]', el) || {}).dataset.f || 'vertical', nombre, ...leerReferencias(el) }; }, 'crear');
}
// ------------------------------------------------------------------ gestionar estilos (0.12.0, paso E-G)
// Cada acción es una petición que hace el editor automático del ordenador sobre el archivo del estilo (la única fuente).
const ABIERTA = x => ['pendiente', 'en_marcha'].includes(x.estado);
// Quién prepara lo que se pide: el editor automático del dueño del espacio
const quienPrepara = () => { const d = (S.miembros || []).find(m => m.rol === 'dueno' && m.usuario_id); return esDueno() || !d ? 'Lo prepara el editor automático de tu ordenador' : `Lo prepara el editor automático de ${d.nombre}`; };
const pedidoTxt = () => quienPrepara() + '; tarda unos minutos';
// Una propuesta de mejora sin decidir en ese estilo (mientras la haya, no se pide otra)
const propuestaAbierta = clave => peticionesDe(clave).find(x => x.accion === 'mejorar' && x.estado === 'hecha' && (x.resultado || {}).propuesta && !x.resultado.decision);
// «Lo pidió Ayman · 2 vídeos · nota: …», encima de Aprobar o Aceptar
function lineaPedido(pr) {
  if (!pr) return '';
  const d = pr.datos || {}, n = (d.videos || []).length + (d.carpeta ? 1 : 0), quien = pr.creado_por && persona(pr.creado_por);
  const trozos = [quien ? 'Lo pidió ' + (pr.creado_por === (S.yo || {}).id ? 'tú' : quien.nombre) : '', n ? `${n} ${d.carpeta && !(d.videos || []).length ? 'carpeta' : n === 1 ? 'vídeo' : 'vídeos'}` : '', d.nota ? 'nota: ' + String(d.nota).slice(0, 160) : ''].filter(Boolean);
  return trozos.length ? `<p class="pedido-por small muted">${esc(trozos.join(' · '))}</p>` : '';
}
const peticionesDe = clave => (S.peticiones || []).filter(x => x.clave === clave);
// 0.23.0 · los vídeos y la nota con los que se pidió crear o mejorar un estilo (quedan guardados en la petición), para ir a verlos.
// Solo enlaces https de los sitios que se admiten: lo demás no se convierte en enlace
function nombreEnlace(url) {
  try { const u = new URL(url), h = u.hostname.replace(/^(www|m|vm|vt)\./, ''), sitio = /instagram/.test(h) ? 'Instagram' : /tiktok/.test(h) ? 'TikTok' : /youtu/.test(h) ? 'YouTube' : 'Google Drive', t = u.pathname.split('/').filter(Boolean);
    const cuenta = sitio === 'Instagram' && t.length > 2 && ['p', 'reel', 'reels', 'tv'].includes(t[1]) ? '@' + t[0] : ['TikTok', 'YouTube'].includes(sitio) && /^@/.test(t[0] || '') ? t[0] : '';
    return [sitio, cuenta]; } catch (e) { return ['Enlace', '']; }
}
function enlacesRef(d) {
  const vs = (d.videos || []).map(String);
  if (!vs.length && !d.carpeta) return '';
  return `<ul class="refs-ver">${vs.map(v => { const [sitio, cuenta] = nombreEnlace(v);
    return URL_REF.test(v) ? `<li><a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${ico('link')}<span>Ver en ${esc(sitio)}${cuenta ? ` · ${esc(cuenta)}` : ''}</span></a></li>` : `<li class="muted">${esc(v)}</li>`; }).join('')}${d.carpeta ? `<li class="muted">Carpeta de Drive «${esc(d.carpeta)}»</li>` : ''}</ul>`;
}
const refsDe = clave => { const vistas = new Set(); return [...(S.peticiones || []), ...(S.refsEstilos || [])].filter(x => ['crear', 'mejorar'].includes(x.accion) && (x.accion === 'crear' ? (x.resultado || {}).clave : x.clave) === clave && !vistas.has(x.id) && vistas.add(x.id)).sort((a, b) => String(b.creado).localeCompare(String(a.creado))); };
function bloqueReferencias(e) {
  const xs = refsDe(e.clave).filter(x => { const d = x.datos || {}; return (d.videos || []).length || d.carpeta || d.nota; });
  if (!xs.length) return '';
  return `<section class="blk est-origen"><div class="bhd"><h2>${ico('film')}Vídeos de referencia</h2></div><ul class="origenes">${xs.map(x => { const d = x.datos || {}, q = x.creado_por && persona(x.creado_por);
    return `<li><div class="pet-quien">${q ? (x.creado_por === (S.yo || {}).id ? 'Los pusiste tú' : `Los puso ${esc(q.nombre)}`) : 'Referencias'} para ${x.accion === 'crear' ? 'crear el estilo' : 'mejorarlo'}${x.creado ? ` · ${esc(horaCorta(x.creado))}` : ''}</div>${d.nota ? `<p class="origen-nota">«${esc(d.nota)}»</p>` : ''}${enlacesRef(d)}</li>`; }).join('')}</ul></section>`;
}
const abiertaDe = clave => peticionesDe(clave).find(ABIERTA);
const NOMBRE_ACCION = { crear: 'Crear estilo', mejorar: 'Mejorar con vídeos', renombrar: 'Cambiar nombre', editar: 'Editar el texto', archivar: 'Archivar',
  recuperar: 'Recuperar', duplicar: 'Duplicar', aprobar: 'Aprobar el borrador', aceptar: 'Aceptar la propuesta', descartar: 'Descartar la propuesta' };
const ESTADO_PET = { pendiente: ['Pendiente', ''], en_marcha: ['En marcha', 'info'], hecha: ['Hecha', 'ok'], error: ['Error', 'warn'] };
const horaCorta = iso => { try { return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(/\./g, ''); } catch (e) { return ''; } };
function filaPeticion(x, conEstilo = true) {
  const [et, cl] = ESTADO_PET[x.estado] || ['', ''];
  const e = x.clave ? estiloDe(x.clave) : null, d = x.datos || {};
  const quien = x.accion === 'crear' ? `«${d.nombre || ''}»` : e ? `«${e.nombre}»` : '';
  const ultimo = (x.pasos || []).slice(-1)[0];
  const ver = x.accion === 'crear' && x.estado === 'hecha' && (x.resultado || {}).clave && estiloDe(x.resultado.clave) ? `<a href="#/estilos/${esc(x.resultado.clave)}">Ver el borrador</a>`
    : conEstilo && e && x.clave ? `<a href="#/estilos/${esc(x.clave)}">Ver estilo</a>` : '';
  return `<li class="pet ${x.estado}"><span class="pet-ic">${ico(x.estado === 'hecha' ? 'check' : x.estado === 'error' ? 'info' : 'clock')}</span><div class="grow">
    <div class="pet-t"><b>${esc(NOMBRE_ACCION[x.accion] || x.accion)}</b> ${esc(quien)} <span class="pill ${cl}">${et}</span></div>
    ${x.creado_por && S.yo && x.creado_por !== S.yo.id && persona(x.creado_por) ? `<div class="pet-quien">Lo pidió ${esc(persona(x.creado_por).nombre)}</div>` : ''}
    <div class="pet-s">${x.estado === 'error' ? esc(x.error || 'No se ha podido hacer.') : x.accion === 'mejorar' && (x.resultado || {}).decision ? (x.resultado.decision === 'aceptada' ? 'Propuesta aceptada' : 'Propuesta descartada') : !esDueno() && x.accion === 'mejorar' && x.estado === 'hecha' && (x.resultado || {}).propuesta ? 'Propuesta lista: la revisa el dueño' : !esDueno() && x.accion === 'crear' && x.estado === 'hecha' ? 'Borrador listo: lo revisa el dueño' : ultimo ? esc(ultimo.texto) : x.estado === 'pendiente' ? 'Esperando al editor automático del ordenador' : ''}${x.creado ? ` · <span class="faint">${esc(horaCorta(x.creado))}</span>` : ''}</div>
    ${conEstilo && ['crear', 'mejorar'].includes(x.accion) ? `${d.nota ? `<p class="origen-nota">«${esc(d.nota)}»</p>` : ''}${enlacesRef(d)}` : ''}
    ${x.estado === 'en_marcha' && (x.pasos || []).length > 1 ? `<ol class="pet-pasos">${x.pasos.map(p => `<li>${esc(p.texto)}</li>`).join('')}</ol>` : ''}</div>${ver}</li>`;
}
function bloquePeticiones(xs, titulo = 'En marcha y recientes', conEstilo = true) {
  const dia = Date.now() - 864e5;
  const abiertas = xs.filter(ABIERTA), recientes = xs.filter(x => !ABIERTA(x) && Date.parse(x.actualizado || x.creado || 0) > dia).slice(0, 2);
  const resto = xs.filter(x => !abiertas.includes(x) && !recientes.includes(x));
  if (!abiertas.length && !recientes.length && !resto.length) return '';
  const fila = x => filaPeticion(x, conEstilo);
  return `<section class="blk est-pets"><div class="bhd"><h2>${ico('clock')}${titulo}</h2></div>
    ${abiertas.length || recientes.length ? `<ul class="pets">${[...abiertas, ...recientes].map(fila).join('')}</ul>` : ''}
    ${resto.length ? `<details class="pets-antes"><summary>${resto.length === 1 ? 'Ver 1 anterior' : `Ver ${resto.length} anteriores`}</summary><ul class="pets">${resto.map(fila).join('')}</ul></details>` : ''}
    ${abiertas.length ? `<p class="help">${esc(quienPrepara())}; crear o mejorar con vídeos tarda unos minutos y ConteniOS se actualiza solo.</p>` : ''}</section>`;
}
// Qué cambia: diferencias por líneas (las iguales, recogidas)
function diffLineas(a, b) {
  const A = String(a || '').split('\n'), B = String(b || '').split('\n');
  if (A.length * B.length > 400000) return null;
  const m = A.length, n = B.length, L = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < m && j < n) { if (A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(['-', A[i++]]); else out.push(['+', B[j++]]); }
  while (i < m) out.push(['-', A[i++]]); while (j < n) out.push(['+', B[j++]]);
  return out;
}
function verDiferencias(a, b) {
  const d = diffLineas(a, b);
  if (!d) return `<div class="est-ab"><div><h4>Antes</h4><pre>${esc(a)}</pre></div><div><h4>Después</h4><pre>${esc(b)}</pre></div></div>`;
  const cerca = new Set(); d.forEach(([t], k) => { if (t !== ' ') for (let q = k - 2; q <= k + 2; q++) cerca.add(q); });
  let out = '', salto = false;
  d.forEach(([t, l], k) => { if (t === ' ' && !cerca.has(k)) { if (!salto) out += '<div class="df-salto">···</div>'; salto = true; return; } salto = false;
    out += `<div class="df ${t === '+' ? 'df-mas' : t === '-' ? 'df-menos' : ''}"><span class="df-m">${t === ' ' ? '' : t === '+' ? '+' : '−'}</span>${esc(l) || '&nbsp;'}</div>`; });
  const mas = d.filter(x => x[0] === '+').length, menos = d.filter(x => x[0] === '-').length;
  return `<p class="help">${mas} ${mas === 1 ? 'línea nueva' : 'líneas nuevas'} y ${menos} ${menos === 1 ? 'quitada o cambiada' : 'quitadas o cambiadas'}. En verde, lo que entra; en rojo, lo que sale.</p><div class="diff">${out}</div>`;
}
function bloquePropuesta(e) {
  const pr = peticionesDe(e.clave).find(x => x.accion === 'mejorar' && x.estado === 'hecha' && (x.resultado || {}).propuesta && !x.resultado.decision);
  if (!pr || !puedeCrearEstilos()) return '';
  const r = pr.resultado, ocupado = !!abiertaDe(e.clave);
  if (!esDueno()) return `<section class="blk est-prop"><div class="bhd"><h2>${ico('spark')}Propuesta de mejora</h2><span class="grow"></span><span class="faint small">${esc(horaCorta(pr.creado))}</span></div>
    ${r.resumen ? md(r.resumen) : ''}${verDiferencias(r.antes || e.contenido_md || '', r.propuesta)}${lineaPedido(pr)}<p class="help">La acepta o la descarta el dueño.</p></section>`;
  return `<section class="blk est-prop"><div class="bhd"><h2>${ico('spark')}Propuesta de mejora</h2><span class="grow"></span><span class="faint small">${esc(horaCorta(pr.creado))}</span></div>
    ${r.resumen ? md(r.resumen) : ''}${verDiferencias(r.antes || e.contenido_md || '', r.propuesta)}
    ${lineaPedido(pr)}<div class="botonera"><button class="btn primary" data-act="estilo-aceptar" data-clave="${esc(e.clave)}" data-peticion="${pr.id}" ${ocupado ? 'disabled' : ''}>${ico('check')}Aceptar</button>
      <button class="btn ghost" data-act="estilo-descartar" data-clave="${esc(e.clave)}" data-peticion="${pr.id}" ${ocupado ? 'disabled' : ''}>Descartar</button></div>
    <p class="help">Al aceptar se guarda una copia del estilo de antes.</p></section>`;
}
// Las hojas de cambiar nombre, duplicar y editar
function hojaEstilo(titulo, ayuda, cuerpo, okTxt, leer, accionPet, clave) {
  const h = hojaFija(titulo, ayuda, `<div class="hoja-estilo">${cuerpo}</div>`, `<button class="btn ghost" id="ge-no">Cancelar</button><button class="btn primary" id="ge-ok">${ico('check')}${esc(okTxt)}</button>`);
  const olvida = conBorrador(h, `estilo-${accionPet}-${clave}`);
  $('#ge-no', h.el).onclick = () => { olvida(); h.cerrar(); };
  $('#ge-ok', h.el).onclick = async ev => {
    const soltar = ocupar(ev.currentTarget);
    try { await datos.pedirEstilo(S.esp.id, accionPet, clave || null, leer(h.el)); olvida(); h.cerrar(); toast(pedidoTxt()); await recargarEstilos(); render(true); }
    catch (er) { toast(motivo(er), 1); soltar(); }
  };
  return h;
}
async function recargarEstilos() {
  if (!S.esp) return;
  S.estilos = await datos.estilos(S.esp.id).catch(() => S.estilos || []);
  S.peticiones = puedeCrearEstilos() ? await datos.peticionesEstilos(S.esp.id).catch(() => []) : [];
  S.canales = await datos.canales(S.esp.id).catch(() => S.canales);
}
async function accionEstilo(b, act) {
  const clave = b.dataset.clave, e = estiloDe(clave);
  if (!e) return;
  if (act === 'estilo-mejorar') return modalVideos(`Mejorar «${e.nombre}»`, esDueno() ? 'Sale una propuesta de cambios sobre el estilo: verás qué cambia y la aceptas o la descartas.' : `Sale una propuesta de cambios sobre el estilo; el dueño ve qué cambia y la acepta o la descarta. ${pedidoTxt()}.`, '', 'Analizar vídeos', leerReferencias, 'mejorar', clave);
  if (act === 'estilo-renombrar') return hojaEstilo('Cambiar nombre', 'Cambia el nombre que se ve. Las piezas que lo usan siguen igual.', `<label class="f">Nombre<input class="inp" id="ge-nombre" maxlength="60" value="${esc(e.nombre)}"></label>`,
    'Cambiar', el => ({ nombre: $('#ge-nombre', el).value.trim() }), 'renombrar', clave);
  if (act === 'estilo-duplicar') return hojaEstilo('Duplicar', 'Una copia con otro nombre, para hacer una variante.', `<label class="f">Nombre de la copia<input class="inp" id="ge-nombre" maxlength="60" value="${esc(e.nombre + ' (variante)')}"></label>`,
    'Duplicar', el => ({ nombre: $('#ge-nombre', el).value.trim() }), 'duplicar', clave);
  if (act === 'estilo-editar') return hojaEstilo(`Editar «${e.nombre}»`, 'Antes de cambiar el archivo se guarda una copia. Las reglas aprendidas no se tocan aquí.', `
    <label class="f">Descripción<textarea class="inp" id="ge-desc" rows="3" maxlength="2000">${esc(e.descripcion)}</textarea></label>
    <label class="f">Cómo se edita<textarea class="inp mono" id="ge-montaje" rows="16" maxlength="30000">${esc((e.secciones || {}).montaje || '')}</textarea></label>
    <p class="help" style="margin-top:4px">Se escribe en markdown: «- » para listas, «### » para subtítulos y **negrita**.</p>`,
  'Guardar', el => ({ descripcion: $('#ge-desc', el).value.trim(), montaje: $('#ge-montaje', el).value }), 'editar', clave);
  const def = canalesPorDefecto(e).map(canalConRed);
  const antes = ((peticionesDe(clave).find(x => x.accion === 'archivar' && x.estado === 'hecha') || {}).resultado || {}).canales || [];
  const volveran = antes.map(k => S.canales.find(c => c.id === k.id)).filter(c => c && !(e.formato === 'largo' ? c.estilo_largo : c.estilo_vertical)).map(canalConRed);
  const simples = { 'estilo-archivar': ['archivar', `¿Archivar «${e.nombre}»? Sale de los selectores${def.length ? ` y deja de ser el estilo por defecto en ${def.join(', ')}` : ''}; las piezas que lo usaban se editan con el de su canal. Se puede recuperar${def.length ? ', y entonces vuelve a ser el de por defecto' : ''}.`, 'Archivar'],
    'estilo-recuperar': ['recuperar', volveran.length ? `¿Recuperar «${e.nombre}»? Vuelve a los selectores y otra vez a ser el estilo por defecto en ${volveran.join(', ')}.` : null, 'Recuperar'], 'estilo-aprobar': ['aprobar', null], 'estilo-aceptar': ['aceptar', null], 'estilo-descartar': ['descartar', `¿Descartar la propuesta de mejora de «${e.nombre}»?`, 'Descartar'] };
  const [acc, pregunta, okTxt] = simples[act] || [];
  if (!acc) return;
  if (pregunta && !(await preguntar(pregunta, okTxt, acc === 'archivar'))) return;
  return accion(b, () => datos.pedirEstilo(S.esp.id, acc, clave, ['aceptar', 'descartar'].includes(acc) ? { peticion: b.dataset.peticion } : {}), pedidoTxt());
}
// El nombre del estilo de la pieza para «Lo esencial» (o '' si no hay que decir nada)
function nombreEstiloPieza(p) {
  p = conEstiloUnido(p);
  const fmt = formatoEstilo(p.formato); if (!fmt) return '';
  if (p.fase === 'publicado') { const e = estiloDe(p.estilo); return e ? e.nombre : ''; }   // publicada: solo el que se guardó
  if (p.estilo === 'auto') return sinEstilo();
  const e = estiloDe(estiloEfectivo(p));
  return e ? e.nombre + (e.clave === p.estilo ? '' : ' (el del canal)') : sinEstilo();
}
// En Edición: el dueño lo elige (antes de publicar); los demás ven cuál es y lo abren si pueden
function bloqueEstiloPieza(p, dueno) {
  p = conEstiloUnido(p);
  const fmt = formatoEstilo(p.formato); if (!fmt) return '';
  const publicada = p.fase === 'publicado';
  if (dueno && !publicada) return `<section class="blk est-pieza ${fmt}"><div class="bhd"><h2>${ico('paleta')}Estilo de edición</h2></div>${selectorEstilo(p.formato, p.canal_id, p.estilo, { campo: 'estilo', etiqueta: 'Con qué estilo se edita' })}</section>`;
  const clave = publicada ? (estiloDe(p.estilo) ? p.estilo : '') : estiloEfectivo(p);
  const e = estiloDe(clave);
  if (!e && publicada) return '';   // publicada: solo si se guardó, nunca heredado del canal
  const href = e ? enlaceEstilo(e.clave) : '';
  return `<section class="blk est-pieza ${fmt}"><div class="bhd"><h2>${ico('paleta')}Estilo de edición</h2></div><div class="est-elegido">${ico(fmt === 'largo' ? 'pantalla' : 'movil')}<b>${esc(e ? e.nombre : sinEstilo())}</b>${!publicada && e && e.clave !== p.estilo ? '<span class="muted small">(el del canal)</span>' : ''}${href ? ` <a href="${href}">Ver estilo</a>` : ''}</div>
    ${e ? `<p class="help est-ayuda">${esc(sinMd(e.descripcion))}</p>` : ''}</section>`;
}
// El selector de estilo (Edición y «Nueva pieza»): solo los de su tipo. Vacío = el del canal; «auto» = que lo decida el editor.
function selectorEstilo(formatoPieza, canalId, valor, { id = '', campo = '', etiqueta = 'Estilo de edición', enlace = true } = {}) {
  const fmt = formatoEstilo(formatoPieza); if (!fmt) return '';
  const xs = estilosDe(fmt);
  if (!xs.length && fmt === 'largo') return '';
  const opciones = xs.map(e => [e.clave, e.nombre]);   // 0.28.0: sin estilos propios, ninguno (antes salían los nombres de los del primer espacio)
  const eDef = xs.find(e => e.clave === estiloDefectoDe(canalId, fmt));
  const deja = funciona('editor') ? 'Que lo decida el editor' : 'Sin elegir';
  const base = eDef ? [['', `El del canal (${eDef.nombre})`], ['auto', deja]] : [['', deja]];
  valor = CLAVES_UNIDAS[valor] || valor;
  let v = valor === 'auto' ? (eDef ? 'auto' : '') : valor && opciones.some(([k]) => k === valor) ? valor : '';
  const e = v === 'auto' ? null : v ? estiloDe(v) : eDef;
  const href = e && enlace ? enlaceEstilo(e.clave) : '';
  return `<div class="sel-estilo"><label class="f">${esc(etiqueta)}<select class="inp"${id ? ` id="${id}"` : ''}${campo ? ` data-campo="${campo}"` : ''} data-estilos="${fmt}">
      ${[...base, ...opciones].map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <p class="help est-ayuda">${e ? esc(sinMd(e.descripcion)) + (href ? ` <a href="${href}">Ver estilo</a>` : '') : funciona('editor') ? 'El editor elige el que mejor encaje con el bruto.' : 'Elige uno si quieres que quien la edite sepa cómo montarla.'}</p></div>`;
}

// ------------------------------------------------------------------ ajustes
// 0.14.0 · Ajustes: una fila plegada (Moha: «que no salga toda la información de golpe»): título, resumen y, al abrirla, lo de dentro
const plegada = (cls, icono, t, resumen, cuerpo, abierta = false) => `<details class="plegable ag-plegada ${cls}"${abierta ? ' open' : ''}><summary class="fila"><span class="tt-ico">${ico(icono)}</span><div class="grow"><div class="t">${esc(t)}</div><div class="s">${esc(resumen)}</div></div>${ico('down')}</summary><div class="ag-cuerpo">${cuerpo}</div></details>`;
function vistaAjustes() {
  const tema = store.get('tema', 'auto');
  const inv = mem.detras('invitaciones', () => datos.invitacionesPendientes(), []), papHay = esDueno() ? mem.detras('papelera', () => datos.papelera(S.esp.id), null) : [], pap = papHay || [], sobreMi0 = mem.detras('sobremi', () => datos.sobreMi(), null), sobreMi = sobreMi0 || '';
  // 0.12.2 · instrucciones para la IA: las lee la IA de cada persona al conectarse a ConteniOS (el conector)
  const instrEsp = S.esp.instrucciones_ia || '';
  const primera = (instrEsp.split('\n').find(x => x.trim()) || '').trim();
  const ia = esDueno() || instrEsp ? plegada('ia-instr', 'spark', 'Instrucciones para la IA', primera ? primera.slice(0, 90) + (primera.length > 90 ? '…' : '') : 'Sin instrucciones', esDueno()
      ? `<p class="help" style="margin-top:0">Lo que tiene que saber la IA de cualquiera del equipo al trabajar en ${esc(S.esp.nombre)}: el reparto de la semana, la voz con la que se escribe, qué estilo va con cada canal, las normas de la casa. Las leen todos los del espacio; solo las cambias tú.</p>
      <textarea class="inp" id="ia-espacio" rows="8" maxlength="8000" placeholder="Por ejemplo: lunes, miércoles y viernes, las piezas del editor; el resto, contenido propio. Dos piezas al día si se puede. Escribe de tú, claro y directo.">${esc(instrEsp)}</textarea>
      <div class="botonera"><button class="btn primary" data-act="guardar-instr-ia">${ico('check')}Guardar</button><span class="faint small">${instrEsp.length}/8000</span></div>`
      : `<p class="help" style="margin-top:0">Las ha escrito el dueño del espacio. Tu IA las lee al trabajar aquí.</p><div class="texto ia-leer">${esc(instrEsp)}</div>`) : '';
  // 0.14.0 · «Mi editor automático»: instalarlo en un ordenador (código de un solo uso, 10 minutos), los ordenadores y quitarlos
  const ordHay = rol() === 'colaborador' ? [] : mem.detras('ordenadores', () => datos.misOrdenadores(), null), ordenadores = ordHay || [];
  const deSiempre = rol() === 'colaborador' ? null : mem.detras('desiempre', () => datos.miEditorDeSiempre(), null);
  const cod = S.codigoEditor && Date.parse(S.codigoEditor.caduca) > Date.now() ? S.codigoEditor : null;
  const RECIENTE = 3 * 864e5;   // los quitados hace más de 3 días, plegados
  const vivos = ordenadores.filter(o => !o.revocado || Date.now() - Date.parse(o.revocado) < RECIENTE), viejos = ordenadores.filter(o => !vivos.includes(o));
  const SIS = { mac: 'macOS', windows: 'Windows', linux: 'Linux' };
  const hace = ts => { if (!ts) return 'nunca'; const m = Math.round((Date.now() - Date.parse(ts)) / 60e3); return m < 2 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : fechaHora(ts); };
  const filaOrdenador = o => `<div class="miembro ordenador${o.revocado ? ' quitado' : ''}"><span class="tt-ico">${ico('pantalla')}</span><div class="grow"><b>${esc(o.nombre)}</b>
        <div class="small muted">${esc(SIS[o.sistema] || o.sistema)} · ${o.revocado ? `quitado ${esc(fechaHora(o.revocado))}` : `última señal ${esc(hace(o.ultimo_uso))}`}</div></div>
        ${o.revocado ? '<span class="pill">Quitado</span>' : `<button class="btn sm ghost danger" data-act="editor-quitar" data-id="${esc(o.id)}" data-nombre="${esc(o.nombre)}">${ico('trash')}Quitar este ordenador</button>`}</div>`;
  const activos = ordenadores.filter(o => !o.revocado), senal = [...activos.map(o => o.ultimo_uso), deSiempre && deSiempre.latido].filter(Boolean).sort().at(-1);
  const nOrd = activos.length + (deSiempre ? 1 : 0);
  const resumenEd = nOrd ? `${nOrd} ${nOrd === 1 ? 'ordenador' : 'ordenadores'} · última señal ${hace(senal)}` : ordHay ? 'Sin instalar' : '…';
  const miEditor = rol() === 'colaborador' ? '' : plegada('mi-editor', 'film', 'Mi editor automático', resumenEd, `
      <p class="help" style="margin-top:0">Instálalo en tu ordenador y editará con tu Claude lo que te encarguen «a tu editor automático»: recoge los brutos de «1 · Brutos» de tu Drive (la crea el instalador), edita y deja la vista previa aquí.</p>
      ${deSiempre || ordenadores.length ? `<div class="lista ordenadores">${deSiempre ? `<div class="miembro ordenador de-siempre"><span class="tt-ico">${ico('pantalla')}</span><div class="grow"><b>Tu ordenador principal</b>
        <div class="small muted">${deSiempre.latido && Date.now() - Date.parse(deSiempre.latido) < 15 * 60e3 ? 'Funcionando' : 'Sin señal ahora'} · última señal ${esc(hace(deSiempre.latido))}</div></div></div>` : ''}${vivos.map(filaOrdenador).join('')}</div>
        ${viejos.length ? `<details class="plegable quitados"><summary>${ico('archive')}Quitados hace tiempo (${viejos.length})<span class="grow"></span>${ico('down')}</summary><div class="lista ordenadores">${viejos.map(filaOrdenador).join('')}</div></details>` : ''}`
        : '<div class="lista"><p class="vacio">Todavía no lo tienes instalado en ningún ordenador.</p></div>'}
      <div class="descargas-editor"><span class="small muted">1 · Descarga el instalador y ábrelo con doble clic (la guía explica los avisos de seguridad)</span>
          <div class="botonera"><a class="btn sm" href="../instalador/ConteniOS-editor-Mac.zip" download>${ico('download')}Para macOS</a><a class="btn sm" href="../instalador/Instalar-editor-ConteniOS.bat" download>${ico('download')}Para Windows</a><a class="btn sm ghost" href="../docs/Instalar-el-editor-automatico.pdf" target="_blank" rel="noopener">${ico('file')}Guía paso a paso</a></div>
          <span class="small muted">2 · Cuando el instalador te pida el código, consíguelo aquí.</span></div>
      ${cod ? `<div class="codigo-editor" role="status"><span class="small muted">Tu código de instalación</span>
          <div class="fila-codigo"><b class="codigo">${esc(cod.codigo)}</b><button class="btn sm" data-act="editor-copiar" data-codigo="${esc(cod.codigo)}">${ico('copy')}Copiar</button></div>
          <span class="small muted">Vale una sola vez. Caduca en <b class="cuenta" data-cuenta="${esc(cod.caduca)}">${esc(cuentaAtras(cod.caduca))}</b>.</span>
          <span class="small muted">Escríbelo en el instalador, en tu ordenador, cuando te lo pida.</span>
          <div class="botonera"><button class="btn sm ghost" data-act="editor-instalar" data-otro="1">${ico('refresh')}Pedir otro</button></div></div>`
        : `<div class="botonera"><button class="btn primary" data-act="editor-instalar">${ico('lock')}Conseguir código de instalación</button></div>
          <p class="help">Pídelo cuando el instalador llegue a ese paso: caduca en 10 minutos.</p>`}`, !!cod || !!S.abreEditor);
  const yoIA = plegada('ia-yo', 'spark', 'Sobre mí para la IA', sobreMi0 == null ? '…' : sobreMi.trim() ? sobreMi.trim().split('\n')[0].slice(0, 80) : 'Sin escribir', `
      <p class="help" style="margin-top:0">Lo que quieres que sepa tu IA de ti al usar ConteniOS (cómo trabajas, cómo te gusta que te hable). Solo lo ves tú.</p>
      <textarea class="inp" id="ia-yo"${sobreMi0 == null ? ' disabled' : ''} rows="4" maxlength="4000" placeholder="Por ejemplo: edito en Premiere; dame las correcciones en una lista con el minuto.">${esc(sobreMi)}</textarea>
      <div class="botonera"><button class="btn" data-act="guardar-sobre-mi">${ico('check')}Guardar</button></div>`);
  const dias = b => Math.max(0, 30 - Math.floor((Date.now() - Date.parse(b)) / 864e5));
  const papelera = esDueno() ? plegada('papelera', 'trash', 'Papelera', pap.length ? `${pap.length} ${pap.length === 1 ? 'pieza' : 'piezas'}` : papHay ? 'Vacía' : '…', `<div class="lista">${pap.map(x => `<div class="miembro"><span class="tt-ico">${ico('file')}</span><div class="grow"><b>${esc(x.titulo)}</b>
      <div class="small muted">Borrada ${esc(fechaHora(x.borrado))} · se borra del todo en ${dias(x.borrado)} ${dias(x.borrado) === 1 ? 'día' : 'días'}</div></div>
      <button class="btn sm" data-act="sacar-papelera" data-id="${esc(x.id)}">${ico('undo')}Recuperar</button></div>`).join('') || '<p class="vacio">La papelera está vacía. Lo que borres se queda aquí 30 días.</p>'}</div>`) : '';
  const colab = rol() === 'colaborador';
  const filaLink = (cls, icono, t, sub, href) => `<a class="fila ag-fila ${cls}" href="${href}"><span class="tt-ico">${ico(icono)}</span><div class="grow"><div class="t">${esc(t)}</div><div class="s">${esc(sub)}</div></div>${ico('right')}</a>`;
  const filasEsp = [esDueno() ? 'equipo' : '', puedeEstilos() ? 'estilos' : '', ia ? 'ia' : '', papelera ? 'papelera' : ''].filter(Boolean);
  // en el ordenador, «Estilos de edición» va en el menú lateral (se esconde aquí salvo que haya algo por revisar): si era la única fila, el grupo tampoco
  const soloMovil = S.espacios.length < 2 && filasEsp.length && filasEsp.every(f => f === 'estilos') && !(esDueno() && estilosPorRevisar().n);
  const espacio = colab || (!filasEsp.length && S.espacios.length < 2) ? '' : `<section class="sec ag ag-espacio${soloMovil ? ' solo-movil' : ''}"><h2 class="ag-tit">${ico('board')}Este espacio</h2>
      ${S.espacios.length > 1 ? `<select class="inp ag-sel" data-act-change="espacio" aria-label="Espacio">${S.espacios.map(e => `<option value="${e.id}" ${e.id === S.esp.id ? 'selected' : ''}>${esc(e.nombre)} (${esc(ROLES[e.rol])})</option>`).join('')}</select>` : ''}
      ${filasEsp.length ? '' : '<!--sin filas-->'}<div class="lista ag-lista"${filasEsp.length ? '' : ' hidden'}>
        ${esDueno() ? `<button class="fila ag-fila" data-act="nombre-espacio"><span class="tt-ico">${ico('edit')}</span><div class="grow"><div class="t">${esc(S.esp.nombre)}</div><div class="s">Cambiar el nombre del espacio</div></div>${ico('right')}</button>` : ''}
        ${esDueno() ? filaLink('equipo', 'users', 'Equipo y canales', 'Personas, permisos, invitaciones, canales y carpetas de Drive', '#/equipo') : ''}
        ${puedeEstilos() ? filaLink('ajustes-estilos' + (esDueno() && estilosPorRevisar().n ? ' con-aviso' : ''), 'paleta', 'Estilos de edición', esDueno() && estilosPorRevisar().n ? `${estilosPorRevisar().n} por revisar · cómo se edita cada pieza y lo que han aprendido` : 'Cómo se edita cada pieza, vertical y largo, y lo que han aprendido', '#/estilos?desde=ajustes') : ''}
        ${ia}${papelera}
      </div></section>`;
  const editorG = miEditor ? `<section class="sec ag ag-editor"><div class="lista ag-lista">${miEditor}</div></section>` : '';   // 0.16.0: un solo título, el de la fila («Mi editor automático»)
  const tu = `<section class="sec ag ag-tu"><h2 class="ag-tit">${ico('user')}Tú</h2>
      <div class="lista ag-lista">
        <div class="miembro ag-cuenta">${avatar(S.yo.id, 'lg')}<div class="grow"><b>${esc(S.yo.nombre)}</b><div class="small muted">${esc(S.yo.email)}</div></div><span class="pill">${esc(ROLES[rol()])}</span>${datos.cambiarNombre ? `<button class="iconbtn" data-act="mi-nombre" aria-label="Cambiar tu nombre" title="Cambiar tu nombre">${ico('edit')}</button>` : ''}</div>
        ${yoIA}
        <div class="fila ag-aspecto"><span class="tt-ico">${ico('sun')}</span><div class="grow"><div class="t">Aspecto</div></div><div class="vsw">${[['light', 'Claro', 'sun'], ['dark', 'Oscuro', 'moon'], ['auto', 'Sistema', 'auto']].map(([k, t]) => `<button class="${tema === k ? 'on' : ''}" data-act="tema" data-t="${k}">${t}</button>`).join('')}</div></div>
        <div class="fila ag-sesion">${datos.modo === 'demo' ? `<button class="btn" data-act="cambiar-usuario">${ico('users')}Cambiar de usuario</button><button class="btn danger" data-act="reiniciar">${ico('refresh')}Reiniciar datos de prueba</button>` : `<button class="btn" data-act="salir">${ico('logout')}Cerrar sesión</button>`}</div>
      </div></section>`;
  const avisos = inv.length ? `<section class="sec ag ag-avisos"><h2 class="ag-tit">${ico('inbox')}Avisos</h2>${bloqueInvitaciones(inv).replace(/^<section class="sec"><h2>[\s\S]*?<\/h2>/, '').replace(/<\/section>$/, '')}</section>` : '';
  // 0.14.0 · Ajustes ordenado (Moha: «habria que organizar el menu de ajustes que está todo desperdigado por ahi»; «que no salga toda la información de golpe»)
  return cabecera('Ajustes', subE()) + `<main class="ajustes">
    ${avisos}${espacio}${editorG}${tu}
    <p class="help ag-pie">ConteniOS ${VERSION} · ${datos.modo === 'demo' ? 'modo de prueba (sin servidor)' : 'conectado a Supabase'}.</p></main>`;
}

// ------------------------------------------------------------------ canal: añadir o cambiar (solo el dueño)
function abrirCanal(c) {
  const nuevo = !c; c = c || { plataforma: 'instagram', nombre: '', cuenta: '', color: COLORES_CANAL[activos().length % COLORES_CANAL.length], estilo: '', reparto: {} };
  const rep = c.reparto || {};
  const editores = S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador');
  const opRep = (k, conDefecto) => { const r = rep[k]; const v = !r ? (conDefecto ? 'defecto' : 'ninguno') : r.tipo === 'persona' ? r.usuario_id : r.tipo;
    const ops = [...(conDefecto ? [['defecto', 'Como el resto']] : [['ninguno', 'No crear pieza']]), ...opAuto(v), ['nadie', 'Pieza sin asignar'], ...editores.map(m => [m.usuario_id, m.nombre])];
    return `<select class="inp" data-crep="${k}">${ops.map(([x, t]) => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`; };
  const h = hoja(`<h2>${nuevo ? 'Añadir canal' : 'Cambiar canal'}</h2>
    <div class="f2"><label class="f">Plataforma<select class="inp" id="c-plat">${PLATAFORMAS.map(x => `<option value="${x.id}" ${x.id === c.plataforma ? 'selected' : ''}>${x.nombre}</option>`).join('')}</select></label>
    <label class="f">Nombre<input class="inp" id="c-nombre" maxlength="60" value="${esc(c.nombre)}" placeholder="Nombre del canal"></label></div>
    <label class="f">Cuenta<input class="inp" id="c-cuenta" maxlength="80" value="${esc(c.cuenta)}" placeholder="@usuario"></label>
    <label class="f">Color<div class="colores">${COLORES_CANAL.map(x => `<label class="col-op" style="--cc:${x}"><input type="radio" name="c-color" value="${x}" ${x.toLowerCase() === String(c.color).toLowerCase() ? 'checked' : ''} aria-label="${x}"></label>`).join('')}<input type="color" id="c-color-libre" value="${esc(c.color)}" aria-label="Otro color"></div></label>
    ${nuevo || !(S.estilos || []).length ? '' : `<div class="f2">${['vertical', 'largo'].map(f => `<label class="f">Estilo por defecto · ${f}<select class="inp" id="c-est-${f}"><option value="">Ninguno</option>${estilosDe(f).map(e => `<option value="${esc(e.clave)}" ${e.clave === (f === 'largo' ? c.estilo_largo : c.estilo_vertical) ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></label>`).join('')}</div>`}
    <label class="f">Notas de edición del canal<textarea class="inp" id="c-estilo" placeholder="Lo propio de este canal que no está en el estilo: marca, música, subtítulos…">${esc(c.estilo)}</textarea></label>
    <label class="f">Reparto de la semana en este canal</label><p class="help" style="margin-top:0">Quién edita la pieza principal de cada día. Lo usan «Rellenar con el reparto» y las piezas nuevas con fecha.</p>
    <div class="reparto">${DIAS.map((d, i) => `<label>${d}</label>${opRep(String(i + 1), true)}`).join('')}<label>El resto</label>${opRep('defecto', false)}</div>
    <div class="botonera"><button class="btn primary" id="c-ok">${ico('check')}${nuevo ? 'Añadir' : 'Guardar'}</button><button class="btn ghost" id="c-no">Cancelar</button></div>`);
  const el = h.el;
  $('#c-color-libre', el).addEventListener('input', () => $$('[name=c-color]', el).forEach(x => { x.checked = false; }));
  const olvida = conBorrador(h, 'canal-' + (nuevo ? 'nuevo' : c.id));
  $('#c-no', el).onclick = () => { olvida(); h.cerrar(); };
  $('#c-ok', el).onclick = async e => {
    const marcado = $('[name=c-color]:checked', el);
    const reparto = {}; $$('[data-crep]', el).forEach(s => { const v = s.value; if (v === 'defecto' || v === 'ninguno') return; reparto[s.dataset.crep] = v === 'claude' || v === 'nadie' ? { tipo: v } : { tipo: 'persona', usuario_id: v }; });
    const d = { plataforma: $('#c-plat', el).value, nombre: $('#c-nombre', el).value.trim(), cuenta: $('#c-cuenta', el).value.trim(), color: marcado ? marcado.value : $('#c-color-libre', el).value, estilo: $('#c-estilo', el).value, reparto };
    if (!d.nombre) { toast('Ponle nombre al canal', 1); $('#c-nombre', el).focus(); return; }
    const porDefecto = Object.fromEntries(['vertical', 'largo'].map(f => [f, $('#c-est-' + f, el) ? { value: $('#c-est-' + f, el).value } : null])), soltar = ocupar(e.currentTarget, 'Guardando…');   // se lee al pulsar
    try { if (nuevo) await datos.crearCanal(S.esp.id, d); else await datos.guardarCanal(c.id, d);
      if (!nuevo) for (const f of ['vertical', 'largo']) { const x = porDefecto[f]; if (x && x.value !== ((f === 'largo' ? c.estilo_largo : c.estilo_vertical) || '')) await datos.estiloPorDefecto(c.id, f, x.value || null); }
      olvida(); h.cerrar(); toast(nuevo ? 'Canal añadido' : 'Canal guardado'); await recargar(); render(true); }
    catch (er) { toast(motivo(er), 1); soltar(); }
  };
}

// Una ventana con un solo texto (tu nombre, el del espacio)
function hojaTexto(titulo, ayuda, valor, guardar, okMsg) {
  const h = hoja(`<h2>${esc(titulo)}</h2><p class="help">${esc(ayuda)}</p><label class="f"><span class="sr">${esc(titulo)}</span><input class="inp" id="ht" maxlength="80" enterkeyhint="done" value="${esc(valor)}"></label><div class="botonera"><button class="btn primary" id="ht-ok">${ico('check')}Guardar</button><button class="btn ghost" id="ht-no">Cancelar</button></div>`);
  const ok = $('#ht-ok', h.el), inp = $('#ht', h.el); $('#ht-no', h.el).onclick = h.cerrar;
  ok.onclick = async () => { const v = inp.value.trim(); if (!v) { toast('Escribe un nombre', 1); return inp.focus(); } const soltar = ocupar(ok, 'Guardando…'); try { await guardar(v); inp.value = inp.defaultValue = v; h.cerrar(); toast(okMsg); await alDia(); render(true); } catch (e) { toast(motivo(e), 1); soltar(); } };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } }); inp.select();
}
// El mensaje para invitar, listo para copiar: ConteniOS no manda correos de invitación
function hojaInvitacion(correo, rolInv) {
  const txt = `Te he invitado a «${S.esp.nombre}» en ConteniOS como ${ROLES[rolInv].toLowerCase()}.\n\nEntra en ${location.origin}${location.pathname.replace(/index\.html$/, '')} con este correo: ${correo}\nTe llegará un código para entrar; después, pulsa «Aceptar».`;
  const h = hoja(`<h2>Invitación guardada</h2><p class="help">ConteniOS no manda este aviso: cópialo y mándaselo tú.</p><textarea class="inp" id="hi" rows="7" readonly>${esc(txt)}</textarea><div class="botonera"><button class="btn primary" id="hi-ok">${ico('copy')}Copiar</button><button class="btn ghost" id="hi-no">Cerrar</button></div>`);
  $('#hi-no', h.el).onclick = h.cerrar; $('#hi-ok', h.el).onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Mensaje copiado'); h.cerrar(); } catch (e) { $('#hi', h.el).select(); toast('Selecciónalo y cópialo a mano', 1); } };
}

// ------------------------------------------------------------------ nueva pieza / idea
function abrirNueva() {
  const dueno = esDueno();
  const asignables = S.miembros.filter(m => m.usuario_id && m.rol !== 'colaborador');
  // 0.5.2: a la vista, lo justo (canal, título, formato, fecha y hora); lo demás, en «Más opciones». Empieza como Idea.
  const h = hojaFija(dueno ? 'Nueva pieza' : 'Nueva idea', dueno ? 'Al poner la fecha, se asigna sola según el reparto (puedes cambiarlo en «Más opciones»).' : `Queda como «Idea» para que ${(S.miembros.find(m => m.rol === 'dueno' && m.usuario_id) || {}).nombre || 'el dueño'} la vea.`, `
    ${activos().length ? `<label class="f">Canal<select class="inp" id="n-canal">${activos().length > 1 && !canalDe(S.filtro) ? '<option value="">Elige el canal…</option>' : ''}${opcionesCanal(S.filtro)}</select></label>` : ''}
    <label class="f">Título<input class="inp" id="n-titulo" maxlength="200" placeholder="De qué va" autofocus><span class="cuenta-l" data-cuenta-de="n-titulo" hidden></span></label>
    ${dueno ? '' : `<label class="f">Idea<textarea class="inp" id="n-idea" placeholder="De qué va y por qué ahora"></textarea></label>`}
    <label class="f">Formato<select class="inp" id="n-formato">${FORMATOS.map(f => `<option value="${f.id}">${f.nombre}</option>`).join('')}</select></label>
    ${dueno ? '<div id="n-estilo"></div>' : ''}
    ${dueno ? `<div class="f2"><label class="f">Fecha<input class="inp" id="n-fecha" type="date"></label><label class="f">Hora<input class="inp" id="n-hora" type="time" value="20:00"></label></div>` : ''}
    <details class="mas"><summary>${ico('down')}Más opciones</summary>
      ${dueno ? `<label class="f">Fase<select class="inp" id="n-fase">${FASES.slice(0, 5).map(f => `<option value="${f.id}" ${f.id === 'idea' ? 'selected' : ''}>${f.nombre}</option>`).join('')}</select></label>
      <label class="f n-quien">Quién edita<select class="inp" id="n-asig">${opcionesEditor('')}</select></label>` : ''}
      <label class="f">Redes<div class="redes">${REDES.map(x => `<label>${redIco(x.id)}<input type="checkbox" value="${x.id}" ${['instagram', 'shorts'].includes(x.id) ? 'checked' : ''}>${x.nombre}</label>`).join('')}</div></label>
      ${dueno ? `<label class="f">Idea<textarea class="inp" id="n-idea" placeholder="De qué va y por qué ahora (opcional)"></textarea></label>` : ''}
      ${dueno ? `<label class="f">Indicaciones para quien edita<textarea class="inp" id="n-ind" placeholder="Estilo, música, qué cortar… (opcional)"></textarea></label><label class="f">Bruto (enlace de Drive)<input class="inp" id="n-bruto" type="url" placeholder="Opcional"></label>` : ''}
    </details>`, `<button class="btn ghost" id="n-cancelar">Cancelar</button><button class="btn primary" id="n-crear">${ico('plus')}Crear</button>`);
  const el = h.el; let tocado = false, redesTocadas = false, estiloTocado = false;
  // 0.19.1 (P5) · lo escrito se apunta: si se cierra sola (un «atrás», una recarga), al volver a abrirla sigue ahí
  const ctxN = ctxSuelto(), IDS = ['n-canal', 'n-titulo', 'n-idea', 'n-formato', 'n-fecha', 'n-hora', 'n-fase', 'n-ind', 'n-bruto'], antesN = (B.leer(ctxN, 'nueva') || {}).v;
  let acabada = false; const olvidarNueva = () => { acabada = true; B.soltar(ctxN, 'nueva'); }; h.alDescartar = olvidarNueva;
  const apuntaNueva = () => {
    if (acabada || el.closest('.sheet-bg0')) return;   // creada, descartada o cerrándose
    const v = Object.fromEntries([...IDS, 'n-asig'].map(k => [k, ($('#' + k, el) || {}).value]).filter(x => x[1]));
    if (!['n-titulo', 'n-idea', 'n-ind', 'n-bruto'].some(k => (v[k] || '').trim())) return B.soltar(ctxN, 'nueva');
    B.anotar(ctxN, 'nueva', { ...v, tocado, redes: redesTocadas ? $$('.redes input:checked', el).map(x => x.value) : null, estilo: estiloTocado ? ($('#estilo-n', el) || {}).value || '' : null }, '');
  };
  const cuentaT = () => { const n = $('#n-titulo', el), c = $('[data-cuenta-de]', el); if (n && c) { c.hidden = n.value.length < 150; c.textContent = `${n.value.length} de 200`; } }; el.addEventListener('input', cuentaT);
  el.addEventListener('input', apuntaNueva); el.addEventListener('change', apuntaNueva);
  const canalSel = () => { const c = $('#n-canal', el); return c ? c.value : ''; };
  // Al poner la fecha (o cambiar de canal), se propone quién edita según el reparto de ese canal
  const proponer = () => {
    const f = $('#n-fecha', el).value; if (tocado || !f) return; const i = (new Date(f + 'T12:00').getDay() + 6) % 7 + 1;
    const rep = repartoDe(canalSel()); const r = rep[i] || rep.defecto || {};
    $('#n-asig', el).value = r.tipo === 'claude' ? (autoActivos().length ? 'auto:' + autoActivos()[0].usuario_id : 'claude') : r.tipo === 'persona' && asignables.some(m => m.usuario_id === r.usuario_id) ? r.usuario_id : '';
  };
  // Las redes siguen a la plataforma del canal mientras no las toques
  const redesDelCanal = () => { const c = canalDe(canalSel()); if (!c || redesTocadas) return; const rs = { youtube: ['youtube'], instagram: ['instagram'], tiktok: ['tiktok'] }[c.plataforma] || [];
    $$('.redes input', el).forEach(x => { x.checked = rs.includes(x.value); }); if (c.plataforma === 'youtube' && $('#n-formato', el).value === 'reel') $('#n-formato', el).value = 'largo'; };
  $$('.redes input', el).forEach(x => x.addEventListener('change', () => { redesTocadas = true; }));
  // 0.11.0: el estilo, solo los de su tipo (vertical o largo; el carrusel, ninguno), con el del canal ya elegido
  const pintarEstilo = () => { const caja = $('#n-estilo', el); if (!caja) return; const antes = estiloTocado && $('#estilo-n', el) ? $('#estilo-n', el).value : '';
    caja.innerHTML = selectorEstilo($('#n-formato', el).value, canalSel(), antes, { id: 'estilo-n', enlace: false });
    const sel = $('#estilo-n', el); if (sel) sel.addEventListener('change', () => { estiloTocado = true; pintarEstilo(); }); };
  $('#n-formato', el).addEventListener('change', () => { estiloTocado = false; pintarEstilo(); });
  if ($('#n-canal', el)) { $('#n-canal', el).addEventListener('change', () => { redesDelCanal(); if (dueno) proponer(); pintarEstilo(); }); redesDelCanal(); }
  pintarEstilo();
  if (dueno) {
    $('#n-asig', el).addEventListener('change', () => { tocado = true; });
    $('#n-fecha', el).addEventListener('change', proponer);
  }
  if (antesN) {
    IDS.forEach(k => { const x = $('#' + k, el); if (x && antesN[k]) x.value = antesN[k]; });
    tocado = !!antesN.tocado; const as = $('#n-asig', el); if (as && antesN['n-asig'] && [...as.options].some(o => o.value === antesN['n-asig'])) as.value = antesN['n-asig'];
    if (antesN.redes) { redesTocadas = true; $$('.redes input', el).forEach(x => { x.checked = antesN.redes.includes(x.value); }); } else redesDelCanal();
    pintarEstilo(); if (antesN.estilo != null && $('#estilo-n', el)) { $('#estilo-n', el).value = antesN.estilo; estiloTocado = true; pintarEstilo(); }
    const mas = $('details.mas', el); if (mas && (tocado || antesN.redes || ['n-idea', 'n-ind', 'n-bruto'].some(k => antesN[k]))) mas.open = true; toast('Aquí está lo que habías dejado a medias');
  }
  $('#n-cancelar', el).onclick = () => { olvidarNueva(); h.cerrar(); };
  $('#n-crear', el).onclick = async e => {
    const d = { titulo: $('#n-titulo', el).value, formato: $('#n-formato', el).value, idea: $('#n-idea', el).value, redes: $$('.redes input:checked', el).map(x => x.value) };
    if ($('#n-canal', el)) { if (!canalSel()) { toast('Elige el canal', 1); $('#n-canal', el).focus(); return; } d.canal_id = canalSel(); }
    if (!d.titulo.trim()) { toast('Ponle un título', 1); return; }
    if (dueno) Object.assign(d, { fase: $('#n-fase', el).value, fecha: $('#n-fecha', el).value || null, hora: $('#n-hora', el).value || null, indicaciones: $('#n-ind', el).value, bruto_url: $('#n-bruto', el).value,
      asignado_a: ['', 'claude'].includes($('#n-asig', el).value) || $('#n-asig', el).value.startsWith('auto:') ? null : $('#n-asig', el).value,
      asignado_claude: $('#n-asig', el).value === 'claude' || $('#n-asig', el).value.startsWith('auto:') });
    const soltar = ocupar(e.currentTarget, 'Creando…');
    const estilo = dueno && ($('#estilo-n', el) || {}).value, quien = dueno ? $('#n-asig', el).value : '', esp = S.esp.id;   // se lee al pulsar: mientras se crea, la ventana se puede cerrar
    try {
      const p = await datos.crearPieza(esp, d); olvidarNueva(); let falta = '';
      // creada está: si falla lo de después, se dice, pero no se vuelve a crear
      try { if (estilo) await datos.actualizarPieza(p.id, { estilo }); } catch (e) { falta = 'el estilo'; }
      try { if (quien.startsWith('auto:')) await datos.asignar(p.id, quien); } catch (e) { falta = falta ? 'el estilo ni quién edita' : 'quién edita'; }   // el editor automático de esa persona
      const seguia = !!el.isConnected && !el.closest('.sheet-bg0'); h.cerrar(); toast(falta ? `Pieza creada, pero no se ha podido poner ${falta}` : dueno ? 'Pieza creada' : 'Idea guardada', falta ? 1 : 0);
      await recargar().catch(e => console.warn(e)); if (seguia && S.esp.id === esp) go('#/pieza/' + p.id); else render(true, true);
    }
    catch (er) { toast(motivo(er), 1); soltar(); }
  };
}

// ------------------------------------------------------------------ eventos
// 0.19.0 · lo retocado en las propuestas de carruseles se guarda al escribir (sin volver a pintar: no se pierde el foco)
function guardarCarr(el) {
  const pet = S.petCarr; if (!pet) return;
  const st = carrEdit(pet), i = +(el.dataset.carr ?? el.dataset.carrOn ?? el.dataset.carrHueco), c = carrDe(pet, i), e = { ...(st[i] || {}) };
  if (el.dataset.carrOn != null) { e.on = el.checked; const box = el.closest('.carr-prop'); if (box) { box.classList.toggle('on', el.checked); const d = $('.carr-det', box); if (d && el.checked) d.open = true; } }
  else if (el.dataset.carrHueco != null) e.hueco = el.value;
  else if (el.dataset.c === 'titulo-pieza') e.titulo = el.value;
  else if (el.dataset.c === 'pie') e.pie = el.value;
  else { const ds = c.diapos.map(d => ({ ...d })); if (ds[+el.dataset.k]) ds[+el.dataset.k][el.dataset.c] = el.value; e.diapos = ds; }
  st[i] = e; store.set('carr:' + pet.id, st);
  const n = pet.propuestas.filter((x, k) => !x.rechazada && carrDe(pet, k).on).length, bt = $('[data-act="carr-hacer"]');
  if (bt) { bt.disabled = !n; const t = $('.carr-txt', bt); if (t) t.textContent = `Hacer estos carruseles (${n})`; }
}
// 0.20.0 · los eventos se ponen UNA vez, en #app: al repintar por zonas los elementos siguen siendo los mismos. La pieza de cada campo
// es la de la pantalla en la que está (S.pieza y S.ctx cambian a la vez que lo pintado, nunca antes): R1.
const deBorrador = (el, f) => { const k = priv('corr:' + S.pieza.id), b = store.get(k, []), i = +(el.dataset.borr ?? el.dataset.borrMin); if (b[i]) { f(b[i]); store.set(k, b); } };
const mediaFicha = el => el.nodeName === 'VIDEO' && (el.id === 'vv' || el.id === 'vp') && S.pieza;
function enlazarApp(app) {
  if (!app.addEventListener) return;   // las pruebas sin navegador
  const on = (t, f, c) => app.addEventListener(t, ev => { if (ev.target && ev.target.dataset) f(ev.target, ev); }, c);
  on('input', el => {
    const d = el.dataset, ctx = S.ctx, p = S.pieza;
    if (el.classList.contains('crece')) crece(el);
    if ('titulo' in d && el.textContent.length > 200) { el.textContent = el.textContent.slice(0, 200); const g = getSelection(); g.selectAllChildren(el); g.collapseToEnd(); toast('El título puede tener 200 letras como mucho'); }
    if (d.carr != null) guardarCarr(el);
    else if (d.clipTit != null || d.clipGp != null) guardarClip(el);
    else if (d.borr != null) { deBorrador(el, c => { c.texto = el.value; }); actualizarCorr(); }
    else if (d.borrMin != null) { const m = leerMin(el.value), t = el.value.trim(); deBorrador(el, c => { c.minuto = m; }); el.nextElementSibling.textContent = !t || t === mmss(m) ? '' : m == null ? 'Ej.: 1:30' : '= ' + mmss(m); }
    else if (el.id === 'chtx') store.set(d.k, el.value);
    else if ('titulo' in d && ctx) { const t = el.textContent.trim(); if (t) anota(ctx, 'titulo', t); else B.soltar(ctx, 'titulo'); }
    else if (d.actChange === 'tit-texto' || d.actChange === 'mini-nota') escribePaquete(ctx, p, el);
    else if (d.campo && CAMPOS_TEXTO.includes(d.campo) && ctx) { anota(ctx, d.campo, el.value); $$(`[data-campo="${d.campo}"]`, app).forEach(o => { if (o !== el) o.value = el.value; }); }
    else if (SUELTOS[el.id]) { const c = el.id.startsWith('ia-') ? ctxSuelto() : ctx; if (c) B.anotar(c, el.id, el.value, el.defaultValue || ''); }
  });
  on('change', el => {
    if (el.dataset.borrMin != null) { const m = leerMin(el.value); if (m != null) { el.value = mmss(m); el.nextElementSibling.textContent = ''; } return; }   // al salir, ya escrito como se va a mandar
    const d = el.dataset, ctx = S.ctx, p = S.pieza;
    if (d.carrOn != null || d.carrHueco != null) guardarCarr(el);
    if (d.clipFormato != null) guardarClip(el);
    if (d.clipI != null) { guardarClip(el); const t = $('.clips-txt'); if (t) t.textContent = `Hacer estos clips (${$$('[data-clip-i]').filter(y => y.checked && !y.disabled).length})`; }
    if (d.subida) { const r = d.subida, hay = subidaEn(p).filter(x => x !== r); guardarSubida(p, el.checked ? [...hay, r] : hay); return; }
    if (d.red) { const rs = $$('[data-red]:checked', el.closest('.redes')).map(x => x.dataset.red); if (esDueno() && (p.subido || []).length && ['listo', 'programado'].includes(p.fase)) guardarSubida(p, p.subido, rs); else guardarCampo(ctx, 'redes', rs); }
    else if (d.campo && CAMPOS_TEXTO.includes(d.campo)) { anota(ctx, d.campo, el.value); guardarTexto(ctx, d.campo); }
    else if (d.campo) guardarCampo(ctx, d.campo, el.value);
    else if (d.actChange === 'filtro') { S.filtro = el.value; store.set('filtro:' + S.esp.id, S.filtro); render(true); }
    else if (d.actChange === 'mini-subir') subirMini(el, ctx, p);
    else if (d.actChange && /^(tit|mini)-/.test(d.actChange)) guardarPaquete(d.actChange, el, ctx, p);
    else if (d.actChange) onChange(el);
    else if (d.act && el.nodeName === 'INPUT') onClick(el);
  });
  on('paste', (el, e) => { const t = el.closest('[data-titulo]'); if (!t) return; e.preventDefault(); document.execCommand('insertText', false, ((e.clipboardData || {}).getData ? e.clipboardData.getData('text/plain') : '').replace(/\s+/g, ' ')); });   // en el título, solo texto
  on('focusout', el => { if (!('titulo' in el.dataset) || !S.ctx) return; const t = el.textContent.trim(); if (t) { anota(S.ctx, 'titulo', t); guardarTexto(S.ctx, 'titulo'); } else { B.soltar(S.ctx, 'titulo'); el.textContent = S.ctx.srv.titulo || S.pieza.titulo; pintarEstados(S.ctx); } });
  on('keydown', (el, e) => { const ev = el.closest('.evs,.ev');   // calendario con el teclado: M abre «Mover»; Alt y las flechas, un día antes o después
    if (ev && ev.dataset.mueve === '1' && !e.metaKey && !e.ctrlKey) {
      const d = { id: ev.dataset.id, f: ev.dataset.f, h: ev.dataset.h, t: ev.title.split(' · ')[0] };
      if (e.key.toLowerCase() === 'm') { e.preventDefault(); return abrirMover(d); }
      if (e.altKey && /^Arrow(Left|Right|Up|Down)$/.test(e.key) && d.f) { e.preventDefault(); const f = sumarDias(d.f, /Left|Up/.test(e.key) ? -1 : 1); mover(d.id, f, undefined, 'Pieza movida al ' + fecha(f)); setTimeout(() => { const n = $(`.evs[data-id="${d.id}"],.ev[data-id="${d.id}"]`); if (n) n.focus(); }, 60); return; }
    }
    if (e.key !== 'Enter' || e.isComposing) return;
    const boton = { correo: 'enviar-enlace', codigo: 'entrar-codigo', 'nuevo-esp': 'crear-espacio', 'inv-correo': 'invitar', 'inv-nombre': 'invitar' }[el.id]; if (boton) { e.preventDefault(); const b = $(`[data-act="${boton}"]`, app); if (b) b.click(); return; } if ('titulo' in el.dataset) { e.preventDefault(); el.blur(); } else if (el.id === 'chtx' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const b = $('.chin .btn.primary', app); if (b) b.click(); } });
  on('toggle', el => { if (el.classList.contains('datos') && S.pieza) store.set('datos:' + S.pieza.id, el.open); if (el.dataset.pleg) store.set('pleg:' + el.dataset.pleg, !el.open); if (el.classList.contains('eact')) store.set('actAbierta', el.open); }, true);
  // Vídeo: el minuto sigue al vídeo («Corregir aquí · 17:07», en vivo) y se recuerda por dónde ibas al volver a la ficha
  const kVid = () => S.pieza.id + ':' + S.pieza.version_actual;
  on('loadedmetadata', el => { if (mediaFicha(el) && S.vt[kVid()]) el.currentTime = S.vt[kVid()]; }, true);
  on('timeupdate', el => { if (!mediaFicha(el)) return; S.vt[kVid()] = el.currentTime; const pill = $('#min-vivo', app); if (pill) pill.textContent = mmss(el.currentTime); }, true);
  // Un vídeo que no carga dice por qué y qué hacer (casi siempre, el enlace ha caducado)
  on('error', el => { if (el.nodeName !== 'VIDEO' || !el.getAttribute('src') || (el.nextElementSibling && el.nextElementSibling.classList.contains('v-mal'))) return;
    el.insertAdjacentHTML('afterend', `<div class="v-mal" role="alert"><b>El vídeo no se ha podido cargar</b><span>Puede que el enlace haya caducado o que no haya conexión.</span><button type="button" class="btn sm" data-act="video-otra-vez">${ico('refresh')}Cargarlo otra vez</button></div>`); el.nextElementSibling._ajeno = true; }, true);
  // El botón dice siempre lo que pasa de verdad con el vídeo, también si lo para el navegador
  const sonando = el => { const m = el.nodeName === 'VIDEO' && el.closest('.estilos .media'), bt = m && m.querySelector('.play-ej'); if (!bt) return; m.classList.toggle('sonando', !el.paused); bt.setAttribute('aria-label', el.paused ? 'Reproducir el ejemplo' : 'Parar el ejemplo'); };
  on('play', sonando, true); on('pause', sonando, true);
  on('loadeddata', el => { const m = el.nextElementSibling; if (m && m.classList.contains('v-mal')) m.remove(); }, true);
  // Arrastrar una pieza a otro día
  let id = null; const dia = e => e.target.closest && e.target.closest('[data-dia],[data-col]');
  app.addEventListener('dragstart', e => { const el = e.target.closest && e.target.closest('[data-arrastra]'); if (!el) return; id = el.dataset.arrastra; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); });
  app.addEventListener('dragend', () => { id = null; $$('.soltar', app).forEach(x => x.classList.remove('soltar')); });
  app.addEventListener('dragover', e => { const c = dia(e); if (!id || !c) return; e.preventDefault(); if (!c.classList.contains('soltar')) { $$('.soltar', app).forEach(x => x.classList.remove('soltar')); c.classList.add('soltar'); } });
  app.addEventListener('drop', e => { const c = dia(e); if (!c) return; e.preventDefault(); c.classList.remove('soltar'); const pid = id || e.dataTransfer.getData('text/plain'); id = null; if (pid && c.dataset.col) moverColumna(pid, c.dataset.col); else if (pid) mover(pid, c.dataset.dia, undefined, 'Pieza movida al ' + fecha(c.dataset.dia)); });
  // Al poner el dedo en una pieza se empieza a pedir su ficha: cuando se suelta, ya está de camino
  app.addEventListener('pointerdown', e => { const a = e.target.closest && e.target.closest('a[href^="#/pieza/"],[data-act="abrir-ev"][data-abre="1"]'); if (a && S.esp) datosPieza(a.dataset.id || a.getAttribute('href').split('/')[2]).catch(() => {}); }, { passive: true });
  document.addEventListener('touchstart', () => {}, { passive: true });   // sin esto, el iPhone no enseña los estados :active
  app.addEventListener('click', e => { const sm = e.target.closest('summary'); if (sm && sm.parentNode.nodeName === 'DETAILS') { const d = sm.parentNode; d.classList.add('tocado'); setTimeout(() => d.classList.remove('tocado'), 300);
      if (d.classList.contains('tt')) { plegarTt(d.open); deslizarDebajo(d.parentNode); setTimeout(() => render(true, true), 0); } }
    const b = e.target.closest('[data-act]');
    // Vídeo de ejemplo de un estilo. En la galería está dentro de la tarjeta (un enlace): el botón no abre la ficha. 0.28.2: mientras suena, se
    // para pulsando en cualquier parte del vídeo; y en la ficha del estilo, también se pone en marcha así (Moha: «una vez reproducido no se puede pausar»)
    const md = e.target.closest('.estilos .media'), ve = md && md.querySelector('video');
    if (ve && ((b && b.dataset.act === 'estilo-play') || !ve.paused || md.closest('.det'))) {
      e.preventDefault(); e.stopPropagation();
      if (!ve.paused) { ve.pause(); return; }
      for (const o of app.querySelectorAll('.media video')) if (o !== ve && !o.paused) o.pause();
      const pr = ve.play(); if (pr && pr.catch) pr.catch(() => {});
      return; }
    if (b && app.contains(b) && b.tagName !== 'INPUT') return onClick(b, e);
    const t = e.target.closest('a.tb.on'); if (t && t.getAttribute('href') === location.hash) { e.preventDefault(); scrollTo({ top: 0, behavior: suave() }); } });
}
// Mover una pieza de día y hora (calendario): hoja con fecha y hora
function abrirMover(d) {
  const h = hoja(`<h2>Mover pieza</h2><p class="help" style="margin-top:0">${esc(d.t || '')}</p>${d.quien ? `<p class="help">${esc(d.quien)}: solo puedes cambiar su día y su hora.</p>` : ''}<div class="f2"><label class="f">Fecha<input class="inp" id="m-fecha" type="date" value="${esc(d.f || '')}"></label><label class="f">Hora<input class="inp" id="m-hora" type="time" value="${esc(d.h || '')}"></label></div>
    <div class="botonera"><button class="btn primary" id="m-ok">${ico('check')}Mover</button><button class="btn ghost" id="m-no">Cancelar</button></div>`);
  $('#m-no', h.el).onclick = h.cerrar;
  $('#m-ok', h.el).onclick = e => { const f = $('#m-fecha', h.el).value; if (!f) { toast('Elige el día', 1); return; } const hora = $('#m-hora', h.el).value; h.cerrar(); mover(d.id, f, hora === (d.h || '') ? undefined : hora, 'Pieza movida al ' + fecha(f)); };
}
// ------------------------------------------------------------------ guardar lo escrito (0.19.1)
// Cada tecla se apunta en este dispositivo (borradores.js); al salir del campo se guarda en su pieza, de uno en uno y en orden. Si
// falla, el texto se queda con «Sin guardar · Reintentar»; si en el servidor hay algo más nuevo, se enseñan los dos.
const B = crearBorradores(store);
const CAMPOS_TEXTO = ['titulo', 'idea', 'guion_gancho', 'guion_desarrollo', 'guion_cta', 'indicaciones', 'titulos', 'miniaturas'];
// Lo que no se guarda solo (tiene su botón): se apunta igual, para que no lo borre un repintado ni una recarga
const SUELTOS = { editado: 1, 'nota-ed': 1, bruto: 1, 'mini-url': 1, 'ia-espacio': 1, 'ia-yo': 1 };
const ctxSuelto = () => ({ yo: S.yo.id, esp: S.esp.id, id: '-' });
const motivo = e => e instanceof SinPermiso ? 'Sin permiso: ' + e.message : /failed to fetch|load failed|networkerror|network request|abort|no contesta/i.test(String(e && e.message || e)) ? 'Sin conexión con el servidor' : (e && e.message) || String(e);
const enVuelo = new Map(), lentos = new Set();   // campos guardándose ahora (o esperando su turno): «pieza:campo» → qué se está guardando
const anota = (ctx, campo, v) => B.anotar(ctx, campo, v, ctx.srv[campo], (enVuelo.get(ctx.id + ':' + campo) || []).some(x => !igual(x, v)));   // solo si lo que va de camino es otra cosa
const colas = new Map();   // una por pieza
function enCola(id, fn) { const p = (colas.get(id) || Promise.resolve()).then(fn, fn); colas.set(id, p); p.finally(() => { if (colas.get(id) === p) colas.delete(id); }).catch(() => {}); return p; }
async function guardadosEnMarcha() { if (colas.size) await Promise.allSettled([...colas.values()]); }
async function conLimite(fn, ms = 15000) {   // una red colgada también es «sin guardar»; se corta la petición para que no llegue tarde
  const c = new AbortController(); let t; const corte = new Promise((_, mal) => { t = setTimeout(() => { c.abort(); mal(new Error('El servidor no contesta')); }, ms); });
  try { return await Promise.race([fn(c.signal), corte]); } finally { clearTimeout(t); }
}
function guardarTexto(ctx, campo) {
  const k = ctx.id + ':' + campo, d = B.leer(ctx, campo), desde = Date.now(); if (!d) { pintarEstados(ctx); return Promise.resolve(true); }   // nada que guardar: ni cola ni aviso
  const q = enVuelo.get(k) || [], v = [d.v]; enVuelo.set(k, [...q, v[0]]);
  const aviso = setTimeout(() => { lentos.add(k); pintarEstados(ctx); }, 4000);   // sin esperar a los 15 s
  const p = enCola(ctx.id, () => guardarTextoYa(ctx, campo, desde)), fin = () => { clearTimeout(aviso); const x = [...(enVuelo.get(k) || [])]; x.splice(x.indexOf(v[0]), 1); if (x.length) enVuelo.set(k, x); else { enVuelo.delete(k); lentos.delete(k); } pintarEstados(ctx); };
  p.then(fin, fin); return p;
}
async function guardarTextoYa(ctx, campo, desde) {
    const d = B.leer(ctx, campo), aqui = () => S.ctx && S.ctx.id === ctx.id && vistaActual() === 'pieza'; if (!d || d.choque) { pintarEstados(ctx); return !d; }
    let bien = false, mandado = false;
    try {
      if (cortada && desde < tCorte) throw new SinRed();   // ya se sabe que no hay red desde que se puso a la cola
      const q = await conLimite(senal => datos.guardarCampoTexto(ctx.id, campo, [d.base, ...(d.duda || [])], d.v, senal, () => { mandado = true; }));   // comprueba y guarda a la vez (parte 25)
      const otro = 'choque' in q ? { hay: q.choque } : null;
      const junto = otro && B.unir(ctx, campo, otro.hay);   // 0.22.0: solo había cambiado el ordenador (el enlace de Drive): se juntan y se guarda
      if (junto) { ctx.srv[campo] = otro.hay; if (S.pieza && S.pieza.id === ctx.id) S.pieza[campo] = junto.v; return guardarTextoYa(ctx, campo, desde); }
      if (otro) { B.choque(ctx, campo, otro.hay); mem.tocar('pieza:' + ctx.id, p => ({ ...p, [campo]: otro.hay })); }
      else {
        bien = true; ctx.srv[campo] = d.v; if (S.ctx && S.ctx.id === ctx.id) S.ctx.srv[campo] = d.v; B.guardado(ctx, campo, d.v);
        if (S.esp && S.esp.id === ctx.esp) { mem.tocar('pieza:' + ctx.id, p => ({ ...p, [campo]: d.v })); if (S.piezas !== S.compuestas) S.base = S.piezas; ponerPiezas(S.base.map(x => x.id === ctx.id ? { ...x, [campo]: d.v } : x)); guardarFoto(); }   // lo que se estuviera pidiendo ya es viejo: la memoria lo vuelve a pedir
        toast('Guardado');
      }
    } catch (e) {
      console.warn(e); if (mandado) B.duda(ctx, campo, d.v);
      const h = B.leer(ctx, campo); if (h && igual(h.v, h.base) && !h.choque) { if (h.duda) B.fallo(ctx, campo, motivo(e)); else B.soltar(ctx, campo); pintarEstados(ctx); render(true, true); return true; }   // se deshizo: está como en el servidor. Si no se sabe si llegó lo de antes, se comprueba al volver la red, sin avisar de nada
      B.fallo(ctx, campo, motivo(e)); toast(aqui() ? `Sin guardar: ${motivo(e).toLowerCase()}. El texto sigue aquí.` : `Lo último que has escrito en «${(S.piezas.find(x => x.id === ctx.id) || {}).titulo || 'la otra pieza'}» está sin guardar: se queda en este dispositivo.`, 1); }
    pintarEstados(ctx);
    render(true, true);
    return bien;
}
// Las indicaciones que hay que mandar AHORA: lo escrito y sin guardar o, si no hay nada a medias, lo que tiene el servidor (no lo que
// había al pintar la ficha). Si otra persona las ha cambiado mientras se escribía, no se manda: se enseñan las dos.
async function indicacionesAlDia(ctx) {
  await guardadosEnMarcha();
  const d = B.leer(ctx, 'indicaciones'), hay = await conLimite(s => datos.leerCampo(ctx.id, 'indicaciones', s));
  if (!d) return hay || '';
  if (!igual(hay, d.base) && !igual(hay, d.v)) { B.choque(ctx, 'indicaciones', hay); mem.tocar('pieza:' + ctx.id, p => ({ ...p, indicaciones: hay })); pintarEstados(ctx); }
  if ((B.leer(ctx, 'indicaciones') || {}).choque) throw new Error('Las indicaciones han cambiado mientras escribías: elige cuál se queda y vuelve a mandarla');
  return d.v || '';
}
// Los que no son de texto (fase, canal, fecha, redes…): se ven al elegir y, si el servidor dice que no, vuelven a lo que había
function guardarCampo(ctx, campo, valor) {
  const v = ['fecha', 'hora', 'canal_id', 'estilo'].includes(campo) ? (valor || null) : valor;
  return alMomento(ctx.id, p => ({ ...p, [campo]: v }), campo === 'fecha' ? s => datos.moverPieza(ctx.id, v, undefined, s) : campo === 'hora' ? s => datos.moverPieza(ctx.id, undefined, v, s) : s => datos.actualizarPieza(ctx.id, { [campo]: valor }, s), { campos: [campo], reintenta: () => guardarCampo(ctx, campo, valor) }).then(si => { if (si) toast('Guardado'); return si; });
}
// 0.25.0 · dónde está ya subida. Con todas las redes, publicada; sin ninguna, vuelve a «Listo». Con alguna, la fase no cambia
const subidaEn = p => (p.fase === 'publicado' && !(p.subido || []).length ? [...(p.redes || [])] : (p.subido || []));
const casillasSubida = p => `<div class="ya-subida"><span class="ya-subida-t">Ya subida en</span><div class="redes">${p.redes.map(r => `<label>${redIco(r)}<input type="checkbox" data-subida="${esc(r)}" ${subidaEn(p).includes(r) ? 'checked' : ''}>${esc(nombreRed(r))}</label>`).join('')}</div></div>`;
// Siempre desde lo guardado más lo que se acaba de tocar, nunca leyendo las casillas de la pantalla. `redes`: si lo que cambia son sus redes
function guardarSubida(p, subido, redes) {
  const rs = redes || p.redes || [], s = subido.filter(r => rs.includes(r)), todas = s.length > 0 && rs.every(r => s.includes(r));
  const c = { subido: s, fase: todas ? 'publicado' : !s.length && p.fase === 'publicado' ? 'listo' : p.fase, ...(redes ? { redes } : {}) }, antes = Object.fromEntries(Object.keys(c).map(k => [k, p[k]]));
  const poner = v => alMomento(p.id, x => ({ ...x, ...v }), () => datos.actualizarPieza(p.id, v), { campos: Object.keys(v) });
  return poner(c).then(si => { if (si) { if (c.fase === 'publicado' && p.fase !== 'publicado') toast('Subida en todas: publicada', 0, { txt: 'Deshacer', fn: () => poner(antes) }); else toast('Guardado'); } return si; });
}
const verValor = v => Array.isArray(v) ? v.map(x => (x.elegido || x.elegida ? '• ' : '– ') + (x.texto || x.nota || x.url || 'sin texto')).join('\n') || 'Nada' : v || 'Vacío';
function estadoHtml(campo, d, lento) {
  if (lento && !d.choque) return `<div class="est-campo" data-est="${campo}" role="status"><span>Sin guardar todavía: la conexión no contesta. El texto se queda aquí.</span></div>`;
  if (d.choque) return `<div class="est-campo choque" data-est="${campo}" role="alert"><b>Ha cambiado mientras escribías</b><p class="help">Hay otra versión guardada. No se ha tocado ninguna de las dos: elige cuál se queda.</p>
    <div class="dos"><div><span class="et">Lo tuyo</span><div class="texto">${esc(verValor(d.v))}</div><button type="button" class="btn sm primary" data-act="campo-elegir" data-c="${campo}" data-q="mio">Quedarme con lo mío</button></div>
    <div><span class="et">Lo guardado</span><div class="texto">${esc(verValor(d.choque.servidor))}</div><button type="button" class="btn sm" data-act="campo-elegir" data-c="${campo}" data-q="servidor">Usar lo guardado</button></div></div></div>`;
  return `<div class="est-campo" data-est="${campo}" role="status"><span>Sin guardar${d.error && !/^Sin conexi/.test(d.error) ? ': ' + esc(d.error) : ''}</span> · <button type="button" class="enl" data-act="campo-reintentar" data-c="${campo}">Reintentar</button></div>`;
}
// Debajo de cada campo con algo sin guardar (mientras se está guardando o escribiendo por primera vez, nada)
function pintarEstados(ctx) {
  if (!ctx || !S.ctx || S.ctx.id !== ctx.id || vistaActual() !== 'pieza') return; const app = $('#app');
  for (const c of CAMPOS_TEXTO) {
    const d = B.leer(ctx, c), el = c === 'titulo' ? $('[data-titulo]', app) : c === 'titulos' ? $('.paquete .tits', app) : c === 'miniaturas' ? $('.paquete .minis', app) : $(`[data-campo="${c}"]`, app);
    const toca = d && el && !(igual(d.v, d.base) && !d.choque) && (d.choque || d.error || lentos.has(ctx.id + ':' + c) || (!colas.has(ctx.id) && document.activeElement !== el && !el.contains(document.activeElement))), html = toca ? estadoHtml(c, d, lentos.has(ctx.id + ':' + c)) : '', hay = $$(`[data-est="${c}"]`, app), ancla = el && (el.closest('label') || el);
    if (hay.length === 1 && html && hay[0]._html === html && hay[0].previousElementSibling === ancla) continue;
    hay.forEach(x => x.remove()); if (!toca) continue;
    ancla.insertAdjacentHTML('afterend', html); const n = ancla.nextElementSibling; n._ajeno = true; n._html = html;   // aparte del HTML de la ficha: el repintado no lo toca
  }
}
const ponerCampo = (campo, v) => { mem.tocar('pieza:' + S.ctx.id, p => ({ ...p, [campo]: v })); return render(true); };   // el valor elegido, en pantalla
// Los que tienen su botón: lo apuntado vuelve a la caja al pintar (P2 y P4)
function ponerSueltos(app, ctxPieza) {
  for (const c of Object.keys(SUELTOS)) {
    const el = $('#' + c, app); if (!el || el.disabled || el._puesto === el.defaultValue) continue; const ctx = c.startsWith('ia-') ? ctxSuelto() : ctxPieza; if (!ctx) continue; el._puesto = el.defaultValue;   // otra vez solo si lo guardado ha cambiado
    if (el.nextElementSibling && el.nextElementSibling._ajeno) el.nextElementSibling.remove();
    const base = el.defaultValue || '', d = B.leer(ctx, c); if (!d) continue;
    const v = B.ver(ctx, c, base), n = B.leer(ctx, c); el.value = v; if (n && n.choque) { el.insertAdjacentHTML('afterend', estadoHtml(c, n)); el.nextElementSibling._ajeno = true; } const det = v !== base && el.closest('details'); if (det) det.open = true;
  }
}
// Lo que se perdería al salir: textos sin guardar, y correcciones y mensajes escritos y sin mandar
function aMedias(yo) {
  if (B.lista(yo).some(x => x.d.choque || !igual(x.d.v, x.d.base))) return true; const con = v => Array.isArray(v) ? v.some(c => (c.texto || '').trim()) : !!String(v || '').trim();
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; if ((k.startsWith(`estudio-corr:${yo}:`) || k.startsWith(`estudio-chat:${yo}:`)) && con(store.get(k.slice(8), null))) return true; } } catch (e) { /* da igual */ }
  return false;
}
const soltarSueltos = (ctx, ...cs) => cs.forEach(c => { B.soltar(ctx, c); const el = $('#' + c); if (el) { if (c.startsWith('ia-')) el.defaultValue = el.value; else el.value = el.defaultValue; } });
const vaciar = sel => $$(sel).forEach(el => { if (el.tagName === 'SELECT') el.selectedIndex = 0; else el.value = ''; });   // ya enviado
// El chat: el mensaje sale al momento («Enviando…») y la caja se vacía; si no llega, el mensaje vuelve a la caja
function mandarChat(b, clave, fn, aClaude, idPieza) {
  const t = $('#chtx'), txt = t.value.trim(); if (!txt) return t.focus();
  t.value = ''; crece(t); store.del(clave); t.focus();
  // cada mensaje lleva su identificador; si se repite el mismo texto tras un corte, va con el mismo y no se guarda dos veces
  const kEnvio = clave.replace(/^chat:/, 'envio:'), otro = store.get(kEnvio, null), n = sesionN, mid = otro && otro.t === txt && otro.c === !!aClaude ? otro.id : crypto.randomUUID ? crypto.randomUUID() : undefined;
  store.set(kEnvio, { t: txt, c: !!aClaude, id: mid }); const llego = ms => !!mid && (ms || []).some(m => m.id === mid && !m.enviando), hecho = () => { if ((store.get(kEnvio, null) || {}).id === mid) store.del(kEnvio); };
  const msg = { id: mid || 'env-' + idCorto(), autor_id: S.yo.id, pieza_id: idPieza || null, texto: txt, creado: new Date().toISOString(), a_claude: !!aClaude, claude_estado: aClaude ? 'pendiente' : null, enviando: true };
  const vuelve = () => { const c = $('#chtx'), esta = c && c.dataset.k === clave, ahora = (esta ? c.value : store.get(clave, '')).trim(), v = [txt, ahora].filter(Boolean).join('\n'); store.set(clave, v); if (esta) c.value = v; };
  if (idPieza) {
    return alMomento(idPieza, p => p.mensajes && !p.mensajes.some(m => m.id === msg.id) ? { ...p, mensajes: [...p.mensajes, msg] } : p, () => fn(txt, mid), { alFallar: vuelve, esta: p => llego(p.mensajes) }).then(si => { if (si) hecho(); return si; });
  }
  return (async () => {
    mem.tocar('chat', ms => [...ms, msg]); render(true);
    trabajando++; try { await conLimite(() => fn(txt, mid)); }
    catch (e) {
      console.warn(e); if (n !== sesionN) return; mem.tocar('chat', ms => ms.filter(m => m !== msg));
      if (deRed(e)) await conLimite(() => mem.refrescar(/^chat$/), 6000).catch(() => {});   // se perdió la respuesta: ¿ha llegado?
      if (n !== sesionN) return; if (llego(mem.ver('chat'))) { hecho(); render(true, true); return; }
      vuelve(); toast(`No se ha enviado: ${motivo(e).toLowerCase()}`, 1); render(true); return; } finally { trabajando--; }
    if (n !== sesionN) return; hecho(); await mem.refrescar(/^chat$/); render(true, true);
  })();
}
async function onChange(s) {
  const a = s.dataset.actChange, id = S.pieza && S.pieza.id;
  const enCola = ['pedido', 'corregir', 'espera', 'dudas', 'error'].includes((S.pieza || {}).editar);
  if (a === 'asignar' && enCola && !(s.value.startsWith('auto:') || s.value === 'claude')) {
    if (!(await preguntar('Está en la cola del editor automático. Si la pasas a una persona (o a nadie), sale de la cola. ¿Seguro?', 'Sí, sacarla de la cola'))) { s.value = valorEditor(S.pieza); return; }
  }
  const vuelve = () => { const o = [...s.options].find(x => x.defaultSelected) || s.options[0]; if (o) s.value = o.value; };   // si falla, el desplegable no se queda diciendo lo que no es
  const elegido = s.value;
  if (a === 'asignar') return accion(null, () => datos.asignar(id, elegido || null), s.value.startsWith('auto:') || s.value === 'claude' ? 'La edita ' + s.selectedOptions[0].textContent.replace(/^Mi /, 'tu ').replace(/^El /, 'el ')
    : s.value === (S.yo && S.yo.id) ? 'La editas tú' : s.value ? 'La edita ' + ((persona(s.value) || {}).nombre || '') + ' a mano' : 'Sin asignar', { alFallar: vuelve, hecho: hechoEn(id, p => valorEditor(p) === elegido) });
  if (a === 'rol' && s.value === 'dueno') { const m = S.miembros.find(x => x.id === s.dataset.id) || {}; if (!(await preguntar(`¿Hacer dueño a ${m.nombre || 'esta persona'}? Podrá hacer lo mismo que tú: aprobar, borrar, cambiar permisos y quitar a personas (también a ti).`, 'Hacer dueño', true))) return vuelve(); }
  if (a === 'rol') return accion(null, () => datos.cambiarRol(S.esp.id, s.dataset.id, s.value), 'Rol cambiado', vuelve);
  if (a === 'espacio') { const va = s.value; s.disabled = true; if (await cambiarEspacio(va)) return render(); s.disabled = false; s.value = S.esp.id; return; }   // 0.19.1 (R3)
  if (a === 'm-cta') { store.set('m-cta:' + S.esp.id, s.value); return render(true); }
}
// Lo que contesta el servicio de cuentas, en español y diciendo qué hacer
function errorDeEntrada(e) {
  const m = String(e && e.message || e); if (e instanceof SinRed) return 'Sin conexión: comprueba la red y vuelve a pulsar.';
  const seg = (m.match(/after (\d+) seconds?/i) || [])[1];
  if (seg) return `Acabas de pedir uno: espera ${seg} segundos para pedir otro.`;
  if (/rate limit|too many/i.test(m)) return 'Se han pedido demasiados códigos. Espera unos minutos y vuelve a intentarlo.';
  if (/expired|invalid.*(token|otp)|token.*invalid/i.test(m)) return 'Ese código no vale o ha caducado: pide otro.';
  if (/signups? not allowed|not authorized|user not found|not allowed/i.test(m)) return 'Ese correo no tiene acceso. Pide que te inviten con ese mismo correo.';
  if (/email.*(invalid|format)|validate email/i.test(m)) return 'Ese correo no parece válido.';
  return /[áéíóúñ¿¡]|\b(correo|código|cuenta|no|está|pide|entrar)\b/i.test(m) && !/\b(the|is|not|error|failed|unable)\b/i.test(m) ? m : 'No se ha podido. Vuelve a intentarlo en un momento.';
}
async function onClick(b) {
  const a = b.dataset.act, id = S.pieza && S.pieza.id;
  switch (a) {
    case 'estilo-play': return;   // lo hace app.onclick (necesita el evento para no abrir la tarjeta)
    case 'ir-a-espacio': b.disabled = true; if (await cambiarEspacio(b.dataset.id)) return render(); b.disabled = false; return;
    case 'campo-reintentar': return guardarTexto(S.ctx, b.dataset.c);
    case 'campo-elegir': {
      const c = b.dataset.c, ia = c.startsWith('ia-'), ctx = ia ? ctxSuelto() : S.ctx, d = B.leer(ctx, c); if (!d || !d.choque) return;
      const caja = b.closest('.est-campo');
      if (b.dataset.q === 'mio') { B.mio(ctx, c); if (ia) { if (caja) caja.remove(); return; } S.ctx.srv[c] = d.choque.servidor; return guardarTexto(ctx, c); }
      B.soltar(ctx, c); if (ia) { const el = $('#' + c); if (el) el.value = d.choque.servidor; if (caja) caja.remove(); return; }
      S.ctx.srv[c] = d.choque.servidor; ponerCampo(c, d.choque.servidor); return pintarEstados(ctx);
    }
    case 'atras': return entrada > sesionS.get('primera', 1) ? history.back() : go('#/');   // la primera pantalla de esta visita no tiene «atrás»: al inicio
    case 'tablero-mas': S.mas = { ...(S.mas || {}), [b.dataset.id]: ((S.mas || {})[b.dataset.id] || 20) + 60 }; return render(true);
    case 'textos-reintentar': { const soltar = ocupar(b, 'Guardando…'); await Promise.allSettled(textosSinGuardar().filter(x => !x.d.choque).map(x => guardarTexto(ctxDeTexto(x.id, x.campo, x.d), x.campo))); soltar(); return render(true); }
    case 'ir-col': S.irCol = b.dataset.id; return;   // el enlace lleva al tablero; al pintarlo, a su columna
    case 'ir-semana': S.cal = { modo: 'semana', ref: hoyIso() }; return;
    case 'ejemplo': { const t = $('#chtx'); if (!t) return; t.value = b.textContent.trim(); store.set(t.dataset.k, t.value); crece(t); t.focus(); t.setSelectionRange(t.value.length, t.value.length); return; }
    case 'pasos-ok': store.set(`pasos:${S.yo.id}:${S.esp.id}`, true); return render(true);
    case 'mi-nombre': return hojaTexto('Tu nombre', 'Es el que ven los demás en las piezas y en el chat.', S.yo.nombre, async v => { S.yo = { ...S.yo, nombre: await datos.cambiarNombre(v) }; }, 'Nombre guardado');
    case 'nombre-espacio': return hojaTexto('Nombre del espacio', 'Lo ve todo el equipo.', S.esp.nombre, async v => { await datos.guardarEspacio(S.esp.id, { nombre: v }); S.esp.nombre = v; const e = S.espacios.find(x => x.id === S.esp.id); if (e) e.nombre = v; }, 'Nombre guardado');
    case 'copiar-invitacion': { const m = S.miembros.find(x => x.id === b.dataset.id); if (m) hojaInvitacion(m.email, m.rol); return; }
    case 'pieza-recuperar': return accion(b, () => datos.sacarDePapelera(b.dataset.id), 'Pieza recuperada');
    case 'video-otra-vez': { mem.olvidar(/^(previa:|ejemplos$)/); firmas.clear(); if (datos.olvidarFirmas) datos.olvidarFirmas(); $$('.v-mal').forEach(x => x.remove()); await render(true); $$('video').forEach(v => { if (v.error) v.load(); }); return; }
    case 'sin-valor': { const el = $('#' + b.dataset.de) || $(`[data-campo="${b.dataset.de}"]`); if (el && el.value) { el.value = ''; for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); } return; }
    case 'texto-abrir': store.set('tab:' + b.dataset.id, b.dataset.t); return go('#/pieza/' + b.dataset.id);
    case 'texto-descartar': if (await preguntar('¿Descartar lo que escribiste en esa pieza?', 'Descartar', true)) { textosSinGuardar().filter(x => x.id === b.dataset.id).forEach(x => B.soltar({ yo: S.yo.id, esp: S.esp.id, id: x.id }, x.campo)); render(true); } return;
    case 'instalar-editor': S.abreEditor = true; go('#/ajustes'); setTimeout(() => { S.abreEditor = false; const d = $('.mi-editor'); if (d) { d.open = true; d.scrollIntoView({ block: 'start', behavior: suave() }); } }, 250); return;
    case 'reintentar': { const soltar = ocupar(b); if (!S.yo || !S.esp) await arrancar().catch(e => { console.warn(e); errorInicio(e); }); else { await alDia(); await render(true); } soltar(); return; }
    case 'carr-pedir': return accionQuieta(b, () => datos.pedirCarruseles(id), 'Pedido: el editor propondrá los carruseles');
    case 'carr-descartar': if (!(await preguntar('¿Descartar estas propuestas de carruseles?', 'Descartar'))) return; store.del('carr:' + b.dataset.id); return accionQuieta(b, () => datos.descartarCarruseles(b.dataset.id), 'Propuestas descartadas');
    case 'carr-quitar': {   // quitar una diapositiva de una propuesta (se guarda en este navegador hasta hacerlo)
      const pet = S.petCarr; if (!pet) return; const i = +b.dataset.i, k = +b.dataset.k, st = carrEdit(pet), c = carrDe(pet, i);
      if (c.diapos.length <= 2) return; st[i] = { ...(st[i] || {}), diapos: c.diapos.filter((_, x) => x !== k) }; store.set('carr:' + pet.id, st); return render(true);
    }
    case 'carr-restaurar': { const pet = S.petCarr; if (!pet) return; const st = carrEdit(pet); const on = (st[+b.dataset.i] || {}).on; st[+b.dataset.i] = on != null ? { on } : {}; store.set('carr:' + pet.id, st); return render(true); }
    case 'carr-hacer': {
      const pet = S.petCarr; if (!pet) return;
      const el = pet.propuestas.map((x, i) => ({ i, x, c: carrDe(pet, i) })).filter(x => x.c.on && !x.x.rechazada);   // las descartadas, nunca
      if (!el.length) { toast('Marca al menos un carrusel', 1); return; }
      const hs = el.map(x => x.c.hueco).filter(Boolean); if (new Set(hs).size !== hs.length) { toast('Has elegido el mismo hueco para dos carruseles', 1); return; }
      const elegidas = el.map(({ i, c }) => ({ i, titulo: c.titulo.trim(), pie: c.pie.trim(), diapos: c.diapos.map(d => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))), ...(c.hueco ? { hueco: c.hueco } : {}) }));
      return accionQuieta(b, async () => { const r = await datos.elegirCarruseles(pet.id, elegidas, null); store.del('carr:' + pet.id); return r; },
        `${el.length} ${el.length === 1 ? 'carrusel, a la cola' : 'carruseles, a la cola'} del editor automático: los monta y los tendrás «Para revisar»`);
    }
    case 'carr-rehacer': {   // 0.19.0 · un carrusel parado: a texto en negro (sin fotos) o volver a intentarlo
      const negro = !!b.dataset.negro;
      if (negro && !(await preguntar('¿Hacerlo en texto negro? Cada diapositiva pasa a título (lo de arriba) y texto (lo de abajo), sin fotos.', 'Hacerlo en texto negro'))) return;
      return accionQuieta(b, () => datos.rehacerCarrusel(id, negro), negro ? 'Pasado a texto en negro: se monta en cuanto le toque' : 'Otra vez en la cola del editor automático');
    }
    case 'carr-mover': { const t = b.parentNode.querySelector('.carr-tira'); if (t) t.scrollBy({ left: (+b.dataset.n) * t.clientWidth * 0.9, behavior: suave() }); return; }
    case 'carr-copiar-pie': { const t = (S.pieza && S.pieza.carrusel && S.pieza.carrusel.pie) || ''; try { await navigator.clipboard.writeText(t); toast('Texto copiado'); } catch (e) { toast('No se ha podido copiar', 1); } return; }
    // 0.21.0 · desde «Editor»: a sus propuestas en la ficha, o pedirlas otra vez
    case 'pet-elegir': { store.set('tab:' + b.dataset.id, 'edicion'); go('#/pieza/' + b.dataset.id); const n = b.dataset.t === 'clip' ? 0 : 1;
      for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 100)); if (vistaActual() !== 'pieza') return; const d = $$('.blk.sacar .sacar-sub')[n] || $('.blk.sacar'); if (d) { d.scrollIntoView({ block: 'start', behavior: suave() }); return; } } return; }
    case 'pet-quitar': return accionQuieta(b, () => b.dataset.t === 'clip' ? datos.descartarClips(b.dataset.id) : datos.descartarCarruseles(b.dataset.id), 'Quitado');
    case 'pet-otros': return accionQuieta(b, async () => { const c = b.dataset.t === 'clip'; await (c ? datos.descartarClips(b.dataset.id) : datos.descartarCarruseles(b.dataset.id)); return c ? datos.pedirClips(b.dataset.pieza) : datos.pedirCarruseles(b.dataset.pieza); }, 'Pedido: el editor buscará otros');
    case 'pet-reintentar': return accionQuieta(b, () => b.dataset.t === 'clip' ? datos.pedirClips(b.dataset.id) : datos.pedirCarruseles(b.dataset.id), 'Pedido otra vez');
    case 'clips-pedir': return accionQuieta(b, () => datos.pedirClips(id), 'Pedido: el editor buscará los mejores momentos');
    case 'clips-descartar': if (!(await preguntar('¿Descartar estas propuestas?', 'Descartar'))) return; store.del('clip:' + b.dataset.id); return accionQuieta(b, () => datos.descartarClips(b.dataset.id), 'Propuestas descartadas');
    case 'clips-hacer': {
      const pet = S.petClips; if (!pet) return;
      const idx = $$('[data-clip-i]').filter(x => x.checked).map(x => +x.dataset.clipI);
      if (!idx.length) { toast('Marca al menos un clip', 1); return; }
      const tits = idx.map(i => ($(`[data-clip-tit="${i}"]`) || {}).value || '');
      const gps = idx.map(i => { const g = $(`[data-clip-gp="${i}"]`); return g ? g.value.trim() : null; });   // vacío = sin texto en pantalla; null = el propuesto
      const canalClips = ($('#clips-canal') || {}).value || null, fms = idx.map(i => ($(`[data-clip-formato="${i}"]:checked`) || {}).value || ''); let mal = 0;
      await accionQuieta(b, async () => { const r = await datos.elegirClips(pet.id, idx, tits, canalClips, gps); store.del('clip:' + pet.id);
        const ids = (r && r.clips) || [];   // el formato, en cada clip ya creado; sus indicaciones ya no dicen cómo se ve (lo dice el formato)
        await Promise.all(ids.map((c, k) => fms[k] ? datos.leerCampo(c, 'indicaciones').catch(() => null).then(t => datos.actualizarPieza(c, { estilo: fms[k], ...(t ? { indicaciones: t.replace(' En vertical, con subtítulos grandes.', '') } : {}) })).catch(() => { mal++; }) : null)); return r; }, `${idx.length} ${idx.length === 1 ? 'clip, a la cola' : 'clips, a la cola'} del editor automático`);
      if (mal) toast('Los clips están en la cola, pero no se ha podido poner el formato de alguno: elígelo en su ficha', 1); return;
    }
    case 'clip-ver': {   // 0.19.0: los tramos, en el orden del montaje, en el vídeo de la ficha (salta de uno a otro y para al final)
      const v = $('#vv') || $('#vp');
      const ts = String(b.dataset.tramos || `${b.dataset.desde}-${b.dataset.hasta}`).split(',').map(x => x.split('-').map(Number)).filter(t => t.length === 2 && t[1] > t[0]);
      if (!ts.length) return;
      if (!v) { toast(`Con la vista de Drive no se puede saltar: ve al ${ts.map(t => mmss(t[0])).join(', luego al ')}`, 1); return; }
      if (v._parar) v.removeEventListener('timeupdate', v._parar);
      if (v._soltar) v.removeEventListener('pause', v._soltar);
      if (v._mira) v.removeEventListener('seeking', v._mira);
      let k = 0; alSegundo(v, ts[0][0]);
      const soltar = () => { if (v._parar) v.removeEventListener('timeupdate', v._parar); v.removeEventListener('pause', v._soltar); v.removeEventListener('seeking', v._mira); v._parar = v._soltar = v._mira = null; };
      let saltando = true;   // los saltos que hace «Ver» no cuentan como que lo has movido tú
      v._parar = () => { saltando = false; if (v.currentTime < ts[k][1]) return; k += 1; if (k < ts.length) { saltando = true; v.currentTime = ts[k][0]; return; } soltar(); v.pause(); };
      v._soltar = () => { if (k < ts.length) soltar(); };
      v._mira = () => { if (!saltando) soltar(); };
      v.addEventListener('timeupdate', v._parar); v.addEventListener('pause', v._soltar); v.addEventListener('seeking', v._mira); v.play().catch(() => {}); v.scrollIntoView({ block: 'nearest', behavior: suave() });
      return;
    }
    case 'prop-rechazar': {   // «No me convence»
      const t = b.dataset.tipo, i = +b.dataset.i, motivo = (($$(`input[name="nmc-${t}-${i}"]`).find(x => x.checked)) || {}).value || 'otro';
      const nota = (($(`[data-nmc-nota="${t}-${i}"]`) || {}).value || '').trim();
      return accionQuieta(b, () => datos.rechazarPropuesta(t, b.dataset.id, i, motivo, nota), 'Descartada: se tendrá en cuenta la próxima vez');
    }
    case 'buscar-otros': {   // descarta estas y pide otras (con lo que no te convenció, ya guardado)
      if (!(await preguntar(b.dataset.tipo === 'clip' ? '¿Buscar otros clips? Estas propuestas se descartan.' : '¿Buscar otros carruseles? Estas propuestas se descartan.', 'Buscar otros'))) return;
      const esClip = b.dataset.tipo === 'clip';
      store.del((esClip ? 'clip:' : 'carr:') + b.dataset.id);
      return accionQuieta(b, async () => { await (esClip ? datos.descartarClips(b.dataset.id) : datos.descartarCarruseles(b.dataset.id)); return esClip ? datos.pedirClips(id) : datos.pedirCarruseles(id); },
        'Pedido: el editor buscará otros');
    }
    case 'tit-add': case 'tit-quitar': case 'mini-quitar': case 'mini-enlace': return guardarPaquete(a, b);
    case 'entrar-como': await datos.entrarComo(b.dataset.id); location.hash = '#/'; return arrancar();
    case 'enviar-enlace': { const c = $('#correo').value.trim(), mal = t => { const x = $('#correo-mal'); x.textContent = t; x.hidden = !t; };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) { mal(c ? 'Ese correo no parece completo.' : 'Escribe tu correo.'); return $('#correo').focus(); }
      mal(''); const soltar = ocupar(b);
      try { await datos.entrar(c); store.set('correo-entrar', c); store.set('codigo-pedido', true); $('#paso-codigo').hidden = false;
        $('#enviado').textContent = `Te hemos mandado un código a ${c}. Si no llega en un minuto, mira en el correo no deseado.`; $('#codigo').focus(); }
      catch (e) { console.warn(e); mal(errorDeEntrada(e)); } soltar(); return; }
    case 'entrar-codigo': { const c = $('#correo').value.trim(), k = $('#codigo').value.replace(/\D/g, ''), mal = t => { const x = $('#codigo-mal'); x.textContent = t; x.hidden = !t; };
      if (!c) { mal('Falta tu correo, arriba.'); return $('#correo').focus(); } if (k.length < 6) { mal('Escribe el código entero.'); return $('#codigo').focus(); }
      mal(''); const soltar = ocupar(b, 'Entrando…');
      try { await datos.verificarCodigo(c, k); } catch (e) { console.warn(e); mal(errorDeEntrada(e)); soltar(); return; }
      store.del('codigo-pedido'); S.caducada = false; await arrancar().catch(e => { console.warn(e); errorInicio(e); }); soltar(); return; }
    case 'cambiar-usuario': case 'salir': soltarCursor(); await Promise.race([guardadosEnMarcha(), new Promise(z => setTimeout(z, 2500))]);   // con la red colgada no se espera: se pregunta
      if (S.yo && aMedias(S.yo.id) && !(await preguntar('Hay texto sin guardar o sin mandar en este dispositivo. Si sales, se pierde. ¿Salir?', 'Salir y perderlo', true))) return;
      ocupar(b, 'Saliendo…'); await datos.salir(); vaciarTodo(); location.hash = '#/'; return arrancar();
    case 'reiniciar': if (await preguntar('¿Borrar los cambios y volver a los datos de prueba del principio?', 'Reiniciar', true)) { datos.reiniciarDemo(); Object.keys(localStorage).filter(k => /^estudio-(corr|chat):/.test(k)).forEach(k => localStorage.removeItem(k)); toast('Datos de prueba reiniciados'); return arrancar(); } return;
    case 'crear-espacio': { const n = $('#nuevo-esp').value; return accion(b, async () => { await datos.crearEspacio(n); await arrancar(); }, 'Espacio creado'); }
    case 'nueva': return abrirNueva();
    case 'tema': store.set('tema', b.dataset.t); const d = b.dataset.t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : b.dataset.t; cambiarTema(d); return render(true);
    case 'cola-mover': {   // 0.13.5: pieza a pieza (parte 19); se queda donde estaba
      return accion(b, async () => { const r = await datos.moverEnCola(b.dataset.id, b.dataset.a); toast(r && r.posicion ? `Ahora es la ${r.posicion}.ª de ${r.total}: se sigue en la próxima edición` : 'Orden guardado'); });
    }
    case 'mandar-editar': if (S.pieza && !faseAntes(S.pieza.fase, 'para_revisar') && !(await preguntar('Vuelve a edición. ¿Seguir?', 'Mandar a editar'))) return;
      { const ctx = S.ctx, estilo = ($('#estilo-ed') || {}).value || null, conInd = !!$('#ind-ed');   // se lee ya: mientras se espera a los guardados se puede abrir otra pieza
        return accion(b, async () => { const ind = conInd ? await indicacionesAlDia(ctx) : null; await datos.mandarAEditar(id, { estilo, indicaciones: ind }); if (ind != null) { ctx.srv.indicaciones = ind; B.guardado(ctx, 'indicaciones', ind); } }, 'Mandada a editar: entra en la cola', { hecho: hechoEn(id, p => ['pedido', 'espera', 'editando'].includes(p.editar)) }); }
    case 'parar-edicion': if (await preguntar('¿Parar la edición? Se para en unos segundos y lo que llevaba hecho se pierde. El vídeo, tus indicaciones y las correcciones se quedan.', 'Sí, pararla', true)) return accion(b, () => datos.cancelarEdicion(id), 'Edición cancelada'); return;
    case 'cancelar-edicion': if (await preguntar('¿Quitar esta pieza de la cola del editor?', 'Quitar')) return accion(b, () => datos.cancelarEdicion(id), 'Quitada de la cola'); return;
    case 'lec-tam': store.set('lec-tam', Math.min(TAMANOS_LEC.length - 1, Math.max(0, store.get('lec-tam', 1) + Number(b.dataset.d)))); return render(true);
    case 'lec-chuleta': { const k = 'lec-chuleta:' + b.dataset.id; store.set(k, !store.get(k, false)); await render(true); scrollTo(0, 0); return; }
    case 'lec-notas': store.set('lec-sin-notas', !store.get('lec-sin-notas', false)); return render(true);
    case 'lec-ir': { const d = b.closest('details'), a = document.getElementById(b.dataset.a); if (d) d.open = false; if (a) a.scrollIntoView({ block: 'start' }); return; }
    case 'lec-pdf': { const antes = document.title; document.title = ($('.lectura') || { dataset: {} }).dataset.tituloPdf || antes; window.addEventListener('afterprint', () => { document.title = antes; }, { once: true }); window.print(); return; }
    case 'tab': {
      const t = b.dataset.t; if (S.pieza) store.set('tab:' + S.pieza.id, t);
      $$('.ftab').forEach(x => { const on = x.dataset.t === t; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
      $$('.fpanel').forEach(x => x.classList.toggle('on', x.dataset.panel === t)); soltarHtml($('#app'));
      const nav = $('.ftabs'); if (nav && b.closest('.toca')) nav.scrollIntoView({ block: 'start', behavior: suave() });
      if (t === 'chat') { const l = $('#chl'); if (l) l.scrollTop = l.scrollHeight; }
      $$('.toca [data-solo]').forEach(x => { x.hidden = x.dataset.t === t; });
      if (b.dataset.ir) { const d = $(b.dataset.ir); if (d) setTimeout(() => { const z = d.closest && d.closest('.rev-zona'); (z || d).scrollIntoView({ block: z ? 'start' : 'center', behavior: suave() }); if (d.focus) d.focus({ preventScroll: true }); }, 60); }   // 0.17.0: «Revisar» deja a la vista toda la zona (vídeo y botón)
      if (t === 'guion' && !b.classList.contains('ftab')) { const vacio = $$('[data-panel=guion] textarea[data-campo]').find(x => !x.value.trim()) || $('[data-panel=guion] textarea[data-campo]'); if (vacio) setTimeout(() => vacio.focus(), 60); }
      return;
    }
    case 'menu': store.set('menu', b.dataset.m); return render(true);
    case 'filtro': S.filtro = b.dataset.id || ''; store.set('filtro:' + S.esp.id, S.filtro); return render(true);
    case 'm-filtro': store.set(b.dataset.k === 'per' ? 'm-per' : 'm-cta:' + S.esp.id, b.dataset.v); return render(true);
    case 'estilos-ir': { const x = document.getElementById && document.getElementById('est-' + b.dataset.a); if (x) x.scrollIntoView({ behavior: suave(), block: 'start' }); return; }
    case 'estilo-crear': return abrirCrearEstilo();
    case 'acc': { S.acc = S.acc || {}; const a = b.closest('.desp'); const abierto = !a.classList.contains('open'); a.classList.toggle('open', abierto); b.setAttribute('aria-expanded', String(abierto)); const cuerpo = $('.desp-b', a); if (abierto) cuerpo.removeAttribute('inert'); else cuerpo.setAttribute('inert', ''); S.acc[b.dataset.k] = abierto; return; }
    case 'estilo-usar': { const k = b.dataset.clave + ':canales'; S.acc = { ...(S.acc || {}), [k]: true }; const a = $('[data-desp="canales"]'); if (a) { a.classList.add('open'); $('.desp-h', a).setAttribute('aria-expanded', 'true'); $('.desp-b', a).removeAttribute('inert'); a.scrollIntoView({ behavior: suave(), block: 'center' }); } return; }
    case 'estilo-menu': { const m = b.nextElementSibling; const abierto = !m.classList.contains('open'); m.classList.toggle('open', abierto); b.setAttribute('aria-expanded', String(abierto)); return; }
    case 'estilo-mejorar': case 'estilo-renombrar': case 'estilo-editar': case 'estilo-duplicar': case 'estilo-archivar':
    case 'estilo-recuperar': case 'estilo-aprobar': case 'estilo-aceptar': case 'estilo-descartar': return accionEstilo(b, b.dataset.act);
    case 'guardar-instr-ia': { const t = $('#ia-espacio').value, base = S.esp.instrucciones_ia || '', ctx = ctxSuelto(), esp = S.esp.id;
      return accion(b, async () => {
        const hay = ((await datos.espacios()).find(e => e.id === esp) || {}).instrucciones_ia || '';
        if (!igual(hay, base) && !igual(hay, t)) { B.anotar(ctx, 'ia-espacio', t, base); S.esp.instrucciones_ia = hay; toast('Las han cambiado mientras escribías: elige cuál se queda', 1); return; }
        await datos.guardarInstruccionesIA(esp, t); S.esp.instrucciones_ia = t.trim(); soltarSueltos(ctx, 'ia-espacio'); toast('Instrucciones guardadas'); }); }
    case 'editor-instalar': {   // sin saltar arriba: se queda donde estaba y enseña el código
      const soltar = ocupar(b);
      try { S.codigoEditor = await datos.editorCodigo(b.dataset.otro === '1'); soltar(); await render(true); const c = $('.codigo-editor'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: suave() }); }
      catch (e) { toast(motivo(e), 1); soltar(); }
      return; }
    case 'editor-copiar': try { await navigator.clipboard.writeText(b.dataset.codigo); toast('Código copiado'); } catch (e) { toast('No se ha podido copiar: selecciónalo y cópialo a mano', true); } return;
    case 'editor-quitar': { if (!(await preguntar(`¿Quitar «${b.dataset.nombre}»? Su editor automático deja de funcionar al momento; para volver a usarlo, se instala otra vez.`, 'Quitar', true))) return;
      return accion(b, () => datos.quitarOrdenador(b.dataset.id), 'Ordenador quitado'); }
    case 'guardar-sobre-mi': { const t = $('#ia-yo').value; return accion(b, async () => { await datos.guardarSobreMi(t); soltarSueltos(ctxSuelto(), 'ia-yo'); }, 'Guardado'); }
    case 'estilo-defecto': return accion(b, () => datos.estiloPorDefecto(b.dataset.canal, b.dataset.formato, b.dataset.clave || null), b.dataset.clave ? 'Estilo por defecto del canal guardado' : 'El canal ya no tiene estilo por defecto');
    case 'cal-modo': S.cal.modo = b.dataset.m; return render(true);
    case 'cal-mover': S.cal.ref = S.cal.modo === 'mes' ? (() => { const d = new Date(S.cal.ref + 'T12:00'); d.setDate(1); d.setMonth(d.getMonth() + (+b.dataset.n)); return d.toISOString().slice(0, 10); })() : sumarDias(S.cal.ref, 7 * (+b.dataset.n)); return render(true);
    case 'cal-hoy': S.cal.ref = hoyIso(); return render(true);
    case 'abrir-ev': if (b.dataset.abre === '1') return go('#/pieza/' + b.dataset.id); if (b.dataset.mueve === '1') return abrirMover({ id: b.dataset.id, f: b.dataset.f || '', h: b.dataset.h || '', t: b.title.split(' · ')[0], quien: b.dataset.quien }); return toast(`Solo lectura. ${b.dataset.quien}.`);
    case 'mover': return abrirMover(b.dataset);
    case 'permiso': { const si = b.checked; b.disabled = true; return accion(null, () => datos.cambiarPermisos(S.esp.id, b.dataset.id, { [b.dataset.k]: si }), 'Permiso cambiado', () => { b.checked = !si; }).finally(() => { b.disabled = false; }); }
    case 'rellenar': {
      const canal = S.filtro ? canalDe(S.filtro) : null, suyos = activos().filter(canalEnFiltro), reps = suyos.length ? suyos.map(c => c.reparto || {}) : [S.esp.reparto || {}];
      if (!reps.some(x => Object.keys(x).length)) return toast(canal ? 'Este canal no tiene reparto' : activos().length ? 'Ningún canal tiene reparto' : 'El espacio no tiene reparto', 0, { txt: 'Ponerlo', fn: () => { if (canal) abrirCanal(canal); else go('#/equipo'); } });
      if (sumarDias(b.dataset.lunes, 6) < hoyIso()) return toast('Esa semana ya ha pasado');
      return accion(b, async () => { const antes = new Set(S.piezas.map(x => x.id)); let n = 0; for (const c of S.filtro ? suyos : [null]) n += await datos.rellenarSemana(S.esp.id, b.dataset.lunes, c && c.id);
      if (n) { await recargar(); const nuevas = S.piezas.filter(x => !antes.has(x.id)).map(x => x.id);
        setTimeout(() => toast(`${n} ${n === 1 ? 'pieza creada' : 'piezas creadas'} con el reparto`, 0, { txt: 'Deshacer', fn: () => accion(null, async () => { for (const pid of nuevas) await datos.borrarPieza(pid); }, 'Deshecho') }), 50); return; } toast(n ? `${n} ${n === 1 ? 'pieza creada' : 'piezas creadas'} con el reparto` : 'Nada que rellenar: los días del reparto que quedan ya tienen pieza'); }); }
    // ficha
    case 'borrar': if (await preguntar('¿Mandar esta pieza a la papelera? Podrás recuperarla en Ajustes → Papelera durante 30 días.', 'A la papelera', true)) { if (await accion(b, async () => { await datos.borrarPieza(id); mem.tocar('pieza:' + id, p => ({ ...p, borrado: new Date().toISOString() })); return true; }, 'En la papelera (30 días para recuperarla)', { hecho: hechoEn(id, p => !!p.borrado) })) go('#/tablero'); } return;
    case 'sacar-papelera': return accion(b, () => datos.sacarDePapelera(b.dataset.id), 'Pieza recuperada');
    case 'aceptar-inv': return accion(b, async () => { await datos.aceptarInvitacion(b.dataset.id); await arrancar(); }, 'Ya estás en el espacio');
    case 'rechazar-inv': if (await preguntar('¿Rechazar esta invitación?', 'Rechazar', true)) return accion(b, () => datos.rechazarInvitacion(b.dataset.id), 'Invitación rechazada'); return;
    case 'subir-bruto': { const v = $('#bruto').value, ctx = S.ctx; return accion(b, async () => { await datos.subirBruto(id, v); soltarSueltos(ctx, 'bruto'); }, 'Bruto guardado'); }
    case 'usar-muestra': $('#editado').value = 'demo/muestra.mp4'; $('#editado').dispatchEvent(new Event('input')); $('#nota-ed').focus(); return;
    case 'publicada': { const P0 = S.pieza, antes = P0.fase, f0 = P0.fecha, redes0 = P0.subido, poner = f => { const c = { fase: f, ...(Array.isArray(redes0) ? { subido: f === 'publicado' ? [...(P0.redes || [])] : redes0 } : {}) }; return alMomento(id, p => ({ ...p, ...c }), () => datos.actualizarPieza(id, c), { campos: Object.keys(c) }); }; if (!(await poner('publicado'))) return;
      return toast(f0 && f0 > hoyIso() ? `Publicada hoy (estaba para el ${fecha(f0, { weekday: 'long', day: 'numeric' })})` : 'Marcada como publicada', 0, { txt: 'Deshacer', fn: () => poner(antes) }); }
    case 'subir-y-mandar': {
      const url = $('#editado').value.trim(), nota = $('#nota-ed').value, ctx = S.ctx; if (!url) { toast('Pega el enlace del editado', 1); return; }
      const abiertas = S.pieza.correcciones.filter(c => !c.hecha).length;
      if (abiertas && !(await preguntar(`${abiertas === 1 ? 'Queda 1 corrección sin marcar' : `Quedan ${abiertas} correcciones sin marcar`} como hecha${abiertas === 1 ? '' : 's'}. ¿Subir y mandar a revisar igualmente?`, 'Subir y mandar'))) return;
      return accion(b, async () => { await datos.subirEditado(id, url, nota); soltarSueltos(ctx, 'editado', 'nota-ed'); await datos.listoParaRevisar(id); }, 'Subido y mandado a revisar', { hecho: hechoEn(id, p => p.fase === 'para_revisar') });
    }
    case 'subir-editado': { const v = $('#editado').value, nota = $('#nota-ed').value, ctx = S.ctx; return accion(b, async () => { await datos.subirEditado(id, v, nota); soltarSueltos(ctx, 'editado', 'nota-ed'); }, 'Editado subido'); }
    case 'listo': {
      const abiertas = S.pieza.correcciones.filter(c => !c.hecha).length;
      const sinVersionNueva = S.pieza.correcciones.length && Math.max(...S.pieza.correcciones.map(c => c.version)) >= S.pieza.version_actual;
      if (sinVersionNueva && rol() === 'editor' && !(await preguntar('No has subido una versión nueva desde las correcciones. ¿Mandar a revisar la misma versión?', 'Mandar igualmente'))) return;
      if (abiertas && !(await preguntar(`${abiertas === 1 ? 'Queda 1 corrección sin marcar' : `Quedan ${abiertas} correcciones sin marcar`} como hecha${abiertas === 1 ? '' : 's'}. ¿Mandar a revisar igualmente?`, 'Mandar a revisar'))) return;
      return accion(b, () => datos.listoParaRevisar(id), 'Enviado a revisar', { hecho: hechoEn(id, p => p.fase === 'para_revisar') });
    }
    case 'corregir-aqui': {   // pausa el vídeo y abre la cajita con su minuto (con Drive, o si aún no ha cargado, el minuto se escribe)
      const v = $('#vv') || $('#vp'); if (v) v.pause();
      const m = v && v.readyState >= 1 ? Math.floor(v.currentTime) : null;
      const bo = store.get(priv('corr:' + id), []); bo.push({ minuto: m, texto: '' }); store.set(priv('corr:' + id), bo);
      const caja = $('#borrador');
      if (!caja) { await render(true); return; }
      caja.insertAdjacentHTML('beforeend', filaCorr(bo.at(-1), bo.length - 1, caja.dataset.sinMin === '1'));   // sin volver a pintar: el vídeo se queda donde estaba
      crece($('[data-borr]', caja.lastElementChild)); actualizarCorr();
      const t = (m == null && $('[data-borr-min]', caja.lastElementChild)) || $('[data-borr]', caja.lastElementChild);
      // sin mover la página: la caja tiene su propio scroll (así el vídeo sigue entero a la vista)
      if (t) { t.focus({ preventScroll: true }); caja.scrollTop = caja.scrollHeight; const r_ = t.getBoundingClientRect(); if (r_.bottom > innerHeight || r_.top < 0) t.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    case 'volver-editar': {
      if (!(await preguntar('Vuelve a revisión para marcar cambios.' + (b.dataset.programada === '1' ? ' Recuerda quitarla de lo programado en Meta.' : '') + ' ¿Seguir?', 'Editar'))) return;
      return accion(b, () => datos.volverAEditar(id), 'Vuelve a revisión: marca los cambios con «Corregir aquí»', { hecho: hechoEn(id, p => p.fase === 'para_revisar') });
    }
    case 'borr-quitar': { const bo = store.get(priv('corr:' + id), []); bo.splice(+b.dataset.i, 1); store.set(priv('corr:' + id), bo);
      const caja = $('#borrador'); if (!caja) return render(true);
      caja.innerHTML = bo.map((c, i) => filaCorr(c, i, caja.dataset.sinMin === '1')).join('');   // 0.19.1: el tercer dato es «sin minuto», no la lista
      $$('.crece', caja).forEach(crece); actualizarCorr(); return; }
    case 'mandar-corr': {
      const bo = store.get(priv('corr:' + id), []).filter(c => c.texto.trim());
      if (!bo.length) { toast('Escribe qué cambiarías en cada corrección', 1); return; }
      const P_ = S.pieza, ctx = S.ctx, k = priv('corr:' + id), mandadas = new Set(bo.map(c => c.minuto + '|' + c.texto));
      const quitarMandadas = () => { const q = store.get(k, []).filter(c => !mandadas.has(c.minuto + '|' + c.texto) && (c.texto || '').trim()); if (q.length) store.set(k, q); else store.del(k); };   // lo escrito mientras se mandaba, se queda
      if (!((P_.version_actual || 0) > 0 || P_.editado_url)) {   // aún sin editar: van a las indicaciones, con su minuto, y se manda a editar
        const lineas = bo.map(c => (c.minuto == null ? '' : `(${mmss(c.minuto)}) `) + c.texto.trim()).join('\n');
        const conLineas = async () => { const ya = (await indicacionesAlDia(ctx)).trim(); return ya === lineas || ya.endsWith('\n' + lineas) ? ya : [ya, lineas].filter(Boolean).join('\n'); };   // si llegó pero se perdió la respuesta, no se repiten
        if ((P_.asignado_a && !P_.asignado_claude) || !puedeMandarA(P_, esDueno())) return accion(b, async () => { const ind = await conLineas(); await datos.actualizarPieza(id, { indicaciones: ind }); ctx.srv.indicaciones = ind; B.soltar(ctx, 'indicaciones'); quitarMandadas(); }, P_.asignado_a ? `Indicaciones guardadas para ${nombreEditor(P_)}` : 'Indicaciones guardadas');
        return accion(b, async () => { const ind = await conLineas(); await datos.mandarAEditar(id, { indicaciones: ind }); ctx.srv.indicaciones = ind; B.soltar(ctx, 'indicaciones'); quitarMandadas(); }, 'Mandada a editar con tus indicaciones');
      }
      const habia = new Set(P_.correcciones.map(c => c.id));
      return accion(b, async () => { await datos.corregir(id, bo); quitarMandadas(); }, `${bo.length} ${bo.length === 1 ? 'corrección mandada' : 'correcciones mandadas'} ${S.pieza.asignado_claude ? 'al editor automático' : 'a ' + nombreEditor(S.pieza)}`,
        { hecho: hechoEn(id, p => { const si = bo.every(c => p.correcciones.some(x => !habia.has(x.id) && x.texto.trim() === c.texto.trim())); if (si) quitarMandadas(); return si; }) });
    }
    case 'aprobar': {
      const bo = store.get(priv('corr:' + id), []).filter(c => c.texto.trim());
      if (bo.length && !(await preguntar(`Tienes ${bo.length} ${bo.length === 1 ? 'corrección escrita' : 'correcciones escritas'} sin mandar. ¿Aprobar igualmente y descartarlas?`, 'Aprobar'))) return;
      const sinMarcar = S.pieza.correcciones.filter(c => !c.hecha);
      const kCorr = priv('corr:' + id), cerrar = async () => { store.del(kCorr); return true; };
      return accion(b, async () => { await datos.aprobar(id); return cerrar(); }, sinMarcar.length ? `Aprobada: pasa a Listo (${sinMarcar.length === 1 ? 'la corrección sin marcar queda cerrada' : `las ${sinMarcar.length} correcciones sin marcar quedan cerradas`})` : 'Aprobada: pasa a Listo',
        { dice: 'Aprobando…', hecho: hechoEn(id, async p => { if (!['listo', 'programado', 'publicado'].includes(p.fase)) return false; await Promise.allSettled(p.correcciones.filter(c => !c.hecha).map(c => datos.marcarCorreccion(c.id, true))); return cerrar(); }) });
    }
    case 'corr-hecha': {
      const hecha = b.checked, cid = b.dataset.id; S.recien = cid; setTimeout(() => { if (S.recien === cid) S.recien = null; }, 600);
      return alMomento(id, p => { const cs = p.correcciones, era = cs && (cs.find(c => c.id === cid) || {}).hecha; return cs && era === hecha ? p : { ...p, correcciones_abiertas: Math.max(0, (p.correcciones_abiertas || 0) + (cs && era === hecha ? 0 : hecha ? -1 : 1)), ...(cs ? { correcciones: cs.map(c => c.id === cid ? { ...c, hecha, hecha_por: hecha ? S.yo.id : null, hecha_en: hecha ? new Date().toISOString() : null } : c) } : {}) }; },
        () => datos.marcarCorreccion(cid, hecha));
    }
    case 'ir-min': {   // 9 · el minuto de una corrección lleva el vídeo ahí
      const v = $('#vv') || $('#vp'); if (!v) return;
      alSegundo(v, +b.dataset.s);
      const r_ = v.getBoundingClientRect(); if (r_.top < 0 || r_.bottom > innerHeight) v.scrollIntoView({ block: 'nearest', behavior: suave() });
      return;
    }
    case 'enviar': {
      const txt = $('#chtx').value.trim();
      const aClaude = esDueno() && funciona('claude') && (b.dataset.claude === '1' || /^claude\s*[,:]/i.test(txt));   // «Claude, …» también le pregunta
      return mandarChat(b, priv('chat:' + id), (t, clave) => datos.enviarMensaje(id, t, { aClaude, clave }), aClaude, id);
    }
    case 'enviar-general': {
      const esp = S.esp.id, aClaude = b.dataset.claude === '1';
      return mandarChat(b, priv('chat:general:' + esp), (t, clave) => datos.enviarGeneral(esp, t, { aClaude, clave }), b.dataset.claude === '1', null);
    }
    case 'reintentar-claude': return accion(b, () => datos.reintentarClaude(b.dataset.id), 'Se lo vuelvo a pedir a Claude');
    // equipo
    case 'quitar': { const m = S.miembros.find(x => x.id === b.dataset.id); if (await preguntar(`¿Quitar el acceso a ${m ? m.nombre : 'esta persona'}? Sus piezas asignadas se quedan sin asignar.`, 'Quitar acceso', true)) return accion(b, () => datos.quitarMiembro(S.esp.id, b.dataset.id), 'Acceso quitado'); return; }
    case 'invitar': { const [correo, rolInv, nombre] = ['#inv-correo', '#inv-rol', '#inv-nombre'].map(x => $(x).value.trim());
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { toast('Escribe su correo', 1); return $('#inv-correo').focus(); }
      if (rolInv === 'dueno' && !(await preguntar(`¿Invitar a ${nombre || correo} como dueño? Podrá hacer lo mismo que tú: aprobar, borrar, cambiar permisos y quitar a personas (también a ti).`, 'Invitar como dueño', true))) return;
      if (await accion(b, async () => { await datos.invitar(S.esp.id, correo, rolInv, nombre); vaciar('#inv-correo,#inv-rol,#inv-nombre'); return true; }, null)) hojaInvitacion(correo.toLowerCase(), rolInv); return; }
    case 'guardar-reparto': {
      const rep = {}; $$('[data-reparto]').forEach(s => { const k = s.dataset.reparto, v = s.value; if (v === 'defecto') return; rep[k] = v === 'claude' || v === 'nadie' ? { tipo: v } : { tipo: 'persona', usuario_id: v }; });
      return accion(b, () => datos.guardarEspacio(S.esp.id, { reparto: rep }).then(() => { return arrancar(); }), 'Reparto guardado');
    }
    case 'canal-nuevo': return abrirCanal(null);
    case 'canal-editar': return abrirCanal(S.canales.find(c => c.id === b.dataset.id));
    case 'canal-archivar': {
      const c = S.canales.find(x => x.id === b.dataset.id); const activar = b.dataset.activo === '1';
      if (!activar && !(await preguntar(`¿Archivar ${c ? c.nombre : 'este canal'}? Sus piezas se quedan, pero no se podrán crear piezas nuevas en él.`, 'Archivar'))) return;
      return accion(b, () => datos.archivarCanal(b.dataset.id, activar), activar ? 'Canal recuperado' : 'Canal archivado');
    }
    case 'guardar-drive': { const c = { drive_brutos: $('#drive-brutos').value, drive_editados: $('#drive-editados').value }; return accion(b, () => datos.guardarEspacio(S.esp.id, c).then(() => { return arrancar(); }), 'Carpetas guardadas'); }
  }
}

// 0.14.0 · cambiar de tema sin transiciones (si no, el botón principal destella: texto blanco sobre lima mientras cambia)
function cambiarTema(t) {
  const r = document.documentElement; if (r.classList) r.classList.add('sin-transiciones'); r.dataset.theme = t;
  const quitar = () => { if (r.classList) r.classList.remove('sin-transiciones'); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(quitar)); else setTimeout(quitar, 50);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (store.get('tema', 'auto') === 'auto') cambiarTema(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); });
const errorInicio = e => { if (e instanceof SinRed) window.__arrancada = true;   // sin red no es una versión rota
  const red = e instanceof SinRed; $('#app').innerHTML = `<div class="entrar"><h1>${red ? 'Sin conexión' : 'No se ha podido abrir'}</h1><p class="muted">${esc(red ? 'ConteniOS necesita conexión la primera vez que se abre en un dispositivo.' : e.message)}</p><div class="botonera"><button class="btn primary full" data-act="reintentar">${ico('refresh')}Reintentar</button></div></div>`; $('#app')._html = null; };
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('pagehide', apuntarSitio);
// Al recargar (también al ponerse una versión nueva), el vídeo sigue en su minuto
const elVideo = () => $('#vv') || $('#vp');
window.addEventListener('pagehide', () => { const v = elVideo(); if (v && v.currentTime > .3) sesionS.set('video', { h: location.hash, t: v.currentTime }); else sessionStorage.removeItem('estudio-video'); });
function ponerVideo() {
  const q = sesionS.get('video', null); if (!q) return; if (q.h !== location.hash) return sessionStorage.removeItem('estudio-video'); const v = elVideo(); if (!v) return;
  sessionStorage.removeItem('estudio-video'); const va = () => { try { v.currentTime = q.t; } catch (e) { /* da igual */ } }; if (v.readyState >= 1) va(); else v.addEventListener('loadedmetadata', va, { once: true });
}
numerarEntrada(); enlazarApp($('#app'));
arrancar().catch(e => { console.error(e); errorInicio(e); });

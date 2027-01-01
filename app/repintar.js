// ConteniOS · repintar (0.20.0): pone en pantalla un HTML nuevo tocando solo lo que cambia. Los elementos que siguen son los mismos:
// conservan el foco y el cursor, lo que se está escribiendo, los desplegables abiertos, el scroll y el vídeo por donde iba.
// Reglas: manda el HTML, salvo en lo que es de la persona (lo escrito y sin enviar, un desplegable que ha abierto o cerrado,
// un botón que está trabajando, un vídeo en marcha). Los elementos con `_ajeno` los pone la app aparte: no se tocan.
const sinFirma = u => String(u || '').split(/[?#]/)[0];
const deTexto = el => el.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=file])');
// Quién es quién entre hermanos: sin clave, se casan por orden, etiqueta y primera clase
export function claveDe(n) {
  if (n.nodeType !== 1) return '';
  if (n.id) return '#' + n.id;
  const d = n.dataset || {};
  if (d.v) return 'v:' + d.v; if (d.corr) return 'c:' + d.corr; if (d.panel) return 'p:' + d.panel; if (d.dia) return 'd:' + d.dia; if (d.arrastra) return 'a:' + d.arrastra; if (d.clave) return 'k:' + d.clave;
  if (n.tagName === 'VIDEO' || n.tagName === 'IFRAME') return 'm:' + sinFirma(n.getAttribute('src'));
  if (n.tagName === 'A' && n.getAttribute('href')) return 'h:' + n.getAttribute('href') + (d.act || '');
  if (d.act) return 'x:' + d.act + (d.id || d.t || d.m || d.n || d.i || '');
  if (d.campo) return 'f:' + d.campo;
  if (n.tagName === 'SECTION' || n.tagName === 'DETAILS') { const h = n.querySelector('h2,h3,summary'); if (h) return 's:' + h.textContent.replace(/\d+/g, '').trim().slice(0, 40); }   // un bloque es el que dice su título, aunque aparezca otro delante
  return '';
}
const firma = n => n.nodeType !== 1 ? '#' + n.nodeType : n.nodeName + '.' + (String((n.getAttribute && n.getAttribute('class')) || '').split(/\s/)[0]);
const abiertos = new WeakMap();   // details → cómo venía en el último HTML

function atributos(el, de) {
  const esDet = el.nodeName === 'DETAILS', media = el.nodeName === 'VIDEO' || el.nodeName === 'IMG' || el.nodeName === 'IFRAME';
  for (const { name, value } of [...de.attributes]) {
    if (esDet && name === 'open') continue;
    if ((name === 'value' || name === 'checked') && el.nodeName === 'INPUT') continue;   // lo lleva campo(): si se cambia aquí, no ve que ha cambiado
    if (media && (name === 'src' || name === 'poster') && sinFirma(el.getAttribute(name)) === sinFirma(value) && !(el.error)) continue;   // el mismo archivo con otra firma: no se recarga
    if (name === 'class') { const v = [value, ...['sonando', 'tocado', 'soltar'].filter(c => el.classList.contains(c) && !value.split(' ').includes(c))].join(' ').trim(); if (el.getAttribute('class') !== v) el.setAttribute('class', v); continue; }   // estas las pone la app aparte
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  for (const { name } of [...el.attributes]) {
    if (de.hasAttribute(name) || name === 'style' || (esDet && (name === 'open' || name === 'name'))) continue;   // `style` lo pone la app (cajas que crecen)
    if ((name === 'value' || name === 'checked') && el.nodeName === 'INPUT') continue;
    el.removeAttribute(name);
  }
  if (esDet) { const antes = abiertos.has(el) ? abiertos.get(el) : el.open, ahora = de.hasAttribute('open'); if (antes !== ahora) el.open = ahora; abiertos.set(el, ahora); }
}
// Lo de un campo: si la persona lo ha cambiado y aún no se ha guardado, se queda lo suyo
function campo(el, de) {
  if (el.nodeName === 'INPUT' && /^(checkbox|radio)$/.test(el.type)) { const suyo = el.checked !== el.defaultChecked; if (el.defaultChecked !== de.defaultChecked) { el.defaultChecked = de.defaultChecked; el.checked = de.defaultChecked; } else if (!suyo) el.checked = de.defaultChecked; return; }
  if (el.nodeName === 'SELECT') return;   // sus opciones ya lo dicen (abajo)
  if (!deTexto(el)) return;
  const suyo = el.value !== el.defaultValue, nuevo = de.defaultValue;
  if (el.defaultValue !== nuevo) { const v = el.value, foco = el === document.activeElement; el.defaultValue = nuevo; if (suyo || foco) { if (el.value !== v) el.value = v; } else el.value = nuevo; }
}
function opciones(el, de) {
  const valor = s => { const o = [...s.options].find(x => x.defaultSelected) || s.options[0]; return o ? o.value : ''; };
  const antes = valor(el), suyo = el.value !== antes, v = el.value; const hijos = el.innerHTML !== de.innerHTML;
  if (hijos) { el.innerHTML = de.innerHTML; }
  const ahora = valor(el);
  if (suyo && ahora === antes && [...el.options].some(o => o.value === v)) el.value = v; else if (el.value !== ahora) el.value = ahora;
}
function nodo(el, de) {
  if (el._ocupado) return;                       // un botón trabajando: lo suelta quien lo ocupó
  if (el.nodeType !== 1) { if (el.nodeValue !== de.nodeValue) el.nodeValue = de.nodeValue; return; }
  atributos(el, de);
  if (el.nodeName === 'SELECT') return opciones(el, de);
  if (el.nodeName === 'TEXTAREA' || el.nodeName === 'INPUT') return campo(el, de);
  if (el.isContentEditable && el === document.activeElement) return;
  if (el.nodeName === 'IFRAME' || el.nodeName === 'VIDEO') return;
  hijos(el, de);
}
export function hijos(el, de) {
  if (!el.childNodes.length && !de.childNodes.length) return;
  const viejos = [...el.childNodes].filter(n => !n._ajeno), nuevos = [...de.childNodes], porClave = new Map(), sueltos = [];
  for (const n of viejos) { const k = claveDe(n); if (k) { const q = porClave.get(k); if (q) q.push(n); else porClave.set(k, [n]); } else sueltos.push(n); }
  let i = 0; const casados = new Set();
  const pareja = nuevos.map(n => {
    const k = claveDe(n); let v = null;
    if (k) { const q = porClave.get(k); v = q && q.length ? q.shift() : null; if (v && v.nodeName !== n.nodeName) v = null; }
    else { const f = firma(n); for (let j = i; j < Math.min(sueltos.length, i + 12); j++) if (firma(sueltos[j]) === f) { v = sueltos[j]; i = j + 1; break; } }
    if (v) casados.add(v); return v;
  });
  for (const n of viejos) if (!casados.has(n)) n.remove();   // primero se quita: así lo que sigue casi nunca hay que moverlo (mover un vídeo lo para)
  let cur = el.firstChild; const salta = () => { while (cur && cur._ajeno) cur = cur.nextSibling; };
  nuevos.forEach((n, j) => {
    salta(); const v = pareja[j];
    if (v) { if (v === cur) cur = cur.nextSibling; else el.insertBefore(v, cur); nodo(v, n); }
    else el.insertBefore(document.importNode(n, true), cur);
  });
}
// `raiz`: dónde; devuelve false si no hay nada que hacer (el mismo HTML de antes)
export function repintar(raiz, html) {
  if (raiz._html === html) return false;
  let t = null; try { t = document.createElement('template'); } catch (e) { /* sin navegador (pruebas) */ }
  if (!t || !t.content && !('innerHTML' in t)) { raiz.innerHTML = html; return true; }
  t.innerHTML = html;
  if (!t.content || !raiz.childNodes) { raiz.innerHTML = html; return true; }
  const foco = raiz.contains(document.activeElement) ? document.activeElement : null, kFoco = foco && claveDe(foco), sel = foco && deTexto(foco) ? { v: foco.value, a: foco.selectionStart, b: foco.selectionEnd } : null;
  if (raiz._html == null) raiz.replaceChildren(document.importNode(t.content, true)); else hijos(raiz, t.content);
  raiz._html = html; raiz.querySelectorAll('details').forEach(d => { if (!abiertos.has(d)) abiertos.set(d, d.open); });   // desde aquí, si cambia, lo ha cambiado la persona
  if (kFoco && !foco.isConnected) {   // el campo se ha tenido que crear otra vez: el cursor vuelve a él
    const n = [...raiz.querySelectorAll(foco.nodeName)].find(x => claveDe(x) === kFoco); if (n) { if (sel) n.value = sel.v; n.focus({ preventScroll: true }); if (sel && sel.a != null) try { n.setSelectionRange(sel.a, sel.b); } catch (e) { /* fechas y horas */ } }
  }
  return true;
}
export const soltarHtml = raiz => { raiz._html = ''; };   // algo de dentro se ha cambiado a mano: la próxima vez se compara entero

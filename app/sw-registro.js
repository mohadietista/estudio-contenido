// El service worker solo se registra con https (en local, con http://127.0.0.1, no hace falta y estorba al probar; `sw_local` lo enciende
// para sus pruebas). Aquí también se decide cuándo hay una versión nueva lista (0.20.0): la app la enseña y la pone (app.js).
(function () {
  var cfg = window.ESTUDIO_CONFIG || {}, sw = navigator.serviceWorker; if (!sw || (location.protocol !== 'https:' && !cfg.sw_local)) return;
  var mia = (document.querySelector('meta[name=version]') || {}).content, habia = !!sw.controller, pedida = false, callada = false;
  var V = window.__version = { lista: null, actualizar: function () {
    pedida = true; if (V.lista && V.lista.state === 'installed') { V.lista.postMessage('activar'); setTimeout(function () { location.reload(); }, 4000); }
    else location.reload();   // ya la ha puesto otra pestaña: basta con recargar
  } };
  function avisar() { V.hay = true; dispatchEvent(new Event('estudio-version')); }
  function mirar(w) {   // instalada y esperando: si es la misma que ya se está viendo, se pone sin decir nada
    var c = new MessageChannel(); c.port1.onmessage = function (e) { if (e.data === mia) { callada = true; w.postMessage('activar'); } else { V.lista = w; avisar(); } }; w.postMessage('version', [c.port2]);
  }
  sw.addEventListener('controllerchange', function () {
    if (!habia) { habia = true; return; }
    if (pedida) return location.reload(); if (callada) { callada = false; return; }
    avisar();   // la ha puesto otra pestaña: esta sigue con la suya hasta que se pulse
  });
  sw.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    if (reg.waiting && sw.controller) mirar(reg.waiting);
    reg.addEventListener('updatefound', function () { var w = reg.installing; if (w) w.addEventListener('statechange', function () { if (w.state === 'installed' && sw.controller) mirar(w); }); });
    var ultima = Date.now(); function busca() { if (document.visibilityState === 'visible' && Date.now() - ultima > 5 * 60e3) { ultima = Date.now(); reg.update().catch(function () {}); } }
    document.addEventListener('visibilitychange', busca); setInterval(busca, 10 * 60e3); V.buscar = function () { return reg.update(); };
    // Rescate: si a los 8 s la versión guardada no ha llegado a pintar la app (window.__arrancada, en app.js), se busca otra cada 5 s y,
    // en cuanto esté entera, se pone sola. Una vez por visita, para no entrar en un bucle. (Si lo que falta es un archivo: rescate.js)
    var t0 = Date.now(), buscada = 0, rescate = setInterval(function () {
      if (window.__arrancada || Date.now() - t0 > 300e3) return clearInterval(rescate);
      if (Date.now() - t0 < 8000 || sessionStorage.getItem('estudio-rescate')) return;
      if (reg.waiting) { sessionStorage.setItem('estudio-rescate', '1'); V.lista = reg.waiting; V.actualizar(); }
      else if (Date.now() - buscada > 5000) { buscada = Date.now(); reg.update().catch(function () {}); }
    }, 1000);
  }).catch(function () {});
})();

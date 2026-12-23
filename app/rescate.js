// Si la app no llega a arrancar porque falta un archivo o ha llegado mal (alguien la abre justo mientras se publica una versión), se
// comprueba cada pocos segundos y, en cuanto están todos, se recarga sola (0.20.0). Va lo primero y no depende de ningún otro archivo.
// Si lo que falla es el código de una versión ya guardada, lo arregla sw-registro.js poniendo la siguiente.
(function () {
  var t0 = Date.now(), falla = false, mirando = false, K = 'estudio-rescate-n';
  var veces = function () { try { return +sessionStorage.getItem(K) || 0; } catch (e) { return 0; } };
  // un archivo de la app que no ha llegado (los <script>, los <link> y los módulos que importa app.js avisan aquí)
  addEventListener('error', function (e) { var n = e.target && e.target.nodeName; if (n === 'SCRIPT' || n === 'LINK') falla = true; }, true);
  var bien = function () { return window.__arrancada && window.ESTUDIO_CONFIG && getComputedStyle(document.documentElement).getPropertyValue('--l1'); };
  var aviso = function () {
    var a = document.querySelector('#app .arranque'); if (!a || document.querySelector('.rescate')) return;
    var p = document.createElement('p'); p.className = 'rescate help'; p.setAttribute('role', 'status'); p.textContent = 'Está tardando más de lo normal. Se abrirá sola en cuanto pueda.'; a.parentNode.insertBefore(p, a);
  };
  var reloj = setInterval(function () {
    if (bien()) { clearInterval(reloj); try { sessionStorage.removeItem(K); } catch (e) { /* da igual */ } var r = document.querySelector('.rescate'); if (r) r.remove(); return; }
    var pasan = Date.now() - t0; if (mirando || !(falla ? pasan > 2000 : pasan > 25000)) return;
    aviso(); if (veces() >= 4) return;   // con todo en su sitio y aun así sin arrancar: recargar más no lo arregla
    mirando = true;
    // de la red, no de lo que el navegador tenga guardado: puede ser justo el archivo malo
    Promise.all([].map.call(document.querySelectorAll('script[src],link[rel=stylesheet],link[rel=modulepreload]'), function (e) {
      return fetch(e.src || e.href, { cache: 'reload' }).then(function (x) { if (!x.ok) throw 0; });
    })).then(function () { try { sessionStorage.setItem(K, veces() + 1); } catch (e) { /* da igual */ } location.reload(); }, function () { mirando = false; });
  }, 3000);
})();

// Pone el tema (claro, oscuro o el del sistema) antes de pintar, para que no parpadee.
(function () {
  var t = 'auto'; try { t = JSON.parse(localStorage.getItem('estudio-tema')) || 'auto'; } catch (e) {}
  var d = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.theme = d;
})();

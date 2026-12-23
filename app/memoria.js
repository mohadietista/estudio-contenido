// ConteniOS · memoria (0.20.0): lo último que se sabe de cada consulta, para pintar al instante y ponerse al día detrás.
// Es de UNA persona en UN espacio: al cambiar de ámbito se vacía, y lo que llegue tarde del anterior se tira.
// Vive solo mientras la app está abierta (lo que se guarda para abrir al instante la próxima vez es la «foto», en app.js).
// `esFin(error)`: el error dice que eso ya no existe o ya no se puede ver. Entonces no se sigue enseñando lo guardado: se olvida y se avisa (alPerder)
export function crearMemoria({ alCambiar = () => {}, esFin = () => false, alPerder = () => {} } = {}) {
  let M = new Map(), ambito = '';
  const igual = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  // Pide y guarda. Si ya se está pidiendo, se espera a esa. Si mientras tanto se ha cambiado aquí (tocar), esa respuesta es vieja: se pide otra vez.
  function pedir(k, fn) {
    let e = M.get(k); if (!e) M.set(k, e = { hay: false, v: undefined, t: 0, n: 0 }); e.fn = fn;
    if (e.marcha) return e.marcha;
    const mio = M, n = e.n;
    const p = (async () => {
      let v; try { v = await fn(); }
      catch (x) { if (mio === M && M.get(k) === e && esFin(x)) { M.delete(k); if (e.hay) alPerder(k, x); } throw x; } finally { e.marcha = null; }
      if (mio !== M || M.get(k) !== e) return v;   // otro espacio, otra persona
      if (e.n !== n) return pedir(k, fn);
      const cambia = !e.hay || !igual(e.v, v); if (cambia) e.v = v;
      const primera = !e.hay; e.hay = true; e.t = Date.now(); e.viejo = false;
      if (cambia) alCambiar(k, primera);
      return e.v;
    })();
    e.marcha = p; return p;
  }
  return {
    poner(a) { if (a === ambito) return; ambito = a; M = new Map(); },
    vaciar() { M = new Map(); },
    ver: k => { const e = M.get(k); return e && e.hay ? e.v : undefined; },
    // Lo guardado, ya (y si es viejo, se pide detrás); si no hay nada, se espera
    lee(k, fn, dura = 10000) {
      const e = M.get(k);
      if (e && e.hay) { e.fn = fn; if (e.viejo || Date.now() - e.t > dura) pedir(k, fn).catch(() => {}); return Promise.resolve(e.v); }
      return pedir(k, fn);
    },
    // Lo mismo, sin esperar nunca: mientras llega, `def`
    detras(k, fn, def, dura = 10000) { const e = M.get(k); if (!e || !e.hay || e.viejo || Date.now() - e.t > dura) pedir(k, fn).catch(() => {}); return e && e.hay ? e.v : def; },
    pedir,
    tocar(k, f) { const e = M.get(k); if (e) { e.n++; if (e.hay) e.v = f(e.v); } },   // un cambio que ya se sabe
    tocarTodas(re, f) { for (const [k, e] of M) if (re.test(k)) { e.n++; if (e.hay) e.v = f(e.v, k); } },
    caducar(re) { for (const [k, e] of M) if (!re || re.test(k)) e.viejo = true; },
    // Volver a pedir ahora (y esperar) lo que ya se había pedido alguna vez de estas claves
    refrescar(re) { return Promise.allSettled([...M].filter(([k, e]) => e.fn && re.test(k)).map(([k, e]) => { e.n++; return e.marcha ? e.marcha : pedir(k, e.fn); })); },
    olvidar(re) { for (const k of [...M.keys()]) if (re.test(k)) M.delete(k); },
  };
}

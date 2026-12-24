// ConteniOS · borradores (0.19.1): lo que se escribe se apunta en este dispositivo mientras se escribe, por persona, espacio, pieza y
// campo, hasta que el servidor dice que está guardado. Cada borrador recuerda de qué texto partía («base»): si en el servidor hay
// otra cosa más nueva, no se pisa («choque»: se enseñan los dos y elige la persona). Al cerrar sesión se borran (borrarLocal).
// ctx = { yo, esp, id }: de quién es, de qué espacio y de qué pieza («-» si no es de una pieza).
const ordenado = v => Array.isArray(v) ? v.map(ordenado) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] != null).map(k => [k, ordenado(v[k])])) : v;
const canon = v => v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : typeof v === 'string' ? v.replace(/\r\n/g, '\n') : JSON.stringify(ordenado(v));   // Postgres reordena las claves de un jsonb
export const igual = (a, b) => canon(a) === canon(b);

// 0.22.0 · las miniaturas también las cambia el ordenador: al guardar una en Drive le pone su enlace, y añade las que se dejan en la
// carpeta. Eso no choca con lo que la persona escribe: se juntan. Si el servidor trae cualquier otro cambio, null (y se pregunta).
export function unirMiniaturas(base, mio, hay) {
  if (![base, mio, hay].every(x => Array.isArray(x) || x == null || x === '')) return null;
  const B = base || [], M = mio || [], H = hay || [], sin = m => { if (!m.ruta) return m; const { alta, url, ...r } = m; return r; }, de = (xs, id) => xs.find(x => x.id === id);
  if (![...B, ...M, ...H].every(x => x && x.id) || !igual(H.filter(x => de(B, x.id)).map(sin), B.map(sin))) return null;
  const junta = M.map(m => { const h = m.ruta && de(H, m.id); if (!h) return m; const { alta, url, ...r } = m; return { ...r, ...(h.alta ? { alta: h.alta } : {}), ...(h.url ? { url: h.url } : {}) }; });
  return [...junta, ...H.filter(x => !de(B, x.id) && !de(M, x.id)).map(x => junta.some(y => y.elegida) ? { ...x, elegida: false } : x)].slice(0, 10);
}

export function crearBorradores(store) {
  const mem = new Map();   // por si el navegador no deja guardar (sin sitio, modo privado): al menos, mientras la app esté abierta
  const clave = (ctx, campo) => `borr:${ctx.yo}:${ctx.esp}:${ctx.id || '-'}:${campo}`;
  const leer = (ctx, campo) => { const k = clave(ctx, campo); return store.get(k, null) || mem.get(k) || null; };
  const poner = (ctx, campo, d) => { const k = clave(ctx, campo); store.set(k, d); if (store.get(k, null)) mem.delete(k); else mem.set(k, d); return d; };
  const soltar = (ctx, campo) => { const k = clave(ctx, campo); store.del(k); mem.delete(k); };
  const unir = (ctx, campo, servidor) => {   // el borrador pasa a partir de lo que hay en el servidor, con las dos cosas
    const d = campo === 'miniaturas' && leer(ctx, campo), v = d && unirMiniaturas(d.base, d.v, servidor); if (!v) return null;
    return poner(ctx, campo, { v, base: servidor ?? '', t: Date.now() });
  };
  return {
    leer, soltar, unir,
    // Se llama con cada tecla. `servidor`: lo guardado que se veía al empezar a escribir. `enVuelo`: se está guardando ese campo; volver
    // al texto de partida también es un cambio (si no, se quedaría guardado lo que se acaba de deshacer)
    anotar(ctx, campo, v, servidor, enVuelo) {
      const d = leer(ctx, campo), base = d ? d.base : servidor ?? '';
      if (igual(v, base) && !(d && (d.choque || d.duda)) && !enVuelo) return soltar(ctx, campo);
      return poner(ctx, campo, { ...(d || {}), v, base, t: Date.now() });
    },
    // Se mandó `v` y no se sabe si llegó (se cortó la red): si luego aparece en el servidor, es de esta persona, no de otra
    duda(ctx, campo, v) { const d = leer(ctx, campo); if (d) poner(ctx, campo, { ...d, duda: [...(d.duda || []).filter(x => !igual(x, v)), v].slice(-3) }); },
    fallo(ctx, campo, motivo) { const d = leer(ctx, campo); if (d) poner(ctx, campo, { ...d, error: motivo }); },
    choque(ctx, campo, servidor) { const d = leer(ctx, campo); if (d) poner(ctx, campo, { ...d, choque: { servidor: servidor ?? '' }, error: '' }); },
    // Guardado `v`: si desde entonces no se ha escrito más, el borrador sobra; si se ha escrito más, ahora parte de `v`
    guardado(ctx, campo, v) { const d = leer(ctx, campo); if (!d) return; if (igual(d.v, v)) soltar(ctx, campo); else poner(ctx, campo, { v: d.v, base: v, t: d.t }); },
    // «Quedarme con lo mío»: a partir de lo que hay en el servidor
    mio(ctx, campo) { const d = leer(ctx, campo); if (d && d.choque) poner(ctx, campo, { v: d.v, base: d.choque.servidor, t: Date.now() }); },
    // Lo que se enseña en un campo cuyo valor guardado es `servidor`: el borrador, si lo hay (y si hay choque, queda apuntado)
    ver(ctx, campo, servidor) {
      const d = leer(ctx, campo); if (!d) return servidor;
      if (igual(d.v, servidor) && !d.duda) { soltar(ctx, campo); return servidor; }
      if (!igual(servidor, d.base) && !(d.duda || []).some(x => igual(x, servidor))) { const u = unir(ctx, campo, servidor); if (u) return u.v; poner(ctx, campo, { ...d, choque: { servidor: servidor ?? '' }, error: '' }); }
      else if (d.choque) poner(ctx, campo, { v: d.v, base: d.base, t: d.t, ...(d.duda ? { duda: d.duda } : {}) });
      return d.v;
    },
    // Todo lo que queda sin guardar de esta persona en este dispositivo: [{ esp, id, campo, d }]
    lista(yo) {
      const ks = new Set(mem.keys()); try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('estudio-borr:')) ks.add(k.slice(8)); } } catch (e) { /* da igual */ }
      return [...ks].filter(k => k.startsWith(`borr:${yo}:`)).map(k => { const [, , esp, id, ...c] = k.split(':'); return { esp, id, campo: c.join(':'), d: store.get(k, null) || mem.get(k) }; }).filter(x => x.d);
    },
  };
}

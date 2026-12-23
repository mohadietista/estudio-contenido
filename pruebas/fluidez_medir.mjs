// Medidas de fluidez (0.20.0): red simulada de 300 ms por consulta, procesador x4 más lento y 300 piezas. No comprueba: mide.
// Uso: node pruebas/fluidez_medir.mjs [carpeta de otra app, para comparar] [--json] [--solo=móvil|ordenador]  (en dos procesos a la vez, la mitad de tiempo)
import { abrirChrome, servir, datosBanco, hayChrome, espera, APP } from './_banco.mjs';
const args = process.argv.slice(2), dir = args.find(a => !a.startsWith('--')) || APP;
if (!hayChrome()) { console.log('Sin Chrome: esta medida se salta.'); process.exit(0); }
const db = await datosBanco(300), F = db.ficha; delete db.ficha;
const banco = { db, yo: 'u-moha', espera: 300 };
const CPU = +(process.env.CPU || 4), s = await servir(dir), chrome = await abrirChrome();
// Dentro de la página: del toque al primer fotograma con la pantalla nueva, y a la pantalla completa; y los saltos de diseño
const SONDA = `(() => { window.__m = {}; let saltos = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) saltos += e.value; }).observe({ type: 'layout-shift', buffered: true });
  window.__saltos = () => { const s = saltos; saltos = 0; return s; };
  window.__medir = (algo, todo, gatillo) => new Promise(res => { __saltos(); let t0 = null; const o = {}; const marca = e => { if (t0 == null) t0 = e.timeStamp; };
    addEventListener('click', marca, { capture: true, once: true }); setTimeout(gatillo, 30);
    const mira = () => { if (t0 != null) { if (o.algo == null && algo()) o.algo = performance.now() - t0; if (o.algo != null && todo()) { o.todo = performance.now() - t0; return setTimeout(() => { o.saltos = +__saltos().toFixed(3); res(o); }, 450); } if (performance.now() - t0 > 12000) return res({ ...o, saltos: __saltos() }); } requestAnimationFrame(() => setTimeout(mira, 0)); }; mira(); }); })()`;
const out = {}, solo = (args.find(a => a.startsWith('--solo=')) || '').slice(7);
for (const [nom, ancho, alto] of [['móvil', 390, 844], ['ordenador', 1440, 900]].filter(x => !solo || x[0] === solo)) {
  const o = out[nom] = {}; const p = await chrome.pagina({ ancho, alto, banco });
  await p.ir(s.url + '/#/'); await p.hasta(`!!document.querySelector('.tabbar') && !!document.querySelector('.fila')`); await espera(1500);
  await p.js(SONDA); await p.cdp('Emulation.setCPUThrottlingRate', { rate: CPU });
  const esq = `!document.querySelector('.esq')`;
  const PANT = { tablero: ['Tablero', '.nc'], calendario: ['Calendario', '.semana .evs, .mes .ev'], editor: ['Editor', '.ahora'], metricas: ['Métricas', '.kpi'], claude: ['Claude', '#chtx'], ajustes: ['Ajustes', '.ag-cuenta'], estilos: ['Estilos de edición', '.gcard'] };
  const medir = async (hash, tit, sel) => { const r = await p.js(`__medir(() => (document.querySelector('#app h1')||{}).textContent === ${JSON.stringify(tit)}, () => !!document.querySelector(${JSON.stringify(sel)}) && ${esq}, () => { const a = document.createElement('a'); a.href = ${JSON.stringify(hash)}; document.body.appendChild(a); a.click(); a.remove(); })`); return r; };
  for (const vez of ['primera vez', 'otra vez']) for (const [k, [tit, sel]] of Object.entries(PANT)) { o[`${k} · ${vez}`] = await medir('#/' + k, tit, sel); }
  o['te toca · otra vez'] = await medir('#/', 'Te toca', '.fila');
  o['ficha · primera vez'] = await medir('#/pieza/' + F, 'La ficha que se mide', '#corrs li, .fpanel.on video');
  await medir('#/', 'Te toca', '.fila'); o['ficha · otra vez'] = await medir('#/pieza/' + F, 'La ficha que se mide', '#corrs li, .fpanel.on video');
  // Desplazarse por el tablero con 300 piezas
  await medir('#/tablero', 'Tablero', '.nc'); await espera(400);
  await p.js(`(() => { document.querySelectorAll('.col').forEach(d => { d.open = true; }); window.__f = []; let a = performance.now(); const f = t => { __f.push(performance.now() - a); a = performance.now(); if (__f) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
  await p.cdp('Input.synthesizeScrollGesture', { x: ancho / 2, y: alto / 2, yDistance: -3000, speed: 2500 });
  const fr = await p.js(`(() => { const f = __f.slice(2).sort((a, b) => a - b); return { fotogramas: f.length, p95: Math.round(f[Math.floor(f.length * .95)]), peor: Math.round(f.at(-1)), lentos: f.filter(x => x > 50).length }; })()`);
  o['desplazar el tablero'] = fr; await p.cerrar();
  // Abrir la app: la primera vez y la segunda (con lo guardado en este navegador)
  const q = await chrome.pagina({ ancho, alto, banco }); await q.ir(s.url + '/demo/muestra-largo.jpg'); await q.js('localStorage.clear()'); await q.cdp('Emulation.setCPUThrottlingRate', { rate: CPU });
  for (const vez of ['1.ª', '2.ª']) { await q.ir('about:blank'); await espera(100); await q.ir(s.url + '/#/'); const t = await q.hasta(`(() => { const e = document.querySelector('#app .fila[href]'); return e ? performance.now() : 0; })()`, 15000, 10); o[`abrir la app · ${vez}`] = { algo: t, todo: t }; await espera(2500); }
  o.errores = [...p.errores, ...q.errores]; await q.cerrar();
}
chrome.cerrar(); s.cerrar();
if (args.includes('--json')) console.log(JSON.stringify(out)); else for (const [n, o] of Object.entries(out)) { console.log(`\n${n} (300 ms por consulta, procesador x${CPU}, 300 piezas)`); for (const [k, v] of Object.entries(o)) console.log('  ' + k.padEnd(28), v.algo != null ? `algo ${String(Math.round(v.algo)).padStart(5)} ms · completa ${String(Math.round(v.todo)).padStart(5)} ms${v.saltos != null ? ' · saltos ' + v.saltos : ''}` : JSON.stringify(v)); }
process.exit(0);

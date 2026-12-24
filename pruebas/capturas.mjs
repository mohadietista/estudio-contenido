// Capturas de cada pantalla (0.20.0), para mirarlas y comparar el antes y el después. Datos inventados y red simulada.
// Uso: node pruebas/capturas.mjs <carpeta de salida> [carpeta de la app] [--ancho=390|1440] [--tema=light|dark] [--quien=u-moha|u-ayman|u-sara] [--solo=te-toca,claude]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChrome, servir, datosBanco, hayChrome, espera, APP } from './_banco.mjs';
const args = process.argv.slice(2), [salida, dir = APP] = args.filter(a => !a.startsWith('--')), op = k => (args.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1];
if (!salida || !hayChrome()) { console.log('Falta la carpeta de salida o Chrome.'); process.exit(salida ? 0 : 1); }
mkdirSync(salida, { recursive: true });
const db = await datosBanco(42), F = db.ficha, ed = db.editor_estado[0].pieza_id; delete db.ficha;
// 0.21.0 · en «Editor», una petición de cada estado (--peticiones=no para verlo sin ninguna)
if (op('peticiones') !== 'no') { const Ls = db.piezas.filter(p => p.formato === 'largo' && p.espacio_id === db.espacios[0].id).slice(0, 3), hace = m => new Date(Date.now() - m * 60000).toISOString();
  const pon = (t, i, estado, m, mas) => { if (Ls[i]) (db[t] = db[t] || []).push({ id: `${t}-${i}`, espacio_id: Ls[i].espacio_id, pieza_id: Ls[i].id, estado, propuestas: [], error: '', creado: hace(m), actualizado: hace(Math.min(m, 6)), ...mas }); };
  pon('clips_peticiones', 0, 'lista', 40, { propuestas: [{ titulo: 'Una' }, { titulo: 'Dos' }] }); pon('carruseles_peticiones', 0, 'trabajando', 39); pon('clips_peticiones', 1, 'pedida', 12);
  pon('carruseles_peticiones', 2, 'error', 90, { error: 'Se cortó mientras se preparaban las propuestas: pulsa «Reintentar».' }); }
const quien = op('quien') || 'u-moha', s = await servir(dir), chrome = await abrirChrome(), solo = (op('solo') || '').split(',').filter(Boolean); let n = 0;
const PANT = Object.entries({ 'te-toca': '#/', tablero: '#/tablero', calendario: '#/calendario', editor: '#/editor', metricas: '#/metricas', claude: '#/claude', estilos: '#/estilos', estilo: '#/estilos/natural', ajustes: '#/ajustes', equipo: '#/equipo', mas: '#/mas', 'ficha-revisar': '#/pieza/' + F, 'ficha-editandose': '#/pieza/' + ed, 'ficha-idea': '#/pieza/' + db.piezas.find(p => p.fase === 'guion').id }).filter(([k]) => !solo.length || solo.includes(k));
// una página por tamaño y tema, que va pasando por todas las pantallas
await Promise.all((op('ancho') ? [+op('ancho')] : [390, 1440]).flatMap(ancho => (op('tema') ? [op('tema')] : ['light', 'dark']).map(async tema => {
  const p = await chrome.pagina({ ancho, alto: ancho < 700 ? 844 : 900, tema, banco: { db, yo: quien, espera: 5 } });
  await p.ir(s.url + '/#/'); await p.hasta(`!!document.querySelector('.tabbar')`, 12000); await espera(500);
  for (const [k, h] of PANT) {
    await p.js(`location.hash = ${JSON.stringify(h)}`); await espera(450); try { await p.hasta(`!!document.querySelector('#app h1') && !document.querySelector('.esq') && ![...document.querySelectorAll('.pantalla video')].some(v => v.offsetParent && v.readyState < 2 && !v.error)`, 4000); } catch (e) { console.log('  a medias:', k, ancho); }
    await p.js('scrollTo(0, 0)'); await espera(120);
    writeFileSync(join(salida, `${k}-${ancho}-${tema === 'light' ? 'claro' : 'oscuro'}${quien === 'u-moha' ? '' : '-' + quien.slice(2)}.png`), await p.captura()); n++;
  }
  if (p.errores.length) console.log('  error', ancho, tema, p.errores[0].slice(0, 200));
})));
chrome.cerrar(); s.cerrar(); console.log(n, 'capturas en', salida); process.exit(0);

// Imprime guia.html a PDF con Chrome sin ventana (A4, con fondos), en dos pasadas: la primera para saber en qué página
// cae cada sección (paginas.py) y la segunda con esos números en el índice. Node 24 sin dependencias.
// Uso: node genera.mjs [ruta del PDF final]   (por defecto, «Guía del Estudio de contenido.pdf» en esta carpeta)
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const SALIDA = process.argv[2] || path.join(DIR, 'Guía del Estudio de contenido.pdf');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', DBG = 9242;
const espera = ms => new Promise(r => setTimeout(r, ms));
const perfil = mkdtempSync(path.join(DIR, '.perfil-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${perfil}`, '--no-first-run', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const fin = () => { try { chrome.kill(); } catch (e) {} setTimeout(() => rmSync(perfil, { recursive: true, force: true }), 400); };
process.on('exit', fin);
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${DBG}/json/version`)).ok) break; } catch (e) {} await espera(250); }
const t = await (await fetch(`http://127.0.0.1:${DBG}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let n = 0; const pend = new Map(), oy = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.mal(new Error(d.error.message)) : p.ok(d.result); } else oy.forEach(f => f(d)); };
const send = (method, params = {}) => new Promise((ok, mal) => { const id = ++n; pend.set(id, { ok, mal }); ws.send(JSON.stringify({ id, method, params })); });
const evento = nom => new Promise(ok => { const f = d => { if (d.method === nom) { oy.splice(oy.indexOf(f), 1); ok(d.params); } }; oy.push(f); });
await send('Page.enable');
async function imprimir(destino) {
  const c = evento('Page.loadEventFired'); await send('Page.navigate', { url: 'file://' + path.join(DIR, 'guia.html') }); await c;
  await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))))', awaitPromise: true });
  await espera(500);
  const { data } = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false, generateDocumentOutline: true, generateTaggedPDF: true });
  writeFileSync(destino, Buffer.from(data, 'base64'));
  return JSON.parse(execFileSync('python3', [path.join(DIR, 'paginas.py'), destino], { encoding: 'utf8' }));
}
writeFileSync(path.join(DIR, 'paginas.js'), 'window.PAGINAS = {};\n');
const a = await imprimir(SALIDA);
writeFileSync(path.join(DIR, 'paginas.js'), 'window.PAGINAS = ' + JSON.stringify(a.paginas) + ';\n');
const b = await imprimir(SALIDA);
const igual = JSON.stringify(a.paginas) === JSON.stringify(b.paginas);
console.log(`${b.total} páginas · índice ${igual ? 'correcto' : 'DESCUADRADO: vuelve a ejecutarlo'} ·`, SALIDA);
console.log(JSON.stringify(b.paginas));
fin(); setTimeout(() => process.exit(igual ? 0 : 1), 500);

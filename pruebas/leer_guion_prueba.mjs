// «Leer guion» (0.24.0): el guion entero, con el Markdown de Obsidian. Sin navegador, en modo de prueba.
// Uso: node pruebas/leer_guion_prueba.mjs
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const app = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [], set onclick(f) {} };
globalThis.location = { hash: '#/', origin: 'http://x', pathname: '/' };
globalThis.window = { addEventListener() {}, ESTUDIO_CONFIG: {} };
globalThis.document = { addEventListener() {}, querySelector: s => (s === '#app' ? app : null), querySelectorAll: () => [], body: { classList: { toggle() {} }, appendChild() {} },
  documentElement: { dataset: {} }, activeElement: null, visibilityState: 'visible', createElement: () => ({ setAttribute() {}, remove() {} }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.scrollTo = () => {}; globalThis.scrollY = 0; globalThis.history = { length: 1 };
console.error = () => {}; console.warn = () => {};
await import('../app/app.js');
const { datos, S, pintar } = window.__estudio;
let n = 0, mal = 0;
const ok = (c, m) => { n++; if (!c) mal++; console.log((c ? 'ok    ' : 'FALLA ') + m); };
await datos.entrarComo('u-moha'); S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0]; const e = S.esp.id;
Object.assign(S, { miembros: await datos.miembros(e), piezas: await datos.piezas(e), perm: await datos.misPermisos(e), canales: await datos.canales(e), filtro: '' });
const k = Object.keys(mem).find(x => { try { return Array.isArray(JSON.parse(mem[x]).piezas); } catch (_) { return false; } });
const p = S.piezas.find(x => x.fase === 'idea' && x.formato !== 'carrusel') || S.piezas.find(x => x.formato === 'largo');
const ver = async h => { location.hash = h; await pintar(); await new Promise(r => setTimeout(r, 60)); return app.innerHTML; };
await datos.actualizarPieza(p.id, { titulo: 'Qué <i>cenar</i>', guion_gancho: '> Lo digo **literal**\n> y sigo', guion_cta: 'Escríbeme',
  guion_desarrollo: ['### Chuleta de grabación', '*Una nota mía con **negrita** dentro.*', '- Uno', '  - Dentro de uno', '1. Primero', '3. Tercero', '**Bloque 1 · Título** (a mitad)', 'Mira [[Carpeta/Nota larga#Parte|esto]] y [[Otra/Nota sola]] <script>x</script>',
    '| A | B |', '|---|---|', '| 1 | 2 |', '### Versiones anteriores, sustituidas', 'Viejo', '#### Dentro de lo viejo', 'Más viejo', '### Notas del director', 'Final'].join('\n') });
S.piezas = await datos.piezas(e);
let h = await ver('#/guion/' + p.id);
const hoja = x => (x.split('<article class="lec-hoja">')[1] || '').split('</article>')[0]; let g = hoja(h);
ok(/<blockquote><p>Lo digo <b>literal<\/b><\/p><p>y sigo<\/p><\/blockquote>/.test(g), 'las citas, juntas y destacadas');
ok(g.indexOf('>Gancho<') < g.indexOf('>Desarrollo<') && g.indexOf('>Desarrollo<') < g.indexOf('>Llamada a la acción<') && g.includes('Escríbeme'), 'gancho, desarrollo y llamada a la acción, seguidos');
ok(g.includes('<p class="lec-nota">Una nota mía con <b>negrita</b> dentro.</p>'), 'el párrafo entero en cursiva es una nota');
ok(g.includes('<li class="n1 ul">Dentro de uno</li>') && g.includes('value="3">Tercero'), 'listas dentro de listas y los números de verdad');
ok(g.includes('Mira esto y Nota sola &lt;script&gt;'), 'los enlaces de Obsidian se leen y el texto nunca es página');
ok(/<th>A<\/th>/.test(g) && /<td>2<\/td>/.test(g), 'las tablas');
ok(/<details class="lec-vieja"><summary>Versiones anteriores, sustituidas<\/summary><div><p>Viejo<\/p>.*Más viejo<\/p><\/div><\/details>.*Notas del director.*Final/s.test(g), 'lo sustituido, plegado, y lo de después no');
ok(!/lec-ir"[^>]*>Dentro de lo viejo/.test(h) && /lec-ir"[^>]*>Bloque 1 · Título \(a mitad\)/.test(h), 'el índice lleva los bloques y no lo viejo');
ok(h.includes('Solo la chuleta'), 'con chuleta de grabación, su botón');
mem['estudio-lec-chuleta:' + p.id] = 'true'; g = hoja(await ver('#/guion/' + p.id));
ok(g.includes('Bloque 1') && !g.includes('Viejo') && !g.includes('Final') && !g.includes('Escríbeme'), '«Solo la chuleta» enseña solo su apartado');
ok((await ver('#/pieza/' + p.id)).includes(`href="#/guion/${p.id}"`), 'la ficha lleva a «Leer guion»');
await datos.actualizarPieza(p.id, { guion_gancho: '', guion_desarrollo: '', guion_cta: '' }); S.piezas = await datos.piezas(e);
ok((await ver('#/guion/' + p.id)).includes('todavía no tiene guion') && !(await ver('#/pieza/' + p.id)).includes('#/guion/'), 'sin guion: lo dice, y la ficha no enseña el botón');
console.log(`\n${n - mal}/${n} comprobaciones bien${mal ? `, ${mal} FALLAN` : ''}`);
process.exit(mal ? 1 : 0);

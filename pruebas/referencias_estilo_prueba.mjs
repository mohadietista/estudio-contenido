// Los vídeos de referencia y la nota, en la ficha del estilo y en las peticiones (0.23.0). Sin navegador, en modo de prueba.
// Uso: node pruebas/referencias_estilo_prueba.mjs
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
const entrar = async u => { await datos.entrarComo(u); S.yo = await datos.sesion(); S.espacios = await datos.espacios(); S.esp = S.espacios[0]; const e = S.esp.id;
  Object.assign(S, { miembros: await datos.miembros(e), piezas: await datos.piezas(e), perm: await datos.misPermisos(e), canales: await datos.canales(e), estilos: await datos.estilos(e), peticiones: await datos.peticionesEstilos(e), funciona: { claude: true }, filtro: '' }); };
const ver = async h => { location.hash = h; await pintar(); await new Promise(r => setTimeout(r, 120)); return app.innerHTML; };   // la pantalla se repinta sola cuando llegan los enlaces
const IG = 'https://www.instagram.com/bryanlowwww/reel/DU2cBnSj5Kq/';
await entrar('u-moha');
await datos.pedirEstilo(S.esp.id, 'crear', null, { formato: 'vertical', nombre: 'Yapping', videos: [IG], nota: 'Los subtítulos <b>limpios</b>' });
datos.hacerPeticionesDemo();
await datos.pedirEstilo(S.esp.id, 'mejorar', 'yapping', { videos: ['https://www.tiktok.com/@otra/video/1'], nota: 'El ritmo' });
datos.hacerPeticionesDemo();
await entrar('u-moha');
let h = await ver('#/estilos');
ok(h.includes(`href="${IG}"`), 'la lista de peticiones lleva el enlace');
h = await ver('#/estilos/yapping');
ok(h.includes('Vídeos de referencia') && h.includes(`href="${IG}" target="_blank" rel="noopener noreferrer"`) && h.includes('Ver en Instagram · @bryanlowwww'), 'la ficha enseña el vídeo de Instagram y su cuenta');
ok(h.includes('Ver en TikTok · @otra') && h.includes('«El ritmo»') && h.includes('para mejorarlo'), 'y los de la mejora, con su nota');
ok(h.includes('«Los subtítulos &lt;b&gt;limpios&lt;/b&gt;»'), 'la nota sale tal cual, sin que su texto se convierta en página');
S.peticiones = [];
ok((await ver('#/estilos/yapping')).includes(`href="${IG}"`), 'aunque la petición ya no esté entre las recientes');
S.peticiones = [{ id: 'mala', accion: 'mejorar', clave: 'lista', estado: 'hecha', datos: { videos: ['javascript:alert(1)'] }, resultado: {}, creado: new Date().toISOString() }];
h = await ver('#/estilos/lista');
ok(h.includes('javascript:alert(1)') && !h.includes('href="javascript'), 'lo que no es de un sitio admitido no se convierte en enlace');
S.peticiones = [];
ok(!(await ver('#/estilos/clon')).includes('Vídeos de referencia'), 'un estilo sin referencias no enseña el apartado');
await datos.entrarComo('u-sara');
ok((await datos.referenciasEstilos(S.esp.id)).length === 0, 'quien no gestiona estilos no las recibe');
console.log(`\n${n - mal}/${n} comprobaciones bien${mal ? `, ${mal} FALLAN` : ''}`);
process.exit(mal ? 1 : 0);

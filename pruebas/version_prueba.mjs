// 0.20.0 · La app se guarda entera por versión (app/sw.js): si algo cambia en app/ sin subir la versión, no le llega a nadie.
// Uso: node pruebas/version_prueba.mjs [rama publicada, por defecto main]
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archivos, huella } from '../herramientas/version.mjs';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..'), lee = f => readFileSync(join(RAIZ, f), 'utf8'), base = process.argv[2] || 'main';
let n = 0, fallos = 0; const ok = (c, m) => { n++; if (!c) fallos++; console.log(c ? 'ok   ' : 'FALLA', m); };
const V = lee('VERSION').trim(), sw = lee('app/sw.js'), H = archivos(sw), A = H.map(x => x[0]);
ok(sw.includes(`const V = '${V}'`) && lee('app/app.js').includes(`export const VERSION = '${V}'`) && lee('CHANGELOG.md').includes(`## ${V} `), `VERSION, sw.js, app.js y CHANGELOG dicen ${V}`);
const mal = H.filter(([f, h]) => !existsSync(join(RAIZ, 'app', f)) || huella(readFileSync(join(RAIZ, 'app', f))) !== h).map(x => x[0]); ok(A.length > 20 && !mal.length, `la huella de los ${A.length} archivos es la suya` + (mal.length ? `: no la de ${mal.join(', ')} (lanza node herramientas/version.mjs)` : ''));
const dirs = ['index.html', 'conectar.html'].flatMap(f => [...lee('app/' + f).matchAll(/(?:src|href)="([^":]+\.(?:js|css)[^"]*)"/g)].map(m => m[1])).concat([...lee('app/app.js').matchAll(/from '\.\/([^']+)'/g)].map(m => m[1])), sin = dirs.filter(d => !d.endsWith(`?v=${V}`)); ok(dirs.length > 15 && !sin.length, 'cada archivo de código se pide con la versión en su dirección' + (sin.length ? ': ' + sin : ''));
const falta = A.filter(f => !existsSync(join(RAIZ, 'app', f))); ok(!falta.length, 'todo lo que se guarda existe' + (falta.length ? ': ' + falta : ''));
const codigo = readdirSync(join(RAIZ, 'app')).filter(f => /\.(js|css|html)$/.test(f) && f !== 'sw.js' && !A.includes(f)); ok(!codigo.length, 'no falta ningún archivo de código en la lista' + (codigo.length ? ': ' + codigo : ''));
const usa = [...lee('app/app.js').matchAll(/from '\.\/([^']+)'/g)].map(m => m[1].split('?')[0]).filter(f => !A.includes(f)); ok(!usa.length, 'ni ninguno de los que importa la app' + (usa.length ? ': ' + usa : ''));
let cambia = '', deBase = ''; try { cambia = execFileSync('git', ['diff', '--name-only', base, '--', 'app'], { cwd: RAIZ, encoding: 'utf8' }).trim(); deBase = execFileSync('git', ['show', `${base}:VERSION`], { cwd: RAIZ, encoding: 'utf8' }).trim(); } catch (e) { /* sin git */ }
ok(!cambia || deBase !== V, cambia ? `app/ cambia respecto a ${base} (${deBase}) y la versión también` : `app/ es la de ${base}`);
console.log(`${n - fallos}/${n} comprobaciones bien${fallos ? `, ${fallos} FALLAN` : ''}`); process.exit(fallos ? 1 : 0);

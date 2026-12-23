// Pone la versión y las huellas de la app (0.20.0). Hay que lanzarlo después de CUALQUIER cambio en app/, antes del commit.
// Uso: node herramientas/version.mjs            (recalcula las huellas de la versión de ahora)
//      node herramientas/version.mjs 0.21.0     (además, cambia la versión en todos los sitios de app/ y en VERSION; el CHANGELOG, a mano)
// La app se guarda entera en cada dispositivo (app/sw.js): cada archivo se pide con su versión en la dirección y solo se acepta si
// su huella es la de aquí. Si se publica a medias o llega una copia vieja, no se instala y se reintenta. Lo mira pruebas/version_prueba.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..'), lee = f => readFileSync(join(RAIZ, f), 'utf8');
export const huella = b => createHash('sha256').update(b).digest('hex').slice(0, 32);
export const RE = /const HUELLAS = \{([^}]*)\};/;
export const archivos = sw => [...RE.exec(sw)[1].matchAll(/'([^']+)': '([0-9a-f]*)'/g)].map(m => [m[1], m[2]]);
export const conHuellas = (sw, de) => sw.replace(RE, `const HUELLAS = {\n${archivos(sw).map(([f]) => `  '${f}': '${huella(de(f))}',`).join('\n')}\n};`);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const antes = lee('VERSION').trim(), nueva = process.argv[2] || antes; if (!/^\d+\.\d+\.\d+$/.test(nueva)) { console.log('La versión, así: 0.21.0'); process.exit(1); }
  const v = antes.replace(/\./g, '\\.'), pon = (f, re, por) => { const t = lee(f), u = t.replace(re, por); if (u !== t) writeFileSync(join(RAIZ, f), u); };
  if (nueva !== antes) {
    pon('app/app.js', new RegExp(`(VERSION = '|\\?v=)${v}`, 'g'), `$1${nueva}`); for (const f of ['index.html', 'conectar.html']) pon('app/' + f, new RegExp(`(content="|\\?v=)${v}`, 'g'), `$1${nueva}`);
    pon('app/sw.js', new RegExp(`const V = '${v}'`), `const V = '${nueva}'`); writeFileSync(join(RAIZ, 'VERSION'), nueva + '\n');
  }
  writeFileSync(join(RAIZ, 'app/sw.js'), conHuellas(lee('app/sw.js'), f => readFileSync(join(RAIZ, 'app', f))));
  console.log(`ConteniOS ${nueva}: ${archivos(lee('app/sw.js')).length} huellas puestas`);
}

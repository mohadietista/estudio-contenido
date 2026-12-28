// 0.20.0 · Una sola escala de diseño: 7 tamaños de letra (y 16 px en los campos), 4 radios y los espacios 2 · 4 · 6 · 8 · 12 · 16 · 24 · 32.
// Uso: node pruebas/escala_prueba.mjs
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../app/estilos.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), js = readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
let n = 0, fallos = 0; const ok = (c, m) => { n++; if (!c) fallos++; console.log(c ? 'ok   ' : 'FALLA', m); };
const lista = (re, t = css) => [...t.matchAll(re)].map(m => m[1].trim());
// Menos en «Leer guion» (.lec-…): ahí el tamaño lo elige quien lee y lo demás va en proporción (0.24.0)
const sinLec = css.replace(/[^{}]*\.lec-[^{}]*\{[^}]*\}/g, '');
const letras = lista(/(?<![\w-])font-size:([^;}]+)/g, sinLec).filter(v => !/^(var\(--(l[1-7]|campo)\)|0)(!important)?$/.test(v)); ok(!letras.length, 'la letra, solo de la escala' + (letras.length ? ': ' + letras : ''));
const px = lista(/--l[1-7]:([\d.]+)px/g).map(Number); ok(px.length === 7 && Math.min(...px) >= 11 && /--campo:16px/.test(css), `7 tamaños, ninguno por debajo de 11 px, y los campos a 16 (${px})`);
const radios = lista(/border-radius:([^;}]+)/g).flatMap(v => v.split(/\s+/)).filter(v => !/^(var\(--r[123p]\)|50%|0|inherit)$/.test(v)); ok(!radios.length, 'los radios, solo de la escala' + (radios.length ? ': ' + radios : ''));
const VALE = new Set([0, 1, 2, 4, 6, 8, 12, 16, 24, 32]), esp = lista(/(?<![\w-])(?:(?:row-|column-)?gap|(?:padding|margin)(?:-(?:top|right|bottom|left|block|inline))?):([^;}]+)/g).filter(v => !/calc|env|min\(|max\(/.test(v)).flatMap(v => [...v.matchAll(/(\d+(?:\.\d+)?)px/g)].map(m => +m[1])).filter(v => v <= 32 && !VALE.has(v)); ok(!esp.length, 'los espacios (hasta 32), solo de la escala' + (esp.length ? ': ' + [...new Set(esp)] : ''));
const dentro = lista(/style="([^"]*font-size[^"]*)"/g, js); ok(!dentro.length, 'ningún tamaño de letra escrito en la interfaz');
console.log(`${n - fallos}/${n} comprobaciones bien${fallos ? `, ${fallos} FALLAN` : ''}`); process.exit(fallos ? 1 : 0);

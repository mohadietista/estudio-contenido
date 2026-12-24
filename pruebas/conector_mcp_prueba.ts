// Prueba de la capa MCP del conector con Deno (sin red ni OAuth): el servidor de supabase/functions/mcp/index.ts con un
// Supabase de juguete, hablando MCP de verdad por HTTP (initialize, tools/list, tools/call) a través de createMcpHandler.
// Uso: npx deno run -A pruebas/conector_mcp_prueba.ts   (con DENO_DIR en una carpeta temporal si se quiere)
import { createMcpHandler } from 'npm:@modelcontextprotocol/server@2.6.0';
import { servidor } from '../supabase/functions/mcp/index.ts';

let n = 0, fallos = 0;
const ok = (c: unknown, m: string) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
const E = '11111111-1111-1111-1111-111111111111', U = '00000000-0000-0000-0000-0000000000d1';
const piezas = [{ id: '33333333-3333-3333-3333-000000000001', espacio_id: E, titulo: 'Creatina en 30 segundos', fase: 'guion', fecha: '2026-12-23', hora: '20:00', formato: 'reel', borrado: null }];
const apuntes: string[] = [], corregidas: any[] = [];
piezas.push({ id: '33333333-3333-3333-3333-000000000002', espacio_id: E, titulo: 'Para revisar', fase: 'para_revisar', fecha: null, hora: null, formato: 'reel', borrado: null, version_actual: 1 } as any);
const fake: any = {
  from(tabla: string) {
    let filas: any[] = tabla === 'miembros' ? [{ rol: 'dueno', usuario_id: U, espacios: { id: E, nombre: 'Moha' } }] : tabla === 'piezas' ? piezas.map(p => ({ ...p }))
      : tabla === 'espacios' ? [{ id: E, nombre: 'Moha', instrucciones_ia: 'Dos piezas al día si se puede.' }] : tabla === 'instrucciones_persona' ? [{ usuario_id: U, texto: 'De tú.' }] : [];
    let uno = false;
    const b: any = { select: () => b, eq: (k: string, v: any) => { filas = filas.filter(f => f[k] === undefined || String(f[k]) === String(v)); return b; }, is: () => b, gte: () => b, lte: () => b,
      in: () => b, ilike: () => b, order: () => b, limit: () => b, maybeSingle: () => { uno = true; return b; },
      then: (res: any, rej: any) => Promise.resolve({ data: uno ? filas[0] ?? null : filas, error: null }).then(res, rej) };
    return b;
  },
  async rpc(nombre: string, a: any) {
    if (nombre === 'conector_apuntar') apuntes.push('x');
    if (nombre === 'corregir') corregidas.push(...a.p_lista);
    return { data: nombre === 'mi_rol' ? 'dueno' : nombre === 'mis_permisos' ? { ver_todas_las_piezas: true } : null, error: null };
  },
};
const h = createMcpHandler(() => servidor(fake, { sub: U, client_id: 'c' }));
const rpc = async (id: number, method: string, params: any = {}) => {
  const r = await h.fetch(new Request('http://localhost/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) }));
  const t = await r.text();
  const linea = t.split('\n').find(l => l.startsWith('data:'));
  return { status: r.status, json: JSON.parse(linea ? linea.slice(5) : t) };
};
const ini = await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' } });
ok(ini.status === 200 && ini.json.result?.serverInfo?.name === 'conteniOS' && /mis_espacios/.test(ini.json.result?.instructions || ''), `initialize: servidor «conteniOS» con sus instrucciones (${ini.status})`);
const ins = ini.json.result?.instructions || '';
ok(/Antes de cambiar nada, di/.test(ins) && /llama a «instrucciones_del_espacio»/.test(ins) && /Publicar ni programar nada en redes/.test(ins) && ini.json.result?.serverInfo?.version === '0.22.1',
  'initialize: las instrucciones generales enteras (enseñar antes de cambiar, leer las del espacio, nunca publicar) y la versión 0.22.1');
const lista = await rpc(2, 'tools/list');
const nombres = (lista.json.result?.tools || []).map((t: any) => t.name);
ok(nombres.length === 33 && nombres.includes('peticiones') && nombres.includes('sacar_carruseles') && nombres.includes('elegir_carruseles') && nombres.includes('sacar_clips') && nombres.includes('elegir_clips') && nombres.includes('titulos_y_miniaturas') && nombres.includes('mover_en_cola') && nombres.includes('pedir_estilo_nuevo') && nombres.includes('mejorar_estilo') && nombres.includes('poner_estilo') && nombres.includes('metricas') && nombres.includes('corregir') && nombres.includes('a_la_papelera') && nombres.includes('instrucciones_del_espacio'), `tools/list: las 33 herramientas (11 de leer y 20 de escribir, con «mover_en_cola», «titulos_y_miniaturas», «sacar_clips» y «elegir_clips»)`);
const piezasT = (lista.json.result?.tools || []).find((t: any) => t.name === 'piezas');
ok(piezasT?.annotations?.readOnlyHint === true && piezasT?.inputSchema?.properties?.espacio_id && (piezasT?.inputSchema?.required || []).includes('espacio_id'), 'cada herramienta con su esquema (espacio_id obligatorio) y marcada de solo leer');
const esp = await rpc(3, 'tools/call', { name: 'mis_espacios', arguments: {} });
ok(/Moha: dueño/.test(esp.json.result?.content?.[0]?.text || '') && !esp.json.result?.isError, 'tools/call mis_espacios: contesta como la persona');
const pz = await rpc(4, 'tools/call', { name: 'piezas', arguments: { espacio_id: E } });
ok(/Creatina en 30 segundos/.test(pz.json.result?.content?.[0]?.text || '') && pz.json.result?.content?.length === 2, 'tools/call piezas: texto y los datos en JSON');
const malo = await rpc(5, 'tools/call', { name: 'piezas', arguments: { espacio_id: 'no-es-un-id' } });
ok(malo.json.error || malo.json.result?.isError, 'un id mal escrito lo para el esquema (error, sin llamar a la base)');
const pap = (lista.json.result?.tools || []).find((t: any) => t.name === 'a_la_papelera');
const cor = (lista.json.result?.tools || []).find((t: any) => t.name === 'corregir');
ok(pap?.annotations?.readOnlyHint === false && pap?.annotations?.destructiveHint === true && cor?.inputSchema?.properties?.correcciones?.type === 'array', 'las de escribir piden permiso (papelera, destructiva) y «corregir» lleva una lista');
const c1 = await rpc(6, 'tools/call', { name: 'corregir', arguments: { pieza_id: '33333333-3333-3333-3333-000000000002', correcciones: [{ minuto: '1:05', texto: 'Sube la música' }] } });
ok(!c1.json.result?.isError && corregidas[0]?.minuto === 65 && /1 corrección mandada/.test(c1.json.result?.content?.[0]?.text || ''), 'tools/call corregir: la lista pasa el esquema y el minuto llega en segundos');
const c2 = await rpc(7, 'tools/call', { name: 'mover_pieza', arguments: { pieza_id: '33333333-3333-3333-3333-000000000001', hora: '25:00' } });
ok(c2.json.error || c2.json.result?.isError, 'una hora imposible la para el esquema');
const ie = await rpc(8, 'tools/call', { name: 'instrucciones_del_espacio', arguments: { espacio_id: E } });
ok(!ie.json.result?.isError && /Dos piezas al día si se puede\./.test(ie.json.result?.content?.[0]?.text || '') && /De tú\./.test(ie.json.result?.content?.[0]?.text || ''), 'tools/call instrucciones_del_espacio: las del espacio y las de la persona');
ok(apuntes.length >= 3, 'cada llamada queda apuntada');
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
Deno.exit(fallos ? 1 : 0);

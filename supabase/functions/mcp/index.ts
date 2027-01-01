// Conector de ConteniOS (fase 3, 0.9.2: leer y escribir) · Edge Function «mcp» de Supabase.
// Servidor MCP remoto (HTTP «streamable», sin estado) para que cada persona use ConteniOS desde su propia IA (Claude,
// ChatGPT…), entrando con su cuenta por el servidor OAuth 2.1 de Supabase Auth. Diseño: docs/CONECTOR.md.
//
// Paquetes (exportaciones comprobadas en los paquetes publicados el 21-12-2026, no de memoria):
//   · @supabase/server 1.10.0: withOAuthProtectedResource (metadatos RFC 9728 en «…/mcp/oauth-protected-resource» y el
//     `WWW-Authenticate` del 401) y withSupabase (comprueba el token de la persona contra el JWKS del proyecto y da
//     `ctx.supabase`, un cliente QUE ACTÚA COMO ELLA, y `ctx.jwtClaims`).
//   · @modelcontextprotocol/server 2.6.0: McpServer y createMcpHandler (devuelve un objeto con `.fetch(req)`).
// La 0.9.0 importaba withOAuthProtectedResource de @supabase/middleware (no está ahí) y llamaba al manejador como una
// función: no arrancaba (BOOT_ERROR).
//
// La identidad: TODAS las herramientas usan `ctx.supabase` (RLS y funciones de siempre). El contexto trae también un cliente
// de administración que se salta la RLS: aquí no se usa nunca (una prueba lo comprueba).
// Desplegar con «Verify JWT» apagado (si no, la pasarela no deja descubrir el OAuth).

import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.6.0';
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1.10.0';
import { z } from 'npm:zod@4';
import { HERRAMIENTAS, INSTRUCCIONES, VERSION_CONECTOR, llamar } from './herramientas.js';

const PROYECTO = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
const EMISOR = `${PROYECTO}/auth/v1`;               // el servidor OAuth (Supabase Auth del proyecto)
const RECURSO = `${PROYECTO}/functions/v1/mcp`;    // la URL que se pega en Claude/ChatGPT: «resource» tiene que ser exactamente esta

// Los parámetros sencillos de herramientas.js → zod (lo que pide el SDK de MCP)
function esquema(parametros: Record<string, any>) {
  const forma: Record<string, any> = {};
  for (const [k, p] of Object.entries(parametros)) {
    let t: any;
    if (p.tipo === 'uuid') t = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);   // como la base (z.uuid() de zod 4 es más estricto)
    else if (p.tipo === 'fecha') t = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    else if (p.tipo === 'enum') t = z.enum(p.valores);
    else if (p.tipo === 'entero') t = z.number().int().min(p.min ?? 0).max(p.max ?? 1000);
    else if (p.tipo === 'hora') t = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
    else if (p.tipo === 'booleano') t = z.boolean();
    else if (p.tipo === 'enteros') t = z.array(z.number().int().min(p.min ?? 1).max(p.max ?? 20)).min(1).max(p.n ?? 10);
    else if (p.tipo === 'textos') t = z.array(z.string().min(1).max(p.max ?? 300)).max(p.n ?? 5);
    else if (p.tipo === 'filas') t = z.array(z.object(Object.fromEntries(Object.entries(p.campos).map(([c, x]: [string, any]) => {   // 0.26.0
      const u: any = x.tipo === 'fecha' ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/) : x.tipo === 'numero' ? z.number() : x.tipo === 'enum' ? z.enum(x.valores) : z.string().max(x.max ?? 500);
      return [c, x.opcional ? u.optional() : u]; })))).max(p.n ?? 200);
    else if (p.tipo === 'correcciones') t = z.array(z.object({ minuto: z.union([z.string().max(12), z.number().int().min(0)]).optional(), texto: z.string().min(1).max(4000) })).min(1).max(50);
    else t = z.string().max(p.max ?? 2000);
    forma[k] = p.opcional ? t.optional() : t;
  }
  return z.object(forma);
}

export function servidor(sb: any, claims: any) {
  // 0.12.2: las instrucciones generales (iguales para todos; lo de cada espacio, en la herramienta «instrucciones_del_espacio»)
  const s = new McpServer({ name: 'conteniOS', version: VERSION_CONECTOR }, { instructions: INSTRUCCIONES });
  for (const h of HERRAMIENTAS) {
    s.registerTool(h.nombre, { title: h.titulo, description: h.descripcion, inputSchema: esquema(h.parametros), annotations: h.anotaciones },
      async (args: any) => {
        const r: any = await llamar(sb, h.nombre, args, { uid: claims.sub, client_id: claims.client_id });
        const content: any[] = [{ type: 'text', text: r.texto }];
        if (r.datos !== undefined) content.push({ type: 'text', text: JSON.stringify(r.datos) });
        return { content, isError: !!r.error };
      });
  }
  return s;
}

const noAutorizado = () => new Response(JSON.stringify({ error: 'invalid_token', error_description: 'Este token no es de un conector de ConteniOS.' }),
  { status: 401, headers: { 'content-type': 'application/json' } });

export const manejar = withOAuthProtectedResource(
  { resourceServer: RECURSO, authorizationServer: EMISOR },
  withSupabase({ auth: 'user' }, async (req: Request, ctx: any) => {
    const claims = ctx.jwtClaims ?? {};
    // Solo tokens de este proyecto y emitidos a un cliente OAuth (un conector): el token de la app no vale aquí.
    if (claims.iss !== EMISOR || !claims.client_id || !claims.sub) return noAutorizado();
    return createMcpHandler(() => servidor(ctx.supabase, claims)).fetch(req);
  }),
);

if (import.meta.main) Deno.serve(manejar);

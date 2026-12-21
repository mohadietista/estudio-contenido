// Conector del Estudio (fase 3, 0.9.0) · Edge Function «mcp» de Supabase.
// Servidor MCP remoto (HTTP «streamable», sin estado) para que cada persona use el Estudio desde su propia IA (Claude,
// ChatGPT…), entrando con su cuenta por el servidor OAuth 2.1 de Supabase Auth. Sigue la guía oficial «Deploy MCP
// servers» (supabase.com/docs/guides/ai-tools/byo-mcp). Diseño: docs/CONECTOR.md.
//
// La identidad: `withSupabase({ auth: 'user' })` comprueba el token de la persona (firma contra el JWKS del proyecto,
// caducidad, emisor) y da un cliente de Supabase QUE ACTÚA COMO ELLA. Todas las herramientas usan ese cliente: RLS y
// funciones de siempre. Esta función NUNCA usa la clave maestra (una prueba busca su nombre en esta carpeta).
// Desplegar con verify_jwt = false (si no, la pasarela no deja descubrir el OAuth): ver docs/OPERACION.md.
//
// ⚠️ Sin probar en Deno todavía (no hay Deno ni la CLI en el ordenador de trabajo): se comprueba en el paso 0 de CONECTOR.md.
// Lo que sí está probado sin red es herramientas.js (pruebas/conector_prueba.mjs).

import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0';
import { pipeline, withOAuthProtectedResource } from 'npm:@supabase/middleware@1';
import { withSupabase } from 'npm:@supabase/server@^1.6.0';
import { z } from 'npm:zod@^4';
import { HERRAMIENTAS, VERSION_CONECTOR, llamar } from './herramientas.js';

const EMISOR = `${Deno.env.get('SUPABASE_URL')}/auth/v1`;

// Los parámetros sencillos de herramientas.js → zod (lo que pide el SDK de MCP)
function esquema(parametros: Record<string, any>) {
  const forma: Record<string, any> = {};
  for (const [k, p] of Object.entries(parametros)) {
    let t: any;
    if (p.tipo === 'uuid') t = z.string().uuid();
    else if (p.tipo === 'fecha') t = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    else if (p.tipo === 'enum') t = z.enum(p.valores);
    else if (p.tipo === 'entero') t = z.number().int().min(p.min ?? 0).max(p.max ?? 1000);
    else t = z.string().max(p.max ?? 2000);
    forma[k] = p.opcional ? t.optional() : t;
  }
  return forma;
}

function servidor(sb: any, claims: any) {
  const s = new McpServer({ name: 'estudio', version: VERSION_CONECTOR }, {
    instructions: 'Herramientas del Estudio de contenido con la cuenta de quien te ha conectado. Empieza por «mis_espacios». '
      + 'Solo ves y cambias lo que su rol permite. Nunca inventes cifras: si una herramienta dice «todavía sin datos», dilo.',
  });
  for (const h of HERRAMIENTAS) {
    s.registerTool(h.nombre, { title: h.titulo, description: h.descripcion, inputSchema: esquema(h.parametros), annotations: h.anotaciones },
      async (args: any) => {
        const r = await llamar(sb, h.nombre, args, { uid: claims.sub, client_id: claims.client_id });
        return { content: [{ type: 'text', text: r.texto }], ...(r.datos !== undefined ? { structuredContent: { datos: r.datos } } : {}), isError: !!r.error };
      });
  }
  return s;
}

const manejar = async (req: Request, ctx: any) => {
  const claims = ctx.claims ?? ctx.user ?? {};
  // Solo tokens de nuestro proyecto y emitidos a un cliente OAuth (un conector): el token de la app no vale aquí.
  if (claims.iss !== EMISOR || !claims.client_id || !claims.sub) {
    return new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401, headers: { 'content-type': 'application/json' } });
  }
  return createMcpHandler(() => servidor(ctx.supabase, claims))(req);
};

Deno.serve(pipeline([withOAuthProtectedResource(), withSupabase({ auth: 'user' })], manejar));

// Función «editor» de Supabase: la puerta del editor automático instalable (fase A, 0.14.0). Diseño: docs/EDITOR-INSTALABLE.md.
// La lógica está en acciones.js (se prueba sin red). Aquí solo se crea el cliente con la clave de servicio, que Supabase
// da a la función en sus variables y que NUNCA sale de aquí: el programa del editor solo tiene su token de ordenador.
// Desplegar con «Verify JWT» apagado: el editor no manda un JWT de Supabase sino su token (lo comprueba la parte 17).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { manejar } from './acciones.js';

const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req: Request) => manejar(req, sb));

# Conector del Estudio (fase 3, paso 1) · diseño

> **Estado: diseño para revisar, sin código.** Rama `conector-090`. Se construye cuando la sesión principal dé el visto bueno.
> Encargo en la bóveda: «Fase 3 - Encargo». Moha, 21-12-2026: «ella tiene que tener su propio contenido, su propio claude o
> chatGPT o donde ella lo quiera conectar».

## 0. En una frase

Un **servidor MCP remoto en una Edge Function de Supabase**, con la entrada por el **servidor OAuth 2.1 de Supabase Auth**
(beta): cada persona lo añade en su Claude (o ChatGPT), entra con su correo y su código como en la app, y la IA trabaja
**con la identidad de esa persona**: cada petición va a la base con su token, pasa por la RLS y las funciones de siempre y
nunca usa la clave maestra.

## 1. Lo que dice la documentación hoy (comprobado el 21-12-2026)

| Pieza | Estado | Lo que importa |
|---|---|---|
| **Servidor OAuth 2.1 de Supabase Auth** | Beta, en todos los planes, sin coste aparte (cada persona cuenta como MAU) | Código de autorización + PKCE, registro dinámico de clientes (DCR, hay que encenderlo), descubrimiento en `/.well-known/oauth-authorization-server/auth/v1`. **La página de consentimiento la ponemos nosotros** (`supabase.auth.oauth.getAuthorizationDetails` / `approveAuthorization` / `denyAuthorization`). El token que da es **un JWT normal de esa persona** (`sub`, `role: authenticated`) con un `client_id` más: la RLS y `auth.uid()` funcionan igual. Acceso de 1 h, renovación con rotación. Solo ámbitos OIDC (`email`, `profile`…): **no hay ámbitos propios** (no se puede dar «solo lectura» por OAuth). Pide **claves de firma asimétricas** (RS256/ES256). |
| **MCP en Edge Functions** | Guía oficial «Deploy MCP servers» (oct-2026) | `@modelcontextprotocol/server` + `@supabase/server` (`withSupabase({ auth: 'user' })` comprueba el token contra el JWKS del proyecto y da a cada herramienta un cliente **como esa persona**) + `withOAuthProtectedResource()` (el 401 con `WWW-Authenticate` y los metadatos). Transporte HTTP «streamable», sin estado. `verify_jwt = false` en esa función (si no, la pasarela no deja descubrir). URL: `https://<proyecto>.supabase.co/functions/v1/mcp`. |
| **Claude (conectores personalizados)** | Todos los planes (el gratuito, uno) | Ajustes → Conectores → Añadir conector personalizado → URL. Pide: 401 con `resource_metadata`, `resource` igual a la URL, metadatos del servidor de autorización, PKCE S256, DCR (o cliente propio). Vuelta: `https://claude.ai/api/mcp/auth_callback` (y `claude.com`). Funciona en web, escritorio, móvil y Claude Code (este con una vuelta a `localhost` con puerto variable: **hay que probarlo**, Supabase compara la dirección exacta). |
| **ChatGPT** | Confirmado solo en Business y Enterprise/Edu, en la web | «Add custom MCP server». Pide lo mismo (PKCE S256, DCR o cliente propio, `resource`). Las herramientas que escriben piden confirmación (todo lo que no lleve `readOnlyHint`). En Plus/Pro no está confirmado hoy. |

Fuentes: supabase.com/docs/guides/auth/oauth-server (getting-started, oauth-flows, token-security, mcp-authentication),
supabase.com/docs/guides/ai-tools/byo-mcp, supabase.com/docs/guides/functions/limits, supabase.com/pricing,
claude.com/docs/connectors/building/authentication, support.claude.com/en/articles/11175166,
developers.openai.com/api/docs/guides/developer-mode, developers.openai.com/plugins/build/auth, help.openai.com/en/articles/12584461.

## 2. Arquitectura

```
Claude / ChatGPT de cada persona
   │ 1. POST /functions/v1/mcp sin token → 401 + WWW-Authenticate: resource_metadata=…/mcp/oauth-protected-resource
   │ 2. lee los metadatos → servidor de autorización = https://<proyecto>.supabase.co/auth/v1
   │ 3. se registra (DCR) y abre /auth/v1/oauth/authorize (PKCE S256)
   ▼
Supabase Auth ──► redirige a la PÁGINA DE CONSENTIMIENTO del Estudio: https://estudio.mohadietista.com/app/conectar.html?authorization_id=…
                    · si no hay sesión: correo → código (lo mismo que la app) → vuelve aquí
                    · enseña «<Claude/ChatGPT> quiere usar el Estudio con tu cuenta (tus espacios: …)» → Permitir / No
                    · approveAuthorization → vuelta a Claude con el código
   │ 4. Claude cambia el código por el token (de esa persona) y llama a las herramientas con él
   ▼
Edge Function «mcp» (TypeScript, Deno)
   · withOAuthProtectedResource + withSupabase({auth:'user'}): token comprobado (firma, caducidad, iss); cliente Supabase COMO ESA PERSONA
   · cada herramienta = una consulta o una RPC de las que ya usa la app → RLS + comprobaciones de siempre
   · apunta cada llamada en `conector_uso` (quién, herramienta, cuándo, ok/error) con una RPC
   ▼
Postgres (RLS)  ← nunca la clave maestra: la función no lee SUPABASE_SERVICE_ROLE_KEY (una prueba lo comprueba)
```

- **Dónde vive el código:** `supabase/functions/mcp/index.ts` (la envoltura: MCP, OAuth y cliente) y
  `supabase/functions/mcp/herramientas.js` (la lista de herramientas y sus comprobaciones, en JavaScript sin nada de Deno,
  para poder probarlo con Node como el resto). La página `app/conectar.html` reutiliza `datos.js` para entrar.
- **Una dirección para todos:** `https://<proyecto>.supabase.co/functions/v1/mcp`. Cada persona ve solo sus espacios.

## 3. Cómo entra una persona

1. En su Claude: Ajustes → Conectores → Añadir conector personalizado → nombre «Estudio» y la URL del §2.
2. Pulsa Conectar: se abre la página del Estudio. Si no ha entrado nunca en ese navegador, pone su correo y el código que le
   llega (el mismo correo y SMTP de la app; el registro sigue cerrado: solo entra quien ya tiene cuenta o invitación).
3. La página dice qué IA pide entrar y con qué cuenta, y lista sus espacios y su rol. **Permitir** → vuelve a Claude.
4. Desde entonces, en cada conversación, el conector actúa como ella. Puede **desconectarlo** desde Claude o desde el
   Estudio (Ajustes → «Conectores», que lista los clientes con permiso y llama a `revokeGrant`).

## 4. La identidad hasta la base de datos

- El token es un JWT de Supabase de esa persona: la función lo pasa tal cual a PostgREST y a las RPC. `auth.uid()` es ella,
  la RLS decide, y las funciones (`crear_pieza`, `mover_pieza`, `corregir`…) hacen sus comprobaciones de siempre.
- **El token no está atado al conector** (Supabase no admite indicadores de recurso): un token del conector valdría contra la
  API normal con los mismos derechos que la persona tiene en la app. No da más de lo que ella ya puede hacer, pero para
  acotarlo (parte 12):
  - `es_conector()` = `auth.jwt() ->> 'client_id' is not null`.
  - Con un token de conector **no se puede**: equipo y permisos (`invitar`, `cambiar_rol`, `cambiar_permisos`,
    `quitar_miembro`), crear espacios, canales y reparto, sacar de la papelera, `reintentar_claude`, ni escribir mensajes
    «a Claude» (el Claude del Mac de Moha solo lo usa Moha desde la app). Lo comprueban las propias funciones y la RLS.
  - La función además comprueba `iss` (que es nuestro proyecto) y que haya `client_id`.
- La función **no lee** la clave maestra aunque Supabase la ponga en sus variables; una prueba busca su nombre en el código.

## 5. Herramientas

Todas devuelven texto claro para la IA y un JSON. Las de lectura llevan `readOnlyHint` (ChatGPT y Claude no piden
confirmación); las que escriben, no (las dos piden permiso). Cada una dice en su descripción qué comprueba.

### 5.1 Primero, solo lectura (0.9.0)

| Herramienta | Qué hace | Con qué |
|---|---|---|
| `mis_espacios` | Espacios de la persona, su rol y sus permisos en cada uno | `miembros` + `mis_permisos` |
| `piezas` | Lista por espacio, fechas, fase, canal o texto | `piezas` (RLS: el editor sin «ver todas» solo ve lo suyo) |
| `pieza` | Una pieza entera: guion, indicaciones, versiones, correcciones y chat | tablas con RLS |
| `calendario` | Semana o mes, con quién edita y si la puede abrir o mover | RPC `calendario` |
| `canales` | Canales del espacio y su reparto | `canales` |
| `cola_edicion` | Qué hace el editor automático y la cola | `editor_estado` + `piezas` (RLS: «ver todas») |
| `metricas` | Cifras de una pieza o del periodo, frente a su mediana | `metricas_piezas` / `metricas_cuenta` (RLS: `puede_ver_metricas`) |

### 5.2 Después, escribir (0.9.1)

| Herramienta | Qué hace | Con qué (comprobaciones) |
|---|---|---|
| `crear_pieza` | Pieza nueva (idea, guion o por grabar), con canal | RPC `crear_pieza` (dueño; colaborador solo ideas) |
| `actualizar_pieza` | Título, formato, idea, gancho, desarrollo, CTA, indicaciones | `update piezas` con RLS + el guardián (cada rol, lo suyo) |
| `cambiar_fase` | Solo entre idea, guion, por grabar y grabado | `update` con RLS + guardián; lo demás va por sus botones |
| `mover_pieza` | Fecha y hora | RPC `mover_pieza` («editar calendario») |
| `asignar` | Quién edita: una persona o el editor automático | RPC `asignar` («asignar piezas») |
| `mandar_a_editar` / `quitar_de_la_cola` | Al editor automático, con estilo e indicaciones | RPC `mandar_a_editar` / `cancelar_edicion` (dueño) |
| `subir_editado` / `mandar_a_revisar` | Enlace de la versión nueva | RPC `subir_editado` / `listo_para_revisar` (dueño o quien edita) |
| `corregir` | Correcciones por minuto sobre lo que está para revisar | RPC `corregir` (dueño) |
| `marcar_correccion` | Hecha o no | RPC `marcar_correccion` (dueño o quien edita) |
| `escribir_en_el_chat` | Un mensaje en el chat de la pieza (nunca «a Claude») | `insert mensajes` con RLS |
| `a_la_papelera` | Borrar = papelera 30 días | RPC `a_la_papelera` (dueño) |

Fuera de la primera versión (se valoran después, con Moha): `aprobar` (hoy solo desde la app, mirando el vídeo),
`rellenar_semana`, `ordenar_cola`.

## 6. Lo que nunca hace

- **Borrar** (como mucho, papelera) ni sacar de la papelera.
- **Publicar** en redes ni programar nada fuera del Estudio.
- **Escribir a nadie**: ni correos, ni invitaciones, ni mensajes a Claude del Mac de otro.
- **Tocar el equipo**: roles, permisos, invitaciones, espacios, canales.
- **Usar la clave maestra** o actuar como otra persona.
- **Aprobar** (en la primera versión).
- Ver lo que esa persona no ve en la app.

## 7. Cómo se prueba (automático)

1. **RLS** (`supabase/pruebas_rls.sql`): para cada herramienta, lo que la persona puede y no puede hacer, **con un token de
   conector** (claims con `client_id`) y sin él: el dueño hace lo suyo; el editor sin «ver todas» no ve lo ajeno; el
   colaborador solo sus ideas; con conector no se invita, no se cambian permisos, no se sacan cosas de la papelera ni se
   escribe a Claude; quien no es del espacio no ve nada.
2. **Herramientas sin red** (`pruebas/conector_prueba.mjs`, Node): `herramientas.js` con un Supabase de juguete que hace de
   PostgREST y de RPC y aplica reglas de rol: cada herramienta, sus validaciones (fechas, fases, campos permitidos), sus
   anotaciones (`readOnlyHint` solo en las de leer), que ninguna llame a algo de la lista prohibida y que el código no
   nombre la clave maestra.
3. **Cliente MCP de prueba contra el conector de verdad** (`pruebas/conector_real.mjs`, manual, como `chat_limites_real.py`):
   habla MCP por HTTP (`initialize`, `tools/list`, `tools/call`) con el token de una persona de prueba; comprueba el 401 y
   los metadatos sin token, que las de leer devuelven lo que ve en la app y que lo prohibido da error. Y una pasada con el
   MCP Inspector.
4. **Con Claude y con ChatGPT de verdad**: conectar, leer, crear una pieza de prueba y mandarla a la papelera.
5. `revisor-estudio` para la página de consentimiento y Ajustes → Conectores.

No hay Deno ni la CLI de Supabase en el Mac: las pruebas 1 y 2 no los necesitan; para desplegar, `npx supabase` o el
editor de funciones del panel.

## 8. Cuotas (plan gratuito)

| Qué | Límite | Uso esperado |
|---|---|---|
| Invocaciones de Edge Functions | 500.000/mes | Cada llamada a una herramienta = 1 (más `initialize`/`tools/list` al abrir). Una persona muy activa: ~200/día → ~6.000/mes. |
| CPU por petición | 2 s (sin contar la espera de la base) | Consultas pequeñas: holgado. |
| Tiempo por petición | 150 s | Holgado. |
| MAU de Auth | 50.000 | Unas pocas personas. |
| Proyecto parado tras 1 semana sin uso | — | No pasa: el trabajador del Mac llama cada 15 s. |
| Clientes OAuth registrados | Se acumulan (uno por conexión nueva) | Limpiar de vez en cuando los que no tienen permisos vivos. |

## 9. Lo que hay que hacer a mano en el panel de Supabase

1. **Claves de firma asimétricas** (Settings → JWT Keys → pasar a ES256/RS256 y rotar). Antes, comprobar que la app y el
   trabajador siguen entrando (usan la clave pública y la secreta, no la firma antigua). **Es el paso con más riesgo**: se
   hace con calma y con copia del día.
2. **Authentication → OAuth Server**: activar; **Authorization Path** = la ruta de `app/conectar.html` (sobre la Site URL);
   **Allow Dynamic OAuth Apps** = activado.
3. **Authentication → URL Configuration**: comprobar la Site URL (el dominio del Estudio).
4. **Edge Functions**: desplegar `mcp` con `verify_jwt = false` (`npx supabase functions deploy mcp --no-verify-jwt` o desde
   el panel).
5. **SQL**: la parte 12 (bloqueos con token de conector y `conector_uso`) y `pruebas_rls.sql`.

## 10. Riesgos y alternativa

- **Beta**: el servidor OAuth de Supabase está en beta y el MCP en Edge Functions tiene dos meses. Si algo falla en el
  camino (Claude Code con `localhost`, el parámetro `resource` de ChatGPT, la vuelta sin `iss`), se prueba primero con el
  paso 0 de §11 antes de escribir herramientas.
- **ChatGPT**: hoy solo en Business y Enterprise/Edu. Para Amal y Ayman, lo realista es Claude (gratis, un conector).
- **Sin ámbitos ni audiencia**: lo acotamos con `client_id` en la parte 12 (§4).
- **Alternativa si OAuth no va**: **token personal**. En Ajustes del Estudio, «Crear token para mi IA» (se guarda solo su
  huella); en Claude, el conector con «cabecera de API» (todos los planes). La función busca la huella y actúa como esa
  persona con un JWT corto firmado para ella. Vale para Claude; ChatGPT solo admite OAuth o nada.

## 11. Plan

0. **Prueba de humo (½ día)**: activar OAuth en el proyecto, la página de consentimiento mínima y una función con
   `whoami`; conectarla desde Claude web y Claude Code. Si no va, se para y se propone el token personal.
1. **0.9.0**: parte 12, página de consentimiento completa, Ajustes → Conectores, herramientas de lectura, pruebas 1-3.
2. **0.9.1**: herramientas de escritura con sus pruebas RLS.
3. Probar con Claude (Moha) y, si hay cuenta, con ChatGPT. Nadie más hasta que Moha lo pruebe.

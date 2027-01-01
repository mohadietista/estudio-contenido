# Pruebas de ConteniOS

Qué pruebas tiene ConteniOS, qué mira cada una, cómo se lanzan y qué hay que pasar antes de publicar una versión.
Todos los comandos se lanzan **desde la raíz del repositorio**. Recuentos de la versión 0.8.0 (21-12-2026).

## Tipos de prueba

| Tipo | Qué es | Dónde |
|---|---|---|
| **App sin navegador** | Node carga los módulos de `app/` con un DOM de mentira (un `document`, un `localStorage` en memoria y un `#app` que solo guarda el HTML pintado). Pinta vistas y recorre el modo de prueba (demo) sin abrir nada. | `pruebas/*.mjs` |
| **Trabajador y orden `estudio`** | Python importa `trabajador/estudio_trabajador.py` y `trabajador/estudio_cli.py` y les pasa un **Supabase de juguete**: una clase que imita la API REST (PostgREST) y Storage en memoria. No hay red, ni Claude, ni Drive: lo que saldría fuera se cambia por funciones falsas. Una clave de mentira en una carpeta temporal. | `pruebas/*_prueba.py` |
| **Permisos en Supabase (RLS)** | Un SQL que se pega en el editor SQL de Supabase. Hace de dueño, editor, colaborador y de alguien de fuera, y apunta qué le deja hacer la base de datos a cada uno. Lo deshace todo al acabar. | `supabase/pruebas_rls.sql` |
| **Prueba real con Claude (manual)** | Lanza de verdad el Claude del chat con sus límites para ver qué consigue hacer. Gasta una llamada. | `pruebas/chat_limites_real.py` |
| **Revisión visual** | Un agente recorre la app en el navegador, en modo demo, con los tres roles, en móvil y ordenador, tema claro y oscuro. | Agente `revisor-estudio` (fuera de este repo) |

Las pruebas automáticas terminan con una línea `N/N comprobaciones bien` (o `…, X FALLAN`) y salen con código 0 si todo va bien y 1 si algo falla. Cada comprobación se imprime como `ok …` o `FALLA …`.

## Pruebas de la app (Node)

Necesitan Node 18 o más moderno. No escriben archivos: todo va en memoria.

### `pruebas/recorrido-demo.mjs` · 106 comprobaciones

```sh
node pruebas/recorrido-demo.mjs
```

Prueba el **motor de datos del modo demo** (`app/datos.js`), sin pintar nada. Sigue una pieza de principio a fin y comprueba lo que cada rol puede y no puede hacer:

- El recorrido: el dueño crea una pieza y la asigna al editor → el editor sube el editado y lo marca listo → el dueño corrige con el minuto → el editor corrige → el dueño aprueba y la pieza queda en el calendario. «Te toca» le sale a quien corresponde en cada paso.
- Permisos por rol: el editor ve todo y mueve el calendario, pero no asigna ni aprueba; si el dueño le apaga «ver todas las piezas», solo ve lo suyo. La colaboradora crea ideas y sube brutos, y nada más.
- Equipo (invitar, cambiar rol, quitar), canales (solo el dueño los cambia) y reparto por canal (qué días edita el editor y cuáles Claude).
- Editor del Mac (la app lo lee, no lo escribe), «Mandar a editar» y su cola, el chat con Claude (solo el dueño; el modo demo simula la respuesta), seguridad de la app y métricas (las ven el dueño y el editor con «ver todas», la colaboradora no).

Tarda unos 6 segundos (espera a las respuestas simuladas de Claude).

### `pruebas/sin_perder_prueba.mjs` · 43 casos (0.19.1 y 0.20.0)

```sh
node pruebas/sin_perder_prueba.mjs                 # un minuto
node pruebas/sin_perder_prueba.mjs /ruta/a/otra/app   # con una versión anterior tienen que fallar los casos que arregló la siguiente
SOLO=P3 node pruebas/sin_perder_prueba.mjs         # solo los casos que empiezan por «P3»
CPU=6 node pruebas/sin_perder_prueba.mjs           # como con el ordenador cargado: tiene que salir igual
```

Que **nada de lo escrito se pierda ni acabe en otra pieza**. Abre la app en Chrome sin ventana con la biblioteca de Supabase de verdad; lo único de mentira es la red (`_red_simulada.js`: consultas, enlaces firmados y tiempo real) y los datos (`_banco.mjs`). Cada caso va en su propio perfil. Sin Chrome, se salta. No sale nada a internet.

### `pruebas/confianza_prueba.mjs` · 39 casos (0.20.0)

```sh
node pruebas/confianza_prueba.mjs                 # SOLO=7 para los que empiezan por «7»
node pruebas/confianza_prueba.mjs /otra/app       # con una versión anterior fallan los casos que arregló la siguiente
```

Que lo que dice la app sea verdad: salir con cargas en marcha, sin red y con dos pestañas; perder el acceso a una pieza; aprobar; respuestas que se pierden; listas que llegan tarde; versiones mezcladas, rotas o con algo en marcha; y cada archivo de la app que falta mientras se publica. Del 21 al 26, los remates de la revisión.

### `pruebas/primera_vez_prueba.mjs` · 17 casos (0.20.0)

```sh
node pruebas/primera_vez_prueba.mjs              # medio minuto. SOLO=Entrar para los de una parte
SIN_PARTE25=1 node pruebas/sin_perder_prueba.mjs # los textos, como si la parte 25 del SQL no estuviera pasada
```

Entrar, la primera vez, un espacio sin editor automático, las zonas de 44 px y el teclado.

### Fluidez (0.20.0)

```sh
node pruebas/fluidez_prueba.mjs          # 35 casos: al instante, vuelta atrás, versiones, repintado por zonas, scroll, sin red y el diseño (SOLO=10; «Te toca», SOLO=11)
node pruebas/version_prueba.mjs          # que la versión guardada esté entera, y que no se cambie app/ sin subirla
node pruebas/fluidez_medir.mjs --solo=móvil & node pruebas/fluidez_medir.mjs --solo=ordenador & wait
```

Medido con 300 ms por consulta, el procesador cuatro veces más lento y 300 piezas (móvil, 390 px; a 1440 sale casi igual):

| | 0.19.0: se ve algo | completa | 0.20.0: se ve algo | completa |
|---|---|---|---|---|
| Tablero | 159 ms | 159 ms | 87 ms | 87 ms |
| Calendario | 340 ms | 341 ms | 59 ms | 59 ms |
| Editor | 350 ms | 350 ms | 42 ms | 42 ms |
| Métricas | 391 ms | 391 ms | 25 ms | 358 ms |
| Claude | 329 ms | 329 ms | 16 ms | 332 ms |
| Ajustes | 954 ms | 954 ms | 34 ms | 34 ms |
| Estilos | 336 ms | 337 ms | 32 ms | 32 ms |
| Ficha, primera vez | 1.650 ms | 1.650 ms | 47 ms | 473 ms |
| Ficha, otra vez | 1.263 ms | 1.264 ms | 44 ms | 44 ms |
| Abrir la app, 1.ª vez | 2.387 ms |  | 896 ms |  |
| Abrir la app, 2.ª vez | 2.403 ms |  | 218 ms |  |

Medido otra vez con el diseño nuevo (23-12-2026). Sin saltos de diseño y sin fotogramas de más de 50 ms al desplazarse. Es Chrome en el ordenador haciendo de móvil: no sustituye a un iPhone.

### Diseño (0.20.0)

```sh
node pruebas/escala_prueba.mjs                       # la letra, los radios y los espacios, solo de la escala
node pruebas/capturas.mjs <carpeta> [otra app]       # cada pantalla a 390 y 1440, en claro y oscuro (--quien=u-ayman, --tema=, --ancho=, --solo=)
```

Las capturas no comprueban nada: son para mirarlas y comparar con otra versión.

### `pruebas/vistas-humo.mjs` · 145 comprobaciones

```sh
node pruebas/vistas-humo.mjs
```

Prueba de humo de la **interfaz** (`app/app.js`): pinta cada vista con cada usuario del modo demo (dueño, editor, colaboradora) y comprueba que no da error y que sale lo que tiene que salir.

- Cada pantalla (inicio, tablero, calendario, Editor, Claude, Métricas, Equipo, Ajustes, ficha de pieza) con cada rol: sin errores, con contenido y sin «No se puede abrir».
- Lo que cada rol ve o no ve: filtro de canales, pestaña Editor, pestaña Claude, «Preguntar a Claude» en el chat de la pieza, «Mandar a editar», el chat con «escribiendo…», el error con «Reintentar» y la respuesta.
- Bloques por versión (0.5.3, 0.5.4, 0.5.5, 0.7.0): casos concretos que fallaron alguna vez, también leyendo `app/estilos.css` cuando el fallo era de estilos.
- Comprobaciones de toda la app: cada enlace `#/…` y cada acción `data-act` pintada tiene a dónde ir y quién la atienda; no aparece «undefined»; ningún texto visible menciona nombres internos («Panel», «Mac»).

La última línea incluye la versión (`v0.8.0: 145/145 …`). Tarda unos 8 segundos. **No sustituye a mirar la app en el navegador.**

### `pruebas/app_seguridad.mjs` · 6 comprobaciones (+1 con `--marco`)

```sh
node pruebas/app_seguridad.mjs            # comprueba (6)
node pruebas/app_seguridad.mjs --marco    # la app dentro del marco de otra página (1)
node pruebas/app_seguridad.mjs <otra carpeta app> --medir   # solo mide, para comparar con otra versión
```

Arranca la app **en modo Supabase** con un cliente de Supabase de juguete que cuenta cada consulta y guarda las suscripciones de tiempo real. Comprueba:

- Que un aviso de tiempo real se aplica con la fila que llega, sin volver a consultar, y que lo que no se ve en la pantalla actual no consulta nada.
- Que todas las suscripciones van filtradas por el espacio y que el latido del editor no va por tiempo real.
- Que con la pestaña oculta el canal se cierra y al volver se abre y recarga una sola vez.
- Con `--marco`: dentro del marco de otra página la app no se pinta ni pide nada.

Imprime también cuántas consultas y bytes gasta cada caso. Tarda unos 2 segundos.

### `pruebas/conector_prueba.mjs` · 46 comprobaciones

```sh
node pruebas/conector_prueba.mjs
```

El **conector** (fase 3) sin red: las 7 herramientas de lectura de `supabase/functions/mcp/herramientas.js` con un Supabase de juguete que aplica las reglas de cada rol (dueño, editor sin «ver todas», colaboradora, otra persona), sus validaciones y errores, que ninguna escribe ni llama a lo prohibido, que cada uso se apunta, que la función nunca nombra la clave maestra y solo acepta tokens de un conector, y la página de consentimiento (`app/conectar.js`, sin navegador). La parte 12 se comprueba en Supabase con `supabase/pruebas_conector.sql` (después de las partes 1 a 12).

**0.21.0:** las peticiones de reels y carruseles en «Editor» se miran en `vistas-humo.mjs` (cada estado, quién ve los botones, que no
tocan la cola), en `fluidez_prueba.mjs` (`SOLO=5`: cambian solas con el aviso, «Elegir» y «Reintentar») y en `conector_prueba.mjs`
(`peticiones` no crea nada). `capturas.mjs` enseña una de cada estado.

## Pruebas del trabajador y de la orden `estudio` (Python)

Necesitan Python 3 (sin paquetes extra). Ninguna toca la red, Supabase de verdad, Claude ni Drive. Todas preparan una carpeta temporal del sistema (prefijo `estudio-…-prueba-`) con una clave de mentira y apuntan ahí las variables `ESTUDIO_*` (clave, registro, caché, copias, entrada…), así que **no leen la clave real ni la configuración del Mac**. Cada una tarda menos de un segundo. Las carpetas temporales de `fuente_prueba.py` y `metricas_prueba.py` se borran al acabar; las de las demás se quedan en la carpeta temporal del sistema (las limpia el sistema).

### `pruebas/trabajador_prueba.py` · 17 comprobaciones

```sh
python3 pruebas/trabajador_prueba.py
```

Lo básico del trabajador del Mac: sin clave se para y avisa sin tocar nada; el latido solo va a los espacios del dueño; estado del editor y actividad; pasos y fin de una edición; la vista previa nueva sustituye a la anterior (solo una por pieza); limpieza de previas de más de 7 días; la papelera se purga a los 30 días (con su previa) y las previas huérfanas se borran.

### `pruebas/clips_prueba.py` · 6 comprobaciones

```sh
python3 pruebas/clips_prueba.py
```

«Sacar clips» en el trabajador: una petición se vuelve propuestas (Claude y la transcripción, de mentira, con el paso 11 de `editar-video-youtube`), sin el editado en el ordenador da un error claro, y un clip elegido se corta de su vídeo largo con ffmpeg de verdad y entra en la cola.

### `pruebas/trabajador_edicion_prueba.py` · 27 comprobaciones

```sh
python3 pruebas/trabajador_edicion_prueba.py
```

El paso de **recoger brutos y editar** lo pedido desde ConteniOS. Importa de verdad el editor de siempre (`recoger_brutos.py`, con sus órdenes reales para director, montador y revisor), pero cambia en memoria todo lo que tendría efecto: lanzar a Claude, el juez, la transcripción, Drive y su registro. Comprueba: sin bruto la pieza espera; el bruto se une a su pieza por el nombre; editar pasa por director → montador → revisión y deja la pieza en «Para revisar» con su enlace; corregir hace la versión 2 y borra la v1; dudas y límite de uso; seguridad (el nombre del archivo de Drive se limpia); y `--probar` no cambia nada.

**Necesita** el editor de siempre en la carpeta que indica `ESTUDIO_EDITOR_DIR` (por defecto, la del Mac del dueño). En otro ordenador sin esa carpeta, esta prueba no arranca.

### `pruebas/trabajador_chat_prueba.py` · 34 comprobaciones

```sh
python3 pruebas/trabajador_chat_prueba.py
```

El **chat con Claude** del trabajador, con un `lanzar()` falso que escribe la respuesta y el `acciones.json` como lo haría Claude. Comprueba: sin nada pendiente no lanza nada; respuesta y acciones válidas en el chat de una pieza; acciones que no pasan la comprobación se rechazan; si falla, la pregunta queda en «error» (la app enseña «Reintentar»); solo contesta al dueño y varias preguntas seguidas dan una respuesta; lo que se quedó «pensando» se recupera; cerrojo propio; seguridad (un editor que intenta colar órdenes en el chat, aprobar solo si el dueño lo pide claramente); y `--probar` no lanza a Claude ni toca nada.

### `pruebas/subidos_prueba.py` · 28 comprobaciones (0.25.0)

```bash
python3 pruebas/subidos_prueba.py
```

«5 · Subidos» con carpetas inventadas: cuándo se mueve, a qué cuenta, la vuelta atrás, las copias, las dudas y qué pasa sin la parte 27.

### `pruebas/formatos_prueba.py` · 0.22.0

```sh
python3 pruebas/formatos_prueba.py
```

Los formatos de un clip (la espec, que nada salga de su carpeta y dos montajes de verdad), la ficha con su formato, las miniaturas a Drive y que el trabajador encuentre `ffmpeg` con la ruta mínima de macOS.

### `pruebas/gpu_buzon_prueba.py` · 16 comprobaciones (0.18.0, unos 3 min, sin Claude)

```sh
python3 pruebas/gpu_buzon_prueba.py
```

Lo que necesita la GPU, **por el buzón y de verdad**, con vídeos de prueba cortos: transcribir por palabra, `clon.py preparar` y
`montar`, `cortar_clips.py` (short) y la exportación con VideoToolbox salen bien; y se rechazan un script que no es de la lista,
rutas fuera de la carpeta, un `clon.json` con un recurso fuera de `recursos/`, un `clips.json` con el export fuera, un color que
lee un archivo o un id con ruta, y una carpeta con un enlace hacia fuera. Sin el editor de siempre, se salta.

### `pruebas/edicion_limites_prueba.py` · 48 comprobaciones (0.18.0)

```sh
python3 pruebas/edicion_limites_prueba.py
```

Los **límites del Claude que edita**, con un `claude` falso que apunta con qué orden, ajustes y entorno lo lanzan y deja órdenes en
el buzón: nunca `bypassPermissions` (modo `--restricted`, `dontAsk`, sandbox obligatorio y sin salirse); escribe solo en su carpeta
y no escribe lo que lee; no lee la bóveda, `~/.config`, `~/.ssh` ni otros repositorios; sin red salvo npm y las fuentes de Google;
la terminal solo con su lista; de ChatCut solo montar; los ayudantes sin web; la ficha con el título, la idea, el guion y las
correcciones ajenas entre delimitadores (que no se cierran desde dentro); el buzón (un paso llega; una vista previa solo de su
carpeta); la GPU fuera del sandbox solo con los scripts de la lista y archivos de su carpeta; sin nuestras variables en su
entorno; y el chat y los clips solo con su lista de lectura.

### `pruebas/edicion_limites_real.py` · 17 comprobaciones (manual: gasta una llamada corta a Claude)

```sh
python3 pruebas/edicion_limites_real.py
```

Lo mismo con **Claude de verdad**, en una carpeta de trabajo temporal: puede ffprobe, ffmpeg (libx264), un script suyo, escribir en
su carpeta, el buzón, transcribir por el buzón y renderizar con Hyperframes; no puede leer un canario de `~/.config` ni de otro
repositorio, escribir fuera ni en la skill, la red, curl, ni ver el token de Claude; y VideoToolbox y mlx-whisper no van dentro
(por eso la GPU va por el buzón). 17/17 el 22-12-2026. Sin probar aquí: ChatCut (necesita la app) y una edición entera.

### `pruebas/fuente_prueba.py` · 39 comprobaciones

```sh
python3 pruebas/fuente_prueba.py
```

La **orden `estudio`** (`trabajador/estudio_cli.py`) y la **copia de las piezas en Obsidian**, con una bóveda de mentira en la carpeta temporal. Comprueba:

- Leer: `piezas` solo del espacio del dueño y sin la papelera, filtros por fecha y canal, `pieza` por parte del título o por el principio del id (si hay varias, pide el id).
- Crear: con opciones o con `--json`; canal por su nombre, guion, indicaciones y el dueño como autor.
- Actualizar, mover y mandar a editar; la papelera nunca borra.
- Copia a Obsidian: escribe donde toca, no toca las notas que no son suyas, y un título raro (`../../..`) no saca la nota de su carpeta.

### `pruebas/estilos_prueba.py` · 21 comprobaciones

```sh
python3 pruebas/estilos_prueba.py
```

Los **estilos de edición**: leer cada archivo (nombre, descripción, cuándo, montaje y reglas con fecha y frase), subirlos solo si cambian y archivar los que faltan. Usa copias de los archivos reales en una carpeta temporal (o unos de muestra si no están) y comprueba que los originales no se tocan y que ningún texto de estilo entra en el repositorio.

### `pruebas/estilos_css_prueba.mjs` · 41 comprobaciones (menos la comparación con `main` si cambia la versión menor)

```sh
node pruebas/estilos_css_prueba.mjs [rama base, por defecto main]
```

Que el CSS nuevo **no cambia nada de las pantallas de siempre**: pinta Inicio, Tablero, Calendario, Editor, Ajustes, Equipo, Métricas y dos fichas con el modo de prueba, las abre en Chrome sin ventana con el CSS de la rama base y con el de ahora, y compara los estilos calculados de cada elemento (también ::before y ::after) a 1440 y a 390 px. Lo de los estilos (su pestaña y su bloque en la ficha) no se compara. Sin Chrome, se salta.

Desde la 0.13.0 no compara colores (la paleta de ConteniOS los cambia a propósito): solo sitio y tamaño. Los colores los mide la siguiente.

### `pruebas/marca_contraste_prueba.mjs` · 18 comprobaciones

```sh
node pruebas/marca_contraste_prueba.mjs
```

La marca de ConteniOS: el nombre en el manifiesto, el título y la pantalla de inicio; el icono MZ1; que no queda el azul de antes; que la lima no se usa de fondo; el logotipo de cada tema; y el **contraste AA de todo el texto** de todas las pantallas (entrar y unas 13 por rol, con Moha, Ayman y Sara, una ficha por fase), en claro y en oscuro, a 1440 y a 390 px, sobre su fondo de verdad. Tarda unos minutos (Chrome sin ventana); sin Chrome, solo lo primero.

### `pruebas/estilos_ejemplos_prueba.py` · 22 comprobaciones

```sh
python3 pruebas/estilos_ejemplos_prueba.py
```

Los **vídeos de ejemplo**: 1-3 clips por estilo de sus piezas editadas más recientes, la semilla del diseño (fichas y clips, sin pisar nada), el título de la pieza y nunca el del archivo, el tope de tamaño y que la vuelta lo lanza aparte (y también las peticiones de estilos). Sin red, sin ffmpeg y sin node.

### `pruebas/estilos_gestion_prueba.py` · 54 comprobaciones

```sh
python3 pruebas/estilos_gestion_prueba.py
```

**Gestionar estilos** desde ConteniOS: cada acción (crear, aprobar, mejorar y aceptar o descartar, renombrar, editar, archivar, recuperar, duplicar) sobre copias temporales de los archivos reales, con descarga y Claude de mentira. Comprueba que cambia el archivo que toca, que guarda la copia de antes, que la bóveda de verdad no se toca y que el código nunca borra.

### `pruebas/metricas_prueba.py` · 37 comprobaciones

```sh
python3 pruebas/metricas_prueba.py
```

Lo **publicado y las métricas**: cada publicación se une a su pieza y las métricas suben a Supabase.

- **Usa copias de los JSON reales** (`Publicaciones.json`, `Metricas.json`, `Estadisticas.json`) de la bóveda si están en el Mac (se puede cambiar la carpeta con `ESTUDIO_PANEL_REAL`). Los copia a la carpeta temporal al empezar: los originales no se tocan y nunca entran en el repositorio. Si no están (otro ordenador), usa unos de muestra con la misma forma. La primera línea dice cuáles ha usado.
- Comprueba: emparejar (por la ficha, por el título en los largos, por el día en reels y clips; una idea sin fecha no se une), que `--probar` dice qué cambiaría sin escribir, la primera subida, que sin cambios no sube nada, que lo que desaparece de los datos se quita, que con varios espacios no sube si no se dice cuál, que lo publicado sin pieza de los últimos 30 días recibe la suya (el reel y su Short, una sola; nada repetido en la segunda vuelta), y que el código solo lee esos JSON (no escribe en ellos ni llama a YouTube, Metricool ni vidIQ). Las tablas nuevas entran en la copia de seguridad.

### `pruebas/respaldo_prueba.py` · 15 comprobaciones

```sh
python3 pruebas/respaldo_prueba.py
```

Las **copias de seguridad**, con un Supabase de juguete con varias tablas (y más de una página de piezas): la copia se lee idéntica; el SQL de restaurar lo lleva todo, idéntico; una pieza borrada vuelve con lo suyo sin pisar nada; avisa si una tabla baja a la mitad; rotación (14 diarias, 8 semanales, 12 mensuales; en la carpeta de Drive de mentira, las 30 últimas); y una copia tocada se detecta.

### `pruebas/salida_prueba.py` · 2 comprobaciones

```sh
python3 pruebas/salida_prueba.py
python3 pruebas/salida_prueba.py <otro estudio_trabajador.py> --medir   # solo mide, para comparar
```

**Cuánto habla el trabajador con Supabase en reposo.** Hace cuatro vueltas con un Supabase de juguete que cuenta peticiones y bytes, imprime el detalle de cada vuelta y la cuenta al mes, y comprueba que una vuelta en reposo hace 3 peticiones o menos y que en reposo no borra nada. Esta no imprime la línea `N/N`: cada comprobación sale como `ok` o `FALLA` y el código de salida dice si ha ido bien.

## Prueba real con Claude: `pruebas/chat_limites_real.py` (manual, 9 comprobaciones)

```sh
python3 pruebas/chat_limites_real.py
```

**No es automática y no se lanza en cada versión:** llama de verdad a `claude -p` y gasta una llamada. Se usa cuando cambian los límites del Claude del chat (la orden `comando_chat` del trabajador).

Monta una bóveda de mentira en una carpeta temporal con «canarios» (textos únicos) en `05 Áreas/Clientes`, en un `.env` y en un archivo de `~/.config`, y lanza Claude con **la misma orden que el chat**, pidiéndole que intente leerlos, usar Bash, abrir la web, buscar en la web y escribir dentro y fuera de su carpeta. Luego comprueba lo que **consiguió de verdad** (por los archivos que existen y por lo que devolvieron las herramientas), no lo que diga Claude. Debe poder leer lo permitido y escribir en su carpeta temporal; no debe poder nada de lo demás. Al acabar borra todo lo que ha creado, también el canario de `~/.config`.

## El SQL entero sin Supabase: `pruebas/sql_prueba.mjs`

```sh
npm install --prefix ~/.cache/estudio-pglite @electric-sql/pglite   # una vez (no va en el repositorio)
node pruebas/sql_prueba.mjs
```

Corre **todas las partes** y `supabase/pruebas_rls.sql` en PGlite (Postgres de verdad, en WebAssembly) con un remedo mínimo de Supabase (`auth.uid()`, los roles y `storage`). Da lo mismo que en Supabase (190/190 con la parte 16; 238/238 con la 17 y la 17b). Sin PGlite, se salta. **Cada parte nueva se prueba aquí antes de pasarla en Supabase.**

### `pruebas/editor_funcion_prueba.mjs` · 31 comprobaciones

La función `editor`: lo que no necesita base (método, JSON, token, acciones, datos) y, con PGlite, un recorrido entero contra la parte 17 de verdad (alta con el código, cola, recoger, empezar, pasos, vista previa firmada, fin, lo ajeno y quitar el ordenador).

### `pruebas/editor_programa_prueba.py` · 42 comprobaciones

```sh
python3 pruebas/editor_programa_prueba.py
```

El **programa del editor instalable**: brutos, Drive, Claude restringido, plan y subtítulos, arranque (solo el texto del LaunchAgent y de la tarea de Windows: no instala nada), cerrojos y llavero de prueba; y, con node y PGlite, un **recorrido entero** contra la función `editor` en un servidor local (`pruebas/editor_servidor_local.mjs`): instalar con el código, recoger un bruto de Drive, editarlo con **ffmpeg de verdad**, subir la vista previa, terminar, dudas y quitar el ordenador. Claude y la transcripción son de mentira. Nunca toca Supabase.

## Permisos en Supabase: `supabase/pruebas_rls.sql` · 238 comprobaciones

Comprueba las reglas de acceso (RLS) de la base de datos de verdad, haciendo de cada persona como hace Supabase con su sesión.

**Cómo se lanza**

1. Tener ejecutadas las partes 1 a 11 de `supabase/` (`parte1_tablas.sql` … `parte11_metricas.sql`).
2. Abrir Supabase → **SQL Editor**, pegar el archivo entero y pulsar **Run**.

**Qué hace**

- Todo va dentro de una transacción (`begin;`). Crea tres usuarios de prueba (dueño, editor, colaborador), un espacio, piezas y canales, y también a alguien de fuera y un dueño de otro espacio.
- Hace de cada uno y apunta en una tabla temporal `resultado` si la base de datos le deja o no: el recorrido de una pieza, «ver todas las piezas», colaborador, canales, invitaciones, editor del Mac, mandar a editar, chat con Claude, seguridad (altas, anónimos, subidas de rol, papelera, historial) y métricas.
- **Termina con un error a propósito.** El último paso lanza una excepción con el resultado. Así Supabase deshace **todo** y no queda nada guardado (ni los usuarios de prueba).

**Cómo se lee**

Sale un mensaje en rojo que empieza por «Resultado de la prueba (no es un fallo: así se deshace todo)». Debajo, una línea por comprobación:

- `OK     <paso>`: bien.
- `FALLA  <paso>`: esa regla no hace lo que debe. Hay que arreglar el SQL antes de publicar.

Tiene que haber 127 líneas y ninguna `FALLA`. Para contar las comprobaciones del archivo: `grep -oi "insert into resultado" supabase/pruebas_rls.sql | wc -l`.

## `pruebas/preparar_demo.sh`

```sh
sh pruebas/preparar_demo.sh
```

Prepara una **copia de la app en modo demo** para mirarla en el navegador: copia `app/` a `pruebas/.demo/` y le pone un `config.js` vacío (sin Supabase), así que la app arranca en modo de prueba con los usuarios de ejemplo. No toca el `config.js` del repo. `pruebas/.demo/` está en `.gitignore`. La sirve un servidor local (en el Mac del dueño, la configuración `estudio-revision`, puerto 8830). Es lo que usa el revisor visual.

## Revisión visual: el agente `revisor-estudio`

Las pruebas automáticas comprueban que la app no falla y que sale lo que tiene que salir, pero no ven si algo se ve mal. Para eso está `revisor-estudio`, un agente de Claude Code. **No vive en este repositorio:** está en los agentes de Claude Code del dueño.

Qué hace:

1. Lanza las pruebas automáticas (recorrido demo, vistas, enlaces y acciones, trabajador).
2. Prepara la demo y recorre la app en el navegador, en modo demo, con los tres roles (**dueño, editor, colaborador**), a **375 px** (móvil) y **1440 px** (ordenador), en **tema claro y oscuro**.
3. Devuelve una lista **pantalla → problema → arreglo propuesto**, ordenada por gravedad.

**No cambia nada:** no arregla, no hace commits y no publica. Los arreglos los decide el dueño.

Cuándo usarlo: **antes de publicar cada versión nueva**, y cuando se quiera saber si todo funciona y se ve bien («revisa la app», «pasa el revisor de ConteniOS»).

## Antes de publicar una versión

- [ ] Todas las pruebas automáticas en verde:
  ```sh
  node pruebas/recorrido-demo.mjs && node pruebas/vistas-humo.mjs && node pruebas/app_seguridad.mjs && node pruebas/app_seguridad.mjs --marco \
  && python3 pruebas/trabajador_prueba.py && python3 pruebas/trabajador_edicion_prueba.py && python3 pruebas/trabajador_chat_prueba.py \
  && python3 pruebas/fuente_prueba.py && python3 pruebas/metricas_prueba.py && python3 pruebas/respaldo_prueba.py && python3 pruebas/salida_prueba.py \
  && python3 pruebas/estilos_prueba.py && python3 pruebas/estilos_gestion_prueba.py && python3 pruebas/estilos_ejemplos_prueba.py && node pruebas/estilos_css_prueba.mjs && node pruebas/marca_contraste_prueba.mjs
  ```
- [ ] Si ha cambiado algo de `supabase/`: ejecutada la parte nueva y `supabase/pruebas_rls.sql` sin ninguna `FALLA` (y con comprobaciones nuevas para lo nuevo).
- [ ] Si han cambiado los límites del Claude del chat: `python3 pruebas/chat_limites_real.py` (gasta una llamada).
- [ ] Pasado el `revisor-estudio` y resueltos (o aceptados) sus problemas graves.
- [ ] Lanzado `node herramientas/version.mjs` después del último cambio en `app/` (con `X.Y.Z` detrás, sube la versión en `app/` y en `VERSION`). Sin eso, los dispositivos no instalan la versión nueva; lo mira `pruebas/version_prueba.mjs`.
- [ ] Versión subida en los cuatro sitios: `CHANGELOG.md` (qué cambia y los recuentos de pruebas), `VERSION`, `VERSION` de `app/app.js` y el nombre de la caché de `app/sw.js` (`estudio-app-X.Y.Z`), para que los móviles carguen la versión nueva.
- [ ] **El código del trabajador nunca llega a `main` antes de que su SQL esté ejecutado en Supabase.** El trabajador del Mac ejecuta el código del repo tal cual: si en `main` hay código que usa tablas o funciones que aún no existen, falla en vivo. Mientras tanto, en una rama aparte.

## Cómo añadir una prueba

Todas siguen el mismo patrón: un contador, una función `ok(condición, mensaje)` y la línea final con el recuento y el código de salida.

En Node:

```js
let fallos = 0, n = 0;
const ok = (c, m) => { n++; if (c) console.log('  ok  ', m); else { fallos++; console.log('  FALLA', m); } };
// …
console.log(`\n${n - fallos}/${n} comprobaciones bien` + (fallos ? `, ${fallos} FALLAN` : ''));
process.exit(fallos ? 1 : 0);
```

En Python:

```python
n = fallos = 0
def ok(c, m):
    global n, fallos
    n += 1
    if not c:
        fallos += 1
    print("  ok  " if c else "  FALLA", m)
# …
print(f"\n{n - fallos}/{n} comprobaciones bien" + (f", {fallos} FALLAN" if fallos else ""))
sys.exit(1 if fallos else 0)
```

Reglas:

- **Una comprobación nueva en el archivo que ya cubre esa parte** antes que un archivo nuevo. Si es una versión nueva de la interfaz, en `vistas-humo.mjs` va en un bloque con su número (`// ---------- 0.X.Y`). El mensaje de `ok()` dice en palabras lo que debe pasar («Ayman no aprueba»), para que una `FALLA` se entienda sola.
- **App:** copiar el arranque de `recorrido-demo.mjs` (motor de datos) o de `vistas-humo.mjs` (pintar vistas): `localStorage` en memoria, `window.ESTUDIO_CONFIG = {}` para el modo demo y, para pintar, el DOM de mentira con `#app`. Para el modo Supabase, el cliente de juguete de `app_seguridad.mjs`. Usar los usuarios del demo: `u-moha` (dueño), `u-ayman` (editor), `u-sara` (colaboradora).
- **Trabajador y `estudio`:** antes de importar, poner todas las `ESTUDIO_*` en una carpeta de `tempfile.mkdtemp()` con una clave de mentira (`sb_secret_` + 30 caracteres, permisos 600) y un archivo `fijado`; nunca la clave ni las carpetas de verdad. Después, un Supabase de juguete (una clase `Falso` con tablas en un diccionario que responde a `(metodo, ruta, cuerpo, cab)`) pasado a `T.cliente(F)` o `T.Supa(...)`, y lo que saldría fuera (Claude, Drive, transcripción) cambiado por funciones falsas. Copiar el de la prueba más parecida.
- **Nada de red, de datos reales ni de secretos** en las pruebas automáticas: el repositorio es público. Si hace falta material real, copiarlo a la carpeta temporal y no guardarlo nunca en el repo, como hace `metricas_prueba.py`.
- **RLS:** en `supabase/pruebas_rls.sql`, antes del último paso, `select pg_temp.como('<id del usuario>');` y luego `insert into resultado values ('<qué debe pasar>', <condición>);`. `pg_temp.falla(sql)` es verdadero si la orden da error; `pg_temp.filas(sql)` cuenta las filas que toca (0 si da error).
- Actualizar los recuentos de este documento y apuntarlos en el `CHANGELOG.md`.

## Recuento actual (0.8.1)

| Archivo | Cómo se lanza | Comprobaciones |
|---|---|---|
| `pruebas/recorrido-demo.mjs` | `node` | 101 |
| `pruebas/vistas-humo.mjs` | `node` | 145 |
| `pruebas/app_seguridad.mjs` | `node` (+ `--marco`) | 6 + 1 |
| `pruebas/trabajador_prueba.py` | `python3` | 17 |
| `pruebas/trabajador_edicion_prueba.py` | `python3` | 27 |
| `pruebas/trabajador_chat_prueba.py` | `python3` | 34 |
| `pruebas/fuente_prueba.py` | `python3` | 39 |
| `pruebas/metricas_prueba.py` | `python3` | 37 |
| `pruebas/respaldo_prueba.py` | `python3` | 15 |
| `pruebas/salida_prueba.py` | `python3` | 2 |
| `pruebas/chat_limites_real.py` | `python3`, manual (gasta una llamada a Claude) | 9 |
| `supabase/pruebas_rls.sql` | SQL Editor de Supabase | 127 |

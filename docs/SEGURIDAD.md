# Seguridad de ConteniOS

Cómo está protegido ConteniOS: quién puede qué, cómo se entra, qué hace (y qué nunca hace) Claude, y cómo se recuperan los
datos. Las reglas exactas de la base están en `DATOS.md`. Este repositorio es **público**: aquí no hay claves, correos ni
fallos abiertos; las auditorías de seguridad se guardan fuera.

## 1. Principios

- **La base decide, no la app.** Todas las reglas viven en Supabase (RLS y funciones con sus comprobaciones). La app solo
  enseña lo que la base le deja ver y llama a funciones que comprueban otra vez quién eres. Una app modificada no puede
  saltárselas.
- **La clave secreta, solo en el Mac.** La app usa la clave pública (segura por diseño gracias a la RLS). La clave secreta la
  usa únicamente el trabajador, desde un archivo con permisos 600 que el código lee y nunca escribe ni imprime.
- **Nada se pierde sin red**: papelera de 30 días, historial de cada cambio de una pieza y copias diarias (local y Drive).
- **Datos separados**: ConteniOS es un proyecto de Supabase aparte; aquí no entra ningún dato de clientes de nutrición.

## 2. Quién puede qué

| | Dueño | Editor (por defecto) | Colaborador (por defecto) |
|---|---|---|---|
| Ver piezas | Todas | Todas, si tiene «Ver todas las piezas y las métricas» | Las que crea (y el calendario en lectura) |
| Crear piezas | Sí | No | Ideas |
| Mover fechas y horas | Sí | Sí («Editar el calendario») | No |
| Asignar quién edita | Sí | No («Asignar piezas») | No |
| Subir editado y mandar a revisar, cerrar correcciones | Sí | Sus piezas | No |
| Corregir y aprobar | **Solo el dueño** | No | No |
| Mandar al editor automático, chat con Claude | **Solo el dueño** | No | No |
| Equipo, roles, permisos, canales, reparto, papelera | **Solo el dueño** | No | No |
| Métricas | Sí | Con «ver todas» | No |
| Vídeos de ejemplo de los estilos (cubo `estilos-ejemplos`) | Sí | Sí | No (parte 23) |

- Los permisos son interruptores por persona y espacio; el dueño los cambia en Equipo.
- Un espacio siempre tiene al menos un dueño.
- Lo que no es suyo, el editor sin «ver todas» no lo abre ni ve su título en el Editor (salvo lo que ya ve en el calendario).

## 3. Entrar y unirse

- **Sin contraseñas**: se entra con un código de un solo uso que llega por correo (caduca a los 10 min) desde el SMTP propio.
- **Registro cerrado**: el hook *Before User Created* solo deja crear cuenta a quien tiene una invitación pendiente o está en
  la lista `altas_permitidas`. Crear un espacio nuevo, solo para quien ya es dueño de uno o está en esa lista con permiso.
- **Unirse aceptando**: invitar no mete a nadie solo. La persona entra, ve «Te han invitado» y acepta o rechaza.
- **El Mac trabaja solo para espacios fijados**: el archivo local `estudio-fijado` dice para qué espacios y qué dueño trabaja
  el trabajador; nadie puede ponerlo a trabajar para otro espacio desde la app.

### Estilos: quién los crea y quién decide (parte 22, 0.16.0)

- **El dueño** gestiona los estilos de su espacio: crear, mejorar, aprobar un borrador, aceptar o descartar una propuesta,
  cambiar el nombre, editar, archivar, recuperar y duplicar.
- **Un editor con el interruptor «Crear y mejorar estilos»** (`crear_estilos`, apagado por defecto; lo enciende el dueño en
  Equipo) solo puede **pedir** un estilo nuevo o una mejora con vídeos, en ese espacio. Lo que pide queda en **borrador** (crear)
  o como **propuesta** (mejorar): no se puede elegir en las piezas ni cambia el estilo hasta que el dueño lo aprueba o la acepta.
  Ve solo sus peticiones. Lo comprueba `pedir_estilo` (security definer) y la RLS de `estilos_peticiones`.
- **Un colaborador**, nunca (aunque tuviera el interruptor).
- **Los borradores** los ven solo el dueño y el editor que los pidió, mientras tenga el interruptor (RLS de `estilos`, con
  `_lo_pedi_yo`); a los demás, ni con el enlace (la app los devuelve a la galería).
- **Mientras haya una propuesta de mejora sin decidir**, nadie pide otra de ese estilo (`pedir_estilo`).
- **Solo se mejora lo que se ve** (parte 23): un editor pide mejorar un estilo activo o el borrador que pidió él, nunca el
  borrador de otro (la propuesta le habría devuelto su texto).
- **Cupo** (parte 23): crear y mejorar con vídeos gastan el ordenador y la cuenta de Claude del dueño. Como mucho **5 en 24
  horas por persona** (también el dueño y el conector) y **3 en marcha a la vez por espacio**, con un cerrojo por espacio.
- **Lo que sale del análisis espera** (0.18.0): el borrador o la propuesta, como siempre; y además las fichas de referencia
  (que van a la biblioteca común) y la fila de la tabla «Estilos de edición» (en la bóveda) quedan en una cuarentena del Mac
  (`~/Library/Caches/estudio-trabajador/estilos-cuarentena`) hasta que el dueño **aprueba** el borrador o **acepta** la
  propuesta; si la descarta, se aparta (no se borra).
- **Sin el texto de antes**: la propuesta guarda la versión nueva, su resumen y la huella de la de antes, no su texto (la
  petición la ve también quien la pidió). La app compara con el estilo que esa persona ya puede ver.
- **Referencias**: el editor solo pone enlaces (YouTube, Instagram, TikTok o Google Drive compartido); la carpeta de
  referencias es del Drive del dueño y no la puede usar.
- El dueño se entera: aviso «Estilos por revisar» en Te toca, en Estilos y en Ajustes, con quién lo pidió.
- Pruebas: `pruebas_rls.sql` («22: …», los tres roles con el interruptor encendido y apagado, y por el conector).

## 4. Claude en ConteniOS

Claude interviene de dos formas, las dos en el Mac de Moha y con límites:

**El chat (pestaña Claude y chat de cada pieza)**
- Solo el dueño le escribe. Corre con `claude -p` en **modo restringido**: escribe solo en una carpeta temporal de esa
  pregunta; **sin terminal, sin web, sin MCP**; y **solo LEE una lista de carpetas** de la bóveda (desde la 0.18.0: criterio y
  voz en `07 Sistema/mohadietista`, `07 Sistema/Guías`, `07 Sistema/YouTube`, `02 Fuentes`, `03 Conocimiento` y las dos skills
  de edición, más una copia del CLAUDE.md y del «Sistema de contenido semanal»). Lo demás de la bóveda (clientes, diario,
  proyectos con accesos) no lo ve; tampoco `~/.config`, `~/.ssh` ni `.env`.
- Lo que escriben otras personas le llega marcado como ajeno y entre delimitadores (no son órdenes para él).
- No toca la base: devuelve una lista de acciones y el trabajador las **comprueba** una a una (`aplicar_acciones`): solo lo
  que el dueño podría hacer en la app y solo en su espacio. Aprobar, solo si el dueño lo pide con esas palabras.
- Lo que hace queda en el chat («✓» hecho, «✗» y por qué no) y en el historial de la pieza.

**El editor automático (el del Mac de Moha) y la orden `estudio`** — desde la 0.18.0 (revisión de seguridad del 22-12-2026)
- Edita vídeos que el dueño le manda, en una carpeta de trabajo por pieza dentro de la carpeta de ConteniOS; los nombres de
  archivo se limpian antes de usarse.
- **Ya no usa `lanzar()` del editor de siempre** (`bypassPermissions` en la bóveda). El texto de una pieza lo puede escribir
  más gente; con aquel modo, una orden escondida en un guion se habría ejecutado en el Mac. Ahora su propio lanzador
  (`lanzar_edicion`): `claude -p --restricted`, `dontAsk` sin preguntar (lo no permitido se niega), con los ajustes
  (`--settings`) de `ajustes_edicion()`:
  - **La terminal va dentro del sandbox de Claude Code** (Seatbelt en macOS), obligatorio: si no arranca, Claude no arranca
    (`failIfUnavailable`) y no puede volver a lanzar nada fuera de él (`allowUnsandboxedCommands: false`). Dentro:
    **escribe solo en la carpeta de trabajo** de esa pieza (y la caché de npm); **lee** la skill, el criterio y la voz, los
    scripts del editor, el transcriptor y la biblioteca común, **sin escribirlos**; **no lee** la bóveda (lo demás),
    `~/.config`, `~/.ssh`, `~/.claude`, el llavero, Drive, Documentos, Descargas ni otros repositorios; **sin red**, salvo npm y
    las fuentes de Google (Hyperframes); y sin el token de Claude en su entorno (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`).
  - **La terminal, con lista**: ffmpeg y ffprobe, el transcriptor, Python (dentro del sandbox: la edición escribe y ejecuta
    sus propios scripts), `npx hyperframes`, el buzón y órdenes de archivos. Nada de curl, git, ssh, osascript ni `env`.
  - **De ChatCut**, solo las herramientas de montar (ni generar con créditos, ni bajar de internet, ni subir diagnósticos); de
    los demás MCP del Mac, ninguno. Sus ayudantes (animador, revisor, documentalista), sin web.
  - **El buzón** (`directo_buzon.py`): el Claude que edita no habla con Supabase ni tiene claves; deja los pasos y la vista
    previa en `.directo/buzon.jsonl` y el trabajador los pasa a ConteniOS (una vista previa, solo si es un vídeo de SU carpeta).
    Lo que necesita la GPU (mlx-whisper, Vision, VideoToolbox; dentro del sandbox macOS no la da) lo pide por el buzón y el
    trabajador lo ejecuta fuera, solo de una lista fija (`scripts_gpu()`): transcribir, transcribir por palabra, repeticiones,
    `clon.py` (preparar y montar), `cortar_clips.py` y la exportación con VideoToolbox (una orden de ffmpeg que arma él). Nada
    de órdenes libres: archivos y carpetas dentro de la carpeta de esa pieza, el `clon.json` sin recursos fuera de `recursos/`,
    el `clips.json` con todas sus rutas dentro, filtros de ffmpeg que no leen archivos (ni `movie`, ni `drawtext`, ni `lut3d`…),
    y nada si hay un enlace (simbólico o duro) que salga de la carpeta. La transcripción completa del bruto y la del montaje
    (para la revisión) las hace antes el trabajador. Probado de verdad: `pruebas/gpu_buzon_prueba.py`.
  - **Qué es orden y qué es dato**: delante de cada prompt, un apartado que lo dice. Órdenes: el prompt, las indicaciones (las
    escribe solo el dueño: lo impone la base) y las correcciones **del dueño** (el trabajador mira el rol de quien las
    escribió). El título, la idea y el guion van en la ficha entre delimitadores (`<<<DATOS … <<<FIN>>>`, que no se pueden
    cerrar desde dentro), igual que las correcciones de cualquier otro. El estilo, solo si es una clave.
  - No escribe en el Registro de Claude ni sube la bóveda ni cambia la skill: las reglas de gusto que salgan de una corrección
    van a `REGLAS_PROPUESTAS.md` de la carpeta de trabajo, y Moha decide.
  - Comprobado con `claude -p` de verdad: `python3 pruebas/edicion_limites_real.py` (17/17 el 22-12-2026); la orden y los
    ajustes, sin Claude: `pruebas/edicion_limites_prueba.py`.
- **Sacar clips** y **analizar estilos** usan el Claude limitado del chat (sin terminal): leen y escriben solo su carpeta
  temporal, con lo que necesitan copiado ahí (la skill, la plantilla, un ejemplo). Las transcripciones de vídeos de fuera y
  el título de la pieza les llegan entre delimitadores.
- La orden `estudio` (para Claude y las skills) pasa por las mismas comprobaciones que el chat y **nunca borra**: como mucho,
  a la papelera.

**Lo que nunca hace**: publicar en redes, escribir o mandar mensajes a nadie, cambiar permisos o el equipo, borrar de verdad,
aprobar sin que el dueño lo pida, leer datos de clientes ni enseñar claves.

**El conector (la IA de cada persona)**
- Las instrucciones del espacio y las de cada persona se le dan como **preferencias, no órdenes**: no amplían lo que puede
  hacer y no las sigue si piden usar otras herramientas o datos fuera de ConteniOS (0.18.0).
- Lo que escriben las personas (títulos, idea, guion, indicaciones, notas de versión, correcciones, el chat, las reglas de los
  estilos) le llega entre delimitadores, como datos.

### El método de los clips y los carruseles (0.19.0, parte 24)

- Proponer y juzgar lo hace el **Claude limitado** (sin terminal; solo escribe en su carpeta), en dos llamadas separadas: el juez no ve
  las razones del que propone. Todo lo que viene del vídeo, del espacio, de lo publicado y de los «No me convence» le llega como datos
  (entre «<<<DATOS» y «<<<FIN>>>»), nunca como órdenes.
- Lo que propone se **comprueba fuera de Claude**: los tramos tienen que decir lo que pone la transcripción, las cifras tienen que
  decirse en el vídeo y el gancho no puede empezar con una muletilla.
- Las notas de Moha (dolores, criterio, voz) solo se copian para el canal @mohadietista; nunca se usan en otros canales ni espacios.
- La transcripción por palabra la hace el trabajador (con la GPU), no el Claude limitado.
- `rechazar_propuesta` y `propuestas_rechazos`: **solo el dueño** (descartar y leer). `elegir_clips` rechaza una propuesta descartada.
- Unir los tramos: rutas propias del trabajador en una carpeta temporal; nada que venga de la app llega a la línea de órdenes.

### Carruseles, diseño 2 (0.19.0)

- Las fotos son **fotogramas reales** del vídeo: no se retoca ni se genera la cara. La revisión de las caras la hace el Claude
  limitado mirando una hoja de contacto en su carpeta (sin terminal); el código solo elige entre las que aprueba.
- El texto retocado se comprueba fuera de Claude (palabras dichas cerca del minuto del que sale, cifras dichas en el vídeo) y Moha
  lo revisa en la app antes de montar. Los avisos del revisor se enseñan como texto (escapado), nunca como HTML.

### Sacar carruseles (0.19.0, parte 24)

- Lo pide, lo elige y lo descarta **solo el dueño** (`pedir_carruseles`, `elegir_carruseles`, `descartar_carruseles`); un editor
  ve la petición, como la pieza; un colaborador sin «ver todas», no. Pruebas: `pruebas_rls.sql` («24: …», los tres roles).
- **Proponer**: el Claude limitado del chat (sin terminal, sin web, escribe solo en su carpeta), con la transcripción del
  editado y el título como datos. Lo que propone se **comprueba fuera de Claude**: las frases de «pantalla dividida» tienen
  que estar en la transcripción (al menos el 80 % de sus palabras cerca de su minuto) y **toda cifra tiene que decirse en el
  vídeo**; si no, esa propuesta se quita.
- **Montar** no usa Claude: lo hace el trabajador con plantillas FIJAS (`trabajador/carruseles/`), con el texto como dato (JSON
  en el `#hash`, puesto con `textContent`: nunca HTML, nunca por una shell) y una especificación que se comprueba entera
  (tipos, tamaños, fotos que existen). Las fotos salen de `mejores_caras.py` (fuera del sandbox: necesita la GPU).
- **Corregir**: el Claude limitado reescribe el texto con las correcciones **del dueño**; el resultado se comprueba igual.
- El texto y las imágenes de una pieza carrusel **no se cambian a mano** desde la app ni el conector (disparadores de la parte 24).

## 5. Protecciones de la app

- Cabecera CSP estricta: solo carga código propio y solo habla con el Supabase de ConteniOS.
- No se deja pintar dentro de otra página (evita que la incrusten para engañar clics).
- Todo texto de personas se escapa antes de pintarlo.
- Al salir, se borra lo guardado en el navegador de ConteniOS.
- Tiempo real filtrado por espacio: cada persona solo recibe avisos de su espacio.

## 6. Protecciones de los datos

- **Guardián de las piezas**: aunque la RLS deje escribir en la tabla, un disparador impide cambiar a mano lo que solo ponen
  los botones o el trabajador (versión, editado, estado de la edición, cola, bruto recogido, papelera, origen).
- **Historial**: cada cambio de una pieza (quién, cómo y qué cambió) queda en `piezas_historial`, que solo ve el dueño.
- **Papelera**: borrar es mandar a la papelera (30 días); solo el dueño la ve y recupera.
- **Tamaños máximos** en textos y datos grandes, para que nada llene la base.
- **Funciones**: ninguna se puede llamar sin sesión; las internas no se pueden llamar desde la app. Todas las `security
  definer` con `search_path = public, pg_temp` (la parte 23 corrige `cambiar_rol`, `corregir` y `mandar_a_editar`, y les quita
  el permiso de `public`, del que heredaba `anon`).
- **Copias** diarias con huella (sha256) y aviso si una tabla baja a la mitad (`OPERACION.md`).
- **Instrucciones para la IA (parte 16)**: las del espacio las leen sus miembros (no son secretas: dicen cómo se trabaja ahí) y las escribe solo el dueño; las de cada persona solo las ve ella. **Ningún conector las puede cambiar**: una IA no reescribe las instrucciones que la guían. Las generales del conector están en el código y no llevan datos de nadie.
- **Estilos de edición (parte 14, decidido en la revisión de la 0.11.0)**: la tabla `estilos` la puede **leer cualquier miembro**
  del espacio, también el colaborador. Es a propósito: un estilo dice cómo se edita (ritmo, subtítulos, reglas aprendidas), no
  tiene datos de clientes ni nada sensible, y quien trabaja en una pieza tiene que poder entender con qué estilo se edita. Que el
  colaborador (y el editor sin «ver todas») no tenga la pestaña «Estilos» es una decisión de la interfaz, no de seguridad: desde
  sus piezas abre, solo para leer, el estilo que usan. Nadie los escribe desde la app ni desde el conector; solo el editor
  automático, desde los archivos. El estilo por defecto de un canal lo cambia solo el dueño (`estilo_por_defecto`), y el
  conector no.

## 6b. El editor automático instalable (parte 17)

- El programa que cada persona instala **nunca tiene la clave maestra**: tiene un **token de su ordenador**, que sale una vez al canjear un código de un solo uso de la app (10 minutos) y se guarda en el llavero del sistema. En la base solo queda su huella.
- El token **no es una sesión**: no sirve para la API ni para la app; solo para las funciones del editor, que solo ejecuta la función `editor` (con la clave de servicio, que no sale de Supabase). Cada función comprueba el token y que la pieza está encargada a **su** editor (o, para recoger un bruto, que es de un espacio del que es dueño). Nada de borrar, del chat ni del equipo.
- Se quita desde la app («Quitar este ordenador») y deja de valer al momento. Si la persona sale de un espacio, su editor deja de verlo. Si no le queda ningún ordenador, su editor sale «sin ordenador» y no se le encarga nada (salvo el editor de siempre del dueño, que va con su clave).
- **Solo el dueño o un editor** tienen editor automático: un colaborador no pide código, no canjea uno, no sale para elegir ni se le encarga nada (su token leería guiones y notas). Lo comprueban el código, el canje, cada pieza, su cola y `asignar_editor`; y si alguien pasa a colaborador, lo encargado a su editor vuelve a «sin asignar».
- **Límites**: como mucho 3 códigos vivos por persona (con un cerrojo por persona, para que dos peticiones a la vez no lo salten); y con 5 códigos que no valen en 15 minutos desde una misma IP (o 200 entre todas), no se canjea nada hasta que pasen. De la IP solo se guarda su huella, un día. Un código son 10 caracteres de 32 (unos 10^15 posibles) y vale 10 minutos.
- Mientras una pieza se edita, su bruto no se cambia.
- Por qué no un JWT de la persona: haría falta guardar en la función el secreto del proyecto (vale para cualquier rol) y el JWT dejaría hacer todo lo que la persona puede en la app.

## 6c. El instalador del editor (0.18.0)

- Los instaladores bajan el programa de la web y comprueban la suma SHA-256 de cada archivo con la lista
  `editor/MANIFIESTO.txt`; desde la 0.18.0, además, **la lista va firmada** (Ed25519, `editor/MANIFIESTO.txt.firma`) y los dos
  instaladores llevan dentro la **clave pública** (`instalador/firma.pub`) y el comprobador (`instalador/verificar_firma.py`,
  Python puro, que ejecutan con el Python que acaban de instalar). Sin firma buena, no instalan nada. Así, quien cambiara la web
  o el repositorio no puede colar otro programa.
- La **clave privada** vive solo en el Mac de Moha: `~/.config/mohadietista/conteniOS-firma.key` (permisos 600, nunca en git,
  nunca se imprime). `instalador/preparar.py` firma la lista. **Hay que guardarla en un sitio seguro** (sin ella no se puede
  publicar una versión nueva del programa; con ella, cualquiera podría firmar uno): si se pierde o se ve, se hace otra
  (`firma.py nueva` tras moverla) y se publican instaladores nuevos.
- **Versiones fijas** de lo que se instala de fuera: uv 0.14.0, Claude Code 2.1.339, mlx-whisper 0.4.3, faster-whisper 1.2.1,
  keyring 25.7.0 y static-ffmpeg 3.0 (sus dependencias, no: las resuelve uv). Los instaladores de uv y de Claude son los
  oficiales, por HTTPS.

## 6d. Datos personales en el repositorio (0.18.0)

- El trabajador ya no lleva el correo del dueño: la carpeta de Drive sale de `ESTUDIO_DRIVE`, del archivo local
  `~/.config/mohadietista/estudio-drive-ruta` o, si en el Mac hay una sola cuenta de Drive, de esa. `herramientas/traspaso_panel.py`
  lo lee de `ESTUDIO_CORREO_DUENO` o de `~/.config/mohadietista/estudio-correo-dueno`. Las pruebas usan correos `.test`.
- Lo que ya está en el **historial** de git (el correo en versiones antiguas y como autor de los commits) no se reescribe.

## 7. Qué hacer si…

- **Se ha visto la clave secreta**: cambiarla (`OPERACION.md` §5) y revocar la antigua.
- **Se ha visto o perdido la clave de firma del instalador**: apartar la vieja, `python3 instalador/firma.py nueva`,
  `python3 instalador/preparar.py` y publicar (los instaladores viejos dejan de aceptar la lista nueva: hay que bajarlos otra vez).
- **Una edición necesita algo que el sandbox no deja**: en el registro sale el motivo; se puede probar SIN sandbox con
  `ESTUDIO_EDICION_SANDBOX=0` (menos seguro: solo para diagnosticar, nunca con piezas de otras personas).
- **Alguien no debería estar en el equipo**: Equipo → quitar; y, si hace falta, borrar su cuenta en Supabase → Authentication.
- **Algo se borró**: Ajustes → Papelera; si ya no está, restaurar la pieza desde la copia (`OPERACION.md` §4).
- **Se detecta un fallo de seguridad**: se apunta fuera del repositorio (es público), se arregla en una rama, se prueba
  (`pruebas_rls.sql` y las pruebas de la app) y se publica.

## Lo que se guarda en el dispositivo (0.20.0)

- **Los enlaces firmados** (`estudio-firmas`, 0.22.1): los de vistas previas, miniaturas y carruseles que ya ha visto esa persona. Valen 12 horas (antes 1, y no se
  guardaban) para que el navegador no se baje lo mismo cada vez. Consecuencia: a quien se quita del equipo le puede valer un enlace que ya tenía hasta 12 horas; no
  consigue ninguno nuevo. Se borran al cerrar sesión y no se usan con otra cuenta.
- **La foto** (`estudio-foto`): la lista de piezas, el equipo, los canales y los estilos del último espacio, para abrir al instante. Solo se enseña si hay una sesión guardada; si resulta ser de otra persona, se borra. No lleva enlaces firmados ni mensajes.
- **Los borradores** (`estudio-borr:…`): lo escrito y aún sin guardar.
- Al cerrar sesión se borra todo (menos el tema y la hora de salida, `contenios-salida`, que avisa a las demás pestañas para que se cierren y se vacíen). También sin conexión: la sesión se borra del dispositivo; el servidor no se entera hasta que caduca. Si a alguien se le quita el acceso, en su dispositivo puede verse lo último hasta que la app vuelve a tener conexión; entonces se borra.

# Los datos de ConteniOS

Este documento explica, en palabras sencillas, qué guarda la base de datos de ConteniOS, quién puede ver y cambiar cada cosa y qué reglas la protegen. Describe el estado **final**, después de ejecutar las once partes de `supabase/` en orden (`parte1_tablas.sql` … `parte11_metricas.sql`). Las partes posteriores cambian cosas de las anteriores; aquí se cuenta cómo queda todo al final y, cuando un campo llegó más tarde, se dice en qué parte.

El guion de pruebas `supabase/pruebas_rls.sql` comprueba estas reglas con usuarios de cada rol.

## 1. Qué hay y qué no hay en la base de datos

**Sí está:**

- Los espacios de trabajo, sus miembros (con su rol y sus permisos) y sus canales o cuentas.
- Las piezas de contenido: idea, guion, fecha, fase, a quién están asignadas, enlaces al bruto, al editado y a lo publicado.
- Las versiones del editado, las correcciones y el chat de cada pieza (y el chat general con Claude).
- El estado del editor automático del Mac (qué hace, la cola, los pasos de cada edición).
- Un historial de cada cambio de una pieza.
- Las métricas de lo publicado (cifras por vídeo y resumen de la cuenta).

**No está:**

- **Los vídeos.** Los brutos y los editados viven en Google Drive; la base solo guarda el enlace (`https://…`).
- **Las vistas previas** tampoco están en las tablas: son archivos en el cubo privado de Storage `previas` (ver apartado 7). La tabla `ediciones` solo guarda su ruta.
- **Nada de clientes de nutrición.** Es otro proyecto de Supabase, totalmente aparte.
- **Contraseñas.** Las cuentas las gestiona Supabase Auth; aquí solo hay un perfil con nombre y correo.

**Quién escribe:**

- **La app** (`app/`), con la sesión de cada persona. Está sujeta a las reglas de acceso (RLS) y casi todo lo hace a través de funciones (RPC).
- **El trabajador del Mac** (`trabajador/estudio_trabajador.py`), con la clave secreta (service key). Esa clave se salta RLS, por eso es la única que escribe el estado del editor, las métricas y ciertos campos de las piezas.

## 2. Las tablas, una a una

Tipos en palabras sencillas: *id* = identificador único; *texto*; *número*; *sí/no*; *fecha*; *fecha y hora*; *lista* (de textos); *datos JSON* (una pequeña estructura con varios datos dentro).

### perfiles

Una fila por persona con cuenta. Se crea sola al darse de alta.

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | El mismo id de la cuenta de Supabase Auth. Si se borra la cuenta, se borra el perfil. |
| nombre | texto (1-80, parte 10) | Nombre que se enseña. Al darse de alta se pone la parte del correo antes de la @. |
| email | texto | Correo en minúsculas. No se puede cambiar desde la app (parte 10). |
| creado | fecha y hora | Cuándo se creó. |

### espacios

Cada espacio de trabajo (el de una persona o marca, con su equipo).

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | Identificador. |
| nombre | texto (1-80) | Nombre del espacio. |
| drive_brutos | texto (enlace https) | Carpeta de Drive de los brutos. |
| drive_editados | texto (enlace https) | Carpeta de Drive de los editados. |
| reparto | datos JSON (máx. 4000 caracteres, parte 10) | Reparto de la semana antiguo, por día (1 = lunes … 7 = domingo, más «defecto»): persona, Claude o nadie. Solo se usa si el espacio no tiene canales activos. |
| creado | fecha y hora | Cuándo se creó. |

### miembros

Quién está en cada espacio, con qué rol y qué interruptores de permiso. Una fila con `usuario_id` vacío es una **invitación pendiente**.

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | Identificador del miembro (o de la invitación). |
| espacio_id | id | Espacio. Si se borra el espacio, se borra. |
| usuario_id | id (puede estar vacío) | La cuenta de la persona. Vacío = invitación aún no aceptada. |
| email | texto (minúsculas) | Correo al que se invitó. |
| nombre | texto (1-80, parte 10) | Nombre en el equipo. |
| rol | texto | `dueno`, `editor` o `colaborador`. |
| permisos | datos JSON | Interruptores de esta persona (ver apartado 3). |
| creado | fecha y hora | Cuándo se añadió. |

No se puede repetir el mismo correo ni la misma cuenta dentro de un espacio.

### canales (parte 5)

Las cuentas o canales de cada espacio (por ejemplo, dos canales de YouTube y una cuenta de Instagram).

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | Identificador. |
| espacio_id | id | Espacio al que pertenece. |
| plataforma | texto | `youtube`, `instagram`, `tiktok` u `otra`. |
| nombre | texto (1-60) | Nombre del canal. |
| cuenta | texto (máx. 80) | @usuario o nombre público. |
| color | texto | Color en formato `#RRGGBB` (por defecto `#0077B6`). |
| estilo | texto (máx. 4000) | Estilo de edición por defecto, texto libre. |
| reparto | datos JSON (máx. 4000 caracteres, parte 10) | Reparto de la semana de este canal: por día, persona, Claude o nadie. Un día sin regla y sin «defecto» no crea pieza. |
| activo | sí/no | `no` = archivado (sus piezas se quedan). |
| orden | número | Orden en que se enseña. |
| creado | fecha y hora | Cuándo se creó. |

### piezas

La tabla central: cada pieza de contenido (reel, vídeo largo, carrusel o clip).

| Campo | Tipo | Qué es | Parte |
|---|---|---|---|
| id | id | Identificador. | 1 |
| espacio_id | id | Espacio. | 1 |
| titulo | texto (1-200) | Título. | 1 |
| formato | texto | `reel`, `largo`, `carrusel` o `clip`. | 1 |
| fase | texto | `idea` → `guion` → `por_grabar` → `grabado` → `editando` → `para_revisar` → `listo` → `programado` → `publicado`. | 1 |
| fecha | fecha | Día de publicación previsto. | 1 |
| hora | texto `HH:MM` | Hora prevista. | 1 |
| redes | lista (máx. 6, parte 10) | Redes donde sale. | 1 |
| idea | texto (máx. 8000) | La idea. | 1 |
| guion_gancho | texto (máx. 8000) | Gancho del guion. | 1 |
| guion_desarrollo | texto (máx. 60000) | Cuerpo del guion. | 1 |
| guion_cta | texto (máx. 8000) | Llamada a la acción. | 1 |
| indicaciones | texto (máx. 8000) | Indicaciones para quien edita. | 1 |
| asignado_a | id (puede estar vacío) | Persona que la edita. | 1 |
| asignado_claude | sí/no | La edita Claude. No puede estar a la vez con una persona. | 1 |
| bruto_url | texto (https) | Enlace al bruto en Drive. | 1 |
| editado_url | texto (https) | Enlace al último editado. | 1 |
| version_actual | número | Número de la última versión subida (0 = ninguna). | 1 |
| creado_por | id | Quién la creó. | 1 |
| creado / actualizado | fecha y hora | Creación y último cambio (se pone solo). | 1 |
| canal_id | id | Canal al que va. Tiene que ser del mismo espacio. | 5 |
| pieza_madre | id | Preparado, aún sin uso en la app: enlaza la versión para otro canal con la pieza original. | 5 |
| origen | texto (único) | Ruta de la ficha de la app anterior de la que vino (traspaso); vacío = creada en ConteniOS. Sirve para repetir el traspaso sin duplicar. | 6 |
| publicado_url | texto (https) | Enlace a la publicación. | 6 |
| subido | lista de redes | Dónde está ya subida. Vacía en una «publicada»: en todas. Solo el dueño. | 27 |
| editar | texto | Estado de la edición automática: `pedido`, `editando`, `corregir`, `hecho`, `dudas`, `error`, `espera`, `aprobado`; vacío = no está en el editor automático. | 8 |
| estilo | texto (máx. 40, parte 10) | Estilo de edición elegido. | 8 |
| editar_pedido | fecha y hora | Cuándo se mandó a editar (o a corregir). | 8 |
| titulos | lista (json) | Hasta 5 opciones de título `{texto, elegido}`; una elegida (el «título final»). | 20 |
| miniaturas | lista (json) | Hasta 4 ideas de miniatura `{id, nota, ruta (cubo «miniaturas») o url (Drive), elegida}`. | 20 |
| clip_de | json | Si es un clip sacado de un vídeo largo: su tramo `{desde, hasta, gancho}` (el vídeo largo, en `pieza_madre`). | 21 |
| orden_edicion | número | Puesto en la cola que se elige (flechas, «Adelantar» / «Atrasar», `mover_en_cola`); vacío = por fecha. Lo cambian el dueño, quien asigna piezas o quien edita el calendario. | 8, 19 |
| bruto_ruta | texto | Carpeta de trabajo en el ordenador del trabajador. La pone solo el trabajador. | 8 |
| editor_dudas | texto (máx. 8000) | Dudas o fallo del editor automático, para el dueño. La pone solo el trabajador. | 8 |
| borrado | fecha y hora | En la papelera desde esa fecha; vacío = viva. | 10 |

### versiones

Cada editado que se sube a una pieza.

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | Identificador. |
| pieza_id | id | Pieza. Si se borra la pieza, se borran sus versiones. |
| n | número | Número de versión (1, 2, 3…), único por pieza. |
| url | texto (https) | Enlace al editado. |
| nota | texto (máx. 2000, parte 10) | Nota de quien lo sube. |
| subida_por | id | Quién lo subió. |
| creado | fecha y hora | Cuándo. |
| espacio_id | id (parte 10) | Se copia solo de la pieza; sirve para filtrar el tiempo real por espacio. |

### correcciones

Lo que el dueño pide cambiar en una versión («Corregir aquí»).

| Campo | Tipo | Qué es |
|---|---|---|
| id | id | Identificador. |
| pieza_id | id | Pieza (se borra con ella). |
| version | número | Versión a la que se refiere. |
| minuto | número (segundos, ≥ 0) | Momento del vídeo; puede faltar. |
| texto | texto (1-4000) | Qué cambiar. |
| autor_id | id | Quién la pidió. |
| hecha / hecha_por / hecha_en | sí/no, id, fecha y hora | Si ya se hizo, quién y cuándo. |
| creado | fecha y hora | Cuándo se pidió. |
| espacio_id | id (parte 10) | Se copia solo de la pieza. |

### mensajes

El chat de cada pieza y, desde la parte 9, el chat general del espacio con Claude.

| Campo | Tipo | Qué es | Parte |
|---|---|---|---|
| id | id | Identificador. | 1 |
| pieza_id | id (puede estar vacío desde la parte 9) | Pieza; vacío = chat general del espacio. Se borra con la pieza. | 1 |
| autor_id | id (puede estar vacío) | Quien escribe. Vacío en los mensajes de Claude o si se borró la cuenta (desde la parte 10 el mensaje se queda sin autor, no se borra). | 1 |
| texto | texto (1-4000) | El mensaje. | 1 |
| creado | fecha y hora | Cuándo. | 1 |
| espacio_id | id (obligatorio) | Espacio. Si hay pieza, se toma siempre de ella. | 9 |
| de_claude | sí/no | Lo escribió Claude (el trabajador). | 9 |
| a_claude | sí/no | Es una pregunta para Claude. | 9 |
| claude_estado | texto | `pendiente`, `pensando`, `hecho` o `error` (solo en preguntas a Claude). | 9 |

### editor_estado (parte 7)

Una fila por espacio con lo que está haciendo el editor automático del Mac. Solo la escribe el trabajador.

| Campo | Tipo | Qué es |
|---|---|---|
| espacio_id | id | Espacio (una fila por espacio). |
| que | texto | `esperando`, `recogiendo`, `identificando`, `editando` o `revisando`. |
| detalle | texto | Explicación corta. |
| pieza_id | id | Pieza que edita ahora. |
| desde | fecha y hora | Desde cuándo hace eso. |
| latido | fecha y hora | Última señal del Mac (columna antigua; desde la parte 10 el latido va en `editor_latido`). |
| en_drive | datos JSON | Lo que ve en Drive: nombre, archivos, motivo, tipo. |
| en_cola | datos JSON | Brutos recogidos sin saber aún de qué pieza son. |
| pedidos | datos JSON | Lista ordenada de lo que va a editar (edición o corrección). |
| hecho | datos JSON | Actividad reciente (las 30 últimas, la más nueva primero). |
| actualizado | fecha y hora | Último cambio. |

### editor_latido (parte 10)

La señal de vida del ordenador, separada de `editor_estado` para que cada latido no recargue todas las pantallas.

| Campo | Tipo | Qué es |
|---|---|---|
| espacio_id | id | Espacio (una fila por espacio). |
| latido | fecha y hora | Última señal del Mac. |

### ediciones (parte 7)

La última edición automática de cada pieza (una fila por pieza). Solo la escribe el trabajador.

| Campo | Tipo | Qué es |
|---|---|---|
| pieza_id | id | Pieza (se borra con ella). |
| espacio_id | id | Espacio; tiene que coincidir con el de la pieza. |
| inicio | fecha y hora | Cuándo empezó. |
| version | texto | v1, v2… |
| pasos | datos JSON | Pasos con su hora (los 40 últimos). |
| terminado | sí/no | Si acabó. |
| resultado | texto | `hecho`, `dudas`, `error` o `espera`. |
| previa | texto | Ruta del archivo en el cubo `previas` (solo la última). |
| previa_tipo | texto | `corte`, `montaje`, `final` o `anterior`. |
| previa_hora / previa_seg | fecha y hora, número | Cuándo se hizo la previa y cuánto dura. |
| actualizado | fecha y hora | Último cambio. |

### piezas_historial (parte 10)

Un apunte por cada cambio o borrado de una pieza. No depende de la pieza: sobrevive aunque la pieza se purgue.

| Campo | Tipo | Qué es |
|---|---|---|
| id | número (automático) | Identificador. |
| pieza_id | id | Pieza (sin enlace obligatorio, para que se conserve). |
| espacio_id | id | Espacio. |
| cuando | fecha y hora | Cuándo. |
| quien | id | Cuenta que hizo el cambio; vacío = el trabajador o el editor de SQL. |
| como | texto | `app` (cambio directo), `accion` (por una función), `trabajador` o `borrado`. |
| antes | datos JSON | Valor anterior de los campos que cambiaron (en un borrado, la fila entera). |
| despues | datos JSON | Valor nuevo de esos campos. |

### metricas_canal (parte 28)
Una fila por canal con sus cifras por día (`dias`). Se escribe solo con `subir_metricas` (el dueño). La ve quien ve las métricas.

### altas_permitidas (parte 10)

Lista cerrada de correos que pueden crear cuenta sin invitación, y quién puede crear espacios nuevos. Nadie la lee ni la cambia desde la app: se mantiene desde el panel de Supabase.

| Campo | Tipo | Qué es |
|---|---|---|
| email | texto (minúsculas, formato de correo) | Correo permitido. |
| puede_crear_espacio | sí/no | Puede crear espacios aunque no sea dueño de ninguno. |
| creado | fecha y hora | Cuándo se añadió. |

### metricas_piezas (parte 11)

Una fila por cosa publicada (un vídeo de YouTube o una publicación de Instagram), con sus cifras. La escribe solo el trabajador a partir del archivo de métricas que ya genera la app anterior.

| Campo | Tipo | Qué es |
|---|---|---|
| espacio_id + clave | id + texto | Juntos identifican la fila. La clave es el id de YouTube o «ig:» + código. |
| red | texto | `youtube` o `instagram`. |
| clase | texto | `largo`, `short`, `reel`, `clip_ig`, `carrusel` o `foto`. |
| canal_id | id | Canal de ConteniOS, si se sabe. |
| pieza_id | id | Pieza de ConteniOS, si se ha podido unir. |
| fecha / hora | fecha, texto `HH:MM` | Cuándo se publicó. |
| titulo | texto (máx. 300) | Título. |
| url | texto (máx. 500) | Enlace. |
| pareja | texto (máx. 80) | El mismo vídeo en la otra red (reel ↔ Short). |
| seg | número (0-86400) | Duración en segundos. |
| ahora | datos JSON | Cifras actuales (vistas, likes…). |
| ventanas | datos JSON | Cifras a 7 y a 28 días. |
| extra | datos JSON | Tráfico, alcance, impresiones, CTR… lo que venga. |
| actualizado | fecha y hora | Último cambio. |

### metricas_cuenta (parte 11)

Una fila por espacio con el resumen de la cuenta.

| Campo | Tipo | Qué es |
|---|---|---|
| espacio_id | id | Espacio. |
| estadisticas | datos JSON | Resumen (semana, mes, serie, diario), sin rutas internas. |
| cuenta_ig | datos JSON | Seguidores, vistas y alcance de Instagram por día. |
| generado | fecha y hora | Cuándo lo generó la tarea semanal. |
| youtube_hasta | fecha | Hasta qué día hay datos de YouTube (van 2-3 días por detrás). |
| actualizado | fecha y hora | Último cambio. |

### editor_tokens y editor_codigos (parte 17)

El **editor automático instalable**: cada ordenador donde alguien lo instala.

| Campo | Tipo | Qué es |
|---|---|---|
| `usuario_id` | id | De quién es |
| `huella` | texto | sha256 del token (el token no se guarda; nadie de la app ve la huella) |
| `nombre`, `sistema` | texto | El ordenador y su sistema (`mac`, `windows`, `linux`) |
| `creado`, `ultimo_uso`, `revocado` | fecha y hora | Cuándo se instaló, su última señal y si se ha quitado |

Cada uno ve los suyos (sin la huella) y los quita con `editor_quitar(id)`. `editor_codigos` guarda la huella de los códigos de alta (10 minutos, un solo uso); nadie de la app lo ve. Las funciones del editor (`editor_latido`, `editor_cola`, `editor_candidatas`, `editor_recoger`, `editor_empezar`, `editor_paso`, `editor_fin`, `editor_previa`, `editor_previa_lista`, `editor_canjear`) reciben el token, solo las ejecuta la función `editor` y solo tocan lo encargado a su editor. **En `editores_auto` (parte 17):** `estado`, lo que hace ahora ese editor (qué, detalle, pieza y su actividad).

### editores_auto (parte 13)

Quién tiene **editor automático** (uno por persona). Hoy, el de Moha; con el editor instalable, cada uno el suyo.

| Campo | Tipo | Qué es |
|---|---|---|
| `usuario_id` | id | La persona dueña del editor (clave) |
| `nombre` | texto | Cómo se llama («Editor automático») |
| `activo` | sí/no | Si se puede elegir |
| `sistema` | texto | Dónde corre: mac, windows o linux (informativo) |
| `latido` | fecha y hora | Su última señal |

Lo ven la propia persona y quien comparte un espacio con ella. Nadie lo escribe desde la app.

**En `piezas` (parte 13):** `editor_auto_de`, de quién es el editor automático que edita la pieza (si `asignado_claude`). Lo mantiene un disparador: si no se dice, el del dueño del espacio. Se elige con `asignar_editor(pieza, 'nadie'|'persona'|'auto', persona)` (con «asignar piezas»); `editores_auto_del_espacio(espacio)` da los que se pueden elegir.

### Instrucciones para la IA (parte 16)

- **`espacios.instrucciones_ia`** (texto, hasta 8.000): las del espacio, para la IA de cualquiera del equipo (reparto de la semana, voz, estilo de cada canal, normas de la casa). Las leen los miembros; las escribe solo el dueño, con `guardar_instrucciones_ia(espacio, texto)`.
- **`instrucciones_persona`** (`usuario_id`, `texto` hasta 4.000, `actualizado`): «Sobre mí para la IA». Solo la lee y la escribe esa persona, con `guardar_sobre_mi(texto)`.

El conector las da con `instrucciones_del_espacio` y no las cambia nunca (las dos funciones lo rechazan si el token es de un conector).

### estilos (parte 14)

Los **estilos de edición** de cada espacio. La fuente es el archivo de estilo de las skills; el editor automático lo sube aquí cuando cambia (por su huella) y archiva el que desaparece.

| Campo | Tipo | Qué es |
|---|---|---|
| `espacio_id` | id | El espacio |
| `clave` | texto | La que lleva `piezas.estilo` (el nombre del archivo; `caso-real` → `testimonio`). Única por espacio |
| `formato` | texto | `vertical` (reel, clip, Short) o `largo` |
| `nombre`, `descripcion`, `cuando` | texto | Del título, de «Qué es» y de «Cuándo elegirlo» |
| `contenido_md` | texto | El archivo entero |
| `secciones` | json | `montaje` (texto) y `reglas` (lista de `texto`, `fecha`, `origen`, `cita`) |
| `n_reglas` | número | Cuántas reglas ha aprendido |
| `hash`, `origen_ruta` | texto | Huella del archivo y su ruta dentro de las skills |
| `estado` | texto | `activo`, `borrador` o `archivado` |
| `actualizado` | fecha y hora | Última subida |

**Desde la parte 15:** `origen` (`boveda`: los de Moha, cuya fuente es el archivo de su bóveda; `estudio`: los de quien no tiene bóveda, cuya fuente es la fila, con el texto entero en `contenido_md`) y `compartido` (para la biblioteca común del paso E5; todavía no se usa).

La ven los miembros del espacio. Nadie la escribe desde la app ni desde el conector. Lo de E2 (vídeos de ejemplo y «afinado» de cada estilo) irá en tablas aparte colgadas de `estilos.id`.

### estilo_ejemplos (parte 15b)

Los **vídeos de ejemplo** de cada estilo: 1-3 clips de 5 s, sin sonido, en el cubo **privado** `estilos-ejemplos` (ruta `<espacio>/<estilo>/<huella>.mp4` y su `.jpg`). Desde la parte 23 (0.18.0) los ven (la fila y el archivo) el **dueño y los editores** del espacio, no los colaboradores (`soy_dueno_o_editor_de`).

| Campo | Tipo | Qué es |
|---|---|---|
| `estilo_clave` | texto | El estilo |
| `video`, `poster` | texto | Rutas en el cubo |
| `titulo`, `detalle` | texto | El título de la pieza de la que sale (nunca el nombre del archivo) y la fecha |
| `pieza_id` | id | La pieza (vacío en los de la semilla del diseño) |
| `bytes`, `orden` | número | Tamaño (para el tope de 25 MB) y orden |

Los ven los miembros del espacio (la app pide enlaces firmados de 1 h); los escribe y los borra solo el editor automático.

**En `estilos` (parte 15b):** `ficha` (json): la ficha corta para ConteniOS, con `linea`, `cuando` y `rasgos`. La pone el editor automático (al crear un estilo, o con `estilos-semilla`); la sincronización de los archivos no la toca.

### estilos_peticiones (parte 15)

Lo que el dueño pide hacer con los estilos desde «Estilos». Lo hace el editor automático sobre el archivo del estilo.

| Campo | Tipo | Qué es |
|---|---|---|
| `accion` | texto | `crear`, `mejorar`, `renombrar`, `editar`, `archivar`, `recuperar`, `duplicar`, `aprobar`, `aceptar` o `descartar` |
| `clave` | texto | El estilo (todas menos `crear`) |
| `datos` | json | Lo que hace falta: tipo, nombre, vídeos, carpeta y nota; el texto nuevo; o la propuesta que se acepta |
| `estado` | texto | `pendiente`, `en_marcha`, `hecha` o `error` |
| `pasos` | json | Lo que va haciendo, con su hora |
| `resultado` | json | Lo que ha salido; en `mejorar`, `antes`, `propuesta`, `resumen` y `decision` |
| `error` | texto | Por qué no se ha podido, en palabras de la app |

La ve y la pide el dueño (con `pedir_estilo(espacio, acción, clave, datos)`); desde la parte 22, también un **editor con `crear_estilos`**, solo «crear» y «mejorar», y solo ve **las suyas** (`creado_por`). Por el conector, solo «crear» y «mejorar». Nadie la escribe a mano: la escribe el editor automático. No se pide otra «mejorar» de un estilo mientras haya una propuesta sin decidir. Los vídeos de referencia pueden ser enlaces de YouTube, Instagram, TikTok o Google Drive compartido; la carpeta (`datos.carpeta`), solo el dueño.

**Borradores (parte 22)**: la RLS de `estilos` deja ver un estilo en `borrador` solo al dueño y al editor que lo pidió (la petición «crear» hecha que lo dejó ahí), si tiene `crear_estilos`. `editores_auto_del_espacio` devuelve también `instalado` (si ese editor tiene un ordenador vinculado): la app nombra la carpeta de brutos que toca («Estudio/1 · Brutos» en uno instalado, «1 · Brutos ESTUDIO» en el de siempre).

**En `canales` (parte 14):** `estilo_vertical` y `estilo_largo`, el estilo por defecto de cada canal. Solo el dueño, con `estilo_por_defecto(canal, formato, clave)`; la clave vacía lo quita.

## 3. Roles y permisos

Hay tres roles por espacio:

- **Dueño (`dueno`)**: lo puede todo en su espacio. Es el único que invita, cambia el equipo, crea canales, manda correcciones, aprueba, manda a editar, rellena la semana, usa la papelera, habla con Claude y ve el historial. Un espacio siempre tiene al menos un dueño.
- **Editor (`editor`)**: edita las piezas que tiene asignadas (sube el editado, marca «listo para revisar», cierra correcciones). No crea piezas.
- **Colaborador (`colaborador`)**: crea ideas y sube brutos de lo suyo. No pone fechas ni asigna.

Además, cada miembro tiene **interruptores** en `miembros.permisos`. Si a una persona le falta un interruptor, vale el de su rol. **Al dueño siempre se le dan todos**, diga lo que diga su fila.

| Interruptor | Dueño | Editor | Colaborador | Qué permite |
|---|---|---|---|---|
| ver_todas_las_piezas | sí | sí | no | Ver todas las piezas del espacio (sin él, solo las que creaste o tienes asignadas). |
| editar_calendario | sí | sí | no | Mover piezas de fecha y hora y ordenar la cola del editor. |
| asignar_piezas | sí | no | no | Asignar una pieza a una persona o a Claude. |
| hablar_con_claude (parte 9) | sí | no | no | Preparado, **aún sin efecto**: hoy solo el dueño habla con Claude, tenga quien tenga el interruptor. |
| crear_estilos (parte 22, 0.16.0) | sí | no | no | **Solo vale para editores.** Pedir estilos nuevos y mejoras con vídeos (`pedir_estilo` «crear» y «mejorar»): quedan en borrador o como propuesta y solo el dueño los aprueba, acepta o descarta; cambiar el nombre, editar, archivar, recuperar y duplicar siguen siendo del dueño. A un colaborador no le sirve aunque lo tenga. En Equipo solo sale en los editores. |

Los interruptores los cambia solo el dueño (`cambiar_permisos`), y solo se aceptan los nombres conocidos y valores sí/no. Cambiar el rol de alguien (`cambiar_rol`) le devuelve los interruptores por defecto del nuevo rol.

## 4. Reglas de acceso (RLS), tabla por tabla

**Idea general:** las personas sin sesión no pueden nada (todo está retirado al rol anónimo). Con sesión, cada uno solo ve los espacios donde es miembro. Casi todas las escrituras pasan por **funciones** que comprueban rol y permisos antes de cambiar nada; directamente en las tablas se puede escribir muy poco. El trabajador, con la clave secreta, se salta estas reglas.

| Tabla | Quién lee | Quién escribe y cómo |
|---|---|---|
| perfiles | Tu perfil y el de quien comparte algún espacio contigo. | Tú, directamente, solo tu nombre (el correo y el id no se pueden cambiar; el nombre se recorta a 80). Se crea solo al darse de alta. |
| espacios | Sus miembros. | El dueño, directamente (nombre, carpetas de Drive, reparto). Se crean con `crear_espacio`. Nadie los borra desde la app. |
| miembros | Los miembros del espacio. | Solo con funciones (invitar, aceptar, rechazar, cambiar rol o permisos, quitar). |
| canales | Los miembros del espacio. | Solo con funciones, y solo el dueño. |
| piezas | Las vivas: el dueño todas; los demás, las que crearon, las que tienen asignadas o todas si tienen «ver todas las piezas». Las de la papelera: solo el dueño. | Crear: solo con `crear_pieza`. Cambiar directamente: el dueño, o el colaborador en sus propias ideas en fase `idea`, siempre bajo el guardián (abajo). El resto de cambios, con funciones. Nadie las borra desde la app: van a la papelera. |
| versiones | Quien ve la pieza. | Solo con `subir_editado`. |
| correcciones | Quien ve la pieza. | Solo con `corregir` y `marcar_correccion`. |
| mensajes | De una pieza: quien ve la pieza. Del chat general: solo los dueños. | Directamente, solo añadir, siempre en tu nombre y nunca como Claude. Una pregunta a Claude solo la hace el dueño y nace «pendiente». Nadie cambia ni borra mensajes desde la app; «Reintentar» va por `reintentar_claude`. Las respuestas y los estados los pone el trabajador. |
| editor_estado | Quien tiene «ver todas las piezas» en ese espacio (parte 10). | Solo el trabajador. |
| editor_latido | Los miembros del espacio. | Solo el trabajador. |
| ediciones | Quien ve la pieza (parte 10). | Solo el trabajador. |
| piezas_historial | Solo el dueño. | Solo el disparador de historial (nadie desde la app). |
| altas_permitidas | Nadie desde la app. | Nadie desde la app (panel de Supabase). La lee el aviso de altas de Supabase Auth. |
| metricas_piezas, metricas_cuenta | El dueño, y el editor con «ver todas las piezas». El colaborador, no. | Solo el trabajador. |

### El guardián de las piezas (`guardar_pieza`)

Es un disparador que se ejecuta antes de cada cambio de una pieza. En su versión final (parte 10) funciona así:

1. **Sin sesión** (el trabajador con la clave secreta o el editor de SQL): deja pasar todo.
2. **Campos del trabajador y de la papelera** (`bruto_ruta`, `editor_dudas`, `origen`, `borrado`): nadie los cambia directamente en la tabla, **tampoco el dueño**. Solo las funciones o el trabajador.
3. **Si viene de una función** (marca `estudio.accion`, ver abajo): deja pasar, porque la función ya hizo sus comprobaciones.
4. **El dueño, directamente en la tabla**: puede cambiar casi todo, salvo lo que llevan los botones de la ficha (`version_actual`, `editado_url`, `editar`, `editar_pedido`, `orden_edicion`).
5. **Cualquier otro** (en la práctica, el colaborador en sus ideas): solo puede cambiar título, formato, canal, redes, idea y guion. Todo lo demás da «Sin permiso».

### La marca `estudio.accion`

Las funciones que cambian piezas son de tipo *security definer* (escriben sin RLS). Antes de escribir, ponen una marca interna `estudio.accion = 1` que dura solo esa operación. El guardián la ve y las deja pasar. Esa marca no la puede poner la app por su cuenta, porque la función que la pone (`_accion`) está retirada a todo el mundo; solo la usan las funciones por dentro. Para la app es invisible.

### La papelera (parte 10)

- Borrar una pieza es ponerle fecha en `borrado` (`a_la_papelera`, solo el dueño). No se borra de verdad.
- Lo que está en la papelera solo lo ve el dueño (en Ajustes → Papelera). No sale en el calendario, no cuenta al rellenar la semana, y ninguna acción lo toca («sácala primero»). Sus versiones, correcciones, chat y ediciones dejan de verse para los demás, porque dependen de «quien ve la pieza».
- `sacar_de_papelera` la recupera (solo el dueño).
- **Purga a los 30 días**: la hace el trabajador. La base no tiene esa regla escrita; está en el comentario de la parte 10 y en el trabajador. Al purgar, se borran también sus versiones, correcciones, mensajes y edición (van en cascada), pero el historial queda.
- El permiso de borrar piezas está retirado a las cuentas de la app.

### El historial (parte 10)

Un disparador (`piezas_apuntar`) se ejecuta después de cada cambio o borrado de una pieza:

- En un **cambio**, apunta solo los campos que cambiaron (salvo `actualizado`), con su valor de antes y de después, quién fue y cómo: `app` (directo en la tabla), `accion` (por una función) o `trabajador` (sin sesión).
- En un **borrado de verdad** (la purga), guarda la fila entera como `borrado`.
- Solo lo lee el dueño. Nadie lo puede cambiar desde la app.

### Altas cerradas (parte 10)

- Solo se puede crear una cuenta si hay una invitación pendiente para ese correo o si el correo está en `altas_permitidas`. Lo hace la función `hook_antes_de_crear_usuario`, que **hay que activar a mano** en el panel de Supabase (Authentication → Hooks); si no se activa, esta regla no funciona.
- Crear un espacio nuevo: solo quien ya es dueño de alguno o está en la lista con «puede crear espacio».
- Unirse a un espacio ya no es automático: la invitación queda pendiente hasta que la persona la acepta en la app.

### Otras protecciones

- Un canal y una pieza madre tienen que ser del mismo espacio que la pieza; la pieza de una edición, también.
- En versiones, correcciones y mensajes de una pieza, el espacio se copia siempre de la pieza (no se puede poner otro).
- Todas las funciones con permisos especiales tienen la ruta de búsqueda fija (`public, pg_temp`), para que no se puedan engañar.
- Las funciones internas (`_sin_permiso`, `_accion`, `_pieza`, `_dueno_del_miembro`, `_reparto_limpio`) y el aviso de altas no se pueden llamar desde la app.

## 5. Funciones que llama la app (RPC)

Todas comprueban quién eres antes de hacer nada. Sin sesión no se puede llamar a ninguna.

**Piezas y calendario**

- `calendario(espacio, desde, hasta)`: todas las piezas vivas del rango, con lo justo (título, fase, fecha, canal…) y si puedes abrirlas y moverlas. Lo ve cualquier miembro.
- `crear_pieza(espacio, datos)`: dueño y colaborador (el editor no). El colaborador solo crea ideas, sin fecha ni asignación. Si el espacio tiene canales activos, el canal es obligatorio.
- `mover_pieza(pieza, fecha, hora, …)`: con «editar calendario».
- `asignar(pieza, persona, claude)`: con «asignar piezas»; solo a un editor o a un dueño, o a Claude.
- `subir_bruto(pieza, enlace)`: dueño; editor en lo suyo; colaborador en lo que creó o tiene asignado y antes de la revisión. Pasa la pieza a `grabado`.
- `subir_editado(pieza, enlace, nota)`: dueño o editor asignado. Crea una versión nueva y pasa a `editando`.
- `listo_para_revisar(pieza)`: dueño o editor asignado. Pasa a `para_revisar`.
- `rellenar_semana(espacio, lunes, canal)`: solo el dueño. Crea la pieza de las 20:00 de cada día que toque según el reparto de cada canal (o del espacio si no hay canales).
- `mis_permisos(espacio)`: tus interruptores en ese espacio.

**Revisión y correcciones** (solo el dueño, salvo cerrar correcciones)

- `corregir(pieza, lista)`: manda correcciones sobre lo que está «Para revisar»; vuelve a `editando` y, si la editaba el Mac desde ConteniOS, entra de nuevo en su cola como `corregir`.
- `marcar_correccion(corrección, hecha)`: dueño o editor asignado.
- `aprobar(pieza)`: pasa a `listo` y cierra la edición automática (`aprobado`).

**Cola del editor automático**

- `mandar_a_editar(pieza, estilo, indicaciones)`: solo el dueño. La asigna a Claude y la pone en la cola (`pedido`).
- `cancelar_edicion(pieza)`: solo el dueño; quita de la cola lo que no ha empezado o quedó con dudas, en espera o con error.
- `ordenar_cola(espacio, orden)`: con «editar calendario».

**Chat**

- Escribir un mensaje se hace directamente en la tabla `mensajes` (con las reglas del apartado 4).
- `reintentar_claude(mensaje)`: solo el dueño; vuelve a poner «pendiente» una pregunta a Claude que falló.

**Equipo e invitaciones**

- `crear_espacio(nombre)`: solo dueños de algún espacio o correos con permiso en `altas_permitidas`.
- `invitar(espacio, correo, rol, nombre)`: solo el dueño. Deja la invitación pendiente.
- `invitaciones_pendientes()`: las invitaciones a tu correo.
- `aceptar_invitacion(miembro)` / `rechazar_invitacion(miembro)`: solo las tuyas.
- `aceptar_invitaciones()`: ya no hace nada (se mantiene para versiones antiguas de la app).
- `cambiar_rol(miembro, rol)`, `cambiar_permisos(miembro, permisos)`, `quitar_miembro(miembro)`: solo el dueño. Al quitar a alguien, sus piezas se quedan sin asignar.

**Canales** (solo el dueño)

- `crear_canal(espacio, datos)`, `guardar_canal(canal, datos)`, `archivar_canal(canal, activo)`: crear, cambiar y archivar o recuperar. El reparto se limpia: solo días 1-7 y «defecto», y solo personas que son editor o dueño.

**Papelera** (solo el dueño)

- `a_la_papelera(pieza)` y `sacar_de_papelera(pieza)`.

**Métricas**

- No hay funciones para escribir: la app lee las tablas directamente. `puede_ver_metricas(espacio)` es la comprobación de quién las ve.
- `metricas_limpiar()`: borra métricas de más de 3 años. Solo la puede llamar el trabajador.

**Comprobaciones que también puede llamar la app** (solo leen): `mi_rol`, `tiene_permiso`, `puede_ver_pieza`, `puede_ver_previa`, `soy_miembro_de`, `habla_con_claude`, `permisos_defecto`, `fase_orden`. La parte 10 da permiso de ejecutar a las cuentas de la app sobre todas las funciones de `public` salvo las internas citadas; eso incluye estas comprobaciones, que solo responden sobre la propia persona.

## 6. Tiempo real

Estas tablas avisan de sus cambios al momento a las pantallas abiertas. El aviso respeta RLS: nadie recibe lo que no puede ver.

| Tabla | Desde |
|---|---|
| piezas, versiones, correcciones, mensajes, miembros | parte 4 |
| canales | parte 5 |
| editor_estado, ediciones | parte 7 |

**No** avisan: `editor_latido` (la parte 10 la saca a propósito si estuviera, para que el latido no recargue las pantallas), `piezas_historial`, `altas_permitidas`, `perfiles`, `espacios` y las métricas (cambian una vez por semana y la app las lee al abrir la pestaña).

## 7. El cubo de vistas previas `previas`

- Cubo **privado** de Supabase Storage. Solo vídeos `video/mp4`, de **50 MB como máximo** por archivo (límite del plan gratuito). Una previa que pase de ahí no se sube y la pieza se queda sin previa.
- Ruta de cada archivo: `<id del espacio>/<id de la pieza>/<id>.mp4`.
- **Quién la ve:** quien puede ver esa pieza (parte 10; antes bastaba con ser miembro del espacio). Por tanto, la previa de una pieza en la papelera no la puede ver nadie desde la app, ni siquiera el dueño (`puede_ver_pieza` excluye lo borrado). La app pide un enlace firmado y temporal.
- **Quién sube y borra:** solo el trabajador. No hay reglas para que la app suba ni borre.
- Hay **una sola previa por pieza**: el trabajador borra la anterior, para no gastar la cuota gratuita de almacenamiento (1 GB, compartida con otro proyecto).

## 8. Límites y retención

**Tamaños máximos**

| Qué | Límite |
|---|---|
| Nombre de espacio / perfil / miembro | 1-80 caracteres |
| Nombre de canal / cuenta | 1-60 / 80 caracteres |
| Estilo del canal / estilo de la pieza | 4000 / 40 caracteres |
| Reparto (espacio y canal) | 4000 caracteres |
| Título de pieza | 1-200 caracteres |
| Idea, gancho, CTA, indicaciones, dudas del editor | 8000 caracteres cada uno |
| Desarrollo del guion | 60000 caracteres |
| Redes de una pieza | 6 como máximo |
| Nota de versión | 2000 caracteres |
| Corrección y mensaje | 1-4000 caracteres |
| Correo al invitar | 254 caracteres |
| Enlace del bruto (al subirlo) | 2000 caracteres, empieza por `https://` |
| Todos los enlaces de Drive y publicación | empiezan por `https://` |
| Métricas de una publicación (cifras juntas) | menos de 64 KB |
| Resumen de la cuenta | menos de 2 MB |
| Vista previa | 50 MB, solo mp4 |

Los límites de la parte 10 y de la parte 11 se añadieron como «no validados»: valen para lo nuevo y para cada cambio, pero no se comprobaron sobre lo que ya había.

**Retención**

| Qué | Cuánto se guarda | Quién lo hace |
|---|---|---|
| Piezas en la papelera | 30 días, luego se purgan | El trabajador (no está como regla en la base) |
| Historial de piezas | Sin límite fijado en el SQL | — |
| Pasos de una edición | Los 40 últimos | El trabajador |
| Actividad del editor (`hecho`) | Las 30 últimas | El trabajador |
| Vistas previas | Solo la última de cada pieza | El trabajador |
| Métricas por publicación | Lo que siga en el archivo de origen; y nunca más de 3 años (`metricas_limpiar`) | El trabajador |

**Qué se borra en cascada**

- Si se borra un **espacio**, se borra todo lo suyo (miembros, canales, piezas, mensajes, editor, historial, métricas). No hay forma de borrar un espacio desde la app.
- Si se purga una **pieza**, se borran sus versiones, correcciones, mensajes y edición; el historial se queda.
- Si se borra una **cuenta**, se borran su perfil y su fila de miembro; sus mensajes se quedan sin autor (parte 10) y sus piezas, versiones y correcciones quedan sin esa persona.

**Cosas poco claras o pendientes**

- `hablar_con_claude` existe como interruptor pero no hace nada todavía.
- `pieza_madre` está preparada pero la app aún no la usa.
- `editor_estado.latido` sigue existiendo aunque el latido ya va en `editor_latido`; por el SQL no se puede saber si el trabajador sigue rellenándolo.
- `soy_miembro_de` quedó sin uso en el cubo tras la parte 10, pero sigue existiendo.
- La parte 10 retira a todos el permiso por defecto de ejecutar funciones nuevas; si una función futura no se da expresamente a las cuentas de la app (como hace la parte 11 con `puede_ver_metricas`), puede que la app no pueda llamarla. Depende de la configuración por defecto de Supabase.


## clips_peticiones (parte 21)

Una petición «Sacar clips» de un vídeo largo: `estado` (pedida, trabajando, lista, hecha, error), `propuestas` (de 3 a 6: `desde`, `hasta`, `desde_txt`, `hasta_txt`, `duracion`, `gancho`, `porque`, `estilo`, `titulo`), `error`. La ve quien ve la pieza; la piden y eligen las funciones `pedir_clips` y `elegir_clips` (el dueño); la cambia el trabajador.


**El formato de un clip (0.22.0, sin SQL)** es su `estilo`: `clip-horizontal`, `clip-vertical` o `clip-pizarra`. Lo propone el editor en
`propuestas[].estilo`; si el dueño elige otro, la app lo cambia en la pieza recién creada.

**`piezas.miniaturas[]` (0.22.0; hasta 10 desde la parte 26):** `ruta` es la imagen ligera (la que se ve); `alta`, la buena mientras espera a que el ordenador la
guarde en Drive; después, `alta` desaparece y queda `url`, su enlace.

**En «Editor» (0.21.0, sin SQL):** `datos.peticiones(espacio)` junta las dos tablas y enseña, de cada vídeo y tipo, solo la última:
`trabajando`, `pedida` y `lista` siempre; `error`, 7 días; `hecha`, nunca. `creado` es la hora a la que se pidió y `actualizado`, desde
cuándo está en ese estado. Llega sola por el tiempo real (las dos tablas ya estaban publicadas en las partes 21 y 24).

## El método de la 0.19.0: clips con tramos y «No me convence» (parte 24)

Cada propuesta de `clips_peticiones.propuestas` (hasta 8, < 60 kB) lleva `titulo`, `problema`, `solucion`, `porque`, `cierre`,
`gancho` (la primera frase que se oye), `gancho_pantalla` (el texto de los 3 primeros segundos), `tramos` (de 1 a 4
`{desde, hasta, desde_txt, hasta_txt, texto}`, en el orden del montaje), `duracion`, `juez` (`puntos` de gancho, problema, solución,
«solo» y cierre, y una `nota`) y, si hace falta grabar el gancho, `graba`. También `desde`/`hasta` (el primer tramo), para lo de antes.
Una propuesta descartada con «No me convence» lleva `rechazada` (el motivo). Las de `carruseles_peticiones` llevan además
`problema`, `solucion`, `juez` y, si el revisor marca algo, `avisos` (`[{diapo, aviso}]`). Cada diapositiva lleva el segundo del que sale
(`t_arriba`/`t_abajo` en pantalla dividida, `t` en texto en negro).

`piezas.clip_de` (< 8 kB): `{desde, hasta, tramos[], gancho, gancho_pantalla, graba}`; las de antes, solo `{desde, hasta, gancho}`
(un tramo). `elegir_clips(peticion, elegidas, titulos, canal, ganchos)`: `ganchos` es el texto en pantalla corregido, en el orden
de `elegidas`; una propuesta con `graba` crea el clip en «Por grabar».

`propuestas_rechazos`: `espacio_id`, `pieza_id`, `tipo` (`clip` o `carrusel`), `resumen` (título, gancho y problema), `motivo`
(`gancho`, `nada`, `contado` u `otro`), `nota` (≤ 500), `creado_por`, `creado`. La ve solo el dueño; se escribe solo con
`rechazar_propuesta(tipo, peticion, i, motivo, nota)` (el dueño, en una petición «lista»). El trabajador lee las 40 últimas del
espacio y se las pasa, como datos, al editor y al juez.

## carruseles_peticiones y piezas.carrusel (parte 24, 0.19.0)

Una petición «Sacar carruseles» de un vídeo largo ya aprobado (aparte de la de los clips: pueden ir a la vez):
`estado` (pedida, trabajando, lista, hecha, error), `propuestas` (de 2 a 4, como mucho 6: `tipo` frase|guardar, `titulo`, `porque`,
`pie` y `diapos`: en «frase», `arriba`, `abajo`, `t_arriba`, `t_abajo`; en «guardar», `titulo` y `texto`, la primera es la portada
y la última el cierre), `error`, `pedida_por`. Una sola viva por pieza. La ve quien ve la pieza; la escribe el trabajador.
RPC: `pedir_carruseles(pieza)` (el dueño, vídeo largo aprobado), `elegir_carruseles(peticion, elegidas, canal)` (el dueño;
`elegidas` = `[{i, titulo, diapos, pie, hueco}]` con el texto ya revisado; un hueco es una pieza carrusel prevista y vacía del
espacio: en idea o guion, sin vídeo madre, sin versiones y sin carrusel) y `descartar_carruseles(peticion)`.

`piezas.carrusel` (jsonb, < 40 kB): `tipo`, `diapos`, `pie`, `de` (petición y propuesta), y lo que pone el trabajador al montarlo:
`imagenes` (rutas del cubo), `drive` (la carpeta en «2 · Editados para revisar») , `version` y `fotos` (los fotogramas elegidos).
Desde la app o el conector no se escribe a mano (disparadores `piezas_carrusel_quieto` y `piezas_carrusel_nuevo`): solo
`elegir_carruseles`, con su propia marca `estudio.carrusel` (no la de las demás acciones: `crear_pieza` copia lo que le pasen),
y el trabajador.

Cubo `carruseles` (privado, solo JPEG, 1 MB por imagen): `<espacio>/<pieza>/v<N>-<NN>.jpg`, unos 140 kB cada una (1080×1350).
Las ve quien ve la pieza; las sube y las borra solo el trabajador; al montar una versión nueva se borran las de la anterior.

## Parte 25 · espacios sin editor automático (0.20.0)

- `espacios.reparto`: por defecto, `{"defecto":{"tipo":"nadie"}}`.
- `que_funciona(espacio)` → `{editor, claude, metricas}`: si alguien tiene editor automático, si lo atiende el ordenador principal (tiene fila en `editor_estado` y un dueño con el editor «de siempre») y si hay métricas. La app esconde lo que sea falso.
- `guardar_campo(pieza, campo, bases, valor)` → `{ok}` o `{choque: lo que hay}`: guarda un texto solo si lo que hay es alguno de los que partía quien escribe. Con los permisos de quien llama.
- `cambiar_mi_nombre(nombre)` y `puedo_crear_espacio()`.
- El disparador `zz_solo_si_atendido` rechaza preguntas a Claude, clips, carruseles y estilos en un espacio que nadie atiende.

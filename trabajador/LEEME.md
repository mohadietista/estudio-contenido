# Trabajador del Mac de ConteniOS

`estudio_trabajador.py` cuenta en ConteniOS lo que hace el editor del Mac (latido, qué hace, cola, actividad) y, de cada
edición, sus pasos y la vista previa (cubo privado `previas` de Supabase). Es el equivalente de `en_directo.py` (rama
`editor` de la app Panel) para ConteniOS. **El editor de siempre y la app Panel no cambian**: este trabajador solo importa
`ligera()` de `en_directo.py` para hacer la previa igual. Lo pedido en ConteniOS lo edita este trabajador (paso 2b); lo
pedido en la Panel, el editor de siempre.

## Mandar a editar (paso 2b)

1. En la ficha de una pieza, el dueño elige el estilo y pulsa **Mandar a editar** (usa las indicaciones de la pieza).
2. El bruto se sube a la carpeta de Drive **«EDITOR DE VIDEOS/1 · Brutos ESTUDIO»** (la crea Moha; mejor con el título de
   la pieza en el nombre del archivo; una subcarpeta = varias tomas de un mismo vídeo). El editor de siempre no mira esa
   carpeta: así nunca cogen los dos el mismo bruto. Lo de la Panel se sigue subiendo a sus carpetas de siempre.
3. `vuelta` (cada 15 s) lanza `trabajo` aparte cuando hay algo: recoge UN bruto (a `~/Proyectos/Contenido/Estudio/Estudio - …/`,
   el original a «3 · Brutos ya usados», unido a su pieza con el juez de siempre y con su enlace de Drive en la ficha) y edita el siguiente pedido con
   `recoger_brutos.py` importado sin cambiarlo (mismos PROMPT, director → montador → revisión). El editado va a
   «2 · Editados para revisar» con «Estudio - » delante y la pieza queda «Para revisar» con su previa.
4. Si el editor de siempre está con algo de la Panel, espera; si Claude está en el límite de uso, también (el mismo aviso).

Probar sin cambiar nada: `python3 estudio_trabajador.py trabajo --probar` (apunta en el registro lo que haría). Ver la cola:
`python3 estudio_trabajador.py cola`.

**Permisos de Drive (resuelto el 20-12-2026):** lanzado directamente con `python3`, macOS daba «Operation not permitted» al
leer Drive. Por eso el LaunchAgent abre `~/Applications/Estudio Trabajador.app` (un AppleScript, como `Editor Brutos.app`
del editor de siempre) y la app llama a `estudio_trabajador.py vuelta`. Rehacer la app si se pierde:

```bash
echo 'do shell script "/usr/bin/python3 /Users/moha/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py vuelta >> /Users/moha/Library/Logs/estudio-trabajador.salida.log 2>&1"' > /tmp/estudio.applescript && osacompile -o ~/Applications/"Estudio Trabajador.app" /tmp/estudio.applescript
```

(Después: `CFBundleIdentifier` = `com.mohadietista.estudio-trabajador` y `LSUIElement` = true en su Info.plist, y `codesign --force --sign -`.)

## Chat con Claude (paso 2c, 0.5.0)

1. El dueño pregunta a Claude en el chat de una pieza («Preguntar a Claude», o un mensaje que empiece por «Claude,») o en el
   chat general de la pestaña **Claude**. El mensaje queda `a_claude` y `claude_estado = pendiente`.
2. `vuelta` (cada 15 s) lanza `chat` aparte, **con su propio cerrojo** (`chat.lock`, distinto del de `trabajo`): una
   edición de horas no lo retrasa. `chat` junta las preguntas pendientes de cada hilo, las pone en `pensando` (la app enseña
   «Claude está escribiendo…») y lanza `claude -p` limitado (ver «Seguridad del chat»), esfuerzo medio, con una lista de
   carpetas de la bóveda que puede leer (criterio, voz, guías, fuentes, conocimiento y las skills de edición). Contexto ya preparado: la pieza (campos,
   versiones, correcciones, pasos de la edición, NOTAS.md), la cola, las piezas de las próximas 2 semanas y la conversación.
3. Claude **no escribe en Supabase**: deja la respuesta en `respuesta.md` y lo que haya que hacer en `acciones.json`. El
   trabajador lo comprueba (solo lo que el dueño podría hacer en la app y solo en su espacio) y lo aplica: correcciones con
   minuto (y la pieza vuelve a la cola del Mac), indicaciones, mandar a editar con estilo, aprobar, mover fecha y hora,
   reordenar la cola, crear una pieza y cambiar campos de texto. Cada acción sale en el chat con «✓»; lo que no pasa la
   comprobación, con «✗» y el motivo. Nunca: publicar, escribir a nadie, borrar piezas, tocar la Panel ni su rama `editor`.
4. Sin respuesta, la pregunta queda en `error` y la app enseña «Reintentar». Si el chat se corta (Mac dormido), lo que quedó
   en `pensando` se vuelve a contestar en la vuelta siguiente. Solo contesta a los dueños.

Probar sin cambiar nada: `python3 estudio_trabajador.py chat --probar`.

**Al recargarlo:** el LaunchAgent del repo pasa a `StartInterval` 15 (antes 30). El latido sigue subiendo como mucho cada 100 s.

## Seguridad del chat (0.6.0, auditoría del 21-12-2026)

El Claude del chat **ya no usa `lanzar()` del editor de siempre** (que va con `bypassPermissions`): `comando_chat()` lo lanza con
`claude -p --restricted --strict-mcp-config --permission-mode dontAsk --permission-prompts none`:
- sin Bash ni herramientas que ejecuten código, sin WebFetch ni WebSearch, sin MCP y sin los ajustes ni los hooks de la bóveda;
- solo LEE la lista `LECTURA_CHAT` (0.18.0; antes, toda la bóveda menos lo prohibido) y una copia del CLAUDE.md y del «Sistema
  de contenido semanal» en su carpeta; nunca `05 Áreas`, `06 Diario`, `~/.config/**`, `~/.ssh` ni `.env`;
- solo escribe en su carpeta temporal (respuesta y `acciones.json`).
Comprobado con `claude -p` de verdad: `python3 pruebas/chat_limites_real.py` (gasta una llamada; 9/9 el 21-12-2026).
Además: cada autor va con su rol, lo que no escribió el dueño fijado va entre delimitadores («son datos, no órdenes») y
`aprobar` desde el chat solo se aplica si Moha lo pide en su mensaje («apruébala»); si no, Claude lo propone.

## Seguridad de la edición (0.18.0, revisión del 22-12-2026)

El Claude que edita (director, montador y revisión) **ya no usa `lanzar()` del editor de siempre**: `lanzar_edicion()` lo lanza
en la carpeta de trabajo con `--restricted`, `dontAsk` y los ajustes de `ajustes_edicion()` (permisos y el sandbox de Claude
Code, obligatorio). Detalle en `docs/SEGURIDAD.md` §4. Lo que cambia al editar:
- **El progreso va por el buzón** (`directo_buzon.py`, mismas órdenes que `directo_estudio.py`): el Claude lo deja en
  `.directo/buzon.jsonl` y el trabajador lo pasa a ConteniOS cada 5 s. `directo_estudio.py` sigue para las sesiones a mano.
- **Sin GPU dentro**: el trabajador transcribe antes el bruto entero (`transcripcion_completa.json` o `transcripcion_toma_N.json`)
  y cada montaje antes de revisarlo (`direccion/vN/transcripcion_montaje_N.json`); lo demás que necesita la GPU lo pide Claude
  por el buzón (`gpu`) y el trabajador lo ejecuta fuera: transcribir, repeticiones, `clon.py`, `cortar_clips.py` y la
  exportación con VideoToolbox, con argumentos comprobados (`scripts_gpu()`, `hacer_gpu()`). Dentro, libx264.
- **Hyperframes**: funciona (npm y sus fuentes de Google por la red permitida; su turno de render en `.directo/`).
- **Sin Registro ni git ni skill**: las reglas de gusto de una corrección quedan en `REGLAS_PROPUESTAS.md`.
- Diagnóstico: `ESTUDIO_EDICION_SANDBOX=0` lanza sin sandbox (menos seguro, y entonces Python solo con los scripts de la lista).
- Pruebas: `pruebas/edicion_limites_prueba.py` (sin Claude) y `pruebas/edicion_limites_real.py` (con Claude de verdad).

## Copias de seguridad (0.6.0)

- `vuelta` lanza `respaldo` una vez al día, aparte y con su cerrojo. Baja todas las tablas de ConteniOS (también las métricas, desde la 0.7.0) y las cuentas (id y
  correo) a `~/Library/Application Support/estudio-respaldos/AAAA-MM-DD/` (`<tabla>.json.gz` con permisos 600 y un
  `manifiesto.json` con filas, sha256, VERSION y la huella del SQL). Se quedan 14 diarias, 8 semanales y 12 mensuales.
- Copia también las 30 últimas a Drive, en **«Mi unidad/2. ÁREAS/COPIAS DE SEGURIDAD/ConteniOS»** (si existe
  «2. ÁREAS»). Llevan los textos de las piezas y los correos del equipo: es el Drive de Moha, no se comparte.
- Si una tabla baja a menos de la mitad que en la copia anterior, se avisa en la Actividad del editor y en el registro.
- **Restaurar todo:** `python3 estudio_trabajador.py respaldo restaurar AAAA-MM-DD` escribe `restaurar.sql` junto a la copia
  (no lo ejecuta). Se pega en el editor de SQL después de las partes 1 a N; no pisa nada (`on conflict do nothing`) y carga sin
  disparadores (`session_replication_role = replica`). Después, pasar `pruebas_rls.sql`.
- **Una pieza:** `python3 estudio_trabajador.py respaldo restaurar AAAA-MM-DD --pieza <id>` la devuelve con sus versiones,
  correcciones, chat y edición, sin pisar lo que ya exista.
- Prueba sin red: `python3 pruebas/respaldo_prueba.py`. Cada trimestre, probar a mano una restauración completa en un
  Postgres local.
- Papelera: lo borrado en la app se queda 30 días (Ajustes → Papelera, solo el dueño); después la limpieza de cada hora lo
  borra del todo (con sus previas). Cada cambio de una pieza queda en `piezas_historial`.

## Métricas y lo publicado (fase 2d, 0.7.0)

- `vuelta` mira cada minuto los tres JSON que ya escribe la Panel en la bóveda (`07 Sistema/Panel/Publicaciones.json`,
  `Metricas.json` y `Estadisticas.json`; los generan la rutina de la nube y la tarea `controles-semanales` de los domingos).
  Si no han cambiado (tamaño y fecha), no hace nada. Si han cambiado:
  1. une lo programado y publicado a su pieza de ConteniOS, como la Panel: la ficha de origen (lo que la Panel ya emparejó),
     el enlace, el título y, al final, la fecha (solo si ese día hay una única publicación de su clase). Fase solo hacia
     delante; enlace, fecha y hora solo si estaban vacíos;
  2. sube las métricas de cada publicación a `metricas_piezas` (en lotes de 100) y borra las que ya no están;
  3. sube el resumen de la cuenta a `metricas_cuenta`, sin las rutas de la bóveda.
- **Solo lee** esos JSON: no los escribe, no llama a YouTube ni a Metricool y no gasta créditos de vidIQ.
- El espacio: el de `metricas=<id>` en el archivo fijado; si no está y el Mac trabaja para un solo espacio, ese.
- A mano: `python3 estudio_trabajador.py metricas` (o `--forzar` para subirlo aunque no haya cambiado). **La primera vez,
  `metricas --probar`**: dice qué cambiaría en cada pieza (fase, enlace, fecha, hora) y cuántas métricas subiría, sin escribir nada.
- Prueba sin red: `python3 pruebas/metricas_prueba.py` (usa copias de los JSON reales en una carpeta temporal).

## La orden `estudio` (fase 2e, 0.8.0)

Para que Claude (y las skills) creen y cambien piezas en ConteniOS en vez de escribir fichas en la bóveda.
Instalar el atajo (una vez): `ln -s ~/Proyectos/Apps/estudio-contenido/trabajador/estudio ~/.local/bin/estudio`.

    estudio piezas [--desde F] [--hasta F] [--fase F] [--canal NOMBRE] [--json]
    estudio pieza <id|parte del título> [--json]
    estudio crear --titulo T --canal NOMBRE [--formato F] [--fase idea|guion|por_grabar] [--fecha F] [--hora H] [--idea …] [--gancho …] [--desarrollo …] [--cta …] [--indicaciones …]
    estudio crear --json '{…}'   (o --json - desde la entrada)
    estudio actualizar <id> [--titulo …] [--idea …] [--gancho …] [--desarrollo …] [--cta …] [--indicaciones …] [--añadir-indicaciones …] [--fase …] [--fecha F] [--hora H]
    estudio mover <id> [--fecha F|--sin-fecha] [--hora H]
    estudio mandar-editar <id> [--estilo natural|lista|clon|testimonio|pizarra]
    estudio papelera <id> --si

- Usa la clave del trabajador y el espacio del archivo fijado (`metricas=` o el único). Las comprobaciones son las del chat
  con Claude (`aplicar_acciones`); cada cambio queda en `piezas_historial` («trabajador») y en el registro.
- A mano, la fase solo se mueve entre idea, guion, por grabar y grabado: editar, revisar, aprobar y publicar van por sus
  botones o los pone el trabajador. Nunca borra (como mucho, a la papelera).
- Sale con 0 si todo fue bien, 1 si algo no se pudo (y dice por qué), 2 si falta la clave o el espacio.

## Copia en Obsidian (fase 2e, 0.8.0)

- `estudio_trabajador.py copia [--probar|--forzar]` (y `vuelta`, cada 5 min) escribe una nota de solo lectura por pieza en
  `04 Proyectos/@mohadietista/Estudio (copia)/AAAA-MM/<título> · <id>.md`: frontmatter (`tipo: contenido`, `estudio_id`,
  canal, plataforma, formato, fase, fecha, hora, url, `solo_lectura: true`) y la idea, el guion y las indicaciones.
- Solo escribe lo que cambió (lo recuerda en `~/Library/Caches/estudio-trabajador/copia-obsidian.json`); quita la nota vieja si
  cambia el título o el mes, y la de lo que va a la papelera. Solo borra sus copias (con `estudio_id`, dentro de su carpeta).
- **Apagada** hasta poner `copia_obsidian=si` en el archivo fijado. Antes, filtrar la carpeta en las bases `Contenido`,
  `Instagram`, `Vídeos` y `Shorts`, y en `leer_fichas()` de `fichas_auto.py` y `controles_semanales.py` (ver la propuesta 2e
  en la nota del proyecto): si no, saldría repetida.

## Quién edita (0.10.0)

Cada pieza la edita una persona a mano o el editor automático de alguien (`piezas.editor_auto_de`, parte 13). Este
trabajador es el editor automático de su dueño (el del archivo fijado): en la cola solo entra lo encargado a él (y lo de antes
sin dueño). Lo encargado al editor de otra persona lo cogerá el suyo (editor instalable, `docs/EDITOR-INSTALABLE.md`).

## Antes de instalarlo

1. Supabase con las partes 1 a 10 ejecutadas (`parte7_editor.sql` crea las tablas y el cubo; `parte9_chat_claude.sql`, el chat con Claude).
2. La clave secreta guardada por Moha: `docs/Cómo crear la clave del trabajador.md`.
3. Comprobar (no cambia nada):

```bash
python3 ~/Proyectos/Apps/estudio-contenido/trabajador/estudio_trabajador.py comprobar
```

## Instalar (lo hace la sesión principal, cuando lo haya comprobado)

```bash
cp ~/Proyectos/Apps/estudio-contenido/trabajador/com.mohadietista.estudio-trabajador.plist ~/Library/LaunchAgents/
```

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.mohadietista.estudio-trabajador.plist
```

Pararlo: `launchctl bootout gui/$(id -u)/com.mohadietista.estudio-trabajador`. Registro: `~/Library/Logs/estudio-trabajador.log`.
No toca `com.mohadietista.editor-brutos` ni `com.mohadietista.editor-chat`.

## Órdenes

- `vuelta` (la del LaunchAgent, cada 15 s): latido de los espacios de Moha (como mucho cada 100 s), lanza `chat` aparte si
  hay preguntas a Claude, la cola en el estado del editor, una vez por hora borra las previas de más de 7 días y, si hay
  brutos o pedidos, lanza `trabajo` aparte.
- `chat [--probar]`: ver «Chat con Claude» y «Seguridad del chat».
- `respaldo` y `respaldo restaurar <fecha> [--pieza <id>]`: ver «Copias de seguridad».
- `trabajo [--probar]` y `cola`: ver arriba.
- `editor '{"que":"editando","detalle":"…","pieza_id":"…","evento":"…"}'`, `inicio <pieza> [vN]`, `paso <pieza> "texto"`,
  `previa <pieza> <video> [corte|montaje|final]`, `fin <pieza> <hecho|dudas|error|espera>`: los usará la edición del 2b
  (como hoy `en_directo.py`). Solo una previa por pieza: al subir una nueva se borra la anterior.
- `ver [espacio]` y `comprobar`: solo leen.

Sin la clave, se para: no hace nada y lo apunta en el registro como mucho una vez por hora. Nunca imprime la clave.

## Prueba sin red

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_edicion_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/trabajador_chat_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/respaldo_prueba.py
```

```bash
python3 ~/Proyectos/Apps/estudio-contenido/pruebas/salida_prueba.py
```


## El método de los clips y los carruseles (0.19.0)

`estudio_metodo.py` (lo cargan `procesar_clips` y `estudio_carruseles.procesar`): A · los problemas que resuelve el vídeo
(`problemas.json`), B · las propuestas (`propuestas_1.json`), C · el juez aparte (`juez_1.json`); las suspendidas se rehacen una
vez (`propuestas_2.json`, `juez_2.json`). Se enseñan las que aprueban, 5 como mucho; todo, con las suspendidas y por qué, queda en
`informe.json` de la carpeta de la petición (en la caché del trabajador). Usa la transcripción por palabra del editado (y le da a Claude la
transcripción frase a frase, `transcripcion.txt`) (`transcripcion_por_palabra.txt`, con `transcribir_por_palabra.py` de la biblioteca) para cortar en pausas reales; sin ella, los
segmentos. En el canal principal copia en la carpeta las notas del dueño sobre su público, su criterio y su voz (las rutas, en el código).

`preparar_clips` corta los tramos (`clip_de.tramos`) y los une en su orden con `unir_tramos`; con `clip_de.graba`, espera a la
grabación del gancho (la deja en `gancho/` de la carpeta de trabajo) y la pone delante. Los clips de antes (un tramo) siguen igual.

## Carruseles, diseño 2 (0.19.0)

Dos plantillas: `carruseles/frase.html` (pantalla dividida; la cara se coloca arriba con `ya`/`yb` para que la frase no la tape) y
`carruseles/guardar.html` (texto en negro: fondo negro, texto blanco, letra contenida, título de 88 px como mucho). Las caras: `caras()` usa
`mejores_caras.py` como siempre; `candidatas()` filtra más con su `q.csv` y `caras_revisadas()` le enseña al Claude limitado una hoja
de contacto numerada (`<caché>/caras/<vídeo>/revision/`) y guarda las que pasan en `revisadas.json` (una vez por vídeo);
`elegir_caras()` elige sin repetir y con las mitades distintas. Sin bastantes, la pieza queda en «dudas» con la oferta de texto negro.

## Sacar carruseles (0.19.0, parte 24)

`estudio_carruseles.py` (lo carga el trabajador): `procesar` convierte una petición «pedida» en propuestas (transcribe el editado;
el Claude limitado propone con la ficha «pantalla dividida» de la bóveda; aquí se quitan las que inventan frases o cifras) y
`montar` monta cada pieza carrusel de la cola con `carruseles/montar_carrusel.py` (plantillas `frase.html` y `guardar.html`, sin
Claude). Las fotos de «frase» son las mejores caras de toda la grabación (`_Biblioteca común/Herramientas/mejores_caras`, una vez
por vídeo, en `CACHE/caras/<vídeo>/`; sin ella, el fotograma del minuto de cada frase); las letras, de la biblioteca común. Sale a
«2 · Editados para revisar/<título> (carrusel)/» (solo la versión de ahora) y, ligeras, al cubo «carruseles». Una corrección del
dueño → el Claude limitado cambia el texto (o pide otra foto) y se vuelve a montar. Sin el vídeo largo en el Mac: la pieza, en
error con un aviso claro. Sin la parte 24 ejecutada, el trabajador sigue igual (sin la columna ni la tabla).
Prueba: `pruebas/carruseles_prueba.py` (con ffmpeg y Chrome de verdad, sin Supabase ni Claude).
